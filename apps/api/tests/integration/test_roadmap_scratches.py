"""STY-143 S1: `roadmap_scratches`, a private scratch per person per roadmap.

Proves against real PostgreSQL 18, as `roadmaps_app` unless a case reads what it checks
as the superuser, that the table holds the story's columns and keys, has no
trigger and one policy, that the repository's upsert rotates a fresh `uuidv7()`
`version`, clears `warned_at` and opens no change set, and that owner-only forced
row-level security hides a scratch from every other person, a Tenant Admin included,
and from a transaction whose tenant or person is unset or empty (ADR-015 _Editing_,
_STY-143 to STY-150 amendments_).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import psycopg
import pytest
from sqlalchemy import Text, cast, delete, func, select, text, update
from sqlalchemy.exc import IntegrityError, ProgrammingError
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.database import PERSON_SETTING, TENANT_SETTING, session_info
from roadmaps_api.models import (
    ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES,
    ChangeSet,
    ChangeSummary,
    RoadmapScratch,
)
from roadmaps_api.repositories.roadmap_scratches import RoadmapScratchesRepository, ScratchVersion
from roadmaps_api.roles import APP_ROLE, OWNER_ROLE
from tests import harness, seeding

PAYLOAD: dict[str, Any] = {"roadmap": {"titleEn": {"base": "Old", "value": "New"}}}
WARNED_AT = datetime(2026, 12, 6, 9, 0, tzinfo=UTC)
# `{"a": "…"}` as `jsonb::text` writes it: the value's characters and nine more.
JSON_TEXT_OVERHEAD = len('{"a": ""}')


@dataclass(frozen=True)
class ScratchesFixture:
    tenant_a: uuid.UUID
    tenant_b: uuid.UUID
    lead: uuid.UUID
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
            seeding.membership(session, tenant_a, lead, roles[ShippedRoleKey.PRODUCT_LEAD].id)
            seeding.membership(session, tenant_a, admin, roles[ShippedRoleKey.ADMIN].id)
            seeding.roadmap_assignment(session, tenant_a, roadmap, lead)
        with seeding.access_change_set(session, tenant_b, "members-b"):
            roles_b = seeding.shipped_roles(session, tenant_b)
            seeding.membership(session, tenant_b, lead, roles_b[ShippedRoleKey.ADMIN].id)
        session.commit()
    return ScratchesFixture(
        tenant_a=tenant_a, tenant_b=tenant_b, lead=lead, admin=admin, roadmap=roadmap
    )


def _session(
    sessions: sessionmaker[Session], tenant_id: uuid.UUID | None, person_id: uuid.UUID | None
) -> Session:
    return sessions(info=session_info(tenant_id=tenant_id, person_id=person_id))


def _upsert(
    session: Session,
    env: ScratchesFixture,
    *,
    base_revision: int = 1,
    payload: dict[str, Any] = PAYLOAD,
) -> ScratchVersion:
    """The lead's scratch written in the session, whoever the session's person is."""
    repository = RoadmapScratchesRepository(session, env.tenant_a, env.lead)
    return repository.upsert(
        env.roadmap, schema_version=1, base_revision=base_revision, payload=payload
    )


def _lead_upserts(
    sessions: sessionmaker[Session],
    env: ScratchesFixture,
    *,
    base_revision: int = 1,
    payload: dict[str, Any] = PAYLOAD,
) -> ScratchVersion:
    with _session(sessions, env.tenant_a, env.lead) as session:
        written = _upsert(session, env, base_revision=base_revision, payload=payload)
        session.commit()
    return written


def _stored(worker_database: str, env: ScratchesFixture) -> RoadmapScratch | None:
    with harness.admin_session(worker_database) as session:
        row = session.get(RoadmapScratch, (env.tenant_a, env.roadmap, env.lead))
        if row is not None:
            session.expunge(row)
        return row


def _sqlstate(exc_info: pytest.ExceptionInfo[ProgrammingError]) -> str | None:
    orig = exc_info.value.orig
    assert isinstance(orig, psycopg.Error)
    return orig.sqlstate


def test_the_table_holds_the_story_s_columns_and_keys(
    worker_admin: psycopg.Connection,
) -> None:
    # Catalog probes: the columns, the key, and each foreign key's action.
    columns = set(
        worker_admin.execute(
            "SELECT column_name, data_type, is_nullable, column_default"
            " FROM information_schema.columns"
            " WHERE table_schema = 'public' AND table_name = 'roadmap_scratches'"
        ).fetchall()
    )
    assert columns == {
        ("tenant_id", "uuid", "NO", None),
        ("roadmap_id", "uuid", "NO", None),
        ("person_id", "uuid", "NO", None),
        ("schema_version", "integer", "NO", None),
        ("base_revision", "bigint", "NO", None),
        ("version", "uuid", "NO", "uuidv7()"),
        ("payload", "jsonb", "NO", None),
        ("warned_at", "timestamp with time zone", "YES", None),
        ("created_at", "timestamp with time zone", "NO", "now()"),
        ("updated_at", "timestamp with time zone", "NO", "now()"),
    }
    [(key,)] = worker_admin.execute(
        "SELECT pg_get_constraintdef(oid) FROM pg_constraint"
        " WHERE conrelid = 'public.roadmap_scratches'::regclass AND contype = 'p'"
    ).fetchall()
    assert key == "PRIMARY KEY (tenant_id, roadmap_id, person_id)"
    foreign_keys = set(
        worker_admin.execute(
            "SELECT confrelid::regclass::text, pg_get_constraintdef(oid) FROM pg_constraint"
            " WHERE conrelid = 'public.roadmap_scratches'::regclass AND contype = 'f'"
        ).fetchall()
    )
    assert foreign_keys == {
        ("tenants", "FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT"),
        ("people", "FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE RESTRICT"),
        (
            "roadmaps",
            (
                "FOREIGN KEY (tenant_id, roadmap_id) REFERENCES roadmaps(tenant_id, id)"
                " ON DELETE RESTRICT"
            ),
        ),
    }


def test_only_the_app_is_granted_and_policed_and_no_trigger_guards_the_table(
    worker_admin: psycopg.Connection,
) -> None:
    """No change-set guard or summary, and no grant or policy for any other role (D3).

    `test_schema_and_privileges.py` holds what the app is granted.
    """
    # Catalog probes: who holds a privilege on the table or a column, PUBLIC included.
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
    assert set(table_grantees) == {(OWNER_ROLE,), (APP_ROLE,)}
    assert column_grantees == [(APP_ROLE,)]
    # Catalog probes: the table's policies and its triggers, a foreign key's aside.
    policies = worker_admin.execute(
        "SELECT policyname, roles::text[], cmd, qual, with_check FROM pg_policies"
        " WHERE schemaname = 'public' AND tablename = 'roadmap_scratches'"
    ).fetchall()
    owner_only = (
        f"((tenant_id = (NULLIF(current_setting('{TENANT_SETTING}'::text, true), ''::text))::uuid)"
        f" AND (person_id = (NULLIF(current_setting('{PERSON_SETTING}'::text, true),"
        " ''::text))::uuid))"
    )
    assert policies == [("app_own_scratch", [APP_ROLE], "ALL", owner_only, owner_only)]
    triggers = worker_admin.execute(
        "SELECT tgname FROM pg_trigger"
        " WHERE tgrelid = 'public.roadmap_scratches'::regclass AND NOT tgisinternal"
    ).fetchall()
    assert triggers == []


def test_an_upsert_rotates_the_version_clears_the_warning_and_opens_no_change_set(
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    env = scratches_env
    change_sets = harness.count_rows(worker_database, ChangeSet)
    summaries = harness.count_rows(worker_database, ChangeSummary)

    inserted = _lead_upserts(sessions, env)
    first = _stored(worker_database, env)
    # The superuser stands in for the expiry job's warning, which no story writes yet.
    with harness.admin_session(worker_database) as session:
        session.execute(update(RoadmapScratch).values(warned_at=WARNED_AT))
        session.commit()
    updated = _lead_upserts(sessions, env, base_revision=2, payload={"roadmap": {}})
    second = _stored(worker_database, env)
    with _session(sessions, env.tenant_a, env.lead) as session:
        deleted = session.connection().execute(delete(RoadmapScratch)).rowcount
        session.commit()
    reinserted = _lead_upserts(sessions, env)

    assert first is not None
    assert second is not None
    assert (inserted.version, inserted.updated_at) == (first.version, first.updated_at)
    assert (updated.version, updated.updated_at) == (second.version, second.updated_at)
    assert (second.base_revision, second.payload, second.warned_at) == (2, {"roadmap": {}}, None)
    assert second.created_at == first.created_at
    assert second.updated_at > first.updated_at
    assert deleted == 1
    versions = [inserted.version, updated.version, reinserted.version]
    assert len(set(versions)) == 3
    assert all(version.version == 7 for version in versions)
    assert harness.count_rows(worker_database, ChangeSet) == change_sets
    assert harness.count_rows(worker_database, ChangeSummary) == summaries


def test_a_payload_is_bounded_at_two_mebibytes_as_jsonb_text_spells_it(
    sessions: sessionmaker[Session],
    scratches_env: ScratchesFixture,
    worker_database: str,
) -> None:
    """At the ceiling it is stored; one byte over, `23514` names the bound (D4)."""
    env = scratches_env
    at_ceiling = {"a": "x" * (ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES - JSON_TEXT_OVERHEAD)}
    over = {"a": "x" * (ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES - JSON_TEXT_OVERHEAD + 1)}

    _lead_upserts(sessions, env, payload=at_ceiling)
    with (
        _session(sessions, env.tenant_a, env.lead) as session,
        pytest.raises(IntegrityError) as refused,
    ):
        _upsert(session, env, payload=over)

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
    written = _lead_upserts(sessions, env)

    with _session(sessions, env.tenant_a, env.admin) as session:
        read = session.scalars(select(RoadmapScratch)).all()
        changed = session.connection().execute(update(RoadmapScratch).values(payload={})).rowcount
        removed = session.connection().execute(delete(RoadmapScratch)).rowcount
        session.commit()
    # The admin overwriting the lead's scratch through the lead's key.
    with (
        _session(sessions, env.tenant_a, env.admin) as session,
        pytest.raises(ProgrammingError) as overwritten,
    ):
        _upsert(session, env, payload={})
    # The lead, as a member of another tenant, does not reach tenant A's scratch.
    with _session(sessions, env.tenant_b, env.lead) as session:
        elsewhere = session.scalars(select(RoadmapScratch)).all()

    assert (read, changed, removed, elsewhere) == ([], 0, 0, [])
    assert _sqlstate(overwritten) == "42501"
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
    upsert used (`tests/integration/AGENTS.md`).
    """
    env = scratches_env
    tenant_id = env.tenant_a if settings.gives_tenant else None
    person_id = env.lead if settings.gives_person else None
    written = _lead_upserts(sessions, env)

    def _begin(session: Session) -> None:
        if settings.emptied is not None:
            session.execute(
                text("SELECT set_config(:setting, '', true)"), {"setting": settings.emptied}
            )

    with _session(sessions, tenant_id, person_id) as session:
        _begin(session)
        read = session.scalars(select(RoadmapScratch)).all()
        changed = session.connection().execute(update(RoadmapScratch).values(payload={})).rowcount
        removed = session.connection().execute(delete(RoadmapScratch)).rowcount
        session.commit()
    with _session(sessions, tenant_id, person_id) as session:
        _begin(session)
        with pytest.raises(ProgrammingError) as inserted:
            _upsert(session, env, payload={})

    assert (read, changed, removed) == ([], 0, 0)
    assert _sqlstate(inserted) == "42501"
    stored = _stored(worker_database, env)
    assert stored is not None
    assert (stored.version, stored.payload) == (written.version, PAYLOAD)
