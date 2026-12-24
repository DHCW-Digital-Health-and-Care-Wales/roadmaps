"""Writes racing an access change never outlive the access they used (STY-175 S3, STY-167 S3).

Over real PostgreSQL 18, each write as `roadmaps_app` through its service. The STY-175
cases make each access change as a Tenant Admin's `roadmaps_app` session does: in its own
open `'access'` change set, the membership or assignment updated first, then STY-166's
scratch deletion as a statement of its own. The two interleave on separate connections in
both orders. When the access change commits first, the write waits on the row it holds,
then reads the access as it committed: an ended membership answers `404`, another role or
an ended assignment `403`, and nothing is written. When the write holds the caller's
membership and assignment first, the access change waits for it to commit, then deletes
what it wrote (STY-166 D4 to D6). The refusals' order without a race is
`test_edit_rights.py`'s.

The STY-167 cases race the assignment writes themselves, through `RoadmapAssignmentsService`
and `MembersService`: a fresh write or a replay queued behind the caller's or the target's
loss of access, or behind the roadmap's retirement, and an unassignment against a scratch
write, a save and a publish in both orders (D3, D4, D10).

The STY-259 cases race the platform operator's disabling of the caller, which holds the
tenant's access lock but none that a roadmap write waits on (D2).

The CHO-101 cases race the `'lists'` writes against the same access changes in both orders,
and against a disabling committed while the write queues for the tenant's lists.
"""

import hashlib
import uuid
from collections.abc import Callable, Generator, Iterator
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Final

import psycopg
import pytest
from sqlalchemy import Connection, Engine, create_engine, select, text
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import ShippedRoleKey, TenantContext
from roadmaps_api.database import session_info
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    Category,
    ChangeSet,
    Family,
    Organisation,
    Publication,
    Roadmap,
    RoadmapAssignment,
    RoadmapScratch,
    Tag,
)
from roadmaps_api.repositories.change_set import (
    AccessChangeSetRepository,
    ListsChangeSetRepository,
)
from roadmaps_api.scratch_payload import RoadmapScratchPayload
from roadmaps_api.services.categories import CategoriesService, CategoryChange, NewCategory
from roadmaps_api.services.families import FamiliesService, FamilyChange, NewFamily
from roadmaps_api.services.list_changes import ListFieldChange
from roadmaps_api.services.members import MembersService
from roadmaps_api.services.organisations import (
    NewOrganisation,
    OrganisationChange,
    OrganisationsService,
)
from roadmaps_api.services.roadmap_assignments import RoadmapAssignmentsService
from roadmaps_api.services.roadmap_save import PublishMode, RoadmapSaveService
from roadmaps_api.services.roadmap_scratches import RoadmapScratchesService
from roadmaps_api.services.roadmaps import NewRoadmap, RoadmapsService
from roadmaps_api.services.tags import NewTag, TagsService
from tests import harness, seeding
from tests.support import before_first, resolved_as, until_a_lock_waits
from tools.bootstrap_database import libpq_url

DELETE_UNEDITABLE: Final = text("SELECT public.delete_person_uneditable_scratches(:person_id)")
DELETE_ROADMAP: Final = text("SELECT public.delete_person_roadmap_scratch(:roadmap_id, :person_id)")
# The draft roadmap's title, edited in a scratch a save can apply.
TITLE_EDIT: Final = {"roadmap": {"title": {"base": "Draft roadmap", "value": "Saved"}}}
# The role each person is demoted to, off the edit right their own role gives.
DEMOTED_TO: Final = {
    "admin": ShippedRoleKey.PRODUCT_LEAD,
    "lead": ShippedRoleKey.VIEWER,
}
RESOLVED_AS: Final = {
    "admin": ShippedRoleKey.ADMIN,
    "lead": ShippedRoleKey.PRODUCT_LEAD,
    "candidate": ShippedRoleKey.PRODUCT_LEAD,
}


@pytest.fixture
def engine(database_url: str) -> Iterator[Engine]:
    """Connections enough for a write, the access change racing it and their setup."""
    engine = create_engine(database_url, pool_size=3, max_overflow=0)
    yield engine
    engine.dispose()


@dataclass(frozen=True)
class RaceFixture:
    tenant: uuid.UUID
    # The Tenant Admin making each access change.
    actor: uuid.UUID
    # An Admin, a Product Lead assigned to both roadmaps and an unassigned candidate.
    people: dict[str, uuid.UUID]
    roles: dict[ShippedRoleKey, uuid.UUID]
    # An unpublished roadmap (with its initial snapshot) and a published one.
    draft: uuid.UUID
    draft_snapshot: uuid.UUID
    live: uuid.UUID
    # A listed family, category and organisation, each "Nursing".
    family: uuid.UUID
    category: uuid.UUID
    organisation: uuid.UUID
    # A retired category and organisation.
    retired_category: uuid.UUID
    retired_organisation: uuid.UUID


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> RaceFixture:
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "alpha").id
        actor = seeding.person(session, "Rhys")[0].id
        people = {name: seeding.person(session, name)[0].id for name in RESOLVED_AS}
        draft = seeding.roadmap(session, tenant, "draft").id
        draft_snapshot = seeding.snapshot_at(session, draft, 1)
        live = seeding.roadmap(session, tenant, "live", published=True).id
        with seeding.lists_change_set(session, tenant, "lists"):
            family = seeding.family(session, tenant, "Nursing").id
            category = seeding.category(session, tenant, "Nursing").id
            organisation = seeding.organisation(session, tenant, "NUR", name_en="Nursing").id
            retired_category = seeding.category(session, tenant, "Old").id
            session.get_one(Category, retired_category).retired_at = seeding.SEED_TIME
            session.flush()
            retired_organisation = seeding.organisation(
                session, tenant, "OLD", retired_at=seeding.SEED_TIME
            ).id
        with seeding.access_change_set(session, tenant, "members"):
            roles = {key: role.id for key, role in seeding.shipped_roles(session, tenant).items()}
            seeding.membership(session, tenant, actor, roles[ShippedRoleKey.ADMIN])
            for name, key in RESOLVED_AS.items():
                seeding.membership(session, tenant, people[name], roles[key])
            for roadmap_id in (draft, live):
                seeding.roadmap_assignment(session, tenant, roadmap_id, people["lead"])
        session.commit()
    return RaceFixture(
        tenant=tenant,
        actor=actor,
        people=people,
        roles=roles,
        draft=draft,
        draft_snapshot=draft_snapshot,
        live=live,
        family=family,
        category=category,
        organisation=organisation,
        retired_category=retired_category,
        retired_organisation=retired_organisation,
    )


def _caller(sessions: sessionmaker[Session], env: RaceFixture, person: str) -> TenantContext:
    """The person as the tenant dependency resolved them, before any access change."""
    key = RESOLVED_AS[person]
    return resolved_as(
        sessions,
        tenant_id=env.tenant,
        person_id=env.people[person],
        role_id=env.roles[key],
        role=key,
    )


# Access changes paused before sign-off. Each returns what it deleted.

type AccessChange = Callable[[Session, RaceFixture, str], int]


def _end_membership(session: Session, env: RaceFixture, person: str) -> int:
    person_id = env.people[person]
    seeding.change_membership(session, env.tenant, person_id, ended=True)
    return session.execute(DELETE_UNEDITABLE, {"person_id": person_id}).scalar_one()


def _demote(session: Session, env: RaceFixture, person: str) -> int:
    """Off the edit right; a role without `roadmaps:edit` keeps no assignment (ADR-019)."""
    person_id = env.people[person]
    role_id = env.roles[DEMOTED_TO[person]]
    seeding.change_membership(session, env.tenant, person_id, role_id=role_id)
    seeding.end_assignments(session, env.tenant, person_id)
    return session.execute(DELETE_UNEDITABLE, {"person_id": person_id}).scalar_one()


def _unassign(session: Session, env: RaceFixture, person: str) -> int:
    person_id = env.people[person]
    seeding.end_assignments(session, env.tenant, person_id, roadmap_id=env.draft)
    return session.execute(
        DELETE_ROADMAP, {"roadmap_id": env.draft, "person_id": person_id}
    ).scalar_one()


CHANGES: Final[dict[str, tuple[AccessChange, ErrorCode]]] = {
    "membership ended": (_end_membership, ErrorCode.NOT_FOUND),
    "role demoted": (_demote, ErrorCode.FORBIDDEN),
    "unassigned": (_unassign, ErrorCode.FORBIDDEN),
}


def _actor_session(sessions: sessionmaker[Session], env: RaceFixture) -> Session:
    return sessions(info=session_info(tenant_id=env.tenant, person_id=env.actor))


def _begin_access_change(
    session: Session, env: RaceFixture, change: AccessChange, person: str
) -> tuple[int, Callable[[], None]]:
    """Opens the actor's access change set and makes the change; its count and sign-off."""
    key = uuid.uuid4().hex
    change_sets = AccessChangeSetRepository(session, env.tenant)
    opened = change_sets.open(
        idempotency_key=key, request_hash=hashlib.sha256(key.encode()).digest()
    )
    deleted = change(session, env, person)
    return deleted, lambda: change_sets.sign_off(opened.change_set_id)


def _make_access_change(
    sessions: sessionmaker[Session], env: RaceFixture, change: AccessChange, person: str
) -> int:
    with _actor_session(sessions, env) as session:
        deleted, sign_off = _begin_access_change(session, env, change, person)
        sign_off()
        session.commit()
    return deleted


def _access_change_first(
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    change: tuple[AccessChange, str],
    write: Callable[[], object],
) -> Future[object]:
    """The write started while the access change is made but not committed; it waits."""
    with _actor_session(sessions, env) as session, ThreadPoolExecutor(max_workers=1) as pool:
        _deleted, sign_off = _begin_access_change(session, env, *change)
        queued = pool.submit(write)
        until_a_lock_waits(
            worker_database, queued, failure="the write never waited for the access change"
        )
        sign_off()
        session.commit()
        queued.exception(timeout=20.0)
    return queued


def _write_first(  # noqa: PLR0913, PLR0917 - the race's two sides and where they meet
    sessions: sessionmaker[Session],
    engine: Engine,
    env: RaceFixture,
    worker_database: str,
    holding: str,
    change: tuple[AccessChange, str],
    write: Callable[[], object],
) -> tuple[object, int]:
    """The access change started once the write holds the caller's access; it waits.

    Started just before the write sends `holding`, a statement after its holds. The write's
    result, then what the access change deleted after it.
    """
    written, queued = _queue_second(
        engine,
        worker_database,
        holding,
        write,
        lambda: _make_access_change(sessions, env, *change),
    )
    deleted = queued.result()
    assert isinstance(deleted, int)
    return written, deleted


def _queue_second(
    engine: Engine,
    worker_database: str,
    holding: str,
    first: Callable[[], object],
    second: Callable[[], object],
) -> tuple[object, Future[object]]:
    """Start the second write just before the first sends `holding`, and observe its wait."""
    with ThreadPoolExecutor(max_workers=1) as pool:
        queued: list[Future[object]] = []

        def start_second(_connection: Connection) -> None:
            queued.append(pool.submit(second))
            until_a_lock_waits(worker_database, queued[0], failure="second write never waited")

        with before_first(engine, holding, start_second) as triggered:
            written = first()
        assert triggered
        queued[0].exception(timeout=20.0)
    return written, queued[0]


def _refusal(written: Future[object]) -> ErrorCode | None:
    error = written.exception()
    if error is None:
        return None
    assert isinstance(error, ApiError)
    return error.code


def _scratches(worker_database: str, env: RaceFixture, person: str) -> int:
    return harness.count_rows(
        worker_database,
        RoadmapScratch,
        RoadmapScratch.tenant_id == env.tenant,
        RoadmapScratch.person_id == env.people[person],
    )


def _active_assignments(worker_database: str, env: RaceFixture, person: str) -> int:
    return harness.count_rows(
        worker_database,
        RoadmapAssignment,
        RoadmapAssignment.person_id == env.people[person],
        RoadmapAssignment.ended_at.is_(None),
    )


def _person_change_sets(worker_database: str, env: RaceFixture, person: str) -> int:
    return harness.count_rows(
        worker_database, ChangeSet, ChangeSet.actor_person_id == env.people[person]
    )


# `PUT …/scratch`: the scratch is deleted by the access change, or never written.

SCRATCH_RACES: Final = [
    ("lead", "membership ended"),
    ("lead", "role demoted"),
    ("lead", "unassigned"),
    ("admin", "membership ended"),
    ("admin", "role demoted"),
]
SCRATCH_RACE_IDS: Final = [f"{person}, {change}" for person, change in SCRATCH_RACES]


def _put_scratch(
    caller: TenantContext, roadmap_id: uuid.UUID, *, expected_version: uuid.UUID | None = None
) -> uuid.UUID:
    return (
        RoadmapScratchesService()
        .put_scratch(
            caller,
            roadmap_id,
            expected_version=expected_version,
            base_revision=1,
            scratch=RoadmapScratchPayload.model_validate(TITLE_EDIT),
        )
        .version
    )


def _delete_scratch(
    caller: TenantContext, roadmap_id: uuid.UUID, *, expected_version: uuid.UUID | None
) -> None:
    RoadmapScratchesService().delete_scratch(caller, roadmap_id, expected_version=expected_version)


@pytest.mark.parametrize(("person", "change"), SCRATCH_RACES, ids=SCRATCH_RACE_IDS)
def test_a_scratch_write_queued_behind_an_access_change_is_refused_writing_nothing(
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    person: str,
    change: str,
) -> None:
    access_change, refusal = CHANGES[change]
    caller = _caller(sessions, env, person)

    written = _access_change_first(
        sessions,
        env,
        worker_database,
        (access_change, person),
        lambda: _put_scratch(caller, env.draft),
    )

    assert _refusal(written) is refusal
    assert _scratches(worker_database, env, person) == 0


@pytest.mark.parametrize(("person", "change"), SCRATCH_RACES, ids=SCRATCH_RACE_IDS)
def test_an_access_change_queued_behind_a_scratch_write_deletes_the_scratch(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    engine: Engine,
    env: RaceFixture,
    worker_database: str,
    person: str,
    change: str,
) -> None:
    access_change, _refusal_code = CHANGES[change]
    caller = _caller(sessions, env, person)

    _version, deleted = _write_first(
        sessions,
        engine,
        env,
        worker_database,
        "INSERT INTO roadmap_scratches",
        (access_change, person),
        lambda: _put_scratch(caller, env.draft),
    )

    assert deleted == 1
    assert _scratches(worker_database, env, person) == 0


@pytest.mark.parametrize(("person", "change"), SCRATCH_RACES, ids=SCRATCH_RACE_IDS)
def test_a_scratch_update_queued_behind_an_access_change_is_refused(
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    person: str,
    change: str,
) -> None:
    """The `UPDATE … WHERE version =` path of `PUT …/scratch` also queues on `hold_edit_right`."""
    access_change, refusal = CHANGES[change]
    caller = _caller(sessions, env, person)
    version = _put_scratch(caller, env.draft)

    written = _access_change_first(
        sessions,
        env,
        worker_database,
        (access_change, person),
        lambda: _put_scratch(caller, env.draft, expected_version=version),
    )

    assert _refusal(written) is refusal
    assert _scratches(worker_database, env, person) == 0


@pytest.mark.parametrize(("person", "change"), SCRATCH_RACES, ids=SCRATCH_RACE_IDS)
def test_an_access_change_queued_behind_a_scratch_update_deletes_the_scratch(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    engine: Engine,
    env: RaceFixture,
    worker_database: str,
    person: str,
    change: str,
) -> None:
    access_change, _refusal_code = CHANGES[change]
    caller = _caller(sessions, env, person)
    version = _put_scratch(caller, env.draft)

    _updated, deleted = _write_first(
        sessions,
        engine,
        env,
        worker_database,
        "UPDATE roadmap_scratches",
        (access_change, person),
        lambda: _put_scratch(caller, env.draft, expected_version=version),
    )

    assert deleted == 1
    assert _scratches(worker_database, env, person) == 0


# `DELETE …/scratch`: holds the edit right `FOR SHARE` until commit (STY-220 S3, S6).


@pytest.mark.parametrize(("person", "change"), SCRATCH_RACES, ids=SCRATCH_RACE_IDS)
def test_a_scratch_discard_queued_behind_an_access_change_is_refused(
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    person: str,
    change: str,
) -> None:
    access_change, refusal = CHANGES[change]
    caller = _caller(sessions, env, person)
    version = _put_scratch(caller, env.draft)

    discarded = _access_change_first(
        sessions,
        env,
        worker_database,
        (access_change, person),
        lambda: _delete_scratch(caller, env.draft, expected_version=version),
    )

    assert _refusal(discarded) is refusal
    assert _scratches(worker_database, env, person) == 0


@pytest.mark.parametrize(("person", "change"), SCRATCH_RACES, ids=SCRATCH_RACE_IDS)
def test_an_access_change_queued_behind_a_scratch_discard_waits_and_finds_none(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    engine: Engine,
    env: RaceFixture,
    worker_database: str,
    person: str,
    change: str,
) -> None:
    access_change, _refusal_code = CHANGES[change]
    caller = _caller(sessions, env, person)
    version = _put_scratch(caller, env.draft)

    _discarded, deleted = _write_first(
        sessions,
        engine,
        env,
        worker_database,
        "DELETE FROM roadmap_scratches",
        (access_change, person),
        lambda: _delete_scratch(caller, env.draft, expected_version=version),
    )

    assert deleted == 0
    assert _scratches(worker_database, env, person) == 0


# The writes that open a change set: each holds the access under the roadmap's lock.

# A write prepared before the race, as the editor writes a scratch before saving it.
type PreparedWrite = Callable[[TenantContext, RaceFixture], Callable[[], object]]


def _save(publish: PublishMode, *, note: str | None = None) -> PreparedWrite:
    def prepare(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
        version = _put_scratch(caller, env.draft)
        return lambda: RoadmapSaveService().save_roadmap(
            caller,
            idempotency_key=uuid.uuid4(),
            roadmap_id=env.draft,
            scratch_version=version,
            publish=publish,
            note=note,
        )

    return prepare


def _publish(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    return lambda: RoadmapsService().publish_roadmap(
        caller,
        idempotency_key=uuid.uuid4(),
        roadmap_id=env.draft,
        snapshot_id=env.draft_snapshot,
        expected_published_snapshot_id=None,
        note="Publish race note",
    )


def _unpublish(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    return lambda: RoadmapsService().unpublish_roadmap(
        caller,
        idempotency_key=uuid.uuid4(),
        roadmap_id=env.live,
        note="Unpublish race note",
    )


def _roadmaps(worker_database: str) -> list[tuple[uuid.UUID, int]]:
    with harness.admin_session(worker_database) as session:
        return [
            (row.id, row.revision) for row in session.scalars(select(Roadmap).order_by(Roadmap.id))
        ]


@pytest.mark.parametrize(
    ("write", "person", "change"),
    [
        (_save(PublishMode.NONE), "lead", "membership ended"),
        (_save(PublishMode.NONE, note="Saved with note"), "lead", "role demoted"),
        (_save(PublishMode.IF_PUBLISHED, note="Republish note"), "lead", "unassigned"),
        (_save(PublishMode.ALWAYS, note="Save and publish note"), "lead", "unassigned"),
        (_publish, "lead", "role demoted"),
        (_publish, "admin", "membership ended"),
        (_unpublish, "lead", "role demoted"),
        (_unpublish, "admin", "role demoted"),
    ],
    ids=[
        "save, membership ended",
        "save with note, role demoted",
        "save republishIfPublished with note, unassigned",
        "save and publish with note, unassigned",
        "publish, role demoted",
        "publish, admin's membership ended",
        "unpublish, role demoted",
        "unpublish, admin demoted",
    ],
)
def test_a_roadmap_change_queued_behind_an_access_change_is_refused_writing_nothing(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    write: PreparedWrite,
    person: str,
    change: str,
) -> None:
    """Past the check before the roadmap's lock, it waits in the check under it."""
    access_change, refusal = CHANGES[change]
    queued = write(_caller(sessions, env, person), env)
    before = _roadmaps(worker_database)

    written = _access_change_first(sessions, env, worker_database, (access_change, person), queued)

    assert _refusal(written) is refusal
    assert _roadmaps(worker_database) == before
    assert _person_change_sets(worker_database, env, person) == 0
    assert _scratches(worker_database, env, person) == 0
    assert harness.count_rows(worker_database, Publication, Publication.ended_at.is_(None)) == 1


def test_an_access_change_queued_behind_a_save_finds_its_scratch_gone(
    sessions: sessionmaker[Session], engine: Engine, env: RaceFixture, worker_database: str
) -> None:
    """The save, holding the lead's access, commits first, deleting its scratch itself."""
    save = _save(PublishMode.NONE)(_caller(sessions, env, "lead"), env)

    _saved, deleted = _write_first(
        sessions,
        engine,
        env,
        worker_database,
        "sign_off_roadmap_change_set",
        (_demote, "lead"),
        save,
    )

    assert deleted == 0
    assert _scratches(worker_database, env, "lead") == 0
    assert _person_change_sets(worker_database, env, "lead") == 1


# `POST …/roadmaps`: a creator demoted meanwhile neither creates nor replays, so no
# assignment outlives its role's edit right (ADR-019 _STY-111 / STY-167 amendments_).


def _create(caller: TenantContext, key: uuid.UUID, roadmap_id: uuid.UUID) -> object:
    return RoadmapsService().create_roadmap(
        caller,
        idempotency_key=key,
        roadmap=NewRoadmap(
            id=roadmap_id,
            short_name="New",
            title=LocalisedText(en="New roadmap", cy=None),
            family_id=None,
            category_id=None,
            product_lead=None,
        ),
    )


def _created(worker_database: str, roadmap_id: uuid.UUID) -> int:
    return harness.count_rows(worker_database, Roadmap, Roadmap.id == roadmap_id)


@pytest.mark.parametrize("replay", [False, True], ids=["create", "replay"])
@pytest.mark.parametrize("person", ["lead", "admin"])
def test_a_create_queued_behind_the_creators_demotion_is_refused(
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    person: str,
    *,
    replay: bool,
) -> None:
    """The lead queues on the tenant's access scope, the admin on their membership.

    Either then finds its role changed, before a replay is answered (STY-166 D5).
    """
    caller = _caller(sessions, env, person)
    key, roadmap_id = uuid.uuid4(), uuid.uuid7()
    if replay:
        _create(caller, key, roadmap_id)

    written = _access_change_first(
        sessions,
        env,
        worker_database,
        (_demote, person),
        lambda: _create(caller, key, roadmap_id),
    )

    assert _refusal(written) is ErrorCode.FORBIDDEN
    assert _created(worker_database, roadmap_id) == (1 if replay else 0)
    assert _active_assignments(worker_database, env, person) == 0


@pytest.mark.parametrize(
    ("person", "holding"),
    [
        # The lead's assignment is the last write before the commit.
        ("lead", "INSERT INTO roadmap_assignments"),
        ("admin", "sign_off_roadmap_change_set"),
    ],
)
def test_the_creators_demotion_queued_behind_a_create_ends_what_it_assigned(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    engine: Engine,
    env: RaceFixture,
    worker_database: str,
    person: str,
    holding: str,
) -> None:
    caller = _caller(sessions, env, person)
    roadmap_id = uuid.uuid7()

    _create_answer, _deleted = _write_first(
        sessions,
        engine,
        env,
        worker_database,
        holding,
        (_demote, person),
        lambda: _create(caller, uuid.uuid4(), roadmap_id),
    )

    assert _created(worker_database, roadmap_id) == 1
    assert _active_assignments(worker_database, env, person) == 0


# STY-167 D4, D10. The caller and the roadmap must still qualify even for a replay.


def _assignment_write(
    caller: TenantContext, env: RaceFixture, person_id: uuid.UUID, *, assigned: bool
) -> Callable[[], None]:
    """One assignment write on the draft roadmap, its key kept so a second call replays."""
    service = RoadmapAssignmentsService()
    write = service.assign if assigned else service.unassign
    key = uuid.uuid4()
    return lambda: write(caller, roadmap_id=env.draft, person_id=person_id, idempotency_key=key)


@pytest.mark.parametrize("replay", [False, True], ids=["assign", "replay"])
@pytest.mark.parametrize(
    ("person", "change"),
    [("admin", "membership ended"), ("admin", "role demoted"), ("lead", "unassigned")],
)
def test_an_assignment_queued_behind_loss_of_caller_access_is_refused(  # noqa: PLR0913
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    person: str,
    change: str,
    *,
    replay: bool,
) -> None:
    caller = _caller(sessions, env, person)
    assign = _assignment_write(caller, env, env.people["candidate"], assigned=True)
    if replay:
        assign()
    access_change, refusal = CHANGES[change]
    queued = _access_change_first(sessions, env, worker_database, (access_change, person), assign)

    assert _refusal(queued) is refusal
    assert _active_assignments(worker_database, env, "candidate") == int(replay)
    assert _person_change_sets(worker_database, env, person) == int(replay)


@pytest.mark.parametrize("replay", [False, True], ids=["assign", "replay"])
def test_only_a_fresh_assign_checks_the_target_after_a_concurrent_removal(
    sessions: sessionmaker[Session],
    engine: Engine,
    env: RaceFixture,
    worker_database: str,
    *,
    replay: bool,
) -> None:
    admin = _caller(sessions, env, "admin")
    target = env.people["candidate"]
    assign = _assignment_write(admin, env, target, assigned=True)

    def remove() -> None:
        MembersService().remove(admin, person_id=target, idempotency_key=uuid.uuid4())

    if replay:
        assign()
    _, queued = _queue_second(engine, worker_database, "sign_off_access_change_set", remove, assign)
    assert _refusal(queued) is (None if replay else ErrorCode.NOT_FOUND)
    assert _active_assignments(worker_database, env, "candidate") == 0
    assert _person_change_sets(worker_database, env, "admin") == 1 + int(replay)


@pytest.mark.parametrize("replay", [False, True], ids=["unassign", "replay"])
def test_an_assignment_write_waits_for_retirement_and_then_answers_not_found(
    sessions: sessionmaker[Session], env: RaceFixture, worker_database: str, *, replay: bool
) -> None:
    caller = _caller(sessions, env, "admin")
    unassign = _assignment_write(caller, env, env.people["lead"], assigned=False)
    if replay:
        unassign()
    with (
        ThreadPoolExecutor(max_workers=1) as pool,
        harness.admin_session(worker_database) as session,
    ):
        seeding.retire(session, env.tenant, env.draft, "retire")
        queued: Future[object] = pool.submit(unassign)
        until_a_lock_waits(worker_database, queued, failure="unassign did not wait for retirement")
        session.commit()

    assert _refusal(queued) is ErrorCode.NOT_FOUND
    assert _person_change_sets(worker_database, env, "admin") == int(replay)
    assert _active_assignments(worker_database, env, "lead") == 2 - int(replay)


def _scratch_write(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    return lambda: _put_scratch(caller, env.draft)


def _scratch_discard(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    version = _put_scratch(caller, env.draft)
    return lambda: _delete_scratch(caller, env.draft, expected_version=version)


def _publish_over_a_scratch(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    _put_scratch(caller, env.draft)
    return _publish(caller, env)


@pytest.mark.parametrize("unassign_first", [True, False], ids=["unassign-first", "write-first"])
@pytest.mark.parametrize(
    ("prepare", "holding", "opens_change_set"),
    [
        (_scratch_write, "INSERT INTO roadmap_scratches", False),
        (_scratch_discard, "DELETE FROM roadmap_scratches", False),
        (_save(PublishMode.NONE), "sign_off_roadmap_change_set", True),
        (_publish_over_a_scratch, "sign_off_roadmap_change_set", True),
    ],
    ids=["scratch", "discard", "save", "publish"],
)
def test_unassign_and_a_roadmap_write_queue_without_leaving_a_scratch(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    engine: Engine,
    env: RaceFixture,
    worker_database: str,
    prepare: PreparedWrite,
    holding: str,
    *,
    opens_change_set: bool,
    unassign_first: bool,
) -> None:
    """A first scratch INSERT still needs the roadmap's FK key share after its holds.

    Unassign must hold only FOR SHARE there while it waits for the assignment. In the
    other order a queued write must see the ended assignment and refuse to proceed.
    """
    lead = _caller(sessions, env, "lead")
    write = prepare(lead, env)
    unassign = _assignment_write(
        _caller(sessions, env, "admin"), env, lead.person_id, assigned=False
    )

    first, second = (unassign, write) if unassign_first else (write, unassign)
    pause_at = "delete_person_roadmap_scratch" if unassign_first else holding
    _, queued = _queue_second(engine, worker_database, pause_at, first, second)

    if unassign_first:
        assert _refusal(queued) is ErrorCode.FORBIDDEN
    else:
        queued.result()
    assert _scratches(worker_database, env, "lead") == 0
    assert _active_assignments(worker_database, env, "lead") == 1
    assert _person_change_sets(worker_database, env, "lead") == int(
        opens_change_set and not unassign_first
    )


@pytest.mark.parametrize(
    ("publish", "person", "change"),
    [
        (PublishMode.NONE, "lead", "membership ended"),
        (PublishMode.NONE, "lead", "unassigned"),
        (PublishMode.ALWAYS, "lead", "role demoted"),
        (PublishMode.ALWAYS, "admin", "membership ended"),
    ],
    ids=[
        "save replay, membership ended",
        "save replay, unassigned",
        "save-and-publish replay, role demoted",
        "save-and-publish replay, admin membership ended",
    ],
)
def test_a_save_replay_with_note_queued_behind_an_access_change_is_refused(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    publish: PublishMode,
    person: str,
    change: str,
) -> None:
    """STY-224 D1 (`STY-185` S4): `FOR SHARE` guards still refuse replays after revocation."""
    access_change, refusal = CHANGES[change]
    caller = _caller(sessions, env, person)
    version = _put_scratch(caller, env.draft)
    key = uuid.uuid4()
    note = "Saved before access ended"
    RoadmapSaveService().save_roadmap(
        caller,
        idempotency_key=key,
        roadmap_id=env.draft,
        scratch_version=version,
        publish=publish,
        note=note,
    )
    expected_change_sets = 2 if publish is PublishMode.ALWAYS else 1
    assert _person_change_sets(worker_database, env, person) == expected_change_sets

    replayed = _access_change_first(
        sessions,
        env,
        worker_database,
        (access_change, person),
        lambda: RoadmapSaveService().save_roadmap(
            caller,
            idempotency_key=key,
            roadmap_id=env.draft,
            scratch_version=version,
            publish=publish,
            note=note,
        ),
    )

    assert _refusal(replayed) is refusal
    assert _person_change_sets(worker_database, env, person) == expected_change_sets


@pytest.mark.parametrize(
    ("action", "person", "change"),
    [
        ("publish", "lead", "membership ended"),
        ("publish", "lead", "unassigned"),
        ("publish", "lead", "role demoted"),
        ("publish", "admin", "membership ended"),
        ("publish", "admin", "role demoted"),
        ("unpublish", "lead", "role demoted"),
        ("unpublish", "admin", "membership ended"),
    ],
    ids=[
        "publish replay, lead membership ended",
        "publish replay, lead unassigned",
        "publish replay, lead role demoted",
        "publish replay, admin membership ended",
        "publish replay, admin role demoted",
        "unpublish replay, lead role demoted",
        "unpublish replay, admin membership ended",
    ],
)
def test_a_publish_or_unpublish_replay_with_note_queued_behind_an_access_change_is_refused(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    action: str,
    person: str,
    change: str,
) -> None:
    """STY-185 S4 / D5: `open_editable_change` refuses publish/unpublish replay after revocation."""
    access_change, refusal = CHANGES[change]
    caller = _caller(sessions, env, person)
    key = uuid.uuid4()
    note = "Noted before access ended"
    service = RoadmapsService()

    def call() -> object:
        if action == "publish":
            return service.publish_roadmap(
                caller,
                idempotency_key=key,
                roadmap_id=env.draft,
                snapshot_id=env.draft_snapshot,
                expected_published_snapshot_id=None,
                note=note,
            )
        return service.unpublish_roadmap(
            caller,
            idempotency_key=key,
            roadmap_id=env.live,
            note=note,
        )

    call()
    assert _person_change_sets(worker_database, env, person) == 1

    replayed = _access_change_first(sessions, env, worker_database, (access_change, person), call)

    assert _refusal(replayed) is refusal
    assert _person_change_sets(worker_database, env, person) == 1


# STY-259 D2. A caller disabled since they were resolved writes nothing more.

DISABLE: Final = "SELECT refusal FROM public.disable_person('e', %s, NULL, NULL, sha256(''), NULL)"


@contextmanager
def _disabling(worker_database: str, person_id: uuid.UUID) -> Generator[None]:
    """The operator's disable, committed as the block ends."""
    with psycopg.connect(libpq_url(harness.platform_url(worker_database))) as job:
        assert job.execute(DISABLE, (person_id,)).fetchone() == (None,)
        yield


@pytest.mark.parametrize("replay", [False, True], ids=["first", "replay"])
def test_an_access_write_queued_behind_its_callers_disabling_is_refused(
    sessions: sessionmaker[Session], env: RaceFixture, worker_database: str, *, replay: bool
) -> None:
    caller = _caller(sessions, env, "admin")
    write = _assignment_write(caller, env, env.people["candidate"], assigned=True)
    if replay:
        write()
    with ThreadPoolExecutor(max_workers=1) as pool:
        with _disabling(worker_database, caller.person_id):
            queued: Future[object] = pool.submit(write)
            until_a_lock_waits(worker_database, queued, failure="the write never waited")
        queued.exception(timeout=20.0)

    assert _refusal(queued) is ErrorCode.NOT_FOUND
    assert _person_change_sets(worker_database, env, "admin") == int(replay)


def test_a_roadmap_write_is_refused_once_its_caller_is_disabled(
    sessions: sessionmaker[Session], env: RaceFixture, worker_database: str
) -> None:
    save = _save(PublishMode.NONE)(_caller(sessions, env, "lead"), env)
    before = _roadmaps(worker_database)
    with _disabling(worker_database, env.people["lead"]):
        pass

    with pytest.raises(ApiError) as refused:
        save()

    assert refused.value.code is ErrorCode.NOT_FOUND
    assert _roadmaps(worker_database) == before
    assert _person_change_sets(worker_database, env, "lead") == 0


def test_a_disabling_does_not_wait_for_its_persons_roadmap_write(
    sessions: sessionmaker[Session], engine: Engine, env: RaceFixture, worker_database: str
) -> None:
    """The write in progress commits; nothing they start after does."""
    save = _save(PublishMode.NONE)(_caller(sessions, env, "lead"), env)

    def disable(_connection: Connection) -> None:
        with _disabling(worker_database, env.people["lead"]):
            pass

    with before_first(engine, "sign_off_roadmap_change_set", disable) as triggered:
        save()

    assert triggered
    assert _person_change_sets(worker_database, env, "lead") == 1


# CHO-101. A `'lists'` write takes only its caller's membership, right after its open and
# before any replay is answered.


def _add_family(caller: TenantContext, _env: RaceFixture) -> Callable[[], object]:
    key, family_id = uuid.uuid4(), uuid.uuid7()
    name = LocalisedText(en="Diagnostics", cy=None)
    return lambda: FamiliesService().add_family(
        caller,
        idempotency_key=key,
        family=NewFamily(id=family_id, name=name, colour="#00a3e0"),
    )


RENAME: Final = ListFieldChange(
    base=LocalisedText(en="Nursing", cy=None),
    value=LocalisedText(en="Community nursing", cy=None),
)


def _rename_family(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    key = uuid.uuid4()
    return lambda: FamiliesService().change_family(
        caller,
        idempotency_key=key,
        change=FamilyChange(family_id=env.family, name=RENAME),
    )


def _add_category(caller: TenantContext, _env: RaceFixture) -> Callable[[], object]:
    key, category_id = uuid.uuid4(), uuid.uuid7()
    name = LocalisedText(en="Diagnostics", cy=None)
    return lambda: CategoriesService().add_category(
        caller, idempotency_key=key, category=NewCategory(id=category_id, name=name)
    )


def _rename_category(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    key = uuid.uuid4()
    return lambda: CategoriesService().change_category(
        caller,
        idempotency_key=key,
        change=CategoryChange(category_id=env.category, name=RENAME),
    )


def _add_organisation(caller: TenantContext, _env: RaceFixture) -> Callable[[], object]:
    key, organisation_id = uuid.uuid4(), uuid.uuid7()
    name = LocalisedText(en="Diagnostics", cy=None)
    return lambda: OrganisationsService().add_organisation(
        caller,
        idempotency_key=key,
        organisation=NewOrganisation(
            id=organisation_id, abbreviation=None, short_name=name, name=name, national=False
        ),
    )


def _rename_organisation(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    key = uuid.uuid4()
    return lambda: OrganisationsService().change_organisation(
        caller,
        idempotency_key=key,
        change=OrganisationChange(organisation_id=env.organisation, name=RENAME),
    )


def _retire_category(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    key = uuid.uuid4()
    return lambda: CategoriesService().set_category_retired(
        caller, idempotency_key=key, category_id=env.category, retired=True
    )


def _reinstate_category(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    key = uuid.uuid4()
    return lambda: CategoriesService().set_category_retired(
        caller, idempotency_key=key, category_id=env.retired_category, retired=False
    )


def _retire_organisation(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    key = uuid.uuid4()
    return lambda: OrganisationsService().set_organisation_retired(
        caller, idempotency_key=key, organisation_id=env.organisation, retired=True
    )


def _reinstate_organisation(caller: TenantContext, env: RaceFixture) -> Callable[[], object]:
    key = uuid.uuid4()
    return lambda: OrganisationsService().set_organisation_retired(
        caller, idempotency_key=key, organisation_id=env.retired_organisation, retired=False
    )


def _add_tag(caller: TenantContext, _env: RaceFixture) -> Callable[[], object]:
    key, tag_id = uuid.uuid4(), uuid.uuid7()
    name = LocalisedText(en="Referrals", cy=None)
    return lambda: TagsService().match_or_add_tag(
        caller, idempotency_key=key, tag=NewTag(id=tag_id, name=name)
    )


def _list_entries(worker_database: str) -> list[set[tuple[str, bool]]]:
    """Each list's entries: an English name, and whether it is retired."""
    with harness.admin_session(worker_database) as session:
        return [
            {(row.name_en, row.retired_at is not None) for row in session.scalars(select(model))}
            for model in (Family, Category, Organisation, Tag)
        ]


# Each write, made by a caller whose role holds its permission.
list_writes = pytest.mark.parametrize(
    ("prepare", "person"),
    [
        (_add_family, "admin"),
        (_rename_family, "admin"),
        (_add_category, "admin"),
        (_rename_category, "admin"),
        (_add_organisation, "admin"),
        (_rename_organisation, "admin"),
        (_retire_category, "admin"),
        (_reinstate_category, "admin"),
        (_retire_organisation, "admin"),
        (_reinstate_organisation, "admin"),
        (_add_tag, "lead"),
    ],
    ids=[
        "add family",
        "change family",
        "add category",
        "change category",
        "add organisation",
        "change organisation",
        "retire category",
        "reinstate category",
        "retire organisation",
        "reinstate organisation",
        "add tag",
    ],
)


@list_writes
@pytest.mark.parametrize("change", ["membership ended", "role demoted"])
def test_a_list_write_queued_behind_an_access_change_is_refused_writing_nothing(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    prepare: PreparedWrite,
    person: str,
    change: str,
) -> None:
    access_change, refusal = CHANGES[change]
    write = prepare(_caller(sessions, env, person), env)
    before = _list_entries(worker_database)

    written = _access_change_first(sessions, env, worker_database, (access_change, person), write)

    assert _refusal(written) is refusal
    assert _list_entries(worker_database) == before
    assert _person_change_sets(worker_database, env, person) == 0


@pytest.mark.parametrize("prepare", [_retire_category, _reinstate_organisation])
@pytest.mark.parametrize("change", ["membership ended", "role demoted"])
def test_a_retirement_replay_queued_behind_an_access_change_is_refused(
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    prepare: PreparedWrite,
    change: str,
) -> None:
    access_change, refusal = CHANGES[change]
    write = prepare(_caller(sessions, env, "admin"), env)
    write()

    replayed = _access_change_first(sessions, env, worker_database, (access_change, "admin"), write)

    assert _refusal(replayed) is refusal
    assert _person_change_sets(worker_database, env, "admin") == 1


@list_writes
def test_an_access_change_queued_behind_a_list_write_waits_for_it_to_commit(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    engine: Engine,
    env: RaceFixture,
    worker_database: str,
    prepare: PreparedWrite,
    person: str,
) -> None:
    write = prepare(_caller(sessions, env, person), env)

    _write_first(
        sessions,
        engine,
        env,
        worker_database,
        "sign_off_lists_change_set",
        (_end_membership, person),
        write,
    )

    assert _person_change_sets(worker_database, env, person) == 1


@list_writes
def test_a_list_write_whose_caller_is_disabled_while_it_queues_is_refused(
    sessions: sessionmaker[Session],
    env: RaceFixture,
    worker_database: str,
    prepare: PreparedWrite,
    person: str,
) -> None:
    """The disabling waits for no lists writer, so it lands while the write waits for one.

    The write is a retry, so this fails too if a replay is answered before the check.
    """
    write = prepare(_caller(sessions, env, person), env)
    write()

    with _actor_session(sessions, env) as other, ThreadPoolExecutor(max_workers=1) as pool:
        ListsChangeSetRepository(other, env.tenant).lock()
        queued: Future[object] = pool.submit(write)
        until_a_lock_waits(worker_database, queued, failure="the write never waited")
        with _disabling(worker_database, env.people[person]):
            pass
        other.rollback()
        queued.exception(timeout=20.0)

    assert _refusal(queued) is ErrorCode.NOT_FOUND
    assert _person_change_sets(worker_database, env, person) == 1
