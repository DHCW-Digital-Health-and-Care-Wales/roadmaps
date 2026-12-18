"""STY-140 S1-S2: publications, the `'publish'` and `'unpublish'` kinds and their invariants.

Proves against real PostgreSQL 18, as `roadmaps_app` through the person-scoped roadmap
routines unless a case needs the superuser, that a publication pins a snapshot of its own
roadmap alone, that a roadmap has one active publication at a time, that only a
`'publish'` change set adds one and only a `'publish'`, `'unpublish'` or `'retire'` one
ends one, changing nothing else and deleting nothing, that publishing and unpublishing
write no draft content and store no snapshot, that sign-off refuses an empty publish or
unpublish and any change set that leaves a retired roadmap published, and that
row-level security keeps each tenant's publications its own.
"""

import hashlib
import uuid
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import timedelta

import psycopg
import pytest
from sqlalchemy import func, insert, select, text, update
from sqlalchemy.exc import IntegrityError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import session_info
from roadmaps_api.models import (
    ChangeSet,
    ChangeSummary,
    Publication,
    Roadmap,
    RoadmapItem,
    Snapshot,
)
from roadmaps_api.repositories.change_set import (
    PersonRoadmapChangeKind,
    RoadmapChangeSetRepository,
)
from roadmaps_api.repositories.publications import (
    PublicationsRepository,
    latest_roadmap_snapshot_select,
)
from tests import harness, seeding
from tools.seed.factories import latest_roadmap_snapshot_id

HASH = hashlib.sha256(b"publication-payload").digest()
PUBLICATION_SUMMARY_FIELDS = {
    "roadmap_id",
    "snapshot_id",
    "published_by_change_set_id",
    "published_at",
    "ended_at",
    "ended_by_change_set_id",
}


@dataclass(frozen=True)
class PublicationsFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    person_a: uuid.UUID
    person_b: uuid.UUID
    roadmap: uuid.UUID
    other_roadmap: uuid.UUID
    roadmap_b: uuid.UUID
    item: uuid.UUID
    lists_snapshot: uuid.UUID


@pytest.fixture
def env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> PublicationsFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        person_a = seeding.person(session, "Alice")[0].id
        person_b = seeding.person(session, "Bryn")[0].id
        with seeding.lists_change_set(session, tenant_a, "lists") as lists_change_set:
            seeding.tag(session, tenant_a, "Accessibility")
        roadmap = seeding.roadmap(session, tenant_a, "nhs-app").id
        other_roadmap = seeding.roadmap(session, tenant_a, "portal").id
        roadmap_b = seeding.roadmap(session, tenant_b, "nhs-app", published=True).id
        with seeding.roadmap_change_set(session, tenant_a, roadmap, "item", kind="save"):
            item = seeding.roadmap_item(session, tenant_a, roadmap, "now", 1).id
        lists_snapshot = session.scalars(
            select(Snapshot.id).where(Snapshot.change_set_id == lists_change_set)
        ).one()
        session.commit()
    return PublicationsFixture(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        person_a=person_a,
        person_b=person_b,
        roadmap=roadmap,
        other_roadmap=other_roadmap,
        roadmap_b=roadmap_b,
        item=item,
        lists_snapshot=lists_snapshot,
    )


def _session(sessions: sessionmaker[Session], env: PublicationsFixture) -> Session:
    return sessions(info=session_info(tenant_id=env.tenant_a, person_id=env.person_a))


@contextmanager
def _change_set(
    session: Session,
    env: PublicationsFixture,
    roadmap_id: uuid.UUID,
    kind: PersonRoadmapChangeKind,
) -> Generator[uuid.UUID]:
    """A person's change set on the roadmap, signed off after its block's writes."""
    change_sets = RoadmapChangeSetRepository(
        session, env.tenant_a, roadmap_id=roadmap_id, kind=kind
    )
    opened = change_sets.open(idempotency_key=f"{kind}:{uuid.uuid4()}", request_hash=HASH)
    yield opened.change_set_id
    change_sets.sign_off(opened.change_set_id)


def _insert(
    session: Session,
    env: PublicationsFixture,
    roadmap_id: uuid.UUID,
    change_set_id: uuid.UUID,
    snapshot_id: uuid.UUID | None = None,
) -> uuid.UUID:
    """An active publication by its keys alone, as the app inserts one."""
    return session.execute(
        insert(Publication)
        .values(
            tenant_id=env.tenant_a,
            roadmap_id=roadmap_id,
            snapshot_id=snapshot_id
            or latest_roadmap_snapshot_id(session, env.tenant_a, roadmap_id),
            published_by_change_set_id=change_set_id,
        )
        .returning(Publication.id)
    ).scalar_one()


def _end(session: Session, publication_id: uuid.UUID, change_set_id: uuid.UUID) -> int:
    """Ends the publication at `clock_timestamp()`, as the app ends one; the rows it ended."""
    return (
        session.connection()
        .execute(
            update(Publication)
            .where(Publication.id == publication_id)
            .values(
                ended_at=func.greatest(func.clock_timestamp(), Publication.published_at),
                ended_by_change_set_id=change_set_id,
            )
        )
        .rowcount
    )


def _publish(
    sessions: sessionmaker[Session], env: PublicationsFixture, roadmap_id: uuid.UUID
) -> tuple[uuid.UUID, uuid.UUID]:
    """The roadmap published by its person in a committed change set: it and the row."""
    with _session(sessions, env) as session:
        with _change_set(session, env, roadmap_id, "publish") as change_set_id:
            publication_id = _insert(session, env, roadmap_id, change_set_id)
        session.commit()
    return change_set_id, publication_id


def _import_id(sessions: sessionmaker[Session], env: PublicationsFixture) -> uuid.UUID:
    """The roadmap's import: a change set its keys and checks admit, open in no transaction."""
    with _session(sessions, env) as session:
        return session.scalars(
            select(ChangeSet.id).where(ChangeSet.scope_id == env.roadmap, ChangeSet.revision == 1)
        ).one()


def _refusal(exc_info: pytest.ExceptionInfo[ProgrammingError]) -> str | None:
    orig = exc_info.value.orig
    assert isinstance(orig, psycopg.errors.RaiseException)
    return orig.diag.message_primary


def _constraint(exc_info: pytest.ExceptionInfo[IntegrityError]) -> str | None:
    orig = exc_info.value.orig
    assert isinstance(orig, psycopg.Error)
    return orig.diag.constraint_name


def test_publishing_pins_its_roadmap_s_latest_snapshot_and_stores_none(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    with harness.admin_session(worker_database) as session:
        snapshots_before = session.scalars(select(func.count()).select_from(Snapshot)).one()

    change_set_id, publication_id = _publish(sessions, env, env.roadmap)

    with harness.admin_session(worker_database) as session:
        publication = session.get_one(Publication, publication_id)
        change_set = session.get_one(ChangeSet, change_set_id)
        roadmap = session.get_one(Roadmap, env.roadmap)
        snapshots_after = session.scalars(select(func.count()).select_from(Snapshot)).one()
        latest = latest_roadmap_snapshot_id(session, env.tenant_a, env.roadmap)
        summaries = list(
            session.scalars(
                select(ChangeSummary).where(ChangeSummary.change_set_id == change_set_id)
            )
        )
    # The open moved the revision on, and the actor is the change set's (S2, D3).
    assert (change_set.kind, change_set.actor_person_id, change_set.revision) == (
        "publish",
        env.person_a,
        3,
    )
    assert roadmap.revision == 3
    assert (publication.snapshot_id, publication.ended_at) == (latest, None)
    assert publication.published_by_change_set_id == change_set_id
    assert snapshots_after == snapshots_before
    assert [(s.entity_type, s.entity_id, s.action) for s in summaries] == [
        ("publication", publication_id, "added")
    ]
    added = summaries[0].new_value
    assert added is not None
    assert set(added) == PUBLICATION_SUMMARY_FIELDS
    assert added["snapshot_id"] == str(latest)


def test_unpublishing_ends_the_active_publication_and_stores_no_snapshot(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    published_by, publication_id = _publish(sessions, env, env.roadmap)

    with _session(sessions, env) as session:
        with _change_set(session, env, env.roadmap, "unpublish") as change_set_id:
            assert _end(session, publication_id, change_set_id) == 1
        session.commit()

    with harness.admin_session(worker_database) as session:
        publication = session.get_one(Publication, publication_id)
        snapshot = session.scalars(
            select(Snapshot).where(Snapshot.change_set_id == change_set_id)
        ).one_or_none()
        changed = {
            summary.field: (summary.action, summary.old_value)
            for summary in session.scalars(
                select(ChangeSummary).where(ChangeSummary.change_set_id == change_set_id)
            )
        }
    assert publication.ended_by_change_set_id == change_set_id
    assert publication.published_by_change_set_id == published_by
    assert publication.ended_at is not None
    assert snapshot is None
    assert changed == {
        "ended_at": ("changed", None),
        "ended_by_change_set_id": ("changed", None),
    }


def test_publishing_again_ends_the_active_publication_in_the_same_change_set(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    _first_by, first = _publish(sessions, env, env.roadmap)

    # A second active publication of one roadmap is refused...
    with (
        _session(sessions, env) as session,
        pytest.raises(IntegrityError) as twice,
        _change_set(session, env, env.roadmap, "publish") as change_set_id,
    ):
        _insert(session, env, env.roadmap, change_set_id)
    assert _constraint(twice) == "uq_publications_tenant_id_roadmap_id_active"

    # ...and ending the first, then adding the next, in one change set commits.
    with _session(sessions, env) as session:
        with _change_set(session, env, env.roadmap, "publish") as change_set_id:
            assert _end(session, first, change_set_id) == 1
            second = _insert(session, env, env.roadmap, change_set_id)
        session.commit()

    with harness.admin_session(worker_database) as session:
        rows = {
            row.id: (row.ended_by_change_set_id, row.published_by_change_set_id)
            for row in session.scalars(select(Publication))
        }
    assert rows[second] == (None, change_set_id)
    assert rows[first][0] == change_set_id


def test_a_superseding_publication_starts_no_earlier_than_the_one_it_ends(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    """DEF-053 S1: a publish started before another commits still starts after ending it."""
    with _session(sessions, env) as session:
        # Begin transaction A and fix its `now()` before transaction B publishes.
        tx_a_started_at = session.execute(select(func.now())).scalar_one()

        with harness.admin_session(worker_database) as other:
            with seeding.roadmap_change_set(
                other, env.tenant_a, env.roadmap, "concurrent-publish", kind="publish"
            ) as other_cs:
                _insert(other, env, env.roadmap, other_cs)
            seeding.save(other, env.tenant_a, env.roadmap, "concurrent-save")
            other.commit()

        with _change_set(session, env, env.roadmap, "publish") as change_set_id:
            publications = PublicationsRepository(session, env.tenant_a, env.roadmap)
            active = publications.active()
            assert active is not None
            publications.end(active.id, change_set_id=change_set_id)
            publications.publish(publications.latest_snapshot_id(), change_set_id=change_set_id)
        session.commit()

    with harness.admin_session(worker_database) as session:
        rows = list(
            session.scalars(
                select(Publication)
                .where(Publication.roadmap_id == env.roadmap)
                .order_by(Publication.published_at, Publication.id)
            )
        )
    ended, current = rows
    assert ended.ended_at is not None
    assert ended.ended_by_change_set_id == change_set_id
    assert current.ended_at is None
    assert current.published_by_change_set_id == change_set_id
    assert current.published_at >= ended.ended_at >= ended.published_at
    assert current.published_at > tx_a_started_at


def test_a_publication_pins_only_its_own_roadmap_s_snapshot(
    sessions: sessionmaker[Session], env: PublicationsFixture
) -> None:
    with _session(sessions, env) as session:
        other_snapshot = latest_roadmap_snapshot_id(session, env.tenant_a, env.other_roadmap)
    for snapshot_id in (other_snapshot, env.lists_snapshot):
        with (
            _session(sessions, env) as session,
            pytest.raises(IntegrityError) as foreign,
            _change_set(session, env, env.roadmap, "publish") as change_set_id,
        ):
            _insert(session, env, env.roadmap, change_set_id, snapshot_id)
        assert _constraint(foreign) == "fk_publications_tenant_id_snapshot_id_snapshots"


@pytest.mark.parametrize("kind", ["save", "retire"])
def test_only_publishing_adds_a_publication(
    sessions: sessionmaker[Session], env: PublicationsFixture, kind: PersonRoadmapChangeKind
) -> None:
    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as refused,
        _change_set(session, env, env.roadmap, kind) as change_set_id,
    ):
        _insert(session, env, env.roadmap, change_set_id)
    assert _refusal(refused) == "a publication is added only by publishing"


def test_a_publication_names_the_change_set_that_adds_it_on_its_own_roadmap(
    sessions: sessionmaker[Session], env: PublicationsFixture
) -> None:
    # Another change set's id: the roadmap's import.
    import_id = _import_id(sessions, env)
    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as not_its_own,
        _change_set(session, env, env.roadmap, "publish"),
    ):
        _insert(session, env, env.roadmap, import_id)
    assert _refusal(not_its_own) == "a publication is added only by publishing"

    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as elsewhere,
        _change_set(session, env, env.roadmap, "publish") as change_set_id,
    ):
        _insert(session, env, env.other_roadmap, change_set_id)
    assert _refusal(elsewhere) == "write outside open change set scope"


def test_a_publication_is_written_only_inside_a_change_set(
    sessions: sessionmaker[Session], env: PublicationsFixture
) -> None:
    _published_by, publication_id = _publish(sessions, env, env.roadmap)

    import_id = _import_id(sessions, env)
    with _session(sessions, env) as session, pytest.raises(ProgrammingError) as outside:
        _end(session, publication_id, import_id)
    assert _refusal(outside) == "publication write requires an open change set"

    # Nor after its sign-off, in the same transaction.
    with _session(sessions, env) as session:
        with _change_set(session, env, env.roadmap, "save"):
            pass
        with pytest.raises(ProgrammingError) as after:
            _end(session, publication_id, import_id)
    assert _refusal(after) == "write after change set sign-off is forbidden"


def test_a_publication_is_never_deleted(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    # The app holds no `DELETE` (`test_schema_and_privileges.py`); not even the superuser,
    # whose triggers still fire, deletes one.
    _publish(sessions, env, env.roadmap)
    with (
        harness.admin_session(worker_database) as session,
        pytest.raises(ProgrammingError) as deleted,
        seeding.roadmap_change_set(session, env.tenant_a, env.roadmap, "drop", kind="publish"),
    ):
        session.execute(text("DELETE FROM publications"))
    assert _refusal(deleted) == "publications are never deleted"


def test_only_publishing_unpublishing_or_retiring_ends_a_publication(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    _published_by, publication_id = _publish(sessions, env, env.roadmap)
    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as saved,
        _change_set(session, env, env.roadmap, "save") as change_set_id,
    ):
        _end(session, publication_id, change_set_id)
    assert _refusal(saved) == (
        "a publication is ended only by publishing, unpublishing or retiring"
    )

    # A creation, or the seeder's import, opens on a new roadmap, so ending names another.
    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as created,
        _change_set(session, env, uuid.uuid7(), "create") as change_set_id,
    ):
        _end(session, publication_id, change_set_id)
    assert _refusal(created) == "write outside open change set scope"
    with (
        harness.admin_session(worker_database) as session,
        pytest.raises(ProgrammingError) as imported,
        seeding.roadmap_change_set(session, env.tenant_a, uuid.uuid7(), "import") as cs,
    ):
        _end(session, publication_id, cs)
    assert _refusal(imported) == "write outside open change set scope"


def test_a_publication_changes_only_by_ending_once_naming_its_change_set(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    _published_by, publication_id = _publish(sessions, env, env.roadmap)

    # Ended naming another change set than the one open.
    import_id = _import_id(sessions, env)
    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as not_its_own,
        _change_set(session, env, env.roadmap, "unpublish"),
    ):
        _end(session, publication_id, import_id)
    assert _refusal(not_its_own) == (
        "a publication is ended only by publishing, unpublishing or retiring"
    )

    # The superuser, whom no grant or policy bounds, still changes no other column: here
    # the roadmap's first snapshot, which its key admits, or an earlier publishing time.
    with harness.admin_session(worker_database) as session:
        first_snapshot = session.scalars(
            select(Snapshot.id).where(Snapshot.change_set_id == import_id)
        ).one()
        for column, value in (
            ("snapshot_id", first_snapshot),
            ("published_at", seeding.SEED_TIME - timedelta(days=1)),
        ):
            with (
                pytest.raises(ProgrammingError) as moved,
                session.begin_nested(),
                seeding.roadmap_change_set(
                    session, env.tenant_a, env.roadmap, f"move:{column}", kind="publish"
                ),
            ):
                session.execute(
                    update(Publication)
                    .where(Publication.id == publication_id)
                    .values({column: value})
                )
            assert _refusal(moved) == "a publication changes only by ending"

    # Ended once, an ended publication is never ended again nor brought back: the app's
    # update policy no longer sees it.
    with _session(sessions, env) as session:
        with _change_set(session, env, env.roadmap, "unpublish") as change_set_id:
            assert _end(session, publication_id, change_set_id) == 1
        session.commit()
    with _session(sessions, env) as session:
        with _change_set(session, env, env.roadmap, "publish") as change_set_id:
            revived = (
                session.connection()
                .execute(
                    update(Publication)
                    .where(Publication.id == publication_id)
                    .values(ended_at=None, ended_by_change_set_id=None)
                )
                .rowcount
            )
            _insert(session, env, env.roadmap, change_set_id)
        session.commit()
    assert revived == 0


@pytest.mark.parametrize("kind", ["publish", "unpublish"])
def test_publishing_writes_no_roadmap_content_nor_items(
    sessions: sessionmaker[Session], env: PublicationsFixture, kind: PersonRoadmapChangeKind
) -> None:
    if kind == "unpublish":
        _publish(sessions, env, env.roadmap)
    for statement, message in (
        (
            update(Roadmap).where(Roadmap.id == env.roadmap).values(title_en="Changed"),
            "roadmap content is not written when publishing",
        ),
        (
            update(RoadmapItem).where(RoadmapItem.id == env.item).values(title_en="Changed"),
            "roadmap content is not written when publishing",
        ),
    ):
        with (
            _session(sessions, env) as session,
            pytest.raises(ProgrammingError) as refused,
            _change_set(session, env, env.roadmap, kind),
        ):
            session.execute(statement)
        assert _refusal(refused) == message


def test_an_empty_publish_or_unpublish_is_refused_at_sign_off(
    sessions: sessionmaker[Session], env: PublicationsFixture
) -> None:
    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as empty_publish,
        _change_set(session, env, env.roadmap, "publish"),
    ):
        pass
    assert _refusal(empty_publish) == "publish change set published nothing"

    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as nothing_to_unpublish,
        _change_set(session, env, env.roadmap, "unpublish"),
    ):
        pass
    assert _refusal(nothing_to_unpublish) == (
        "unpublish change set left the roadmap published or unchanged"
    )

    # A publish that ends the active publication and adds none leaves the roadmap
    # unpublished, which is an unpublish's to do.
    _published_by, publication_id = _publish(sessions, env, env.roadmap)
    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as ended_only,
        _change_set(session, env, env.roadmap, "publish") as change_set_id,
    ):
        _end(session, publication_id, change_set_id)
    assert _refusal(ended_only) == "publish change set published nothing"


def test_a_retired_roadmap_is_neither_published_nor_left_published(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    _published_by, publication_id = _publish(sessions, env, env.roadmap)

    # Retiring, or a save that sets `retired_at`, refuses to leave it published...
    kinds: tuple[PersonRoadmapChangeKind, ...] = ("retire", "save")
    for kind in kinds:
        with (
            _session(sessions, env) as session,
            pytest.raises(ProgrammingError) as still_published,
            _change_set(session, env, env.roadmap, kind),
        ):
            session.execute(
                update(Roadmap).where(Roadmap.id == env.roadmap).values(retired_at=func.now())
            )
        assert _refusal(still_published) == "a retired roadmap is still published"

    # ...and ending its publication in the same retirement commits.
    with _session(sessions, env) as session:
        with _change_set(session, env, env.roadmap, "retire") as retire:
            session.execute(
                update(Roadmap).where(Roadmap.id == env.roadmap).values(retired_at=func.now())
            )
            assert _end(session, publication_id, retire) == 1
        session.commit()

    with (
        _session(sessions, env) as session,
        pytest.raises(ProgrammingError) as retired,
        _change_set(session, env, env.roadmap, "publish") as change_set_id,
    ):
        _insert(session, env, env.roadmap, change_set_id)
    assert _refusal(retired) == "a retired roadmap is not published"

    with harness.admin_session(worker_database) as session:
        ended = session.get_one(Publication, publication_id)
    assert ended.ended_by_change_set_id == retire


def test_publish_and_unpublish_open_only_on_an_existing_roadmap(
    sessions: sessionmaker[Session], env: PublicationsFixture
) -> None:
    kinds: tuple[PersonRoadmapChangeKind, ...] = ("publish", "unpublish")
    for kind in kinds:
        with (
            _session(sessions, env) as session,
            pytest.raises(ProgrammingError) as missing,
        ):
            RoadmapChangeSetRepository(
                session, env.tenant_a, roadmap_id=uuid.uuid7(), kind=kind
            ).open(idempotency_key=f"missing:{kind}", request_hash=HASH)
        assert _refusal(missing) == "roadmap does not exist"


def test_row_level_security_keeps_each_tenant_s_publications_its_own(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    _published_by, publication_id = _publish(sessions, env, env.roadmap)
    with sessions(info=session_info(tenant_id=env.tenant_b, person_id=env.person_b)) as session:
        seen = set(session.scalars(select(Publication.roadmap_id)))
    assert seen == {env.roadmap_b}

    with sessions(info=session_info(person_id=env.person_a)) as session:
        assert list(session.scalars(select(Publication.id))) == []

    # Tenant B's change set cannot write tenant A's row.
    with sessions(info=session_info(tenant_id=env.tenant_b, person_id=env.person_b)) as session:
        opened = RoadmapChangeSetRepository(
            session, env.tenant_b, roadmap_id=env.roadmap_b, kind="publish"
        ).open(idempotency_key="cross", request_hash=HASH)
        with pytest.raises(ProgrammingError) as cross_tenant:
            _insert(session, env, env.roadmap, opened.change_set_id, env.lists_snapshot)
    orig = cross_tenant.value.orig
    assert isinstance(orig, psycopg.errors.InsufficientPrivilege)

    # ...nor end it, which would take tenant A's roadmap off the public site.
    with sessions(info=session_info(tenant_id=env.tenant_b, person_id=env.person_b)) as session:
        opened = RoadmapChangeSetRepository(
            session, env.tenant_b, roadmap_id=env.roadmap_b, kind="unpublish"
        ).open(idempotency_key="cross-end", request_hash=HASH)
        ended = _end(session, publication_id, opened.change_set_id)
    assert ended == 0
    with harness.admin_session(worker_database) as session:
        assert session.get_one(Publication, publication_id).ended_at is None


def test_latest_snapshot_id_walks_roadmap_revision_index_and_skips_non_snapshot_change_sets(
    sessions: sessionmaker[Session], worker_database: str, env: PublicationsFixture
) -> None:
    """STY-222 / STY-184 D2: `latest_snapshot_id` shares the indexed roadmap-snapshot query."""
    # Publish then unpublish: revisions 3 and 4 store no snapshots; latest snapshot stays rev 2's.
    _published_by, publication_id = _publish(sessions, env, env.roadmap)
    with _session(sessions, env) as session:
        with _change_set(session, env, env.roadmap, "unpublish") as unpublish_cs:
            assert _end(session, publication_id, unpublish_cs) == 1
        session.commit()

    with harness.admin_session(worker_database) as session:
        expected_snapshot = session.scalars(
            select(Snapshot.id)
            .join(ChangeSet, ChangeSet.id == Snapshot.change_set_id)
            .where(
                ChangeSet.scope == "roadmap",
                ChangeSet.scope_id == env.roadmap,
                ChangeSet.revision == 2,
            )
        ).one()

    with _session(sessions, env) as session:
        publications = PublicationsRepository(session, env.tenant_a, env.roadmap)
        assert publications.latest_snapshot_id() == expected_snapshot
        # Verify the shared query walks `uq_change_sets_roadmap_revision`.
        session.execute(text("SET LOCAL enable_seqscan = off"))
        compiled = latest_roadmap_snapshot_select(env.tenant_a, env.roadmap).compile()
        plan = "\n".join(session.scalars(text(f"EXPLAIN {compiled}"), compiled.params).all())
    assert "uq_change_sets_roadmap_revision" in plan
