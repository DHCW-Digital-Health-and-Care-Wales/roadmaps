"""STY-148 S1, S2: a save that also publishes, in one transaction, or republishes if published.

`RoadmapSaveService` over real PostgreSQL 18 as `roadmaps_app`, in each `PublishMode`:
`ALWAYS` (`POST …/save-and-publish`), `IF_PUBLISHED` (`POST …/save` with
`republishIfPublished`) and `NONE`. Here, what the publishing modes add to a save: the
`'save'` and `'publish'` change sets of one batch, committed together or not at all; the
convergent save's publication under the request's own key; the decision to republish taken
under the roadmap's lock; their keys, replays and refusals; and a list write beside them
completing without deadlock (ADR-015 _History_). What a save writes, and each refusal it
answers, is `test_roadmap_save.py`'s; the route and its wire, `test_roadmap_save_api.py`'s.
"""

import uuid
from collections.abc import Callable, Iterator
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, replace
from typing import Any, Final

import psycopg
import pytest
from sqlalchemy import Connection, Engine, create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    ChangeSet,
    Family,
    Organisation,
    Publication,
    Roadmap,
    RoadmapItem,
    RoadmapScratch,
    Snapshot,
)
from roadmaps_api.repositories.change_set import RoadmapChangeSetRepository
from roadmaps_api.repositories.publications import PublicationsRepository
from roadmaps_api.repositories.roadmap_snapshots import (
    ReadStoredSnapshot,
    RoadmapSnapshotsRepository,
)
from roadmaps_api.services.families import FamiliesService, FamilyChange, NewFamily
from roadmaps_api.services.list_changes import ListFieldChange
from roadmaps_api.services.organisations import OrganisationChange, OrganisationsService
from roadmaps_api.services.roadmap_save import (
    PublishMode,
    RoadmapSaveService,
    ScratchVersionConflictError,
)
from roadmaps_api.services.roadmaps import RoadmapsService, RoadmapSummary
from tests import harness, seeding
from tests.roadmap_saves import (
    ADMIN,
    LEAD,
    SaveFixture,
    as_caller,
    edit,
    ids,
    put_scratch,
    seed_save_fixture,
)
from tests.support import (
    PLANTED,
    Lines,
    assert_unreadable_snapshot_logged,
    before_first,
    until_a_lock_waits,
)

# A Product Lead's role without `roadmaps:publish`: no shipped role is one (ADR-019), so
# only this test's `TenantContext` holds it (STY-148 D4).
EDITS_WITHOUT_PUBLISHING: Final = LEAD - {Permission.ROADMAPS_PUBLISH}
TITLE_SAVED: Final = {"roadmap": {"title": edit("Roadmap roadmap", "Saved")}}
# Edited from an older base to the title the draft holds already: a save that converges.
TITLE_HELD: Final = {"roadmap": {"title": edit("Older title", "Roadmap roadmap")}}
# The statement that takes the roadmap's lock, first under it.
ROADMAP_LOCK: Final = "pg_advisory_xact_lock"


@pytest.fixture
def engine(database_url: str) -> Iterator[Engine]:
    """Connections enough for a save, a write landing during it and a list write."""
    engine = create_engine(database_url, pool_size=3, max_overflow=0)
    yield engine
    engine.dispose()


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> SaveFixture:
    return seed_save_fixture(worker_database)


def _save(  # noqa: PLR0913 - mirrors RoadmapSaveService.save_roadmap
    caller: TenantContext,
    roadmap_id: uuid.UUID,
    version: uuid.UUID,
    key: uuid.UUID,
    publish: PublishMode = PublishMode.ALWAYS,
    *,
    note: str | None = None,
) -> RoadmapSummary:
    return RoadmapSaveService().save_roadmap(
        caller,
        idempotency_key=key,
        roadmap_id=roadmap_id,
        scratch_version=version,
        publish=publish,
        note=note,
    )


@dataclass(frozen=True)
class KeptChangeSet:
    kind: str
    key: str
    request_hash: bytes
    note: str | None
    batch_ref: uuid.UUID | None
    revision: int
    id: uuid.UUID


@dataclass(frozen=True)
class Kept:
    """Everything a save or a publication of the roadmap could leave: compared whole."""

    revision: int
    change_sets: tuple[KeptChangeSet, ...]
    publications: tuple[tuple[uuid.UUID, uuid.UUID, bool], ...]
    snapshots: int
    titles: tuple[str, ...]
    scratches: frozenset[tuple[uuid.UUID, uuid.UUID]]

    def since(self, before: Kept) -> list[tuple[str, str]]:
        """The change sets added since `before`, as (kind, key), in revision order."""
        return [(c.kind, c.key) for c in self.change_sets[len(before.change_sets) :]]

    @property
    def active(self) -> tuple[uuid.UUID, uuid.UUID, bool] | None:
        """The active publication, if any, as (snapshot, published by, active)."""
        return next((p for p in self.publications if p[2]), None)


def _kept(database: str, env: SaveFixture) -> Kept:
    with harness.admin_session(database) as session:
        change_sets = session.scalars(
            select(ChangeSet)
            .where(ChangeSet.scope_id == env.roadmap, ChangeSet.actor_kind == "person")
            .order_by(ChangeSet.revision)
        ).all()
        return Kept(
            revision=session.scalars(
                select(Roadmap.revision).where(Roadmap.id == env.roadmap)
            ).one(),
            change_sets=tuple(
                KeptChangeSet(
                    kind=c.kind,
                    key=c.idempotency_key,
                    request_hash=c.request_hash,
                    note=c.note,
                    batch_ref=c.batch_ref,
                    revision=c.revision,
                    id=c.id,
                )
                for c in change_sets
            ),
            publications=tuple(
                (p.snapshot_id, p.published_by_change_set_id, p.ended_at is None)
                for p in session.scalars(
                    select(Publication)
                    .where(Publication.roadmap_id == env.roadmap)
                    .order_by(Publication.published_at, Publication.id)
                )
            ),
            snapshots=len(
                session.scalars(select(Snapshot.id).where(Snapshot.scope_id == env.roadmap)).all()
            ),
            titles=tuple(
                session.scalars(
                    select(RoadmapItem.title_en)
                    .where(RoadmapItem.roadmap_id == env.roadmap)
                    .order_by(RoadmapItem.id)
                )
            )
            + tuple(session.scalars(select(Roadmap.title_en).where(Roadmap.id == env.roadmap))),
            scratches=frozenset(
                (person_id, version)
                for person_id, version in session.execute(
                    select(RoadmapScratch.person_id, RoadmapScratch.version).where(
                        RoadmapScratch.roadmap_id == env.roadmap
                    )
                )
            ),
        )


def _snapshot_of(database: str, change_set_id: uuid.UUID) -> uuid.UUID:
    with harness.admin_session(database) as session:
        return session.scalars(
            select(Snapshot.id).where(Snapshot.change_set_id == change_set_id)
        ).one()


def _latest_snapshot(database: str, env: SaveFixture) -> uuid.UUID:
    with harness.admin_session(database) as session:
        return PublicationsRepository(session, env.alpha, env.roadmap).latest_snapshot_id()


def _in_admin_session(database: str, write: Any) -> None:  # noqa: ANN401 - a seeding call
    with harness.admin_session(database) as session:
        write(session)
        session.commit()


# S1: `ALWAYS` saves and publishes, in one batch.


@pytest.mark.parametrize("published", [False, True], ids=["unpublished", "published"])
def test_save_and_publish_saves_then_publishes_the_new_snapshot_in_one_batch(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    published: bool,  # noqa: FBT001 - a parameter
) -> None:
    if published:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    before = _kept(worker_database, env)
    key = uuid.uuid4()

    saved = _save(lead, env.roadmap, version, key)

    after = _kept(worker_database, env)
    assert after.since(before) == [("save", str(key)), ("publish", f"{key}:publish")]
    save, publish = after.change_sets[-2:]
    assert save.batch_ref is not None
    assert (publish.batch_ref, publish.request_hash) == (save.batch_ref, save.request_hash)
    # The new snapshot pinned; any older publication ended by the same change set.
    save_snapshot = _snapshot_of(worker_database, save.id)
    assert after.active == (save_snapshot, publish.id, True)
    assert len(after.publications) == len(before.publications) + 1
    assert after.scratches == frozenset()
    assert (
        saved.title.en,
        saved.revision,
        saved.latest_snapshot.id,
        saved.latest_snapshot.revision,
        saved.has_unpublished_changes,
        saved.has_scratch,
    ) == (
        "Saved",
        publish.revision,
        save_snapshot,
        save.revision,
        False,
        False,
    )
    assert saved.publication is not None
    assert (saved.publication.snapshot_id, saved.publication.revision) == (
        save_snapshot,
        save.revision,
    )


@pytest.mark.parametrize(
    "published", [False, True], ids=["unpublished", "published at an older snapshot"]
)
def test_a_converged_save_and_publish_publishes_under_its_own_key(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    published: bool,  # noqa: FBT001 - a parameter
) -> None:
    """No `'save'` kept: the `'publish'` takes the request's key, reserving it (D4)."""
    if published:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    lead = as_caller(sessions, env, "lead")
    if published:
        # A co-lead's save since the publication: the draft runs ahead of it, holding
        # the lead's edit already.
        vision = {"roadmap": {"vision": edit("Vision", "New vision")}}
        co_lead = as_caller(sessions, env, "co_lead")
        _save(
            co_lead,
            env.roadmap,
            put_scratch(co_lead, env.roadmap, vision),
            uuid.uuid4(),
            PublishMode.NONE,
        )
        version = put_scratch(lead, env.roadmap, vision)
    else:
        version = put_scratch(lead, env.roadmap, TITLE_HELD)
    before = _kept(worker_database, env)
    key = uuid.uuid4()

    published_now = _save(lead, env.roadmap, version, key)

    after = _kept(worker_database, env)
    assert after.since(before) == [("publish", str(key))]
    [publish] = after.change_sets[len(before.change_sets) :]
    latest_snapshot = _latest_snapshot(worker_database, env)
    assert after.active == (latest_snapshot, publish.id, True)
    assert after.snapshots == before.snapshots
    assert published_now.publication is not None
    assert (
        published_now.publication.snapshot_id,
        published_now.latest_snapshot.id,
        published_now.has_unpublished_changes,
        published_now.revision,
        published_now.has_scratch,
    ) == (
        latest_snapshot,
        latest_snapshot,
        False,
        publish.revision,
        False,
    )
    assert lead.person_id not in {person for person, _ in after.scratches}

    # An exact replay answers the roadmap as it is now, the scratch long gone.
    assert _save(lead, env.roadmap, version, key) == published_now
    assert _kept(worker_database, env) == after


def test_a_converged_save_and_publish_holds_the_roadmap_until_it_has_published(
    sessions: sessionmaker[Session], engine: Engine, env: SaveFixture, worker_database: str
) -> None:
    """The save rolled back to its savepoint, not the transaction: the lock stays (D4).

    Probed as each change set opens: the `'save'`, then the `'publish'` under the key.
    """
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_HELD)
    locked: list[bool] = []

    def probe(
        _connection: Connection,
        _cursor: object,
        statement: str,
        _parameters: object,
        _context: object,
        _executemany: bool,  # noqa: FBT001 - SQLAlchemy's event signature
    ) -> None:
        if "open_roadmap_change_set" not in statement:
            return
        try:
            with harness.admin(worker_database) as other, other.transaction():
                other.execute(
                    "SELECT 1 FROM public.roadmaps WHERE id = %s FOR UPDATE NOWAIT",
                    (env.roadmap,),
                )
            locked.append(False)
        except psycopg.errors.LockNotAvailable:
            locked.append(True)

    event.listen(engine, "before_cursor_execute", probe)
    try:
        published = _save(lead, env.roadmap, version, uuid.uuid4())
    finally:
        event.remove(engine, "before_cursor_execute", probe)

    assert published.publication is not None
    assert published.has_unpublished_changes is False
    assert locked == [True, True]


def test_a_key_a_converged_save_and_publish_kept_is_refused_on_any_other_write(
    sessions: sessionmaker[Session], env: SaveFixture, worker_database: str
) -> None:
    """`POST …/save`, another mode or another route: each refused, writing nothing."""
    lead = as_caller(sessions, env, "lead")
    key = uuid.uuid4()
    _save(lead, env.roadmap, put_scratch(lead, env.roadmap, TITLE_HELD), key)
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    kept = _kept(worker_database, env)

    for mode in (PublishMode.NONE, PublishMode.IF_PUBLISHED):
        with pytest.raises(ApiError) as reused:
            _save(lead, env.roadmap, version, key, mode)
        assert reused.value.code is ErrorCode.IDEMPOTENCY_CONFLICT
    with pytest.raises(ApiError) as on_lists:
        FamiliesService().add_family(
            as_caller(sessions, env, "admin", ADMIN),
            idempotency_key=key,
            family=NewFamily(
                id=uuid.uuid7(), name=LocalisedText(en="Reused", cy=None), colour="#000000"
            ),
        )
    assert on_lists.value.code is ErrorCode.IDEMPOTENCY_CONFLICT
    assert _kept(worker_database, env) == kept


def test_a_converged_save_and_publish_of_a_roadmap_published_at_its_latest_keeps_nothing(
    sessions: sessionmaker[Session], env: SaveFixture, worker_database: str
) -> None:
    _in_admin_session(
        worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
    )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_HELD)
    before = _kept(worker_database, env)
    key = uuid.uuid4()

    current = _save(lead, env.roadmap, version, key)

    assert current.publication is not None
    assert (
        current.publication.snapshot_id == current.latest_snapshot.id,
        current.has_unpublished_changes,
        current.revision,
        current.has_scratch,
    ) == (
        True,
        False,
        before.revision,
        False,
    )
    after = _kept(worker_database, env)
    assert after == replace(before, scratches=frozenset())
    # No change set kept, so its key is judged afresh: the scratch is gone.
    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, version, key)


def test_a_converged_save_and_publish_reports_has_scratch_true_if_a_newer_scratch_landed(
    sessions: sessionmaker[Session],
    engine: Engine,
    env: SaveFixture,
    worker_database: str,
) -> None:
    """STY-183 D7: when a second tab rotates the scratch before delete, `has_scratch` is True."""
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_HELD)
    rewritten: list[uuid.UUID] = []

    with before_first(
        engine,
        "DELETE FROM roadmap_scratches",
        lambda _connection: rewritten.append(
            put_scratch(lead, env.roadmap, TITLE_SAVED, expected_version=version)
        ),
    ) as triggered:
        published_now = _save(lead, env.roadmap, version, uuid.uuid4())

    assert triggered
    assert (
        published_now.publication is not None,
        published_now.has_unpublished_changes,
        published_now.has_scratch,
    ) == (True, False, True)
    assert (lead.person_id, rewritten[0]) in _kept(worker_database, env).scratches


# S1: `IF_PUBLISHED` decides under the roadmap's lock.


@pytest.mark.parametrize("published", [True, False], ids=["published", "unpublished"])
def test_republishing_if_published_republishes_only_a_published_roadmap(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    published: bool,  # noqa: FBT001 - a parameter
) -> None:
    if published:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    before = _kept(worker_database, env)
    key = uuid.uuid4()

    saved = _save(lead, env.roadmap, version, key, PublishMode.IF_PUBLISHED)

    after = _kept(worker_database, env)
    save = after.change_sets[len(before.change_sets)]
    if published:
        assert after.since(before) == [("save", str(key)), ("publish", f"{key}:publish")]
        assert after.change_sets[-1].batch_ref == save.batch_ref is not None
        assert after.active is not None
        assert after.active[0] == _snapshot_of(worker_database, save.id)
    else:
        assert after.since(before) == [("save", str(key))]
        assert (save.batch_ref, after.publications) == (None, before.publications)
    assert (
        saved.title.en,
        saved.publication is not None,
        saved.has_unpublished_changes,
        saved.has_scratch,
    ) == ("Saved", published, False, False)


def test_republishing_if_published_saves_alone_a_roadmap_unpublished_before_the_lock(
    sessions: sessionmaker[Session], engine: Engine, env: SaveFixture, worker_database: str
) -> None:
    """A co-lead's unpublish, committed while the save queued, is never undone (D1)."""
    _in_admin_session(
        worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
    )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    key = uuid.uuid4()

    def unpublish(_connection: Connection) -> None:
        RoadmapsService().unpublish_roadmap(
            as_caller(sessions, env, "co_lead"),
            idempotency_key=uuid.uuid4(),
            roadmap_id=env.roadmap,
        )

    before = _kept(worker_database, env)
    with before_first(engine, ROADMAP_LOCK, unpublish) as triggered:
        saved = _save(lead, env.roadmap, version, key, PublishMode.IF_PUBLISHED)

    assert triggered
    after = _kept(worker_database, env)
    assert [kind for kind, _key in after.since(before)] == ["unpublish", "save"]
    assert (after.active, saved.publication, saved.has_unpublished_changes) == (None, None, False)


@pytest.mark.parametrize("published", [True, False], ids=["published", "unpublished"])
def test_republishing_if_published_without_the_right_to_publish_writes_nothing(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    published: bool,  # noqa: FBT001 - a parameter
) -> None:
    """Refused whole on a published roadmap, never saved without the republish it asked."""
    if published:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    caller = as_caller(sessions, env, "lead", EDITS_WITHOUT_PUBLISHING)
    version = put_scratch(caller, env.roadmap, TITLE_SAVED)
    before = _kept(worker_database, env)

    if published:
        with pytest.raises(ApiError) as refused:
            _save(caller, env.roadmap, version, uuid.uuid4(), PublishMode.IF_PUBLISHED)
        assert refused.value.code is ErrorCode.FORBIDDEN
        assert _kept(worker_database, env) == before
    else:
        saved = _save(caller, env.roadmap, version, uuid.uuid4(), PublishMode.IF_PUBLISHED)
        assert (saved.publication, saved.has_unpublished_changes, saved.can_publish) == (
            None,
            False,
            False,
        )
        assert [kind for kind, _key in _kept(worker_database, env).since(before)] == ["save"]


# S1, S2: one transaction: a refusal or failure after the save keeps neither change set.


def test_a_publish_failing_after_the_save_signed_off_keeps_neither(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    before = _kept(worker_database, env)
    signed_off: list[uuid.UUID] = []
    sign_off = RoadmapChangeSetRepository.sign_off
    publish = PublicationsRepository.publish

    def recording(repository: RoadmapChangeSetRepository, change_set_id: uuid.UUID) -> None:
        sign_off(repository, change_set_id)
        signed_off.append(change_set_id)

    def failing(repository: PublicationsRepository, *args: Any, **kwargs: Any) -> None:  # noqa: ANN401
        publish(repository, *args, **kwargs)
        msg = "the publication failed"
        raise RuntimeError(msg)

    monkeypatch.setattr(RoadmapChangeSetRepository, "sign_off", recording)
    monkeypatch.setattr(PublicationsRepository, "publish", failing)
    with pytest.raises(RuntimeError, match="the publication failed"):
        _save(lead, env.roadmap, version, uuid.uuid4())

    assert len(signed_off) == 1
    assert _kept(worker_database, env) == before


@pytest.mark.parametrize("publish", [PublishMode.ALWAYS, PublishMode.IF_PUBLISHED])
def test_a_scratch_written_while_saving_and_publishing_refuses_both(
    sessions: sessionmaker[Session],
    engine: Engine,
    env: SaveFixture,
    worker_database: str,
    publish: PublishMode,
) -> None:
    """The scratch's deletion refused after the publication: both roll back, it stays."""
    _in_admin_session(
        worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
    )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    rewritten: list[uuid.UUID] = []
    before = _kept(worker_database, env)

    def put_again(_connection: Connection) -> None:
        rewritten.append(put_scratch(lead, env.roadmap, TITLE_SAVED, expected_version=version))

    with (
        before_first(engine, "DELETE FROM roadmap_scratches", put_again) as triggered,
        pytest.raises(ScratchVersionConflictError),
    ):
        _save(lead, env.roadmap, version, uuid.uuid4(), publish)

    assert triggered
    assert _kept(worker_database, env) == replace(
        before, scratches=frozenset({(lead.person_id, rewritten[0])})
    )


# S1: replays and keys.


@pytest.mark.parametrize("publish", [PublishMode.ALWAYS, PublishMode.IF_PUBLISHED])
def test_a_replay_answers_the_roadmap_now_and_the_key_is_refused_for_any_other_call(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    publish: PublishMode,
) -> None:
    _in_admin_session(
        worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
    )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    key = uuid.uuid4()
    saved = _save(lead, env.roadmap, version, key, publish)
    kept = _kept(worker_database, env)

    assert _save(lead, env.roadmap, version, key, publish) == saved
    # Another mode, version or person is another call (D3).
    others = [mode for mode in PublishMode if mode is not publish]
    for caller, other_version, mode in [
        *((lead, version, mode) for mode in others),
        (lead, uuid.uuid7(), publish),
        (as_caller(sessions, env, "co_lead"), version, publish),
    ]:
        with pytest.raises(ApiError) as reused:
            _save(caller, env.roadmap, other_version, key, mode)
        assert reused.value.code is ErrorCode.IDEMPOTENCY_CONFLICT, mode
    assert _kept(worker_database, env) == kept


@pytest.mark.parametrize("publish", [PublishMode.ALWAYS, PublishMode.IF_PUBLISHED])
def test_a_replay_is_refused_once_the_caller_may_no_longer_make_it(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    publish: PublishMode,
) -> None:
    """Rights lost since: to publish (403), the roadmap (403), then the roadmap retired (404)."""
    _in_admin_session(
        worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
    )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    key = uuid.uuid4()
    _save(lead, env.roadmap, version, key, publish)

    no_publishing = as_caller(sessions, env, "lead", EDITS_WITHOUT_PUBLISHING)
    with pytest.raises(ApiError) as cannot_publish:
        _save(no_publishing, env.roadmap, version, key, publish)
    assert cannot_publish.value.code is ErrorCode.FORBIDDEN

    _in_admin_session(
        worker_database,
        lambda s: seeding.unassign(s, env.alpha, env.people["lead"], "unassign-lead"),
    )
    with pytest.raises(ApiError) as unassigned:
        _save(lead, env.roadmap, version, key, publish)
    assert unassigned.value.code is ErrorCode.FORBIDDEN

    _in_admin_session(
        worker_database, lambda s: seeding.retire(s, env.alpha, env.roadmap, "retire-roadmap")
    )
    with pytest.raises(ApiError) as retired:
        _save(as_caller(sessions, env, "admin", ADMIN), env.roadmap, version, key, publish)
    assert retired.value.code is ErrorCode.NOT_FOUND


def test_a_replay_of_a_save_that_did_not_republish_needs_no_right_to_publish(
    sessions: sessionmaker[Session], env: SaveFixture, worker_database: str
) -> None:
    caller = as_caller(sessions, env, "lead", EDITS_WITHOUT_PUBLISHING)
    version = put_scratch(caller, env.roadmap, TITLE_SAVED)
    key = uuid.uuid4()
    saved = _save(caller, env.roadmap, version, key, PublishMode.IF_PUBLISHED)
    _in_admin_session(
        worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
    )

    replayed = _save(caller, env.roadmap, version, key, PublishMode.IF_PUBLISHED)

    assert (
        replayed.revision,
        replayed.publication is not None,
        replayed.has_unpublished_changes,
    ) == (saved.revision + 1, True, False)


# S2: a list write beside a save that publishes completes without deadlock.


def _family_renamed(sessions: sessionmaker[Session], env: SaveFixture) -> None:
    FamiliesService().change_family(
        as_caller(sessions, env, "admin", ADMIN),
        idempotency_key=uuid.uuid4(),
        change=FamilyChange(
            family_id=env.entry("new_family"),
            name=ListFieldChange(
                base=LocalisedText(en="New family", cy=None),
                value=LocalisedText(en="Renamed family", cy=None),
            ),
        ),
    )


def _organisation_renamed(sessions: sessionmaker[Session], env: SaveFixture) -> None:
    OrganisationsService().change_organisation(
        as_caller(sessions, env, "admin", ADMIN),
        idempotency_key=uuid.uuid4(),
        change=OrganisationChange(
            organisation_id=env.entry("new_organisation"),
            name=ListFieldChange(
                base=LocalisedText(en="NEW organisation", cy=None),
                value=LocalisedText(en="Renamed organisation", cy=None),
            ),
        ),
    )


def _choosing_listed_entries(env: SaveFixture) -> dict[str, Any]:
    return {
        "roadmap": {"familyId": edit(str(env.entry("family")), str(env.entry("new_family")))},
        "items": [
            {
                "itemId": str(env.item("second")),
                "fields": {
                    "tagIds": edit([], ids(env.entry("new_tag"))),
                    "organisationIds": edit([], ids(env.entry("new_organisation"))),
                },
            }
        ],
    }


@pytest.mark.parametrize(
    ("first", "holding"),
    [("save", "INSERT INTO publications"), ("list write", "sign_off_lists_change_set")],
)
@pytest.mark.parametrize(
    ("rename", "model", "entry", "name_en"),
    [
        (_family_renamed, Family, "new_family", "Renamed family"),
        (_organisation_renamed, Organisation, "new_organisation", "Renamed organisation"),
    ],
    ids=["a family", "an organisation"],
)
def test_a_list_write_and_a_save_and_publish_on_its_entries_complete_without_deadlock(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    engine: Engine,
    env: SaveFixture,
    worker_database: str,
    first: str,
    holding: str,
    rename: Callable[[sessionmaker[Session], SaveFixture], None],
    model: type[Family | Organisation],
    entry: str,
    name_en: str,
) -> None:
    """Each starts while the other holds its locks: the second waits, never in a cycle.

    The save takes the roadmap's lock, then the entries it chooses `FOR SHARE`; the list
    write its tenant's lists scope, then the entry it changes, and nothing of a roadmap's
    (ADR-015 _History_). A cycle would fail one with SQLSTATE 40P01.
    """
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, _choosing_listed_entries(env))

    def save() -> RoadmapSummary:
        return _save(lead, env.roadmap, version, uuid.uuid4())

    def write_list() -> None:
        rename(sessions, env)

    run_first, run_second = (save, write_list) if first == "save" else (write_list, save)
    with ThreadPoolExecutor(max_workers=1) as pool:
        second: list[Future[object]] = []

        def start_second(_connection: Connection) -> None:
            second.append(pool.submit(run_second))
            until_a_lock_waits(
                worker_database, second[0], failure="the second write never waited for the first"
            )

        with before_first(engine, holding, start_second) as triggered:
            run_first()
        second[0].result(timeout=20.0)

    assert triggered
    after = _kept(worker_database, env)
    assert after.active is not None
    assert after.titles[-1] == "Roadmap roadmap"
    with harness.admin_session(worker_database) as session:
        roadmap = session.get_one(Roadmap, env.roadmap)
        assert session.get_one(model, env.entry(entry)).name_en == name_en
        assert roadmap.family_id == env.entry("new_family")


# STY-224 S3 (`STY-185` D4, D6): note ownership, convergence and replay across publish modes.


@pytest.mark.parametrize(
    ("mode", "published", "expected_notes"),
    [
        (PublishMode.ALWAYS, False, [("save", "Draft and publish note"), ("publish", None)]),
        (PublishMode.ALWAYS, True, [("save", "Draft and publish note"), ("publish", None)]),
        (PublishMode.IF_PUBLISHED, True, [("save", "Draft and publish note"), ("publish", None)]),
        (PublishMode.IF_PUBLISHED, False, [("save", "Draft and publish note")]),
    ],
    ids=[
        "always, unpublished",
        "always, published",
        "if_published, published",
        "if_published, unpublished",
    ],
)
def test_a_committing_save_stores_note_on_save_and_leaves_paired_publish_note_none(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    mode: PublishMode,
    published: bool,  # noqa: FBT001 - a parameter
    expected_notes: list[tuple[str, str | None]],
) -> None:
    if published:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    before = _kept(worker_database, env)
    key = uuid.uuid4()

    saved = _save(lead, env.roadmap, version, key, mode, note="Draft and publish note")

    after = _kept(worker_database, env)
    added = after.change_sets[len(before.change_sets) :]
    assert [(cs.kind, cs.note) for cs in added] == expected_notes
    if len(added) == 2:
        assert added[0].batch_ref is not None
        assert added[1].batch_ref == added[0].batch_ref

    # Exact replay with the same note succeeds; a changed or omitted note conflicts.
    assert _save(lead, env.roadmap, version, key, mode, note="Draft and publish note") == saved
    for other_note in ("Other note", None):
        with pytest.raises(ApiError) as reused:
            _save(lead, env.roadmap, version, key, mode, note=other_note)
        assert reused.value.code is ErrorCode.IDEMPOTENCY_CONFLICT
    assert _kept(worker_database, env) == after


@pytest.mark.parametrize(
    ("mode", "published_older"),
    [
        (PublishMode.ALWAYS, False),
        (PublishMode.ALWAYS, True),
        (PublishMode.IF_PUBLISHED, True),
    ],
    ids=[
        "always, unpublished",
        "always, published at older snapshot",
        "if_published, published at older snapshot",
    ],
)
def test_publish_only_convergence_stores_note_on_publish_with_no_empty_save(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    mode: PublishMode,
    published_older: bool,  # noqa: FBT001 - a parameter
) -> None:
    """STY-185 D6: when `'save'` converges and `'publish'` commits, `'publish'` owns `note`."""
    if published_older:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    lead = as_caller(sessions, env, "lead")
    if published_older:
        vision = {"roadmap": {"vision": edit("Vision", "New vision")}}
        co_lead = as_caller(sessions, env, "co_lead")
        _save(
            co_lead,
            env.roadmap,
            put_scratch(co_lead, env.roadmap, vision),
            uuid.uuid4(),
            PublishMode.NONE,
        )
        version = put_scratch(lead, env.roadmap, vision)
    else:
        version = put_scratch(lead, env.roadmap, TITLE_HELD)
    before = _kept(worker_database, env)
    key = uuid.uuid4()

    published_now = _save(lead, env.roadmap, version, key, mode, note="Publishing converged draft")

    after = _kept(worker_database, env)
    [publish_cs] = after.change_sets[len(before.change_sets) :]
    assert (publish_cs.kind, publish_cs.key, publish_cs.note, publish_cs.batch_ref) == (
        "publish",
        str(key),
        "Publishing converged draft",
        None,
    )
    assert after.snapshots == before.snapshots
    assert after.active is not None
    assert after.active == (_latest_snapshot(worker_database, env), publish_cs.id, True)

    # Exact replay with the same note answers 200; differing note answers 409.
    assert (
        _save(lead, env.roadmap, version, key, mode, note="Publishing converged draft")
        == published_now
    )
    for other_note in ("Different publish note", None):
        with pytest.raises(ApiError) as reused:
            _save(lead, env.roadmap, version, key, mode, note=other_note)
        assert reused.value.code is ErrorCode.IDEMPOTENCY_CONFLICT
    assert _kept(worker_database, env) == after


@pytest.mark.parametrize(
    ("mode", "published"),
    [
        (PublishMode.ALWAYS, True),
        (PublishMode.IF_PUBLISHED, True),
        (PublishMode.IF_PUBLISHED, False),
    ],
    ids=[
        "always, already published at latest",
        "if_published, already published at latest",
        "if_published, unpublished",
    ],
)
def test_full_convergent_noop_with_note_keeps_no_change_set_and_judges_key_afresh(
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    mode: PublishMode,
    published: bool,  # noqa: FBT001 - a parameter
) -> None:
    if published:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_HELD)
    before = _kept(worker_database, env)
    key = uuid.uuid4()

    current = _save(lead, env.roadmap, version, key, mode, note="Dropped no-op note")

    assert current.revision == before.revision
    assert _kept(worker_database, env) == replace(before, scratches=frozenset())
    # Key was never persisted, so reusing it later is judged afresh.
    with pytest.raises(ScratchVersionConflictError):
        _save(lead, env.roadmap, version, key, mode, note="Dropped no-op note")


# STY-185 D5: publish-time snapshot validation in `roadmap_save._publish`.
# Full `Unreadable` reason coverage lives in `test_roadmap_snapshots_api.py` and
# `test_publish_roadmap.py`; here we prove wiring, full rollback and scratch preservation
# across every save-backed publish mode.


@pytest.mark.parametrize(
    ("mode", "published"),
    [
        (PublishMode.ALWAYS, False),
        (PublishMode.ALWAYS, True),
        (PublishMode.IF_PUBLISHED, True),
    ],
    ids=[
        "always unpublished",
        "always already-pinned",
        "if_published published",
    ],
)
def test_converging_publish_refuses_unreadable_snapshot_rolling_back_and_keeping_scratch(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    lines: Lines,
    mode: PublishMode,
    published: bool,  # noqa: FBT001 - a parameter
) -> None:
    """STY-185 D5: `_publish` validates before no-op, rolls back the tx, and keeps scratch."""
    if published:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    latest = _latest_snapshot(worker_database, env)
    harness.corrupt_snapshot(
        worker_database,
        "UPDATE public.snapshots SET schema_version = 1 WHERE id = %s",
        (latest,),
    )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_HELD)
    before = _kept(worker_database, env)

    with pytest.raises(ApiError) as refused:
        _save(lead, env.roadmap, version, uuid.uuid4(), mode, note=PLANTED)

    assert (refused.value.code, refused.value.params) == (
        ErrorCode.ROADMAP_SNAPSHOT_UNREADABLE,
        {},
    )
    # Entire transaction rolled back and caller's private scratch is preserved.
    assert _kept(worker_database, env) == before
    assert (lead.person_id, version) in before.scratches
    assert_unreadable_snapshot_logged(
        lines,
        tenant_id=env.alpha,
        roadmap_id=env.roadmap,
        snapshot_id=latest,
        reason="schema_version",
    )


@pytest.mark.parametrize("mode", [PublishMode.ALWAYS, PublishMode.IF_PUBLISHED])
def test_committing_save_and_publish_rolls_back_both_and_keeps_scratch_on_unreadable_snapshot(  # noqa: PLR0913, PLR0917
    sessions: sessionmaker[Session],
    env: SaveFixture,
    worker_database: str,
    lines: Lines,
    monkeypatch: pytest.MonkeyPatch,
    mode: PublishMode,
) -> None:
    """STY-185 D5: when `_publish` refuses a newly saved snapshot, both change sets roll back."""
    if mode is PublishMode.IF_PUBLISHED:
        _in_admin_session(
            worker_database, lambda s: seeding.publish(s, env.alpha, env.roadmap, "published")
        )
    lead = as_caller(sessions, env, "lead")
    version = put_scratch(lead, env.roadmap, TITLE_SAVED)
    before = _kept(worker_database, env)
    original_get = RoadmapSnapshotsRepository.get_snapshot

    def as_unsupported_version(
        repo: RoadmapSnapshotsRepository, roadmap_id: uuid.UUID, snapshot_id: uuid.UUID
    ) -> ReadStoredSnapshot | None:
        stored = original_get(repo, roadmap_id, snapshot_id)
        return None if stored is None else replace(stored, schema_version=3)

    monkeypatch.setattr(RoadmapSnapshotsRepository, "get_snapshot", as_unsupported_version)

    with pytest.raises(ApiError) as refused:
        _save(lead, env.roadmap, version, uuid.uuid4(), mode, note=PLANTED)

    assert (refused.value.code, refused.value.params) == (
        ErrorCode.ROADMAP_SNAPSHOT_UNREADABLE,
        {},
    )
    assert _kept(worker_database, env) == before
    logged = lines.read()
    [event] = [line for line in logged if line.get("message") == "roadmap_snapshot.unreadable"]
    assert event["reason"] == "schema_version"
    assert all(PLANTED not in str(line) for line in logged)
