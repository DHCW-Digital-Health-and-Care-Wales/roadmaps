"""STY-140 S3, STY-148: `RoadmapsRepository`'s reads of `published`, and its roadmap lock.

Over real PostgreSQL 18 as `roadmaps_app`: each read says a roadmap is published when it
has an active publication, in the one statement that reads the roadmaps, and no read or
insert names the frozen `roadmaps.published` column, whose grant the app has lost for
`UPDATE` and which reading on a loaded `Roadmap` refuses (D5).
"""

import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import pytest
from sqlalchemy import Engine, create_engine, select
from sqlalchemy.exc import InvalidRequestError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import create_sessions, session_info
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Publication
from roadmaps_api.repositories.change_set import RoadmapChangeSetRepository
from roadmaps_api.repositories.roadmaps import RoadmapsRepository
from tests import harness, seeding
from tests.support import poll_until, statements_run
from tools.seed.factories import end_publication

# The frozen column by its name: a select list, an insert's columns or a RETURNING clause.
# `publications` and its label are other words.
PUBLISHED_COLUMN = re.compile(r"\bpublished\b")
HASH = bytes(32)


@dataclass(frozen=True)
class ReadFixture:
    tenant: uuid.UUID
    person: uuid.UUID
    published: uuid.UUID
    unpublished: uuid.UUID
    republished: uuid.UUID
    retired: uuid.UUID
    other_tenant: uuid.UUID


@pytest.fixture
def read_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ReadFixture:
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "alpha").id
        person = seeding.person(session, "Lead")[0].id
        published = seeding.roadmap(session, tenant, "published", published=True).id
        unpublished = seeding.roadmap(session, tenant, "unpublished").id
        # Published, then published again: one ended publication and one active.
        republished = seeding.roadmap(session, tenant, "republished", published=True).id
        seeding.publish(session, tenant, republished, "publish-again")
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
        # Another tenant's published roadmap.
        other = seeding.tenant(session, "beta").id
        other_tenant = seeding.roadmap(session, other, "other", published=True).id
        session.commit()
    return ReadFixture(
        tenant=tenant,
        person=person,
        published=published,
        unpublished=unpublished,
        republished=republished,
        retired=retired_id,
        other_tenant=other_tenant,
    )


def _session(sessions: sessionmaker[Session], env: ReadFixture) -> Session:
    return sessions(info=session_info(tenant_id=env.tenant, person_id=env.person))


def _reads_of(statements: list[str], table: str) -> list[str]:
    return [each for each in statements if f"FROM {table}" in each]


def test_each_read_says_published_from_active_publications_in_one_statement(
    engine: Engine, sessions: sessionmaker[Session], read_env: ReadFixture
) -> None:
    with _session(sessions, read_env) as session, statements_run(engine) as statements:
        roadmaps = RoadmapsRepository(session, read_env.tenant)
        listed = {row.roadmap.id: row.published for row in roadmaps.list_active()}
        listed_reads = len(_reads_of(statements, "roadmaps"))
        got = {
            roadmap_id: roadmaps.get(roadmap_id).published
            for roadmap_id in (read_env.published, read_env.unpublished, read_env.retired)
        }
        found = roadmaps.get_or_none(read_env.republished)
        missing = roadmaps.get_or_none(uuid.uuid7())

    assert listed == {
        read_env.published: True,
        read_env.unpublished: False,
        read_env.republished: True,
    }
    assert got == {read_env.published: True, read_env.unpublished: False, read_env.retired: False}
    assert found is not None
    assert (found.roadmap.id, found.published) == (read_env.republished, True)
    assert missing is None
    # No query per roadmap: each read reads publications inside its one statement.
    assert listed_reads == 1
    assert all("FROM roadmaps" in each for each in _reads_of(statements, "publications"))
    assert len(_reads_of(statements, "publications")) == len(_reads_of(statements, "roadmaps"))
    assert [each for each in statements if PUBLISHED_COLUMN.search(each)] == []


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
        assert created.published is False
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
