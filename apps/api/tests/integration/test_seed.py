"""The local seeder against real PostgreSQL 18 (STY-093 and the stories that extend it).

One full seed through the real access, lists and roadmap triggers; repeated runs identical,
and another `--seed` varying only generated data; invitation tokens stored only as SHA-256
hashes, printed only for pending invitations and never logged; and refusal, before any
row changes, of a login that is not a superuser or an environment the seeder may not run
in, with `PGHOSTADDR` unable to move it off its URL's host. What the seed writes for each
entity is dev fixture content, but for DHCW's categories, whose keys and order are the
public site's `BUILT_IN_CATEGORY_KEYS` (STY-157 S7); `tools/seed/factories.py` is held by the
integration tests that set up their rows through it (`tests/integration/AGENTS.md`).
"""

import json
import os
import re
import subprocess
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import psycopg
import pytest
from psycopg import sql
from sqlalchemy import select

from roadmaps_api.migrations import latest_revision
from roadmaps_api.models import (
    AuthSession,
    Base,
    Category,
    ChangeSet,
    ChangeSetSignoff,
    ChangeSummary,
    Family,
    Identity,
    Invitation,
    ItemOrganisation,
    ItemTag,
    Membership,
    Organisation,
    Person,
    PlatformAuditLog,
    Publication,
    Roadmap,
    RoadmapAssignment,
    RoadmapItem,
    RoadmapScratch,
    Role,
    RolePermission,
    SignInTransaction,
    Snapshot,
    Tag,
    Tenant,
    TenantScope,
)
from roadmaps_api.services.roadmap_scratches import read_stored_scratch
from roadmaps_api.settings import ENV, SettingsError
from roadmaps_api.sheets_import.sources import DirectorySource
from roadmaps_api.sheets_import.spreadsheet import read_spreadsheet
from roadmaps_api.sheets_import.validate import validate
from roadmaps_api.sheets_import.writer import import_engine, write_plan
from tests import harness
from tests.support import Lines
from tools.local_db import ADMIN_DATABASE_URL, truncate_public_tables
from tools.seed import (
    CWM_AUR_SLUG,
    DEFAULT_SEED,
    DHCW_SLUG,
    GLAN_MOR_SLUG,
    LOCAL_MOCK_ISSUER,
    NAMED_PERSONAS,
    TENANT_INVITATIONS,
    TENANT_SPECS,
    derive_invitation_token,
    hash_invitation_token,
    run_seed,
)
from tools.seed.cli import main as seed_main

API_DIR = Path(__file__).parent.parent.parent
SHEET_FIXTURES = API_DIR.parents[1] / "fixtures" / "sheets"
FIXED_NOW = datetime(2026, 11, 27, 12, 0, 0, tzinfo=UTC)
SEED_ENV = {ENV: "test"}

ORM_MODELS: tuple[type[Base], ...] = (
    Tenant,
    TenantScope,
    Person,
    Identity,
    Role,
    RolePermission,
    Membership,
    Invitation,
    PlatformAuditLog,
    Family,
    Category,
    Organisation,
    Tag,
    Roadmap,
    RoadmapAssignment,
    RoadmapItem,
    ItemTag,
    ItemOrganisation,
)
ALL_SEEDED_MODELS = (
    *ORM_MODELS,
    RoadmapScratch,
    ChangeSet,
    ChangeSummary,
    ChangeSetSignoff,
    Snapshot,
    Publication,
)
PENDING_TOKEN_PATTERN = re.compile(r"<\s*([^>\s]+)\s*>\s+token=([A-Za-z0-9_-]+)")


@dataclass(frozen=True)
class _ChangeSetRow:
    domain_columns: tuple[Any, ...]
    is_signed_off: bool


@dataclass(frozen=True)
class _DatabaseSnapshot:
    orm_rows: dict[type[Base], list[tuple[Any, ...]]]
    scratches: list[tuple[Any, ...]]
    change_sets: list[_ChangeSetRow]
    summaries: list[tuple[Any, ...]]
    snapshots: list[tuple[Any, ...]]
    publications: list[tuple[Any, ...]]


def _snapshot_database(connection: psycopg.Connection) -> _DatabaseSnapshot:
    """Every seeded row as stored, in raw SQL: `SELECT *` compares each column, mapped or not."""
    orm_rows: dict[type[Base], list[tuple[Any, ...]]] = {}
    for model in ORM_MODELS:
        if model is TenantScope:
            # Opening a change set sets updated_at = now() on its scope's row, and seeding
            # opens both scopes: compare the deterministic columns only.
            orm_rows[model] = connection.execute(
                "SELECT tenant_id, scope, revision FROM public.tenant_scopes"
                " ORDER BY tenant_id, scope"
            ).fetchall()
            continue
        orm_rows[model] = connection.execute(
            sql.SQL("SELECT * FROM public.{} ORDER BY id").format(
                sql.Identifier(model.__tablename__)
            )
        ).fetchall()

    raw_change_sets = connection.execute(
        "SELECT cs.tenant_id, cs.scope, cs.scope_id, cs.kind, cs.actor_kind,"
        " cs.actor_person_id, cs.actor_ref, cs.base_revision, cs.revision,"
        " cs.idempotency_key, cs.request_hash, cs.note, cs.batch_ref,"
        " (s.change_set_id IS NOT NULL) AS is_signed_off"
        " FROM public.change_sets AS cs"
        " LEFT JOIN public.change_set_signoffs AS s"
        "   ON s.tenant_id = cs.tenant_id AND s.change_set_id = cs.id"
        " ORDER BY cs.tenant_id, cs.scope, cs.scope_id NULLS FIRST, cs.revision"
    ).fetchall()
    change_sets = [
        _ChangeSetRow(domain_columns=row[:-1], is_signed_off=bool(row[-1]))
        for row in raw_change_sets
    ]

    # A publication's summary names its snapshot and change sets by the database's ids,
    # which `publications` below compares by their revisions instead.
    summaries = connection.execute(
        "SELECT cs.tenant_id, cs.scope, cs.scope_id, cs.revision, sm.entity_type,"
        " sm.entity_id, sm.action, sm.field,"
        " CASE WHEN sm.entity_type <> 'publication' THEN sm.old_value"
        "   WHEN sm.field IS NULL THEN sm.old_value - %(ids)s::text[]"
        "   WHEN sm.field = ANY(%(ids)s::text[]) THEN NULL ELSE sm.old_value END,"
        " CASE WHEN sm.entity_type <> 'publication' THEN sm.new_value"
        "   WHEN sm.field IS NULL THEN sm.new_value - %(ids)s::text[]"
        "   WHEN sm.field = ANY(%(ids)s::text[]) THEN NULL ELSE sm.new_value END"
        " FROM public.change_summaries AS sm"
        " JOIN public.change_sets AS cs"
        "   ON cs.tenant_id = sm.tenant_id AND cs.id = sm.change_set_id"
        " ORDER BY cs.tenant_id, cs.scope, cs.scope_id NULLS FIRST, cs.revision,"
        "   sm.entity_type, sm.entity_id, sm.action, coalesce(sm.field, '')",
        {"ids": ["snapshot_id", "published_by_change_set_id", "ended_by_change_set_id"]},
    ).fetchall()

    # A snapshot's change set by its scope and revision, since its id is the database's.
    snapshots = connection.execute(
        "SELECT cs.tenant_id, cs.scope, cs.scope_id, cs.revision, sn.tenant_id, sn.scope,"
        " sn.scope_id, sn.schema_version, sn.lists_revision, sn.content"
        " FROM public.snapshots AS sn"
        " JOIN public.change_sets AS cs"
        "   ON cs.tenant_id = sn.tenant_id AND cs.id = sn.change_set_id"
        " ORDER BY cs.tenant_id, cs.scope, cs.scope_id NULLS FIRST, cs.revision"
    ).fetchall()
    # A publication's change sets and snapshot by their revisions, as above.
    publications = connection.execute(
        "SELECT p.id, p.tenant_id, p.roadmap_id, p.published_at, p.ended_at,"
        " published_by.revision, ended_by.revision, pinned.revision"
        " FROM public.publications AS p"
        " JOIN public.change_sets AS published_by"
        "   ON published_by.tenant_id = p.tenant_id"
        "   AND published_by.id = p.published_by_change_set_id"
        " LEFT JOIN public.change_sets AS ended_by"
        "   ON ended_by.tenant_id = p.tenant_id AND ended_by.id = p.ended_by_change_set_id"
        " JOIN public.snapshots AS sn ON sn.tenant_id = p.tenant_id AND sn.id = p.snapshot_id"
        " JOIN public.change_sets AS pinned"
        "   ON pinned.tenant_id = sn.tenant_id AND pinned.id = sn.change_set_id"
        " ORDER BY p.id"
    ).fetchall()
    scratches = connection.execute(
        "SELECT * FROM public.roadmap_scratches ORDER BY tenant_id, roadmap_id, person_id"
    ).fetchall()
    return _DatabaseSnapshot(
        orm_rows=orm_rows,
        scratches=scratches,
        change_sets=change_sets,
        summaries=summaries,
        snapshots=snapshots,
        publications=publications,
    )


# The public site's built-in landing page categories, in display order.
PUBLIC_SITE_TYPES = Path(__file__).parents[3] / "public-site" / "src" / "lib" / "types.ts"


def public_site_category_ids() -> list[str]:
    """`BUILT_IN_CATEGORY_KEYS` as `apps/public-site/src/lib/types.ts` declares it."""
    declared = re.search(
        r"export const BUILT_IN_CATEGORY_KEYS = \[(?P<ids>[^\]]*)\] as const",
        PUBLIC_SITE_TYPES.read_text(encoding="utf-8"),
    )
    assert declared is not None, "the public site declares no BUILT_IN_CATEGORY_KEYS"
    return re.findall(r'"([a-z0-9-]+)"', declared["ids"])


@pytest.mark.usefixtures("database_url")
def test_seed_truncates_manual_edits_and_fills_every_table_through_the_real_triggers(
    worker_database: str,
    worker_admin: psycopg.Connection,
) -> None:
    with worker_admin.transaction():
        worker_admin.execute(
            "INSERT INTO public.tenants (slug, name_en) VALUES ('manual-edit', 'Manual Edit')"
        )

    run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)

    # Raw SQL: Alembic's version table has no model.
    version_row = worker_admin.execute("SELECT version_num FROM public.alembic_version").fetchone()
    assert version_row == (latest_revision().name,)
    for model in ALL_SEEDED_MODELS:
        assert harness.count_rows(worker_database, model) > 0, f"no rows in {model.__tablename__}"
    # D14: pnpm api:seed leaves sign_in_transactions and sessions empty.
    for empty_model in (AuthSession, SignInTransaction):
        assert harness.count_rows(worker_database, empty_model) == 0, empty_model.__tablename__

    with harness.admin_session(worker_database) as session:
        assert set(session.scalars(select(Tenant.slug))) == {
            DHCW_SLUG,
            CWM_AUR_SLUG,
            GLAN_MOR_SLUG,
        }
        dhcw_categories = session.execute(
            select(Category.key, Category.position)
            .join(Tenant, Tenant.id == Category.tenant_id)
            .where(Tenant.slug == DHCW_SLUG)
            .order_by(Category.position)
        ).all()
        # Every identity, named or generated, is the loopback mock's, on a reserved domain.
        identities = session.execute(select(Identity.issuer, Identity.email)).all()
        invitation_emails = list(session.scalars(select(Invitation.email)))
        # Every seeded scratch must pass the API's own stored-scratch validator.
        scratches = list(session.scalars(select(RoadmapScratch)))
        for row in scratches:
            read_stored_scratch(row)
        # Every roadmap publication/draft state exists in the seeded database.
        latest_rev = dict(
            session.execute(
                select(Snapshot.scope_id, Snapshot.id)
                .join(
                    ChangeSet,
                    (ChangeSet.tenant_id == Snapshot.tenant_id)
                    & (ChangeSet.id == Snapshot.change_set_id),
                )
                .where(Snapshot.scope == "roadmap")
                .order_by(Snapshot.scope_id, ChangeSet.revision.asc())
            ).all()
        )
        active_pubs = dict(
            session.execute(
                select(Publication.roadmap_id, Publication.snapshot_id).where(
                    Publication.ended_at.is_(None)
                )
            ).all()
        )
        ended_pub_roadmaps = set(
            session.scalars(select(Publication.roadmap_id).where(Publication.ended_at.is_not(None)))
        )
        active_roadmaps = list(session.scalars(select(Roadmap).where(Roadmap.retired_at.is_(None))))
        item_counts = dict(session.execute(select(RoadmapItem.roadmap_id, RoadmapItem.id)).all())
    # DHCW's categories are the public site's, under its keys and in its order (STY-157 S7).
    assert dhcw_categories == [
        (key, position) for position, key in enumerate(public_site_category_ids(), start=1)
    ]
    assert all(issuer == LOCAL_MOCK_ISSUER for issuer, _email in identities)
    assert all(
        email.endswith(".example")
        for email in [*(email for _issuer, email in identities), *invitation_emails]
    )
    assert any(active_pubs.get(r.id) == latest_rev[r.id] for r in active_roadmaps)
    assert any(
        r.id in active_pubs and active_pubs[r.id] != latest_rev[r.id] for r in active_roadmaps
    )
    assert any(r.id not in active_pubs and r.id in ended_pub_roadmaps for r in active_roadmaps)
    assert any(
        r.id not in active_pubs and r.id not in ended_pub_roadmaps and r.id not in item_counts
        for r in active_roadmaps
    )


@pytest.mark.usefixtures("database_url")
def test_repeated_runs_are_deterministic_and_alternate_seed_varies_generated_data(
    worker_database: str,
    worker_admin: psycopg.Connection,
) -> None:
    admin_url = harness.admin_url(worker_database)

    first_result = run_seed(admin_url, seed=DEFAULT_SEED, now=FIXED_NOW, environ=SEED_ENV)
    first_snapshot = _snapshot_database(worker_admin)

    second_result = run_seed(admin_url, seed=DEFAULT_SEED, now=FIXED_NOW, environ=SEED_ENV)
    second_snapshot = _snapshot_database(worker_admin)

    assert first_result == second_result
    for model in ORM_MODELS:
        assert first_snapshot.orm_rows[model] == second_snapshot.orm_rows[model], (
            model.__tablename__
        )
    assert first_snapshot.scratches == second_snapshot.scratches
    assert first_snapshot.change_sets == second_snapshot.change_sets
    assert first_snapshot.summaries == second_snapshot.summaries
    assert first_snapshot.snapshots == second_snapshot.snapshots
    assert first_snapshot.publications == second_snapshot.publications
    # Every change set the seed writes is signed off, as a real one is once it closes.
    assert all(row.is_signed_off for row in first_snapshot.change_sets)

    # Different --seed varies Faker members and invitation tokens while keeping fixed contracts.
    other_result = run_seed(admin_url, seed=DEFAULT_SEED + 7, now=FIXED_NOW, environ=SEED_ENV)
    other_snapshot = _snapshot_database(worker_admin)

    assert other_result.tenants == first_result.tenants
    assert other_result.personas == first_result.personas
    assert other_snapshot.scratches == first_snapshot.scratches
    for model in (RoadmapItem, ItemTag, ItemOrganisation):
        assert other_snapshot.orm_rows[model] == first_snapshot.orm_rows[model], model.__tablename__
    assert [inv.raw_token for inv in other_result.invitations] != [
        inv.raw_token for inv in first_result.invitations
    ]
    named_ids = {p.id for p in first_result.personas}
    first_generated_people = [
        row for row in first_snapshot.orm_rows[Person] if row[0] not in named_ids
    ]
    other_generated_people = [
        row for row in other_snapshot.orm_rows[Person] if row[0] not in named_ids
    ]
    assert first_generated_people != other_generated_people

    # Default clock (now=None) creates unexpired pending invitations with a 7-day lifetime.
    live_result = run_seed(admin_url, seed=DEFAULT_SEED, environ=SEED_ENV)
    live_now = datetime.now(UTC)
    pending_invs = [inv for inv in live_result.invitations if inv.status == "pending"]
    assert pending_invs
    assert all(inv.expires_at > live_now for inv in pending_invs)


@pytest.mark.usefixtures("database_url")
def test_invitations_store_only_sha256_hashes_and_cli_prints_summary_without_logging_tokens(
    worker_database: str,
    worker_admin: psycopg.Connection,
) -> None:
    completed = subprocess.run(
        [sys.executable, "-m", "tools.seed"],
        cwd=API_DIR,
        env={
            **os.environ,
            ENV: "test",
            ADMIN_DATABASE_URL: harness.admin_url(worker_database),
        },
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert completed.returncode == 0, completed.stderr
    assert completed.stderr == ""

    stdout_lines = completed.stdout.splitlines()
    log_line = json.loads(stdout_lines[0])
    assert log_line["logger"] == "roadmaps_api.seed"
    assert log_line["message"] == "seed.done"
    summary_text = "\n".join(stdout_lines[1:])

    # Inspect the rows the CLI subprocess itself wrote without reseeding.
    all_templates = [t for templates in TENANT_INVITATIONS.values() for t in templates]
    pending_from_stdout = dict(PENDING_TOKEN_PATTERN.findall(summary_text))
    expected_pending = {t.email for t in all_templates if t.status == "pending"}
    assert set(pending_from_stdout) == expected_pending
    expected_tokens = {
        t.email: derive_invitation_token(DEFAULT_SEED, t.label) for t in all_templates
    }
    for template in all_templates:
        token = expected_tokens[template.email]
        if template.status == "pending":
            assert pending_from_stdout[template.email] == token
        else:
            assert token not in summary_text

    with harness.admin_session(worker_database) as session:
        stored_hashes = dict(session.execute(select(Invitation.email, Invitation.token_hash)).all())
    assert set(stored_hashes) == set(expected_tokens)
    for email, raw_token in expected_tokens.items():
        assert stored_hashes[email] == hash_invitation_token(raw_token)
        assert raw_token not in json.dumps(log_line)

    # Raw SQL: `row_to_json` scans every stored column as text, mapped or not.
    for model in ALL_SEEDED_MODELS:
        rows_text = "\n".join(
            row_text
            for (row_text,) in worker_admin.execute(
                sql.SQL("SELECT row_to_json(t)::text FROM public.{} AS t").format(
                    sql.Identifier(model.__tablename__)
                )
            ).fetchall()
        )
        for raw_token in expected_tokens.values():
            assert raw_token not in rows_text, f"raw token found in {model.__tablename__}"

    for persona in NAMED_PERSONAS:
        assert persona.email in summary_text
        assert persona.subject in summary_text


def test_non_superuser_refusal_leaves_data_untouched_and_pghostaddr_is_pinned(
    database_url: str,
    worker_database: str,
    worker_admin: psycopg.Connection,
    lines: Lines,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with worker_admin.transaction():
        worker_admin.execute(
            "INSERT INTO public.tenants (slug, name_en) VALUES ('keep-me', 'Keep Me')"
        )

    with pytest.raises(SettingsError) as raised:
        run_seed(database_url, now=FIXED_NOW, environ=SEED_ENV)
    assert raised.value.invalid == [ADMIN_DATABASE_URL]
    [log_line] = lines.read()
    assert log_line["invalid_settings"] == [ADMIN_DATABASE_URL]
    assert harness.count_rows(worker_database, Tenant, Tenant.slug == "keep-me") == 1

    # S4 #5 proof: even with PGHOSTADDR set to unroutable TEST-NET-1, full seed targets loopback.
    monkeypatch.setenv("PGHOSTADDR", "192.0.2.1")
    monkeypatch.setenv("PGCONNECT_TIMEOUT", "2")
    result = run_seed(harness.admin_url(worker_database), now=FIXED_NOW, environ=SEED_ENV)
    assert {t.slug for t in result.tenants} == {spec.slug for spec in TENANT_SPECS}


@pytest.mark.usefixtures("database_url")
def test_run_seed_enforces_env_and_cloud_run_guards_directly(
    worker_database: str,
    worker_admin: psycopg.Connection,
    lines: Lines,
) -> None:
    with worker_admin.transaction():
        worker_admin.execute(
            "INSERT INTO public.tenants (slug, name_en) VALUES ('keep-direct', 'Keep Direct')"
        )
    with pytest.raises(SettingsError) as raised:
        run_seed(
            harness.admin_url(worker_database),
            now=FIXED_NOW,
            environ={ENV: "local", "K_SERVICE": "roadmaps-api"},
        )
    assert raised.value.invalid == ["K_SERVICE"]
    [log_line] = lines.read()
    assert log_line["invalid_settings"] == ["K_SERVICE"]
    assert harness.count_rows(worker_database, Tenant, Tenant.slug == "keep-direct") == 1


def test_truncate_public_tables_on_empty_database_is_a_noop() -> None:
    empty_db = harness.unique_name("seed_empty")
    harness.create_database(empty_db)
    try:
        with harness.admin_connection(empty_db) as connection, connection.begin():
            truncate_public_tables(connection)
    finally:
        harness.drop_database(empty_db)


@pytest.mark.usefixtures("database_url")
def test_access_only_seeds_people_and_access_leaving_lists_and_roadmaps_for_an_import(
    worker_database: str,
) -> None:
    code = seed_main(
        ["--access-only"],
        environ={**SEED_ENV, ADMIN_DATABASE_URL: harness.admin_url(worker_database)},
    )

    assert code == 0
    for model in (Tenant, Person, Identity, Role, RolePermission, Membership, Invitation):
        assert harness.count_rows(worker_database, model) > 0, model.__tablename__
    for model in (
        Family,
        Category,
        Organisation,
        Tag,
        Roadmap,
        RoadmapItem,
        RoadmapAssignment,
        RoadmapScratch,
        Publication,
        Snapshot,
    ):
        assert harness.count_rows(worker_database, model) == 0, model.__tablename__
    with harness.admin_session(worker_database) as session:
        lists_revisions = set(
            session.scalars(select(TenantScope.revision).where(TenantScope.scope == "lists"))
        )
    assert lists_revisions == {0}

    # STY-165 S5: the import then fills DHCW as it would a tenant `create-tenant` made.
    engine = import_engine(harness.migration_url(worker_database))
    try:
        plan = validate(
            read_spreadsheet(DirectorySource(SHEET_FIXTURES)), latest_date=FIXED_NOW.date()
        )
        written = write_plan(engine, plan.plan, tenant_slug=DHCW_SLUG, run_id="access-only")
    finally:
        engine.dispose()
    assert written.roadmaps == 3
