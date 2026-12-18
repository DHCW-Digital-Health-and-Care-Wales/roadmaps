"""STY-143 S1, STY-220 S2/S3/S6, STY-183 S5/S6: `roadmap_scratches`, private per person.

Proves against real PostgreSQL 18, as `roadmaps_app` unless a case reads what it checks
as the superuser, that only the app and the scratch definer (STY-166) are granted the
table, which has no trigger, that the repository's conditional `create` and `update`
enforce `expected_version`, rotate a fresh `uuidv7()` `version`, clear `warned_at` and
open no change set, that `exists`, `roadmap_ids` and `delete` (unconditional or
version-guarded) respect the owner's row alone with explicit `(tenant_id, person_id)`
filters alongside owner-only RLS, that two `PUT`s racing through the service queue on
PostgreSQL's lock with the second answering `409`, and that owner-only forced row-level
security hides a scratch from
every other person, a Tenant Admin included, and from a transaction whose tenant or
person is unset or empty (ADR-015 _Editing_, _STY-143 to STY-150 amendments_, _STY-220
amendments_).
"""

import uuid
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import psycopg
import pytest
from sqlalchemy import (
    Connection,
    Engine,
    Text,
    cast,
    create_engine,
    delete,
    func,
    select,
    text,
    update,
)
from sqlalchemy.exc import IntegrityError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.database import PERSON_SETTING, TENANT_SETTING, create_sessions, session_info
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.models import (
    ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES,
    ChangeSet,
    ChangeSummary,
    RoadmapScratch,
)
from roadmaps_api.repositories.lists import TenantListsRepository
from roadmaps_api.repositories.roadmap_scratches import RoadmapScratchesRepository, ScratchVersion
from roadmaps_api.roles import APP_ROLE, OWNER_ROLE, SCRATCH_DEFINER_ROLE
from roadmaps_api.scratch_payload import RoadmapScratchPayload
from roadmaps_api.services.roadmap_scratches import RoadmapScratchesService
from tests import harness, seeding
from tests.support import after_first, resolved_as, statements_run, until_a_lock_waits

PAYLOAD: dict[str, Any] = {"roadmap": {"titleEn": {"base": "Old", "value": "New"}}}
WARNED_AT = datetime(2026, 12, 6, 9, 0, tzinfo=UTC)
# `{"a": "…"}` as `jsonb::text` writes it: the value's characters and nine more.
JSON_TEXT_OVERHEAD = len('{"a": ""}')


@dataclass(frozen=True)
class ScratchesFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    lead: uuid.UUID
    lead_role: uuid.UUID
    admin: uuid.UUID
    roadmap: uuid.UUID


@pytest.fixture
def scratches_env(
    database_url: str,  # noqa: ARG001 - requests teardown emptying
    worker_database: str,
) -> ScratchesFixture:
    """A lead and a Tenant Admin of tenant A, the lead a member of tenant B too."""
    with harness.admin_session(worker_database) as session:
        tenant_a = seeding.tenant(session, "alpha").id
        tenant_b = seeding.tenant(session, "beta").id
        lead = seeding.person(session, "Lowri")[0].id
        admin = seeding.person(session, "Rhys")[0].id
        roadmap = seeding.roadmap(session, tenant_a, "nhs-app").id
        with seeding.access_change_set(session, tenant_a, "members-a"):
            roles = seeding.shipped_roles(session, tenant_a)
            lead_role = roles[ShippedRoleKey.PRODUCT_LEAD].id
            seeding.membership(session, tenant_a, lead, lead_role)
            seeding.membership(session, tenant_a, admin, roles[ShippedRoleKey.ADMIN].id)
            seeding.roadmap_assignment(session, tenant_a, roadmap, lead)
        with seeding.access_change_set(session, tenant_b, "members-b"):
            roles_b = seeding.shipped_roles(session, tenant_b)
            seeding.membership(session, tenant_b, lead, roles_b[ShippedRoleKey.ADMIN].id)
        session.commit()
    return ScratchesFixture(
        tenant_a=tenant_a,
        tenant_b=tenant_b,
        lead=lead,
        lead_role=lead_role,
        admin=admin,
        roadmap=roadmap,
    )


def _session(
    sessions: sessionmaker[Session], tenant_id: uuid.UUID | None, person_id: uuid.UUID | None
) -> Session:
    return sessions(info=session_info(tenant_id=tenant_id, person_id=person_id))


def _create(
    session: Session,
    env: ScratchesFixture,
    *,
    base_revision: int = 1,
    payload: dict[str, Any] = PAYLOAD,
) -> ScratchVersion | None:
    """Attempts to create the lead's scratch in the session, whoever the session's person is."""
    repository = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
    return repository.create(
        env.roadmap, schema_version=1, base_revision=base_revision, payload=payload
    )


def _update(
    session: Session,
    env: ScratchesFixture,
    *,
    expected_version: uuid.UUID,
    base_revision: int = 1,
    payload: dict[str, Any] = PAYLOAD,
) -> ScratchVersion | None:
    """Attempts to update the lead's scratch at `expected_version` in the session."""
    repository = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
    return repository.update(
        env.roadmap,
        expected_version=expected_version,
        schema_version=1,
        base_revision=base_revision,
        payload=payload,
    )


def _lead_creates(
    sessions: sessionmaker[Session],
    env: ScratchesFixture,
    *,
    base_revision: int = 1,
    payload: dict[str, Any] = PAYLOAD,
) -> ScratchVersion:
    with _session(sessions, env.tenant_a, env.lead) as session:
        written = _create(session, env, base_revision=base_revision, payload=payload)
        assert written is not None
        session.commit()
    return written


def _stored(worker_database: str, env: ScratchesFixture) -> RoadmapScratch | None:
    with harness.admin_session(worker_database) as session:
        row = session.get(RoadmapScratch, (env.tenant_a, env.roadmap, env.lead))
        if row is not None:
            session.expunge(row)
        return row


def test_only_the_app_and_the_scratch_definer_are_policed_and_no_trigger_guards_the_table(
    worker_admin: psycopg.Connection,
) -> None:
    """No change-set guard or summary, and no grant or policy for any other role (D3).

    The scratch definer's policies match the session's tenant alone, never every row
    (STY-166 D2). `test_schema_and_privileges.py` holds what each role is granted.
    """
    # Catalog probes: who holds a privilege on the table or a column, PUBLIC included,
    # and the table's policies and triggers, a foreign key's aside.
    grantees = (
        "SELECT DISTINCT CASE g.grantee WHEN 0 THEN 'PUBLIC' ELSE g.grantee::regrole::text END"
    )
    table_grantees = worker_admin.execute(
        f"{grantees} FROM pg_class, aclexplode(relacl) AS g"
        " WHERE oid = 'public.roadmap_scratches'::regclass"
    ).fetchall()
    column_grantees = worker_admin.execute(
        f"{grantees} FROM pg_attribute, aclexplode(attacl) AS g"
        " WHERE attrelid = 'public.roadmap_scratches'::regclass"
    ).fetchall()
    assert set(table_grantees) == {(OWNER_ROLE,), (APP_ROLE,), (SCRATCH_DEFINER_ROLE,)}
    assert set(column_grantees) == {(APP_ROLE,), (SCRATCH_DEFINER_ROLE,)}
    policies = worker_admin.execute(
        "SELECT policyname, roles::text[], cmd, qual, with_check FROM pg_policies"
        " WHERE schemaname = 'public' AND tablename = 'roadmap_scratches' ORDER BY policyname"
    ).fetchall()
    tenant = (
        f"(tenant_id = (NULLIF(current_setting('{TENANT_SETTING}'::text, true), ''::text))::uuid)"
    )
    owner_only = (
        f"({tenant}"
        f" AND (person_id = (NULLIF(current_setting('{PERSON_SETTING}'::text, true),"
        " ''::text))::uuid))"
    )
    assert policies == [
        ("app_own_scratch", [APP_ROLE], "ALL", owner_only, owner_only),
        ("scratch_definer_delete", [SCRATCH_DEFINER_ROLE], "DELETE", tenant, None),
        ("scratch_definer_select", [SCRATCH_DEFINER_ROLE], "SELECT", tenant, None),
    ]
    triggers = worker_admin.execute(
        "SELECT tgname FROM pg_trigger"
        " WHERE tgrelid = 'public.roadmap_scratches'::regclass AND NOT tgisinternal"
    ).fetchall()
    assert triggers == []


def test_guarded_writes_rotate_the_version_clear_the_warning_and_open_no_change_set(
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    env = scratches_env
    change_sets = harness.count_rows(worker_database, ChangeSet)
    summaries = harness.count_rows(worker_database, ChangeSummary)

    # Updating when no scratch exists does not create one.
    with _session(sessions, env.tenant_a, env.lead) as session:
        assert _update(session, env, expected_version=uuid.uuid7()) is None
        assert not RoadmapScratchesRepository(session, env.tenant_a, env.lead).exists(env.roadmap)

    inserted = _lead_creates(sessions, env)
    first = _stored(worker_database, env)
    # Creating again when one exists does not overwrite it; updating with a stale version either.
    with _session(sessions, env.tenant_a, env.lead) as session:
        assert _create(session, env, base_revision=9, payload={"roadmap": {}}) is None
        assert (
            _update(
                session,
                env,
                expected_version=uuid.uuid7(),
                base_revision=9,
                payload={"roadmap": {}},
            )
            is None
        )
        assert RoadmapScratchesRepository(session, env.tenant_a, env.lead).exists(env.roadmap)
        session.commit()

    # The superuser stands in for the expiry job's warning, which no story writes yet.
    with harness.admin_session(worker_database) as session:
        session.execute(update(RoadmapScratch).values(warned_at=WARNED_AT))
        session.commit()
    with _session(sessions, env.tenant_a, env.lead) as session:
        updated = _update(
            session,
            env,
            expected_version=inserted.version,
            base_revision=2,
            payload={"roadmap": {}},
        )
        assert updated is not None
        session.commit()
    second = _stored(worker_database, env)

    assert first is not None
    assert second is not None
    assert (inserted.version, inserted.updated_at) == (first.version, first.updated_at)
    assert (updated.version, updated.updated_at) == (second.version, second.updated_at)
    assert (second.base_revision, second.payload, second.warned_at) == (2, {"roadmap": {}}, None)
    assert second.created_at == first.created_at
    assert second.updated_at > first.updated_at
    assert inserted.version != updated.version
    assert all(version.version == 7 for version in (inserted.version, updated.version))
    assert harness.count_rows(worker_database, ChangeSet) == change_sets
    assert harness.count_rows(worker_database, ChangeSummary) == summaries


def test_a_delete_removes_the_owners_scratch_at_its_version_or_unconditionally(
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    env = scratches_env
    inserted = _lead_creates(sessions, env)

    with _session(sessions, env.tenant_a, env.lead) as session:
        repo = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
        assert not repo.delete(env.roadmap, version=uuid.uuid7())
        assert repo.exists(env.roadmap)
        assert repo.delete(env.roadmap, version=inserted.version)
        assert not repo.exists(env.roadmap)
        assert not repo.delete(env.roadmap, version=None)
        session.commit()

    reinserted = _lead_creates(sessions, env)
    assert reinserted.version != inserted.version
    assert reinserted.version.version == 7
    with _session(sessions, env.tenant_a, env.lead) as session:
        repo = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
        assert repo.delete(env.roadmap, version=None)
        assert not repo.exists(env.roadmap)
        session.commit()
    assert _stored(worker_database, env) is None


@pytest.mark.parametrize(
    ("mode", "statement"),
    [
        ("create", "INSERT INTO roadmap_scratches"),
        ("update", "UPDATE roadmap_scratches"),
    ],
)
def test_concurrent_put_scratches_wait_on_the_lock_and_admit_one_winner(
    database_url: str,
    scratches_env: ScratchesFixture,
    worker_database: str,
    mode: str,
    statement: str,
) -> None:
    """Two tabs racing on `null` or `V1` against PostgreSQL 18: the second blocks, then gets 409."""
    env = scratches_env
    pool_engine = create_engine(database_url, pool_size=2, max_overflow=0)
    try:
        pool_sessions = create_sessions(pool_engine)
        lead = resolved_as(
            pool_sessions,
            tenant_id=env.tenant_a,
            person_id=env.lead,
            role_id=env.lead_role,
            role=ShippedRoleKey.PRODUCT_LEAD,
        )
        service = RoadmapScratchesService()
        expected: uuid.UUID | None = None
        if mode == "update":
            expected = service.put_scratch(
                lead,
                env.roadmap,
                expected_version=None,
                base_revision=1,
                scratch=RoadmapScratchPayload.model_validate(
                    {"roadmap": {"title": {"base": "Old", "value": "Seed"}}}
                ),
            ).version

        queued: list[Future[object]] = []

        def run_tab_b() -> object:
            return service.put_scratch(
                lead,
                env.roadmap,
                expected_version=expected,
                base_revision=2,
                scratch=RoadmapScratchPayload.model_validate(
                    {"roadmap": {"title": {"base": "Old", "value": "Tab B"}}}
                ),
            )

        def start_tab_b(_connection: Connection) -> None:
            queued.append(pool.submit(run_tab_b))
            until_a_lock_waits(
                worker_database,
                queued[0],
                failure=f"second PUT ({mode}) never waited on PostgreSQL's lock",
            )

        with (
            ThreadPoolExecutor(max_workers=1) as pool,
            after_first(pool_engine, statement, start_tab_b) as triggered,
        ):
            winner = service.put_scratch(
                lead,
                env.roadmap,
                expected_version=expected,
                base_revision=2,
                scratch=RoadmapScratchPayload.model_validate(
                    {"roadmap": {"title": {"base": "Old", "value": "Tab A"}}}
                ),
            )
            assert triggered
            with pytest.raises(ApiError) as refused:
                queued[0].result(timeout=20.0)

        assert refused.value.code is ErrorCode.SCRATCH_VERSION_CONFLICT
        kept = _stored(worker_database, env)
        assert kept is not None
        assert kept.version == winner.version
        assert kept.payload["roadmap"]["title"] == {"base": "Old", "value": "Tab A"}
    finally:
        pool_engine.dispose()


def test_a_payload_is_bounded_at_two_mebibytes_as_jsonb_text_spells_it(
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    """At the ceiling it is stored; one byte over, `23514` names the bound (D4)."""
    env = scratches_env
    at_ceiling = {"a": "x" * (ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES - JSON_TEXT_OVERHEAD)}
    over = {"a": "x" * (ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES - JSON_TEXT_OVERHEAD + 1)}

    written = _lead_creates(sessions, env, payload=at_ceiling)
    with (
        _session(sessions, env.tenant_a, env.lead) as session,
        pytest.raises(IntegrityError) as refused,
    ):
        _update(session, env, expected_version=written.version, payload=over)

    with harness.admin_session(worker_database) as session:
        stored_bytes = session.scalar(select(func.octet_length(cast(RoadmapScratch.payload, Text))))
    assert stored_bytes == ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES
    orig = refused.value.orig
    assert isinstance(orig, psycopg.errors.CheckViolation)
    assert orig.diag.constraint_name == "ck_roadmap_scratches_payload_max_bytes"


def test_no_other_person_not_even_a_tenant_admin_reads_changes_or_deletes_a_scratch(
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    env = scratches_env
    written = _lead_creates(sessions, env)

    with _session(sessions, env.tenant_a, env.admin) as session:
        repo = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
        read = session.scalars(select(RoadmapScratch)).all()
        changed = session.connection().execute(update(RoadmapScratch).values(payload={})).rowcount
        removed = session.connection().execute(delete(RoadmapScratch)).rowcount
        repo_updated = repo.update(
            env.roadmap,
            expected_version=written.version,
            schema_version=1,
            base_revision=1,
            payload={},
        )
        repo_exists = repo.exists(env.roadmap)
        repo_ids = repo.roadmap_ids()
        repo_deleted = repo.delete(env.roadmap, version=None)
        repo_deleted_version = repo.delete(env.roadmap, version=written.version)
        session.commit()
    # The admin creating a scratch through the lead's key is refused by `WITH CHECK`.
    with (
        _session(sessions, env.tenant_a, env.admin) as session,
        pytest.raises(ProgrammingError) as overwritten,
    ):
        _create(session, env, payload={})
    # The lead, as a member of another tenant, does not reach tenant A's scratch.
    with _session(sessions, env.tenant_b, env.lead) as session:
        elsewhere = session.scalars(select(RoadmapScratch)).all()
        elsewhere_repo = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
        elsewhere_exists = elsewhere_repo.exists(env.roadmap)
        elsewhere_ids = elsewhere_repo.roadmap_ids()

    assert (read, changed, removed, elsewhere) == ([], 0, 0, [])
    assert (
        repo_updated,
        repo_exists,
        repo_ids,
        repo_deleted,
        repo_deleted_version,
        elsewhere_exists,
        elsewhere_ids,
    ) == (
        None,
        False,
        frozenset(),
        False,
        False,
        False,
        frozenset(),
    )
    assert harness.sqlstate(overwritten.value) == "42501"
    stored = _stored(worker_database, env)
    assert stored is not None
    assert (stored.version, stored.payload) == (written.version, PAYLOAD)


@dataclass(frozen=True)
class Settings:
    """Whether a case's session gives its tenant and person, and which it then empties."""

    gives_tenant: bool = True
    gives_person: bool = True
    emptied: str | None = None


UNSET_OR_EMPTY: dict[str, Settings] = {
    "tenant unset": Settings(gives_tenant=False),
    "person unset": Settings(gives_person=False),
    "both unset": Settings(gives_tenant=False, gives_person=False),
    "tenant empty": Settings(emptied=TENANT_SETTING),
    "person empty": Settings(emptied=PERSON_SETTING),
}


@pytest.mark.parametrize("settings", UNSET_OR_EMPTY.values(), ids=UNSET_OR_EMPTY)
def test_an_unset_or_empty_tenant_or_person_reads_and_writes_no_scratch(
    settings: Settings,
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    """Fails closed on `USING` and `WITH CHECK`, after a committed owner's transaction.

    The pool holds one connection, so each transaction here meets the one the lead's
    create used (`tests/integration/AGENTS.md`).
    """
    env = scratches_env
    tenant_id = env.tenant_a if settings.gives_tenant else None
    person_id = env.lead if settings.gives_person else None
    written = _lead_creates(sessions, env)

    def _begin(session: Session) -> None:
        if settings.emptied is not None:
            session.execute(
                text("SELECT set_config(:setting, '', true)"), {"setting": settings.emptied}
            )

    with _session(sessions, tenant_id, person_id) as session:
        _begin(session)
        repo = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
        read = session.scalars(select(RoadmapScratch)).all()
        changed = session.connection().execute(update(RoadmapScratch).values(payload={})).rowcount
        removed = session.connection().execute(delete(RoadmapScratch)).rowcount
        repo_updated = repo.update(
            env.roadmap,
            expected_version=written.version,
            schema_version=1,
            base_revision=1,
            payload={},
        )
        repo_exists = repo.exists(env.roadmap)
        repo_ids = repo.roadmap_ids()
        repo_deleted = repo.delete(env.roadmap, version=None)
        session.commit()
    with _session(sessions, tenant_id, person_id) as session:
        _begin(session)
        with pytest.raises(ProgrammingError) as inserted:
            _create(session, env, payload={})

    assert (read, changed, removed) == ([], 0, 0)
    assert (repo_updated, repo_exists, repo_ids, repo_deleted) == (
        None,
        False,
        frozenset(),
        False,
    )
    assert harness.sqlstate(inserted.value) == "42501"
    stored = _stored(worker_database, env)
    assert stored is not None
    assert (stored.version, stored.payload) == (written.version, PAYLOAD)


def test_tenant_lists_tags_reads_active_and_retired_tags_with_explicit_tenant_filter(
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    """STY-183 D8: referenced-tag lookup includes retired tags and filters explicitly on tenant."""
    env = scratches_env
    with harness.admin_session(worker_database) as session:
        with seeding.lists_change_set(session, env.tenant_a, "tags-a"):
            banana = seeding.tag(session, env.tenant_a, "banana", name_cy="banana").id
            apple = seeding.tag(session, env.tenant_a, "Apple").id
            cherry = seeding.tag(session, env.tenant_a, "cherry", retired_at=seeding.SEED_TIME).id
            seeding.tag(session, env.tenant_a, "unreferenced")
        with seeding.lists_change_set(session, env.tenant_b, "tags-b"):
            beta_tag = seeding.tag(session, env.tenant_b, "Beta secret").id
        session.commit()

    with _session(sessions, env.tenant_a, env.lead) as session:
        repo = TenantListsRepository(session, env.tenant_a)
        assert list(repo.tags(())) == []
        found = repo.tags((cherry, banana, apple, beta_tag, uuid.uuid7()))
        assert [(tag.id, tag.name_en, tag.name_cy) for tag in found] == [
            (apple, "Apple", None),
            (banana, "banana", "banana"),
            (cherry, "cherry", None),
        ]

    # Defense-in-depth proof (as `roadmaps_app`, never superuser): under Tenant B's RLS,
    # Tenant B's tag is visible to PostgreSQL RLS, so only the explicit `tenant_id` filter
    # keeps `TenantListsRepository(session, tenant_a).tags([beta_tag])` empty.
    with _session(sessions, env.tenant_b, env.lead) as session:
        assert list(TenantListsRepository(session, env.tenant_a).tags((beta_tag,))) == []
        assert [
            tag.id for tag in TenantListsRepository(session, env.tenant_b).tags((beta_tag,))
        ] == [beta_tag]


def test_roadmap_ids_and_exists_enforce_explicit_tenant_and_person_filters_without_payload(
    engine: Engine,
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    """STY-183 D7/S6: `roadmap_ids()` and `exists()` filter explicitly on tenant and person."""
    env = scratches_env
    with harness.admin_session(worker_database) as session:
        second_roadmap = seeding.roadmap(session, env.tenant_a, "second-roadmap").id
        seeding.roadmap(session, env.tenant_a, "unscratched-roadmap")
        beta_roadmap = seeding.roadmap(session, env.tenant_b, "beta-roadmap").id
        session.commit()

    with _session(sessions, env.tenant_a, env.lead) as session:
        assert RoadmapScratchesRepository(session, env.tenant_a, env.lead).roadmap_ids() == (
            frozenset()
        )

    _lead_creates(sessions, env)
    with _session(sessions, env.tenant_a, env.lead) as session:
        assert (
            RoadmapScratchesRepository(session, env.tenant_a, env.lead).create(
                second_roadmap, schema_version=1, base_revision=1, payload=PAYLOAD
            )
            is not None
        )
        session.commit()
    with _session(sessions, env.tenant_a, env.admin) as session:
        assert (
            RoadmapScratchesRepository(session, env.tenant_a, env.admin).create(
                second_roadmap, schema_version=1, base_revision=1, payload=PAYLOAD
            )
            is not None
        )
        session.commit()
    with _session(sessions, env.tenant_b, env.lead) as session:
        assert (
            RoadmapScratchesRepository(session, env.tenant_b, env.lead).create(
                beta_roadmap, schema_version=1, base_revision=1, payload=PAYLOAD
            )
            is not None
        )
        session.commit()

    # Defense-in-depth proof (as `roadmaps_app`, never superuser): under `(tenant_a, lead)` RLS,
    # PostgreSQL RLS admits `lead`'s tenant A rows, so only the explicit `tenant_id` and
    # `person_id` filters keep wrong-tenant and wrong-person repository queries empty.
    with _session(sessions, env.tenant_a, env.lead) as session, statements_run(engine) as stmts:
        own = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
        wrong_tenant = RoadmapScratchesRepository(session, env.tenant_b, env.lead)
        wrong_person = RoadmapScratchesRepository(session, env.tenant_a, env.admin)
        assert own.roadmap_ids() == frozenset({env.roadmap, second_roadmap})
        assert wrong_tenant.roadmap_ids() == frozenset()
        assert wrong_person.roadmap_ids() == frozenset()
        assert own.exists(env.roadmap) is True
        assert wrong_tenant.exists(env.roadmap) is False
        assert wrong_person.exists(env.roadmap) is False

    scratch_queries = [stmt for stmt in stmts if "roadmap_scratches" in stmt]
    assert scratch_queries
    assert all("payload" not in stmt for stmt in scratch_queries)

    with _session(sessions, env.tenant_a, env.admin) as session:
        assert RoadmapScratchesRepository(session, env.tenant_a, env.admin).roadmap_ids() == (
            frozenset({second_roadmap})
        )
    with _session(sessions, env.tenant_b, env.lead) as session:
        assert RoadmapScratchesRepository(session, env.tenant_b, env.lead).roadmap_ids() == (
            frozenset({beta_roadmap})
        )
