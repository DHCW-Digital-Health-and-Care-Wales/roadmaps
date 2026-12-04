"""STY-127 S3: soft-ended roadmap assignments in `'access'` change sets, and scope locks.

Proves against real PostgreSQL 18, as `roadmaps_app` unless a case needs the superuser,
that an assignment is written only inside an open `'access'` change set, summarised from
its allow-list, inserted with its tenant, roadmap and person alone, ended but never
un-ended, deleted or truncated, one active row per roadmap and person, held to its
tenant; and that `lock_tenant_scope` holds a tenant's scope ahead of a roadmap's lock, so
one transaction creates a roadmap and assigns its creator.
"""

import hashlib
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

import psycopg
import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DataError, IntegrityError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import session_info
from roadmaps_api.models import ChangeSet, ChangeSummary, Roadmap, RoadmapAssignment, Snapshot
from roadmaps_api.repositories.change_set import (
    AccessChangeSetRepository,
    ListsChangeSetRepository,
    RoadmapChangeSetRepository,
)
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from tests import harness, seeding

HASH_ONE = hashlib.sha256(b"assignment-payload-1").digest()
HASH_TWO = hashlib.sha256(b"assignment-payload-2").digest()
ENDED_AT = datetime(2026, 12, 4, 9, 30, tzinfo=UTC)


@dataclass(frozen=True)
class AssignmentsFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    lead_a: uuid.UUID
    co_lead_a: uuid.UUID
    roadmap_a: uuid.UUID
    roadmap_b: uuid.UUID


@pytest.fixture
def assignments_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> AssignmentsFixture:
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        lead_a = seeding.person(session, "Lowri")[0].id
        co_lead_a = seeding.person(session, "Nia")[0].id
        roadmap_a = seeding.roadmap(session, tenant_a, "nhs-app").id
        roadmap_b = seeding.roadmap(session, tenant_b, "theatres").id
        session.commit()
    return AssignmentsFixture(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        lead_a=lead_a,
        co_lead_a=co_lead_a,
        roadmap_a=roadmap_a,
        roadmap_b=roadmap_b,
    )


def _person_session(
    sessions: sessionmaker[Session], tenant_id: uuid.UUID, person_id: uuid.UUID
) -> Session:
    return sessions(info=session_info(tenant_id=tenant_id, person_id=person_id))


def _message(exc_info: pytest.ExceptionInfo[ProgrammingError]) -> str | None:
    orig = exc_info.value.orig
    assert isinstance(orig, psycopg.Error)
    return orig.diag.message_primary


def _summaries(worker_database: str, change_set_id: uuid.UUID) -> list[tuple[object, ...]]:
    with harness.admin_session(worker_database) as session:
        return [
            (row.entity_type, row.entity_id, row.action, row.field, row.old_value, row.new_value)
            for row in session.scalars(
                select(ChangeSummary)
                .where(ChangeSummary.change_set_id == change_set_id)
                .order_by(ChangeSummary.field)
            )
        ]


def test_roadmap_assignments_table_holds_the_story_s_columns(
    worker_admin: psycopg.Connection,
) -> None:
    # Catalog probes: columns, and the one active row per roadmap and person.
    columns = set(
        worker_admin.execute(
            "SELECT column_name, data_type, is_nullable FROM information_schema.columns"
            " WHERE table_schema = 'public' AND table_name = 'roadmap_assignments'"
        ).fetchall()
    )
    assert columns == {
        ("id", "uuid", "NO"),
        ("tenant_id", "uuid", "NO"),
        ("roadmap_id", "uuid", "NO"),
        ("person_id", "uuid", "NO"),
        ("created_at", "timestamp with time zone", "NO"),
        ("updated_at", "timestamp with time zone", "NO"),
        ("ended_at", "timestamp with time zone", "YES"),
    }
    [(definition,)] = worker_admin.execute(
        "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'"
        " AND indexname = 'uq_roadmap_assignments_tenant_id_roadmap_id_person_id_active'"
    ).fetchall()
    assert definition.startswith("CREATE UNIQUE INDEX")
    assert definition.endswith("(tenant_id, roadmap_id, person_id) WHERE (ended_at IS NULL)"), (
        definition
    )


def test_an_assignment_is_added_and_ended_in_access_change_sets_with_summaries(
    sessions: sessionmaker[Session],
    assignments_env: AssignmentsFixture,
    worker_database: str,
) -> None:
    env = assignments_env
    with _person_session(sessions, env.tenant_a, env.lead_a) as session:
        access = AccessChangeSetRepository(session, env.tenant_a)
        added = access.open(idempotency_key="assign", request_hash=HASH_ONE)
        assignment = RoadmapAssignmentRepository(session, env.tenant_a).assign(
            roadmap_id=env.roadmap_a, person_id=env.co_lead_a
        )
        access.sign_off(added.change_set_id)
        assignment_id = assignment.id
        session.commit()
    assert _summaries(worker_database, added.change_set_id) == [
        (
            "roadmap_assignment",
            assignment_id,
            "added",
            None,
            None,
            {"roadmap_id": str(env.roadmap_a), "person_id": str(env.co_lead_a), "ended_at": None},
        )
    ]

    with _person_session(sessions, env.tenant_a, env.lead_a) as session:
        access = AccessChangeSetRepository(session, env.tenant_a)
        ended = access.open(idempotency_key="end", request_hash=HASH_ONE)
        row = session.get_one(RoadmapAssignment, assignment_id)
        row.ended_at = ENDED_AT
        row.updated_at = ENDED_AT
        session.flush()
        access.sign_off(ended.change_set_id)
        session.commit()
    [(entity, entity_id, action, field, old_value, new_value)] = _summaries(
        worker_database, ended.change_set_id
    )
    assert (entity, entity_id, action, field, old_value) == (
        "roadmap_assignment",
        assignment_id,
        "changed",
        "ended_at",
        None,
    )
    assert isinstance(new_value, str)
    assert datetime.fromisoformat(new_value) == ENDED_AT

    # An ended assignment is gone from default reads and never comes back: no update
    # reaches it, and assigning again inserts a new, active row.
    with _person_session(sessions, env.tenant_a, env.lead_a) as session:
        assert list(session.scalars(select(RoadmapAssignment))) == []
        access = AccessChangeSetRepository(session, env.tenant_a)
        again = access.open(idempotency_key="again", request_hash=HASH_ONE)
        un_end = text("UPDATE public.roadmap_assignments SET ended_at = NULL WHERE id = :id")
        assert session.connection().execute(un_end, {"id": assignment_id}).rowcount == 0
        reassigned = RoadmapAssignmentRepository(session, env.tenant_a).assign(
            roadmap_id=env.roadmap_a, person_id=env.co_lead_a
        )
        access.sign_off(again.change_set_id)
        reassigned_id = reassigned.id
        session.commit()
    assert reassigned_id != assignment_id
    with harness.admin_session(worker_database) as session:
        rows = session.execute(
            select(RoadmapAssignment.id, RoadmapAssignment.ended_at)
            .execution_options(include_ended=True)
            .order_by(RoadmapAssignment.created_at, RoadmapAssignment.id)
        ).all()
    assert rows == [(assignment_id, ENDED_AT), (reassigned_id, None)]


def test_the_app_writes_only_the_granted_columns_of_its_tenant_s_active_assignments(
    sessions: sessionmaker[Session], assignments_env: AssignmentsFixture
) -> None:
    env = assignments_env
    with _person_session(sessions, env.tenant_a, env.lead_a) as session:
        access = AccessChangeSetRepository(session, env.tenant_a)
        opened = access.open(idempotency_key="grants", request_hash=HASH_ONE)
        RoadmapAssignmentRepository(session, env.tenant_a).assign(
            roadmap_id=env.roadmap_a, person_id=env.lead_a
        )

        # One active assignment per roadmap and person.
        with pytest.raises(IntegrityError) as duplicate, session.begin_nested():
            RoadmapAssignmentRepository(session, env.tenant_a).assign(
                roadmap_id=env.roadmap_a, person_id=env.lead_a
            )
        assert isinstance(duplicate.value.orig, psycopg.errors.UniqueViolation)
        assert (
            duplicate.value.orig.diag.constraint_name
            == "uq_roadmap_assignments_tenant_id_roadmap_id_person_id_active"
        )

        # A roadmap of another tenant is refused by its key, a row of another tenant by
        # the policy.
        with pytest.raises(IntegrityError) as other_roadmap, session.begin_nested():
            RoadmapAssignmentRepository(session, env.tenant_a).assign(
                roadmap_id=env.roadmap_b, person_id=env.co_lead_a
            )
        assert isinstance(other_roadmap.value.orig, psycopg.errors.ForeignKeyViolation)
        with pytest.raises(ProgrammingError) as other_tenant, session.begin_nested():
            RoadmapAssignmentRepository(session, env.tenant_b).assign(
                roadmap_id=env.roadmap_b, person_id=env.co_lead_a
            )
        assert isinstance(other_tenant.value.orig, psycopg.errors.InsufficientPrivilege)

        # No key, timestamp of record or end date on insert, no rekey, and no delete.
        refused = (
            (
                "INSERT INTO public.roadmap_assignments"
                " (tenant_id, roadmap_id, person_id, ended_at) VALUES (:t, :r, :p, now())"
            ),
            (
                "INSERT INTO public.roadmap_assignments (id, tenant_id, roadmap_id, person_id)"
                " VALUES (uuidv7(), :t, :r, :p)"
            ),
            (
                "INSERT INTO public.roadmap_assignments"
                " (tenant_id, roadmap_id, person_id, created_at) VALUES (:t, :r, :p, now())"
            ),
            "UPDATE public.roadmap_assignments SET person_id = :p",
            "UPDATE public.roadmap_assignments SET roadmap_id = :r",
            "UPDATE public.roadmap_assignments SET tenant_id = :t",
            "UPDATE public.roadmap_assignments SET created_at = now()",
            "DELETE FROM public.roadmap_assignments",
            "TRUNCATE public.roadmap_assignments",
        )
        for statement in refused:
            with pytest.raises(ProgrammingError) as exc_info, session.begin_nested():
                session.execute(
                    text(statement),
                    {"t": env.tenant_a, "r": env.roadmap_a, "p": env.co_lead_a},
                )
            assert isinstance(exc_info.value.orig, psycopg.errors.InsufficientPrivilege), statement
        access.sign_off(opened.change_set_id)
        session.commit()

    # Without a tenant, nothing to read or end.
    with sessions(info=session_info(person_id=env.lead_a)) as session:
        assert list(session.scalars(select(RoadmapAssignment))) == []
        end_all = text("UPDATE public.roadmap_assignments SET ended_at = now()")
        assert session.connection().execute(end_all).rowcount == 0


def test_assignments_are_written_only_inside_an_open_access_change_set(
    sessions: sessionmaker[Session], assignments_env: AssignmentsFixture
) -> None:
    env = assignments_env
    with _person_session(sessions, env.tenant_a, env.lead_a) as session:
        with pytest.raises(ProgrammingError) as no_change_set:
            RoadmapAssignmentRepository(session, env.tenant_a).assign(
                roadmap_id=env.roadmap_a, person_id=env.lead_a
            )
        assert _message(no_change_set) == "access write requires an open change set"

    with _person_session(sessions, env.tenant_a, env.lead_a) as session:
        lists = ListsChangeSetRepository(session, env.tenant_a)
        lists.open(idempotency_key="lists", request_hash=HASH_ONE)
        with pytest.raises(ProgrammingError) as wrong_scope:
            RoadmapAssignmentRepository(session, env.tenant_a).assign(
                roadmap_id=env.roadmap_a, person_id=env.lead_a
            )
        assert _message(wrong_scope) == "write outside open change set scope"

    with _person_session(sessions, env.tenant_a, env.lead_a) as session:
        access = AccessChangeSetRepository(session, env.tenant_a)
        access.sign_off(access.open(idempotency_key="done", request_hash=HASH_ONE).change_set_id)
        with pytest.raises(ProgrammingError) as signed_off:
            RoadmapAssignmentRepository(session, env.tenant_a).assign(
                roadmap_id=env.roadmap_a, person_id=env.lead_a
            )
        assert _message(signed_off) == "write after change set sign-off is forbidden"


def test_one_transaction_locks_access_creates_a_roadmap_and_assigns_its_creator(
    sessions: sessionmaker[Session],
    assignments_env: AssignmentsFixture,
    worker_database: str,
) -> None:
    # STY-128's order: the tenant's access scope, then the roadmap, then the assignment.
    env = assignments_env
    new_id = uuid.uuid7()
    batch_ref = uuid.uuid7()
    with _person_session(sessions, env.tenant_a, env.lead_a) as session:
        access = AccessChangeSetRepository(session, env.tenant_a)
        access.lock()
        created = RoadmapChangeSetRepository(
            session, env.tenant_a, roadmap_id=new_id, kind="create"
        )
        opened = created.open(idempotency_key="key", request_hash=HASH_ONE, batch_ref=batch_ref)
        session.add(
            Roadmap(
                id=new_id,
                tenant_id=env.tenant_a,
                short_name="New",
                slug="new",
                title_en="New roadmap",
                revision=opened.revision,
            )
        )
        session.flush()
        created.sign_off(opened.change_set_id)
        assigned = access.open(
            idempotency_key="key:access", request_hash=HASH_ONE, batch_ref=batch_ref
        )
        RoadmapAssignmentRepository(session, env.tenant_a).assign(
            roadmap_id=new_id, person_id=env.lead_a
        )
        access.sign_off(assigned.change_set_id)
        session.commit()

    with harness.admin_session(worker_database) as session:
        change_sets = session.execute(
            select(ChangeSet.scope, ChangeSet.kind, ChangeSet.revision)
            .where(ChangeSet.batch_ref == batch_ref)
            .order_by(ChangeSet.scope)
        ).all()
        assert change_sets == [("access", "access_change", 1), ("roadmap", "create", 1)]
        assert session.scalars(
            select(Snapshot.scope_id).where(Snapshot.change_set_id == opened.change_set_id)
        ).all() == [new_id]
        assert session.scalars(select(RoadmapAssignment.person_id)).all() == [env.lead_a]


def test_lock_tenant_scope_holds_the_scope_until_the_transaction_ends(
    sessions: sessionmaker[Session],
    assignments_env: AssignmentsFixture,
    worker_database: str,
) -> None:
    env = assignments_env
    for repo in (AccessChangeSetRepository, ListsChangeSetRepository):
        with _person_session(sessions, env.tenant_a, env.lead_a) as session:
            repo(session, env.tenant_a).lock()
            # A writer of the same scope waits; one of another tenant does not.
            with harness.admin(worker_database) as other:
                other.execute(b"SET lock_timeout = '200ms'")
                with pytest.raises(psycopg.errors.LockNotAvailable), other.transaction():
                    other.execute(
                        b"SELECT 1 FROM public.tenant_scopes"
                        b" WHERE tenant_id = %s AND scope = %s FOR UPDATE",
                        (env.tenant_a, repo.scope),
                    )
                with other.transaction():
                    other.execute(
                        b"SELECT 1 FROM public.tenant_scopes"
                        b" WHERE tenant_id = %s AND scope = %s FOR UPDATE",
                        (env.tenant_b, repo.scope),
                    )
            session.rollback()


def test_lock_tenant_scope_refuses_bad_input_with_static_messages(
    sessions: sessionmaker[Session],
    assignments_env: AssignmentsFixture,
    worker_admin: psycopg.Connection,
) -> None:
    env = assignments_env
    lock = text("SELECT public.lock_tenant_scope(:scope)")
    cases = (
        (session_info(person_id=env.lead_a), "access", "tenant context is required"),
        (session_info(tenant_id=env.tenant_a), "access", "person context is required"),
        (session_info(tenant_id=env.tenant_a, person_id=env.lead_a), None, "invalid tenant scope"),
        (
            session_info(tenant_id=env.tenant_a, person_id=env.lead_a),
            "roadmap",
            "invalid tenant scope",
        ),
    )
    for info, scope, message in cases:
        with sessions(info=info) as session, pytest.raises(DataError) as exc_info:
            session.execute(lock, {"scope": scope})
        assert isinstance(exc_info.value.orig, psycopg.errors.InvalidParameterValue)
        assert exc_info.value.orig.diag.message_primary == message, scope

    # A tenant without its scope's row, as no seeded tenant is: raw SQL as the superuser
    # on a transaction the test rolls back, setting the context the routine reads.
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute(
            b"DELETE FROM public.tenant_scopes WHERE tenant_id = %s AND scope = 'lists'",
            (env.tenant_a,),
        )
        worker_admin.execute(
            b"SELECT set_config('app.tenant_id', %s, true), set_config('app.person_id', %s, true)",
            (str(env.tenant_a), str(env.lead_a)),
        )
        with pytest.raises(psycopg.errors.NoDataFound) as missing:
            worker_admin.execute(b"SELECT public.lock_tenant_scope('lists')")
    assert missing.value.diag.message_primary == "tenant scope lock row not found"
