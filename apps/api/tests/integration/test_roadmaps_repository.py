"""STY-140 S3, STY-148, STY-222: `RoadmapsRepository`'s snapshot/publication reads and lock.

Over real PostgreSQL 18 as `roadmaps_app`: each read loads the roadmap's latest saved
snapshot (`latest_snapshot`) and active publication (`publication`, with the pinned
snapshot's revision) in the one statement that reads the roadmaps, using explicit
tenant-scoped join predicates alongside forced RLS and walking
`uq_change_sets_roadmap_revision`, and no read or insert names the frozen
`roadmaps.published` column, whose grant the app has lost for `UPDATE` and which reading
on a loaded `Roadmap` refuses (STY-140 D5, STY-184 D2-D3).
"""

import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta

import pytest
from sqlalchemy import Engine, create_engine, select, text
from sqlalchemy.exc import InvalidRequestError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import create_sessions, session_info
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import ChangeSet, Publication, Snapshot
from roadmaps_api.repositories.change_set import RoadmapChangeSetRepository
from roadmaps_api.repositories.roadmaps import (
    LatestSnapshot,
    RoadmapPublication,
    RoadmapsRepository,
)
from tests import harness, seeding
from tests.support import poll_until, statements_run
from tools.seed.factories import PublicationInput, create_publication, end_publication

# The frozen column by its name: a select list, an insert's columns or a RETURNING clause.
# `publications`, `published_at`, `published_snapshot` and `published_revision` are other words.
PUBLISHED_COLUMN = re.compile(r"\bpublished\b")
HASH = bytes(32)


@dataclass(frozen=True)
class ExpectedStatus:
    revision: int
    latest_snapshot: LatestSnapshot
    publication: RoadmapPublication | None


@dataclass(frozen=True)
class ReadFixture:
    tenant: uuid.UUID
    person: uuid.UUID
    published: uuid.UUID
    unpublished: uuid.UUID
    draft_ahead: uuid.UUID
    pinned_earlier: uuid.UUID
    republished: uuid.UUID
    retired: uuid.UUID
    other_tenant: uuid.UUID
    expected: dict[uuid.UUID, ExpectedStatus]


def _snapshot_at(session: Session, roadmap_id: uuid.UUID, revision: int) -> uuid.UUID:
    return session.scalars(
        select(Snapshot.id)
        .join(ChangeSet, ChangeSet.id == Snapshot.change_set_id)
        .where(
            ChangeSet.scope == "roadmap",
            ChangeSet.scope_id == roadmap_id,
            ChangeSet.revision == revision,
        )
    ).one()


def _active_published_at(session: Session, roadmap_id: uuid.UUID) -> datetime:
    return session.scalars(
        select(Publication.published_at).where(
            Publication.roadmap_id == roadmap_id, Publication.ended_at.is_(None)
        )
    ).one()


@pytest.fixture
def read_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ReadFixture:
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "alpha").id
        person = seeding.person(session, "Lead")[0].id

        # 1. Unpublished: rev 1 snapshot, no publication.
        unpublished = seeding.roadmap(session, tenant, "unpublished").id
        unpublished_s1 = _snapshot_at(session, unpublished, 1)

        # 2. Published pinning latest snapshot: rev 1 snapshot, rev 2 publish (no snapshot).
        published = seeding.roadmap(session, tenant, "published", published=True).id
        published_s1 = _snapshot_at(session, published, 1)
        published_at = _active_published_at(session, published)

        # 3. Published, then draft saved after publishing: pub pins S1 (rev 1), latest S2 (rev 3).
        draft_ahead = seeding.roadmap(session, tenant, "draft-ahead", published=True).id
        draft_ahead_s1 = _snapshot_at(session, draft_ahead, 1)
        draft_ahead_at = _active_published_at(session, draft_ahead)
        seeding.save(session, tenant, draft_ahead, "save-after-publish")
        draft_ahead_s2 = _snapshot_at(session, draft_ahead, 3)

        # 4. Published pinning an earlier snapshot: S1 (rev 1), save S2 (rev 2), publish pins S1.
        pinned_earlier = seeding.roadmap(session, tenant, "pinned-earlier").id
        pinned_earlier_s1 = _snapshot_at(session, pinned_earlier, 1)
        seeding.save(session, tenant, pinned_earlier, "save-before-pin")
        pinned_earlier_s2 = _snapshot_at(session, pinned_earlier, 2)
        pinned_earlier_at = seeding.SEED_TIME + timedelta(hours=1)
        with seeding.roadmap_change_set(
            session, tenant, pinned_earlier, "pin-earlier", kind="publish"
        ) as pin_cs:
            create_publication(
                session,
                PublicationInput(
                    tenant_id=tenant,
                    roadmap_id=pinned_earlier,
                    snapshot_id=pinned_earlier_s1,
                    published_by_change_set_id=pin_cs,
                    published_at=pinned_earlier_at,
                ),
            )

        # 5. Republished after a save: one ended publication and one active, must return one row.
        republished = seeding.roadmap(session, tenant, "republished", published=True).id
        seeding.save(session, tenant, republished, "republished-save")
        republished_s2 = _snapshot_at(session, republished, 3)
        republished_pub = seeding.publish(session, tenant, republished, "publish-again")
        republished_at = republished_pub.published_at

        # 6. Retired after being published: publication ended, latest snapshot is the retire one.
        retired = seeding.roadmap(session, tenant, "retired", published=True)
        retired_id = retired.id
        with seeding.roadmap_change_set(
            session, tenant, retired.id, "retire", kind="retire"
        ) as retire:
            retired.retired_at = seeding.SEED_TIME
            active = session.scalars(
                select(Publication).where(
                    Publication.roadmap_id == retired.id, Publication.ended_at.is_(None)
                )
            ).one()
            end_publication(
                session, active, ended_by_change_set_id=retire, ended_at=seeding.SEED_TIME
            )
        retired_s_retire = _snapshot_at(session, retired_id, 3)

        # Another tenant's published roadmap, which must never leak.
        other = seeding.tenant(session, "beta").id
        other_tenant = seeding.roadmap(session, other, "other", published=True).id
        session.commit()

    expected = {
        unpublished: ExpectedStatus(
            revision=1,
            latest_snapshot=LatestSnapshot(id=unpublished_s1, revision=1),
            publication=None,
        ),
        published: ExpectedStatus(
            revision=2,
            latest_snapshot=LatestSnapshot(id=published_s1, revision=1),
            publication=RoadmapPublication(
                snapshot_id=published_s1, revision=1, published_at=published_at
            ),
        ),
        draft_ahead: ExpectedStatus(
            revision=3,
            latest_snapshot=LatestSnapshot(id=draft_ahead_s2, revision=3),
            publication=RoadmapPublication(
                snapshot_id=draft_ahead_s1, revision=1, published_at=draft_ahead_at
            ),
        ),
        pinned_earlier: ExpectedStatus(
            revision=3,
            latest_snapshot=LatestSnapshot(id=pinned_earlier_s2, revision=2),
            publication=RoadmapPublication(
                snapshot_id=pinned_earlier_s1, revision=1, published_at=pinned_earlier_at
            ),
        ),
        republished: ExpectedStatus(
            revision=4,
            latest_snapshot=LatestSnapshot(id=republished_s2, revision=3),
            publication=RoadmapPublication(
                snapshot_id=republished_s2, revision=3, published_at=republished_at
            ),
        ),
        retired_id: ExpectedStatus(
            revision=3,
            latest_snapshot=LatestSnapshot(id=retired_s_retire, revision=3),
            publication=None,
        ),
    }
    return ReadFixture(
        tenant=tenant,
        person=person,
        published=published,
        unpublished=unpublished,
        draft_ahead=draft_ahead,
        pinned_earlier=pinned_earlier,
        republished=republished,
        retired=retired_id,
        other_tenant=other_tenant,
        expected=expected,
    )


def _session(sessions: sessionmaker[Session], env: ReadFixture) -> Session:
    return sessions(info=session_info(tenant_id=env.tenant, person_id=env.person))


def _status_of(read: object) -> ExpectedStatus:
    from roadmaps_api.repositories.roadmaps import ReadRoadmap  # noqa: PLC0415 - test helper

    assert isinstance(read, ReadRoadmap)
    return ExpectedStatus(
        revision=read.roadmap.revision,
        latest_snapshot=read.latest_snapshot,
        publication=read.publication,
    )


def test_each_read_loads_latest_snapshot_and_active_publication_in_one_statement(
    engine: Engine, sessions: sessionmaker[Session], read_env: ReadFixture
) -> None:
    with _session(sessions, read_env) as session, statements_run(engine) as statements:
        roadmaps = RoadmapsRepository(session, read_env.tenant)
        listed_rows = roadmaps.list_active()
        listed_statements = list(statements)
        got = {
            roadmap_id: _status_of(roadmaps.get(roadmap_id))
            for roadmap_id in (
                read_env.published,
                read_env.unpublished,
                read_env.draft_ahead,
                read_env.pinned_earlier,
                read_env.retired,
            )
        }
        found = roadmaps.get_or_none(read_env.republished)
        other_tenant = roadmaps.get_or_none(read_env.other_tenant)
        missing = roadmaps.get_or_none(uuid.uuid7())

    active_ids = (
        read_env.unpublished,
        read_env.published,
        read_env.draft_ahead,
        read_env.pinned_earlier,
        read_env.republished,
    )
    assert len(listed_rows) == len(active_ids)
    assert {row.roadmap.id: _status_of(row) for row in listed_rows} == {
        roadmap_id: read_env.expected[roadmap_id] for roadmap_id in active_ids
    }
    assert got == {roadmap_id: read_env.expected[roadmap_id] for roadmap_id in got}
    assert found is not None
    assert (found.roadmap.id, _status_of(found)) == (
        read_env.republished,
        read_env.expected[read_env.republished],
    )
    assert other_tenant is None
    assert missing is None

    # No query per roadmap: `list_active` runs one SELECT joining publications, snapshots and
    # change_sets, and never touches the frozen `roadmaps.published` column.
    roadmap_reads = [stmt for stmt in listed_statements if "FROM roadmaps" in stmt]
    assert len(roadmap_reads) == 1
    [list_sql] = roadmap_reads
    assert "JOIN LATERAL" in list_sql
    assert "publications" in list_sql
    assert "snapshots" in list_sql
    assert "change_sets" in list_sql
    # Explicit tenant-scoped join predicates and partial-index filter alongside forced RLS.
    assert "change_sets.scope =" in list_sql
    assert "change_sets.scope_id = roadmaps.id" in list_sql
    assert "change_sets.tenant_id = roadmaps.tenant_id" in list_sql
    assert "publications.tenant_id = roadmaps.tenant_id" in list_sql
    assert [each for each in statements if PUBLISHED_COLUMN.search(each)] == []


def test_latest_snapshot_join_can_walk_the_roadmap_revision_index_and_fails_closed_without_tenant(
    sessions: sessionmaker[Session], read_env: ReadFixture
) -> None:
    """STY-184 D2: correlated latest-snapshot subquery uses `uq_change_sets_roadmap_revision`."""
    from roadmaps_api.repositories.roadmaps import _select_roadmaps  # noqa: PLC0415 - plan check

    with _session(sessions, read_env) as session:
        session.execute(text("SET LOCAL enable_seqscan = off"))
        compiled = _select_roadmaps().compile()
        plan = "\n".join(session.scalars(text(f"EXPLAIN {compiled}"), compiled.params).all())
    assert "uq_change_sets_roadmap_revision" in plan

    # Forced RLS fails closed when `app.tenant_id` is unset.
    with sessions(info=session_info(person_id=read_env.person)) as session:
        roadmaps = RoadmapsRepository(session, read_env.tenant)
        assert list(roadmaps.list_active()) == []
        assert roadmaps.get_or_none(read_env.published) is None


@pytest.mark.parametrize(
    ("roadmap", "active"),
    [
        ("published", True),
        ("unpublished", True),
        ("retired", False),
        ("other_tenant", False),
        ("missing", False),
    ],
)
def test_a_roadmap_is_active_only_when_it_is_the_tenant_s_and_not_retired(
    sessions: sessionmaker[Session], read_env: ReadFixture, roadmap: str, *, active: bool
) -> None:
    """STY-141: the check before and under the lock reads no `Roadmap`, only `EXISTS`."""
    roadmap_id = uuid.uuid7() if roadmap == "missing" else getattr(read_env, roadmap)
    with _session(sessions, read_env) as session:
        assert RoadmapsRepository(session, read_env.tenant).is_active(roadmap_id) is active


def test_creating_names_no_published_column_and_a_loaded_roadmap_refuses_reading_it(
    engine: Engine, sessions: sessionmaker[Session], read_env: ReadFixture
) -> None:
    roadmap_id = uuid.uuid7()
    with _session(sessions, read_env) as session:
        change_sets = RoadmapChangeSetRepository(
            session, read_env.tenant, roadmap_id=roadmap_id, kind="create"
        )
        opened = change_sets.open(idempotency_key="create", request_hash=HASH)
        roadmaps = RoadmapsRepository(session, read_env.tenant)
        with statements_run(engine) as statements:
            roadmaps.create(
                roadmap_id=roadmap_id,
                short_name="New",
                slug="new",
                title=LocalisedText(en="New roadmap", cy=None),
                family_id=None,
                category_id=None,
                product_lead=None,
            )
        change_sets.sign_off(opened.change_set_id)
        created = roadmaps.get(roadmap_id)
        session.commit()

        assert [each for each in statements if "INSERT INTO roadmaps" in each] != []
        assert [each for each in statements if PUBLISHED_COLUMN.search(each)] == []
        assert created.publication is None
        assert created.latest_snapshot.revision == 1
        with pytest.raises(InvalidRequestError):
            _ = created.roadmap.published


def test_locking_a_roadmap_queues_on_it_as_opening_its_change_set_does(
    database_url: str, read_env: ReadFixture, worker_database: str
) -> None:
    """STY-148 D4: its queue, then its row, so a writer locking first meets no open in a cycle.

    An open waits on the roadmap's queue the lock holds, not on its row: the lock took the
    queue an open takes first (ADR-015 _History_).
    """
    engine = create_engine(database_url, pool_size=2, max_overflow=0)
    sessions = create_sessions(engine)

    def open_save() -> None:
        with _session(sessions, read_env) as session:
            RoadmapChangeSetRepository(
                session, read_env.tenant, roadmap_id=read_env.unpublished, kind="save"
            ).open(idempotency_key="queued", request_hash=HASH)

    def an_open_waits_on_the_queue() -> bool:
        with harness.admin(worker_database) as admin:
            row = admin.execute(
                "SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted"
                " AND database = (SELECT oid FROM pg_database WHERE datname = current_database())"
            ).fetchone()
        return row is not None and row[0] == 1

    try:
        with ThreadPoolExecutor(max_workers=1) as pool:
            with _session(sessions, read_env) as holder:
                RoadmapsRepository(holder, read_env.tenant).lock(read_env.unpublished)
                opening = pool.submit(open_save)
                poll_until(
                    an_open_waits_on_the_queue,
                    timeout=20.0,
                    failure="the open did not wait on the roadmap's queue",
                )
                holder.rollback()
            opening.result(timeout=20.0)
    finally:
        engine.dispose()
