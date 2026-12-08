"""S1 & S4: schema tables, constraints, forced RLS, exact privileges and definer bounds.

Verifies the migrated PostgreSQL 18 catalog directly against ADR-015, ADR-017, ADR-018,
ADR-019 and STY-103 D1-D16.
"""

import uuid
from dataclasses import dataclass
from typing import Final

import psycopg
import pytest

from roadmaps_api.authz import ShippedRoleKey
from roadmaps_api.roles import (
    APP_ROLE,
    AUTH_DEFINER_ROLE,
    CALLER_ROLES,
    DEFINER_ROLES,
    HISTORY_DEFINER_ROLE,
    OWNER_ROLE,
    PLATFORM_DEFINER_ROLE,
    PLATFORM_ROLE,
    PURGE_ROLE,
)
from tests import harness, seeding
from tests.text_bounds import bounds_column
from tools.bootstrap_database import libpq_url

EXPECTED_TABLES = frozenset(
    {
        "alembic_version",
        "tenants",
        "people",
        "identities",
        "platform_audit_log",
        "tenant_scopes",
        "roles",
        "role_permissions",
        "memberships",
        "invitations",
        "change_sets",
        "change_summaries",
        "change_set_signoffs",
        "sessions",
        "sign_in_transactions",
        "families",
        "categories",
        "roadmaps",
        "snapshots",
        "roadmap_assignments",
        "organisations",
        "tags",
        "roadmap_items",
        "item_tags",
        "item_organisations",
        "publications",
        "roadmap_scratches",
    }
)

TABLES_WITH_UUIDV7_PK = frozenset(
    {
        "tenants",
        "people",
        "identities",
        "platform_audit_log",
        "roles",
        "role_permissions",
        "memberships",
        "invitations",
        "change_sets",
        "change_summaries",
        "sessions",
        "sign_in_transactions",
        "families",
        "categories",
        "roadmaps",
        "snapshots",
        "roadmap_assignments",
        "organisations",
        "tags",
        "roadmap_items",
        "item_tags",
        "item_organisations",
        "publications",
    }
)

EXPECTED_APP_PRIVILEGES: dict[str, frozenset[str]] = {
    "alembic_version": frozenset({"SELECT"}),
    "tenants": frozenset({"SELECT"}),
    "people": frozenset({"SELECT"}),
    "identities": frozenset({"SELECT"}),
    "platform_audit_log": frozenset(),
    "tenant_scopes": frozenset({"SELECT"}),
    "roles": frozenset({"SELECT"}),
    "role_permissions": frozenset({"SELECT"}),
    "memberships": frozenset({"SELECT"}),
    "invitations": frozenset({"SELECT"}),
    "change_sets": frozenset({"SELECT"}),
    "change_summaries": frozenset({"SELECT"}),
    "change_set_signoffs": frozenset(),
    "sessions": frozenset(),
    "sign_in_transactions": frozenset(),
    "families": frozenset({"SELECT", "INSERT"}),
    "categories": frozenset({"SELECT", "INSERT"}),
    "roadmaps": frozenset({"SELECT", "INSERT"}),
    # History the app only reads (STY-127 S1); assignments it writes by column (S3).
    "snapshots": frozenset({"SELECT"}),
    "roadmap_assignments": frozenset({"SELECT"}),
    "organisations": frozenset({"SELECT", "INSERT"}),
    "tags": frozenset({"SELECT", "INSERT"}),
    # An item and its links are deleted, as a save removes them (STY-135 S2).
    "roadmap_items": frozenset({"SELECT", "INSERT", "DELETE"}),
    "item_tags": frozenset({"SELECT", "INSERT", "DELETE"}),
    "item_organisations": frozenset({"SELECT", "INSERT", "DELETE"}),
    # Inserted and ended by column, never deleted (STY-140 S1).
    "publications": frozenset({"SELECT"}),
    # A person's own scratch, written and deleted under owner-only RLS (STY-143 S1).
    "roadmap_scratches": frozenset({"SELECT", "INSERT", "DELETE"}),
}

ROADMAP_COLUMNS: Final = frozenset(
    {
        "id",
        "tenant_id",
        "short_name",
        "slug",
        "title_en",
        "title_cy",
        "published",
        "family_id",
        "category_id",
        "status_label_en",
        "status_label_cy",
        "product_lead",
        "last_updated",
        "vision_en",
        "vision_cy",
        "service_description_en",
        "service_description_cy",
        "revision",
        "retired_at",
        "created_at",
        "updated_at",
    }
)

ORGANISATION_COLUMNS: Final = frozenset(
    {
        "id",
        "tenant_id",
        "code",
        "short_name",
        "name_en",
        "name_cy",
        "national",
        "retired_at",
        "created_at",
        "updated_at",
    }
)
TAG_COLUMNS: Final = frozenset(
    {"id", "tenant_id", "name_en", "name_cy", "retired_at", "created_at", "updated_at"}
)
ROADMAP_ITEM_COLUMNS: Final = frozenset(
    {
        "id",
        "tenant_id",
        "roadmap_id",
        "placement",
        "position",
        "title_en",
        "title_cy",
        "description_en",
        "description_cy",
        "expected_outcome_en",
        "expected_outcome_cy",
        "phase_en",
        "phase_cy",
        "details_en",
        "details_cy",
        "created_at",
        "updated_at",
    }
)
ITEM_TAG_COLUMNS: Final = frozenset(
    {"id", "tenant_id", "roadmap_id", "item_id", "tag_id", "created_at"}
)
ITEM_ORGANISATION_COLUMNS: Final = frozenset(
    {"id", "tenant_id", "roadmap_id", "item_id", "organisation_id", "created_at"}
)
PUBLICATION_COLUMNS: Final = frozenset(
    {
        "id",
        "tenant_id",
        "roadmap_id",
        "snapshot_id",
        "published_by_change_set_id",
        "published_at",
        "ended_at",
        "ended_by_change_set_id",
    }
)

ROADMAP_SCRATCH_COLUMNS: Final = frozenset(
    {
        "tenant_id",
        "roadmap_id",
        "person_id",
        "schema_version",
        "base_revision",
        "version",
        "payload",
        "warned_at",
        "created_at",
        "updated_at",
    }
)

EXPECTED_APP_COLUMN_WRITE_PRIVILEGES: dict[tuple[str, str], frozenset[str]] = {
    ("memberships", "UPDATE"): frozenset({"role_id", "ended_at", "updated_at"}),
    ("invitations", "INSERT"): frozenset(
        {
            "tenant_id",
            "email",
            "provider",
            "role_id",
            "token_hash",
            "invited_by_kind",
            "invited_by_person_id",
            "issued_by_platform_execution_id",
            "expires_at",
            "revoked_at",
            "revoked_by_kind",
            "revoked_by_person_id",
            "revoked_by_platform_execution_id",
            "redeemed_at",
            "redeemed_by_person_id",
        }
    ),
    ("invitations", "UPDATE"): frozenset(
        {"revoked_at", "revoked_by_kind", "revoked_by_person_id", "updated_at"}
    ),
    # A table-level INSERT lists every column (STY-115 S2); UPDATE never id, tenant_id or
    # created_at (D5).
    ("families", "INSERT"): frozenset(
        {
            "id",
            "tenant_id",
            "name_en",
            "name_cy",
            "colour",
            "retired_at",
            "created_at",
            "updated_at",
        }
    ),
    ("categories", "INSERT"): frozenset(
        {"id", "tenant_id", "name_en", "name_cy", "retired_at", "created_at", "updated_at"}
    ),
    ("families", "UPDATE"): frozenset({"name_en", "name_cy", "colour", "retired_at", "updated_at"}),
    ("categories", "UPDATE"): frozenset({"name_en", "name_cy", "retired_at", "updated_at"}),
    # The revision is the change set's to move (STY-116 D6), the keys never change.
    ("roadmaps", "INSERT"): ROADMAP_COLUMNS,
    # A slug and short name never change (ADR-015 _Names stay reserved_, STY-116 D10), nor
    # the frozen interim `published`, which an older release still inserts (STY-140 D5).
    ("roadmaps", "UPDATE"): ROADMAP_COLUMNS
    - {"id", "tenant_id", "created_at", "revision", "slug", "short_name", "published"},
    # An assignment is inserted active and only ever ended (STY-127 D3).
    ("roadmap_assignments", "INSERT"): frozenset({"tenant_id", "roadmap_id", "person_id"}),
    ("roadmap_assignments", "UPDATE"): frozenset({"ended_at", "updated_at"}),
    # As families and categories (STY-130 D3).
    ("organisations", "INSERT"): ORGANISATION_COLUMNS,
    ("organisations", "UPDATE"): ORGANISATION_COLUMNS - {"id", "tenant_id", "created_at"},
    ("tags", "INSERT"): TAG_COLUMNS,
    ("tags", "UPDATE"): TAG_COLUMNS - {"id", "tenant_id", "created_at"},
    # An item's keys never change, and a link is added or removed alone (STY-135 S2).
    ("roadmap_items", "INSERT"): ROADMAP_ITEM_COLUMNS,
    ("roadmap_items", "UPDATE"): ROADMAP_ITEM_COLUMNS
    - {"id", "tenant_id", "roadmap_id", "created_at"},
    ("item_tags", "INSERT"): ITEM_TAG_COLUMNS,
    ("item_organisations", "INSERT"): ITEM_ORGANISATION_COLUMNS,
    # Inserted active by its keys, so `published_at` is `now()`, and only ended (STY-140 S1).
    ("publications", "INSERT"): frozenset(
        {"tenant_id", "roadmap_id", "snapshot_id", "published_by_change_set_id"}
    ),
    ("publications", "UPDATE"): frozenset({"ended_at", "ended_by_change_set_id"}),
    # A write replaces a scratch's content, never its keys or `created_at` (STY-143 S1).
    ("roadmap_scratches", "INSERT"): ROADMAP_SCRATCH_COLUMNS,
    ("roadmap_scratches", "UPDATE"): ROADMAP_SCRATCH_COLUMNS
    - {"tenant_id", "roadmap_id", "person_id", "created_at"},
}

EXPECTED_HISTORY_DEFINER_PRIVILEGES: dict[str, frozenset[str]] = {
    "tenant_scopes": frozenset({"SELECT", "UPDATE"}),
    "change_sets": frozenset({"SELECT", "INSERT"}),
    "change_summaries": frozenset({"SELECT", "INSERT"}),
    "change_set_signoffs": frozenset({"SELECT", "INSERT"}),
    "snapshots": frozenset({"SELECT", "INSERT"}),
}

# What opening a roadmap change set reads, locks and moves on (STY-116 D6), and what its
# sign-off and a lists sign-off snapshot (STY-127 S1): never a timestamp of record.
EXPECTED_HISTORY_DEFINER_COLUMN_PRIVILEGES: dict[tuple[str, str], frozenset[str]] = {
    # Never the frozen `published`, which no snapshot has held since version 2 (STY-140 S3).
    ("roadmaps", "SELECT"): ROADMAP_COLUMNS - {"created_at", "updated_at", "published"},
    ("roadmaps", "UPDATE"): frozenset({"revision"}),
    ("families", "SELECT"): frozenset(
        {"id", "tenant_id", "name_en", "name_cy", "colour", "retired_at"}
    ),
    ("categories", "SELECT"): frozenset({"id", "tenant_id", "name_en", "name_cy", "retired_at"}),
    ("organisations", "SELECT"): ORGANISATION_COLUMNS - {"created_at", "updated_at"},
    ("tags", "SELECT"): TAG_COLUMNS - {"created_at", "updated_at"},
    # What a roadmap snapshot holds of its items (STY-135 S2, S4).
    ("roadmap_items", "SELECT"): ROADMAP_ITEM_COLUMNS - {"created_at", "updated_at"},
    ("item_tags", "SELECT"): ITEM_TAG_COLUMNS - {"id", "created_at"},
    ("item_organisations", "SELECT"): ITEM_ORGANISATION_COLUMNS - {"id", "created_at"},
    # What sign-off reads to hold the publication invariants (STY-140 S1, S2).
    ("publications", "SELECT"): PUBLICATION_COLUMNS - {"published_at"},
}

EXPECTED_AUTH_DEFINER_PRIVILEGES: dict[str, frozenset[str]] = {
    "people": frozenset({"SELECT"}),
    "identities": frozenset({"SELECT"}),
    "sessions": frozenset({"SELECT", "INSERT", "UPDATE", "DELETE"}),
    "sign_in_transactions": frozenset({"SELECT", "INSERT", "UPDATE", "DELETE"}),
}

EXPECTED_AUTH_DEFINER_COLUMN_WRITE_PRIVILEGES: dict[tuple[str, str], frozenset[str]] = {
    ("people", "UPDATE"): frozenset({"display_name", "updated_at"}),
    ("identities", "UPDATE"): frozenset({"email", "last_sign_in_at", "updated_at"}),
}

EXPECTED_COMPOSITE_TENANT_FKS = frozenset(
    {
        ("role_permissions", ("tenant_id", "role_id"), "roles", ("tenant_id", "id")),
        ("memberships", ("tenant_id", "role_id"), "roles", ("tenant_id", "id")),
        ("invitations", ("tenant_id", "role_id"), "roles", ("tenant_id", "id")),
        ("change_summaries", ("tenant_id", "change_set_id"), "change_sets", ("tenant_id", "id")),
        ("roadmaps", ("tenant_id", "family_id"), "families", ("tenant_id", "id")),
        ("roadmaps", ("tenant_id", "category_id"), "categories", ("tenant_id", "id")),
        ("snapshots", ("tenant_id", "change_set_id"), "change_sets", ("tenant_id", "id")),
        ("roadmap_assignments", ("tenant_id", "roadmap_id"), "roadmaps", ("tenant_id", "id")),
        ("roadmap_items", ("tenant_id", "roadmap_id"), "roadmaps", ("tenant_id", "id")),
        *(
            (
                table,
                ("tenant_id", "roadmap_id", "item_id"),
                "roadmap_items",
                ("tenant_id", "roadmap_id", "id"),
            )
            for table in ("item_tags", "item_organisations")
        ),
        ("item_tags", ("tenant_id", "tag_id"), "tags", ("tenant_id", "id")),
        (
            "item_organisations",
            ("tenant_id", "organisation_id"),
            "organisations",
            ("tenant_id", "id"),
        ),
        (
            "change_set_signoffs",
            ("tenant_id", "change_set_id"),
            "change_sets",
            ("tenant_id", "id"),
        ),
        # A publication pins its own roadmap's snapshot and names its change sets (STY-140).
        ("publications", ("tenant_id", "roadmap_id"), "roadmaps", ("tenant_id", "id")),
        (
            "publications",
            ("tenant_id", "roadmap_id", "snapshot_id"),
            "snapshots",
            ("tenant_id", "scope_id", "id"),
        ),
        *(
            ("publications", ("tenant_id", column), "change_sets", ("tenant_id", "id"))
            for column in ("published_by_change_set_id", "ended_by_change_set_id")
        ),
        ("roadmap_scratches", ("tenant_id", "roadmap_id"), "roadmaps", ("tenant_id", "id")),
    }
)

# A SECURITY DEFINER routine added to a set below also joins the threat model's closed list
# of them (docs/analysis/identity-threat-model.md), which states each one's bounds.
APP_CALLABLE_HISTORY_ROUTINES = frozenset(
    {
        "open_access_change_set(text,bytea,text,uuid)",
        "sign_off_access_change_set(uuid)",
        "open_lists_change_set(text,bytea,text,uuid)",
        "sign_off_lists_change_set(uuid)",
        "open_roadmap_change_set(uuid,text,text,bytea,text,uuid)",
        "sign_off_roadmap_change_set(uuid)",
        # Takes its tenant and person from the session, as the open routines do (STY-127 S3).
        "lock_tenant_scope(text)",
        # Whether a save's new item ids are held elsewhere, as a yes or no alone (TM-40,
        # STY-147 S2).
        "roadmap_item_ids_taken_elsewhere(uuid,uuid[])",
    }
)

INTERNAL_HISTORY_DEFINER_ROUTINES = frozenset(
    {
        "open_access_change_set_internal(uuid,text,text,uuid,text,text,bytea,text,uuid)",
        "sign_off_access_change_set_internal(uuid,uuid)",
    }
)

# No grant lets another role open or sign off a lists or roadmap change set without a
# person (STY-115 D7, STY-116 D8): the person-scoped sign-offs call the internal ones as
# their owner (STY-127), and a later story grants a non-person writer from its scenarios.
UNGRANTED_INTERNAL_ROUTINES = frozenset(
    {
        "open_lists_change_set_internal(uuid,text,text,uuid,text,text,bytea,text,uuid)",
        "sign_off_lists_change_set_internal(uuid,uuid)",
        "open_roadmap_change_set_internal(uuid,uuid,text,text,uuid,text,text,bytea,text,uuid)",
        "sign_off_roadmap_change_set_internal(uuid,uuid)",
    }
)

DEFINER_TRIGGER_ROUTINES = frozenset(
    {
        "guard_access_working_write()",
        "record_access_change_summary()",
        "verify_change_set_signed_off()",
        "guard_lists_working_write()",
        "record_lists_change_summary()",
        "guard_roadmap_working_write()",
        "record_roadmap_change_summary()",
        "guard_roadmap_item_write()",
        "record_roadmap_item_change_summary()",
        "guard_publication_write()",
        "record_publication_change_summary()",
    }
)

APP_CALLABLE_AUTH_ROUTINES = frozenset(
    {
        (
            "create_sign_in_transaction("
            "bytea,bytea,text,text,text,text,text,text,uuid,uuid,uuid,integer)"
        ),
        "consume_sign_in_transaction(bytea,bytea[],text,text)",
        "lookup_sign_in_identity(text,text)",
        "create_session(bytea,uuid,uuid,text,text,text)",
        "lookup_session(bytea)",
        "touch_session_activity(bytea)",
        "extend_session(uuid)",
        "revoke_session(uuid)",
        "revoke_all_person_sessions()",
    }
)

PURGE_CALLABLE_AUTH_ROUTINES = frozenset(
    {
        "purge_expired_sign_in_transactions()",
        "purge_ended_sessions()",
    }
)

INVOKER_TRIGGER_ROUTINES = frozenset({"forbid_immutable_history_mutation()"})


def _table_privileges(connection: psycopg.Connection, role: str) -> dict[str, frozenset[str]]:
    rows = connection.execute(
        "SELECT c.relname, g.privilege_type"
        " FROM pg_class AS c,"
        " LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) AS g"
        " WHERE c.relnamespace = 'public'::regnamespace"
        " AND c.relkind = 'r'"
        " AND c.relname <> %s"
        " AND g.grantee = %s::regrole",
        (harness.PROBE_TABLE, role),
    ).fetchall()
    result: dict[str, set[str]] = {}
    for table_name, privilege in rows:
        result.setdefault(table_name, set()).add(privilege)
    return {table: frozenset(privs) for table, privs in result.items()}


def test_expected_tables_keys_timestamps_composite_fks_and_no_native_enums(
    worker_admin: psycopg.Connection,
) -> None:
    tables = {
        name
        for (name,) in worker_admin.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> %s",
            (harness.PROBE_TABLE,),
        ).fetchall()
    }
    assert tables == EXPECTED_TABLES

    # No native PostgreSQL enum types (ADR-015, ADR-017).
    enums = worker_admin.execute(
        "SELECT typname FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typtype = 'e'"
    ).fetchall()
    assert enums == []

    # Every surrogate-key table uses uuid + uuidv7() default.
    pk_defaults = dict(
        worker_admin.execute(
            "SELECT table_name, column_default"
            " FROM information_schema.columns"
            " WHERE table_schema = 'public' AND column_name = 'id' AND data_type = 'uuid'"
            " AND table_name <> %s",
            (harness.PROBE_TABLE,),
        ).fetchall()
    )
    assert set(pk_defaults) == TABLES_WITH_UUIDV7_PK
    assert all(default == "uuidv7()" for default in pk_defaults.values())

    # Every timestamp column uses timestamptz (no timestamp without time zone).
    naive_timestamps = worker_admin.execute(
        "SELECT table_name, column_name FROM information_schema.columns"
        " WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'"
    ).fetchall()
    assert naive_timestamps == []

    # D3: memberships.role_id and invitations.role_id are NOT NULL (no membership_roles).
    role_id_nullability = dict(
        worker_admin.execute(
            "SELECT table_name, is_nullable FROM information_schema.columns"
            " WHERE table_schema = 'public' AND column_name = 'role_id'"
            " AND table_name IN ('memberships', 'invitations')"
        ).fetchall()
    )
    assert role_id_nullability == {"memberships": "NO", "invitations": "NO"}

    # Composite (tenant_id, ...) FKs between tenant-owned tables.
    fk_rows = worker_admin.execute(
        "SELECT"
        " c.conrelid::regclass::text,"
        " array_agg(src.attname ORDER BY ord.n),"
        " c.confrelid::regclass::text,"
        " array_agg(dst.attname ORDER BY ord.n)"
        " FROM pg_constraint AS c"
        " CROSS JOIN LATERAL unnest(c.conkey, c.confkey)"
        "   WITH ORDINALITY AS ord(src_num, dst_num, n)"
        " JOIN pg_attribute AS src ON src.attrelid = c.conrelid AND src.attnum = ord.src_num"
        " JOIN pg_attribute AS dst ON dst.attrelid = c.confrelid AND dst.attnum = ord.dst_num"
        " WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace"
        " GROUP BY c.oid, c.conrelid, c.confrelid"
    ).fetchall()
    composite_fks = {
        (src_table, tuple(src_cols), dst_table, tuple(dst_cols))
        for src_table, src_cols, dst_table, dst_cols in fk_rows
        if len(src_cols) > 1
    }
    assert composite_fks == EXPECTED_COMPOSITE_TENANT_FKS

    # identities has UNIQUE (issuer, subject) and UNIQUE (person_id, issuer) (S1, D14).
    identity_uniques = {
        tuple(cols)
        for (cols,) in worker_admin.execute(
            "SELECT array_agg(a.attname ORDER BY ord.n)"
            " FROM pg_constraint AS c"
            " CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS ord(attnum, n)"
            " JOIN pg_attribute AS a ON a.attrelid = c.conrelid AND a.attnum = ord.attnum"
            " WHERE c.conrelid = 'public.identities'::regclass AND c.contype = 'u'"
            " GROUP BY c.oid"
        ).fetchall()
    }
    assert {("issuer", "subject"), ("person_id", "issuer")} <= identity_uniques


def test_every_table_except_alembic_version_has_forced_rls_and_a_policy(
    worker_admin: psycopg.Connection,
) -> None:
    rls_rows = worker_admin.execute(
        "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity,"
        " (SELECT count(*) FROM pg_policies AS p"
        "  WHERE p.schemaname = 'public' AND p.tablename = c.relname)"
        " FROM pg_class AS c"
        " WHERE c.relnamespace = 'public'::regnamespace"
        " AND c.relkind = 'r' AND c.relname <> %s"
        " ORDER BY c.relname",
        (harness.PROBE_TABLE,),
    ).fetchall()
    by_table = {name: (rls, forced, count) for name, rls, forced, count in rls_rows}
    assert set(by_table) == EXPECTED_TABLES
    assert by_table["alembic_version"] == (False, False, 0)
    for table in EXPECTED_TABLES - {"alembic_version"}:
        rls, forced, policy_count = by_table[table]
        assert rls is True, f"{table} lacks ENABLE ROW LEVEL SECURITY"
        assert forced is True, f"{table} lacks FORCE ROW LEVEL SECURITY"
        assert policy_count >= 1, f"{table} has no RLS policy"


def _unbounded_text_columns(connection: psycopg.Connection) -> set[tuple[str, str]]:
    """Each `public` text column no CHECK bounds: `text`, `varchar` of no length, an array."""
    # Catalog probe: each text column, `text` or a `varchar` of no length, beside the CHECK
    # constraints on its table.
    rows = connection.execute(
        "SELECT c.table_name, c.column_name,"
        " coalesce(array_agg(pg_get_constraintdef(k.oid)) FILTER (WHERE k.oid IS NOT NULL),"
        "   ARRAY[]::text[])"
        " FROM information_schema.columns AS c"
        " LEFT JOIN pg_constraint AS k"
        "   ON k.conrelid = format('public.%%I', c.table_name)::regclass AND k.contype = 'c'"
        " WHERE c.table_schema = 'public' AND c.table_name <> %s"
        "   AND (c.data_type = 'text'"
        "     OR (c.data_type = 'character varying' AND c.character_maximum_length IS NULL))"
        " GROUP BY c.table_name, c.column_name",
        (harness.PROBE_TABLE,),
    ).fetchall()
    assert rows, "the probe reads no text column"
    # Catalog probe: a text array, which no bound on its elements' length reads.
    text_arrays = connection.execute(
        "SELECT table_name, column_name FROM information_schema.columns"
        " WHERE table_schema = 'public' AND data_type = 'ARRAY'"
        "   AND udt_name IN ('_text', '_varchar')"
    ).fetchall()
    return {
        (table, column)
        for table, column, definitions in rows
        if not any(bounds_column(column, definition) for definition in definitions)
    } | {(table, column) for table, column in text_arrays}


def test_every_text_column_is_bounded(worker_admin: psycopg.Connection) -> None:
    """STY-130 D5, with no column exempt since CHO-076 bounded the last of them (S2)."""
    assert _unbounded_text_columns(worker_admin) == set()

    # A standing failing case: an unbounded column of each kind is named, one whose CHECK
    # bounds nothing among them (CHO-083 D4), and a bounded one not.
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute(
            "CREATE TABLE public.unbounded (plain text, open varchar, list text[],"
            " checked text CHECK (btrim(checked) <> ''),"
            " bounded text CHECK (char_length(bounded) <= 1))"
        )
        assert _unbounded_text_columns(worker_admin) == {
            ("unbounded", "plain"),
            ("unbounded", "open"),
            ("unbounded", "list"),
            ("unbounded", "checked"),
        }


def _assert_public_routines(worker_admin: psycopg.Connection) -> tuple[set[int], set[int]]:
    """Asserts routine ownership, DEFINER/INVOKER mode, search_path and EXECUTE grants."""
    routine_rows = worker_admin.execute(
        "SELECT oid, oid::regprocedure::text, proowner::regrole::text, prosecdef, proconfig,"
        " coalesce(ARRAY(SELECT CASE WHEN g.grantee = 0 THEN 'PUBLIC'"
        "   ELSE g.grantee::regrole::text END"
        "   FROM aclexplode(coalesce(proacl, acldefault('f', proowner))) AS g"
        "   WHERE g.privilege_type = 'EXECUTE' AND g.grantee <> proowner), ARRAY[]::text[])"
        " FROM pg_proc WHERE pronamespace = 'public'::regnamespace"
        " ORDER BY 2"
    ).fetchall()
    expected_history_routines = (
        APP_CALLABLE_HISTORY_ROUTINES
        | INTERNAL_HISTORY_DEFINER_ROUTINES
        | UNGRANTED_INTERNAL_ROUTINES
        | DEFINER_TRIGGER_ROUTINES
    )
    expected_auth_routines = APP_CALLABLE_AUTH_ROUTINES | PURGE_CALLABLE_AUTH_ROUTINES
    assert {name for _oid, name, *_ in routine_rows} == (
        expected_history_routines | expected_auth_routines | INVOKER_TRIGGER_ROUTINES
    )
    for _oid, name, owner, secdef, config, grantees in routine_rows:
        assert config == ["search_path=pg_catalog, public, pg_temp"], f"{name} config={config}"
        grantee_set = set(grantees)
        assert "PUBLIC" not in grantee_set
        if name in INVOKER_TRIGGER_ROUTINES:
            assert (owner, secdef, grantee_set) == (OWNER_ROLE, False, set())
            continue
        assert secdef is True, f"{name} is not SECURITY DEFINER"
        if name in expected_history_routines:
            assert owner == HISTORY_DEFINER_ROLE, f"{name} owned by {owner}"
            if name in APP_CALLABLE_HISTORY_ROUTINES:
                assert grantee_set == {APP_ROLE}
            elif name in INTERNAL_HISTORY_DEFINER_ROUTINES:
                assert grantee_set == {OWNER_ROLE, AUTH_DEFINER_ROLE, PLATFORM_DEFINER_ROLE}
            else:
                # Triggers and the internal lists and roadmap routines: no grantee at all.
                assert grantee_set == set(), f"{name} granted EXECUTE to {grantee_set}"
        else:
            assert owner == AUTH_DEFINER_ROLE, f"{name} owned by {owner}"
            if name in APP_CALLABLE_AUTH_ROUTINES:
                assert grantee_set == {APP_ROLE}, f"{name} grantees={grantee_set}"
            else:
                assert grantee_set == {PURGE_ROLE}, f"{name} grantees={grantee_set}"
    return (
        {oid for oid, name, *_ in routine_rows if name in expected_history_routines},
        {oid for oid, name, *_ in routine_rows if name in expected_auth_routines},
    )


def test_exact_privileges_and_definer_bounds_after_migration(
    worker_admin: psycopg.Connection,
) -> None:
    app_privs = _table_privileges(worker_admin, APP_ROLE)
    # Every table has an entry, so a new table cannot go unasserted.
    assert set(EXPECTED_APP_PRIVILEGES) == EXPECTED_TABLES
    for table, expected in EXPECTED_APP_PRIVILEGES.items():
        actual = app_privs.get(table, frozenset())
        assert actual == expected, f"roadmaps_app on {table}: {actual} != {expected}"
        assert "TRUNCATE" not in actual
        assert "REFERENCES" not in actual
        assert "TRIGGER" not in actual

    # Every non-SELECT column privilege for roadmaps_app across all public tables.
    col_write_rows = worker_admin.execute(
        "SELECT table_name, privilege_type, column_name"
        " FROM information_schema.column_privileges"
        " WHERE table_schema = 'public' AND table_name <> %s"
        " AND grantee = %s AND privilege_type <> 'SELECT'",
        (harness.PROBE_TABLE, APP_ROLE),
    ).fetchall()
    actual_col_writes: dict[tuple[str, str], set[str]] = {}
    for table_name, priv_type, col_name in col_write_rows:
        actual_col_writes.setdefault((table_name, priv_type), set()).add(col_name)
    assert {
        key: frozenset(cols) for key, cols in actual_col_writes.items()
    } == EXPECTED_APP_COLUMN_WRITE_PRIVILEGES

    # roadmaps_history_definer is strictly append-only on history (D6, D16).
    hist_privs = _table_privileges(worker_admin, HISTORY_DEFINER_ROLE)
    assert hist_privs == EXPECTED_HISTORY_DEFINER_PRIVILEGES
    hist_col_rows = worker_admin.execute(
        "SELECT table_name, privilege_type, column_name"
        " FROM information_schema.column_privileges"
        " WHERE table_schema = 'public' AND grantee = %s AND NOT (table_name = ANY(%s))",
        (HISTORY_DEFINER_ROLE, list(EXPECTED_HISTORY_DEFINER_PRIVILEGES)),
    ).fetchall()
    actual_hist_cols: dict[tuple[str, str], set[str]] = {}
    for table_name, priv_type, col_name in hist_col_rows:
        actual_hist_cols.setdefault((table_name, priv_type), set()).add(col_name)
    assert {
        key: frozenset(cols) for key, cols in actual_hist_cols.items()
    } == EXPECTED_HISTORY_DEFINER_COLUMN_PRIVILEGES

    # roadmaps_auth_definer holds only minimal table/column grants for auth & purge (STY-106).
    auth_privs = _table_privileges(worker_admin, AUTH_DEFINER_ROLE)
    assert auth_privs == EXPECTED_AUTH_DEFINER_PRIVILEGES
    auth_col_writes_rows = worker_admin.execute(
        "SELECT table_name, privilege_type, column_name"
        " FROM information_schema.column_privileges"
        " WHERE table_schema = 'public' AND table_name <> %s"
        " AND grantee = %s AND privilege_type <> 'SELECT'"
        " AND table_name NOT IN ('sessions', 'sign_in_transactions')",
        (harness.PROBE_TABLE, AUTH_DEFINER_ROLE),
    ).fetchall()
    actual_auth_col_writes: dict[tuple[str, str], set[str]] = {}
    for table_name, priv_type, col_name in auth_col_writes_rows:
        actual_auth_col_writes.setdefault((table_name, priv_type), set()).add(col_name)
    assert {
        key: frozenset(cols) for key, cols in actual_auth_col_writes.items()
    } == EXPECTED_AUTH_DEFINER_COLUMN_WRITE_PRIVILEGES

    # Platform definer and platform/purge caller roles hold zero table grants.
    for role in (PLATFORM_DEFINER_ROLE, PLATFORM_ROLE, PURGE_ROLE):
        assert _table_privileges(worker_admin, role) == {}, f"{role} has unexpected table grants"

    expected_history_definer_oids, expected_auth_definer_oids = _assert_public_routines(
        worker_admin
    )

    # S4: verify exact object ownership via pg_shdepend across all object types in this
    # database plus cluster-wide shared objects (excluding pg_default_acl rules created by
    # bootstrap.sql), no CREATE on any database or schema, and exact role-scoped RLS policies.
    owned_query = (
        "SELECT classid::regclass::text, objid FROM pg_shdepend"
        " WHERE refclassid = 'pg_authid'::regclass AND deptype = 'o'"
        " AND classid <> 'pg_default_acl'::regclass"
        " AND dbid IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))"
        " AND refobjid = %s::regrole"
    )
    for role in (*CALLER_ROLES, PLATFORM_DEFINER_ROLE):
        owned_objects = worker_admin.execute(owned_query, (role,)).fetchall()
        assert owned_objects == [], f"{role} owns objects {owned_objects}"

    hist_owned = worker_admin.execute(owned_query, (HISTORY_DEFINER_ROLE,)).fetchall()
    assert {cls for cls, _oid in hist_owned} == {"pg_proc"}
    assert {oid for _cls, oid in hist_owned} == expected_history_definer_oids

    auth_owned = worker_admin.execute(owned_query, (AUTH_DEFINER_ROLE,)).fetchall()
    assert {cls for cls, _oid in auth_owned} == {"pg_proc"}
    assert {oid for _cls, oid in auth_owned} == expected_auth_definer_oids

    for role in (*DEFINER_ROLES, *CALLER_ROLES):
        has_db_create = worker_admin.execute(
            "SELECT bool_or(has_database_privilege(%s, oid, 'CREATE')) FROM pg_database",
            (role,),
        ).fetchone()
        assert has_db_create == (False,), f"{role} holds CREATE on a database"
        has_schema_create = worker_admin.execute(
            "SELECT bool_or(has_schema_privilege(%s, oid, 'CREATE')) FROM pg_namespace",
            (role,),
        ).fetchone()
        assert has_schema_create == (False,), f"{role} holds CREATE on a schema"

    # Exact role-scoped RLS policies for the three definer roles.
    definer_policies = worker_admin.execute(
        "SELECT role_name, tablename, cmd"
        " FROM pg_policies, LATERAL unnest(roles) AS role_name"
        " WHERE schemaname = 'public' AND role_name = ANY(%s)"
        " ORDER BY 1, 2, 3",
        (list(DEFINER_ROLES),),
    ).fetchall()
    assert definer_policies == [
        (AUTH_DEFINER_ROLE, "identities", "SELECT"),
        (AUTH_DEFINER_ROLE, "identities", "UPDATE"),
        (AUTH_DEFINER_ROLE, "people", "SELECT"),
        (AUTH_DEFINER_ROLE, "people", "UPDATE"),
        (AUTH_DEFINER_ROLE, "sessions", "DELETE"),
        (AUTH_DEFINER_ROLE, "sessions", "INSERT"),
        (AUTH_DEFINER_ROLE, "sessions", "SELECT"),
        (AUTH_DEFINER_ROLE, "sessions", "UPDATE"),
        (AUTH_DEFINER_ROLE, "sign_in_transactions", "DELETE"),
        (AUTH_DEFINER_ROLE, "sign_in_transactions", "INSERT"),
        (AUTH_DEFINER_ROLE, "sign_in_transactions", "SELECT"),
        (AUTH_DEFINER_ROLE, "sign_in_transactions", "UPDATE"),
        (HISTORY_DEFINER_ROLE, "categories", "SELECT"),
        (HISTORY_DEFINER_ROLE, "change_set_signoffs", "INSERT"),
        (HISTORY_DEFINER_ROLE, "change_set_signoffs", "SELECT"),
        (HISTORY_DEFINER_ROLE, "change_sets", "INSERT"),
        (HISTORY_DEFINER_ROLE, "change_sets", "SELECT"),
        (HISTORY_DEFINER_ROLE, "change_summaries", "INSERT"),
        (HISTORY_DEFINER_ROLE, "change_summaries", "SELECT"),
        (HISTORY_DEFINER_ROLE, "families", "SELECT"),
        (HISTORY_DEFINER_ROLE, "item_organisations", "SELECT"),
        (HISTORY_DEFINER_ROLE, "item_tags", "SELECT"),
        (HISTORY_DEFINER_ROLE, "organisations", "SELECT"),
        (HISTORY_DEFINER_ROLE, "publications", "SELECT"),
        (HISTORY_DEFINER_ROLE, "roadmap_items", "SELECT"),
        (HISTORY_DEFINER_ROLE, "roadmaps", "SELECT"),
        (HISTORY_DEFINER_ROLE, "roadmaps", "UPDATE"),
        (HISTORY_DEFINER_ROLE, "snapshots", "INSERT"),
        (HISTORY_DEFINER_ROLE, "snapshots", "SELECT"),
        (HISTORY_DEFINER_ROLE, "tags", "SELECT"),
        (HISTORY_DEFINER_ROLE, "tenant_scopes", "SELECT"),
        (HISTORY_DEFINER_ROLE, "tenant_scopes", "UPDATE"),
    ]

    # S4: platform and purge roles hold CONNECT + USAGE and zero table write grants.
    for role in (PLATFORM_ROLE, PURGE_ROLE):
        assert worker_admin.execute(
            "SELECT has_database_privilege(%s, current_database(), 'CONNECT')",
            (role,),
        ).fetchone() == (True,)
        assert worker_admin.execute(
            "SELECT has_schema_privilege(%s, 'public', 'USAGE')",
            (role,),
        ).fetchone() == (True,)


def test_platform_and_purge_logins_have_no_direct_table_or_app_routine_access(
    worker_database: str,
) -> None:
    for url in (harness.platform_url(worker_database), harness.purge_url(worker_database)):
        with psycopg.connect(libpq_url(url)) as conn:
            for stmt in (
                "SELECT 1 FROM public.tenants",
                "SELECT 1 FROM public.roles",
                "SELECT 1 FROM public.platform_audit_log",
                "SELECT 1 FROM public.sessions",
                "SELECT 1 FROM public.sign_in_transactions",
                (
                    "SELECT * FROM public.open_access_change_set("
                    "'k', decode(repeat('00', 32), 'hex'), NULL, NULL)"
                ),
                "SELECT * FROM public.lookup_session(decode(repeat('00', 32), 'hex'))",
                "SELECT * FROM public.revoke_all_person_sessions()",
            ):
                with (
                    conn.transaction(force_rollback=True),
                    pytest.raises(psycopg.errors.InsufficientPrivilege),
                ):
                    conn.execute(stmt.encode())

    # Neither roadmaps_app nor roadmaps_platform may call retention purge routines,
    # and roadmaps_app cannot read sessions or sign_in_transactions directly.
    for url in (harness.app_url(worker_database), harness.platform_url(worker_database)):
        with psycopg.connect(libpq_url(url)) as conn:
            for stmt in (
                "SELECT public.purge_expired_sign_in_transactions()",
                "SELECT public.purge_ended_sessions()",
                "SELECT 1 FROM public.sessions",
                "SELECT 1 FROM public.sign_in_transactions",
            ):
                with (
                    conn.transaction(force_rollback=True),
                    pytest.raises(psycopg.errors.InsufficientPrivilege),
                ):
                    conn.execute(stmt.encode())


@dataclass(frozen=True)
class InvalidInsert:
    statement: str
    params: dict[str, object]
    # The constraint the insert must meet, where a case names it.
    constraint: str | None = None


def _seed_tenant_person_role(
    worker_database: str,
) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID]:
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "dhcw")
        person, identity = seeding.person(
            session, "Aled Jones", issuer="https://accounts.google.com"
        )
        with seeding.access_change_set(session, tenant.id, "seed-role"):
            role = seeding.role(session, tenant.id, "Admin", system_key=ShippedRoleKey.ADMIN)
        session.commit()
        return tenant.id, person.id, identity.id, role.id


def _roadmap_check_cases(tenant_id: uuid.UUID) -> dict[str, InvalidInsert]:
    """Each roadmap CHECK (STY-116 S1): one column set beside an otherwise valid row."""
    base = {
        "short_name": "'Valid'",
        "slug": "'valid'",
        "title_en": "'Valid'",
        "revision": "1",
    }
    cases = {
        "blank roadmap short_name": {"short_name": "' '"},
        "101-char roadmap short_name": {"short_name": f"'{'a' * 101}'"},
        "uppercase roadmap slug": {"slug": "'Valid'"},
        "double-hyphen roadmap slug": {"slug": "'a--b'"},
        "trailing-hyphen roadmap slug": {"slug": "'a-'"},
        "blank roadmap title_en": {"title_en": "''"},
        "blank roadmap title_cy": {"title_cy": "' '"},
        "blank roadmap product_lead": {"product_lead": "' '"},
        "roadmap revision 0": {"revision": "0"},
        "301-char roadmap title_en": {"title_en": f"'{'t' * 301}'"},
        "201-char roadmap product_lead": {"product_lead": f"'{'p' * 201}'"},
        **{
            f"blank roadmap {field}_en": {f"{field}_en": "' '"}
            for field in ("status_label", "vision", "service_description")
        },
        **{
            f"roadmap {field}_cy without English": {f"{field}_cy": "'Cymraeg'"}
            for field in ("status_label", "vision", "service_description")
        },
        **{
            f"blank roadmap {field}_cy": {f"{field}_en": "'English'", f"{field}_cy": "' '"}
            for field in ("status_label", "vision", "service_description")
        },
    }
    invalid: dict[str, InvalidInsert] = {}
    for name, override in cases.items():
        row = {**base, **override}
        invalid[name] = InvalidInsert(
            f"INSERT INTO roadmaps (tenant_id, {', '.join(row)})"  # noqa: S608 - fixed test values
            f" VALUES (%(t)s, {', '.join(row.values())})",
            {"t": tenant_id},
        )
    return invalid


def _publication_check_cases(tenant_id: uuid.UUID) -> dict[str, InvalidInsert]:
    """Each publication CHECK (STY-140 S1), met before any key is checked."""
    published_by, ended_by = uuid.uuid7(), uuid.uuid7()
    statement = (
        "INSERT INTO publications (tenant_id, roadmap_id, snapshot_id,"
        " published_by_change_set_id, published_at, ended_at, ended_by_change_set_id)"
        " VALUES (%(tenant)s, %(roadmap)s, %(snapshot)s, %(published_by)s,"
        " now(), {ended_at}, %(ended_by)s)"
    )
    cases = {
        "publication ended with no change set": (
            "now()",
            None,
            "ck_publications_ended_together",
        ),
        "publication ended by a change set with no time": (
            "NULL",
            ended_by,
            "ck_publications_ended_together",
        ),
        "publication ended before it was published": (
            "now() - interval '1 second'",
            ended_by,
            "ck_publications_ended_after_published",
        ),
        "publication ended by the change set that published it": (
            "now()",
            published_by,
            "ck_publications_ended_by_another_change_set",
        ),
    }
    return {
        name: InvalidInsert(
            statement.format(ended_at=ended_at),
            {
                "tenant": tenant_id,
                "roadmap": uuid.uuid7(),
                "snapshot": uuid.uuid7(),
                "published_by": published_by,
                "ended_by": ended_by_id,
            },
            constraint,
        )
        for name, (ended_at, ended_by_id, constraint) in cases.items()
    }


def _roadmap_scratch_check_cases(
    tenant_id: uuid.UUID, person_id: uuid.UUID
) -> dict[str, InvalidInsert]:
    """Each scratch CHECK but its byte bound, met before any key is checked (STY-143 S1).

    `test_roadmap_scratches.py` holds the byte bound at its edge.
    """
    statement = (
        "INSERT INTO roadmap_scratches (tenant_id, roadmap_id, person_id, schema_version,"
        " base_revision, payload)"
        " VALUES (%(t)s, uuidv7(), %(p)s, {schema_version}, {base_revision}, {payload}::jsonb)"
    )
    cases = {
        "scratch schema_version 0": ("0", "1", "'{}'", "schema_version_positive"),
        "scratch base_revision 0": ("1", "0", "'{}'", "base_revision_positive"),
        **{
            f"scratch {kind} payload": ("1", "1", payload, "payload_object")
            for kind, payload in (("array", "'[]'"), ("string", "'\"a\"'"), ("null", "'null'"))
        },
    }
    return {
        name: InvalidInsert(
            statement.format(schema_version=version, base_revision=revision, payload=payload),
            {"t": tenant_id, "p": person_id},
            f"ck_roadmap_scratches_{constraint}",
        )
        for name, (version, revision, payload, constraint) in cases.items()
    }


def _over_length_cases(
    tenant_id: uuid.UUID, person_id: uuid.UUID, role_id: uuid.UUID
) -> dict[str, InvalidInsert]:
    """A column of each table CHO-076 bounds, one code point past its bound (S1).

    A Welsh letter is two UTF-8 bytes, so a bound counting bytes would refuse sooner.
    """
    ids = {"t": tenant_id, "p": person_id, "r": role_id}
    cases = {
        "tenants": (
            "INSERT INTO tenants (slug, name_en, name_cy) VALUES ('ab', 'Valid', %(v)s)",
            "name_cy",
            "\u0175" * 301,
        ),
        "people": ("INSERT INTO people (display_name) VALUES (%(v)s)", "display_name", "n" * 257),
        "identities": (
            (
                "INSERT INTO identities (person_id, issuer, subject, email)"
                " VALUES (%(p)s, 'https://accounts.google.com', %(v)s, 'a@example.org')"
            ),
            "subject",
            "s" * 256,
        ),
        "sign_in_transactions": (
            (
                "INSERT INTO sign_in_transactions"
                " (state_hash, cookie_token_hash, nonce, code_verifier, provider, issuer,"
                "  purpose, return_path, expires_at)"
                " VALUES (decode(repeat('18', 32), 'hex'), decode(repeat('19', 32), 'hex'),"
                "  'n', 'v', 'google', %(v)s, 'sign-in', '/', now() + interval '10 minutes')"
            ),
            "issuer",
            f"https://{'a' * 2041}",
        ),
        "roles": ("INSERT INTO roles (tenant_id, name) VALUES (%(t)s, %(v)s)", "name", "r" * 101),
        "role_permissions": (
            (
                "INSERT INTO role_permissions (tenant_id, role_id, permission)"
                " VALUES (%(t)s, %(r)s, %(v)s)"
            ),
            "permission",
            f"{'r' * 63}:e",
        ),
        "invitations": (
            (
                "INSERT INTO invitations (tenant_id, email, provider, role_id, token_hash,"
                " invited_by_kind, invited_by_person_id, expires_at)"
                " VALUES (%(t)s, %(v)s, 'google', %(r)s, decode(repeat('1a', 32), 'hex'),"
                " 'person', %(p)s, now() + interval '7 days')"
            ),
            "email",
            f"{'\u0175' * 309}@example.org",
        ),
        "platform_audit_log": (
            (
                "INSERT INTO platform_audit_log (action, actor_kind, actor_ref, target_type,"
                " target_id, reason)"
                " VALUES ('tenant.created', 'platform_job', 'exec-1', 'tenant', %(t)s, %(v)s)"
            ),
            "reason",
            "\u0175" * 1001,
        ),
        "change_sets": (
            (
                "INSERT INTO change_sets (tenant_id, scope, kind, actor_kind, actor_ref,"
                " base_revision, revision, idempotency_key, request_hash)"
                " VALUES (%(t)s, 'access', 'access_change', 'system', 'test', 0, 1, %(v)s,"
                " decode(repeat('1b', 32), 'hex'))"
            ),
            "idempotency_key",
            "k" * 129,
        ),
        "change_summaries": (
            (
                "INSERT INTO change_summaries (tenant_id, change_set_id, entity_type, entity_id,"
                " action, new_value)"
                " VALUES (%(t)s, uuidv7(), %(v)s, uuidv7(), 'added', '{}'::jsonb)"
            ),
            "entity_type",
            "e" * 65,
        ),
        "change_set_signoffs": (
            (
                "INSERT INTO change_set_signoffs (tenant_id, change_set_id, signed_off_xid)"
                " VALUES (%(t)s, uuidv7(), %(v)s)"
            ),
            "signed_off_xid",
            "1" * 33,
        ),
        "roadmaps": (
            (
                "INSERT INTO roadmaps (tenant_id, short_name, slug, title_en, revision)"
                " VALUES (%(t)s, 'Valid', %(v)s, 'Valid', 1)"
            ),
            "slug",
            "a" * 1001,
        ),
    }
    return {
        f"over-length {table} {column}": InvalidInsert(
            statement, {**ids, "v": value}, f"ck_{table}_{column}_max_length"
        )
        for table, (statement, column, value) in cases.items()
    }


def test_check_constraints_reject_invalid_values(
    database_url: str,  # noqa: ARG001 - requests table teardown after test
    worker_admin: psycopg.Connection,
    worker_database: str,
) -> None:
    tenant_id, person_id, identity_id, role_id = _seed_tenant_person_role(worker_database)

    # Raw SQL: each statement is the insert whose CHECK refusal the case asserts.

    invalid_cases: dict[str, InvalidInsert] = {
        "uppercase tenant slug": InvalidInsert(
            "INSERT INTO tenants (slug, name_en) VALUES (%(slug)s, 'Name')",
            {"slug": "DHCW"},
        ),
        "single-char tenant slug": InvalidInsert(
            "INSERT INTO tenants (slug, name_en) VALUES (%(slug)s, 'Name')",
            {"slug": "a"},
        ),
        "leading-hyphen tenant slug": InvalidInsert(
            "INSERT INTO tenants (slug, name_en) VALUES (%(slug)s, 'Name')",
            {"slug": "-dhcw"},
        ),
        "double-hyphen tenant slug": InvalidInsert(
            "INSERT INTO tenants (slug, name_en) VALUES (%(slug)s, 'Name')",
            {"slug": "a--b"},
        ),
        "64-char tenant slug": InvalidInsert(
            "INSERT INTO tenants (slug, name_en) VALUES (%(slug)s, 'Name')",
            {"slug": "a" * 64},
        ),
        "blank tenant name_en": InvalidInsert(
            "INSERT INTO tenants (slug, name_en) VALUES ('ab', '   ')",
            {},
        ),
        "blank tenant name_cy": InvalidInsert(
            "INSERT INTO tenants (slug, name_en, name_cy) VALUES ('ab', 'Valid', '   ')",
            {},
        ),
        "raw non-URL Google issuer (D14)": InvalidInsert(
            "INSERT INTO identities (person_id, issuer, subject, email)"
            " VALUES (%(p)s, 'accounts.google.com', 'sub-1', 'a@example.org')",
            {"p": person_id},
        ),
        "invalid role system_key": InvalidInsert(
            "INSERT INTO roles (tenant_id, name, system_key) VALUES (%(t)s, 'Owner', 'owner')",
            {"t": tenant_id},
        ),
        "invalid permission format": InvalidInsert(
            "INSERT INTO role_permissions (tenant_id, role_id, permission)"
            " VALUES (%(t)s, %(r)s, 'NOT_VALID')",
            {"t": tenant_id, "r": role_id},
        ),
        "unknown invitation provider": InvalidInsert(
            "INSERT INTO invitations (tenant_id, email, provider, role_id, token_hash,"
            " invited_by_kind, invited_by_person_id, expires_at)"
            " VALUES (%(t)s, 'a@example.org', 'github', %(r)s, %(h)s, 'person', %(p)s,"
            " now() + interval '7 days')",
            {"t": tenant_id, "r": role_id, "h": b"\x02" * 32, "p": person_id},
        ),
        "short invitation token_hash": InvalidInsert(
            "INSERT INTO invitations (tenant_id, email, provider, role_id, token_hash,"
            " invited_by_kind, invited_by_person_id, expires_at)"
            " VALUES (%(t)s, 'a@example.org', 'google', %(r)s, %(h)s, 'person', %(p)s,"
            " now() + interval '7 days')",
            {"t": tenant_id, "r": role_id, "h": b"\x02" * 16, "p": person_id},
        ),
        "person invitation with platform execution id": InvalidInsert(
            "INSERT INTO invitations (tenant_id, email, provider, role_id, token_hash,"
            " invited_by_kind, invited_by_person_id, issued_by_platform_execution_id, expires_at)"
            " VALUES (%(t)s, 'a@example.org', 'google', %(r)s, %(h)s, 'person', %(p)s, 'exec-1',"
            " now() + interval '7 days')",
            {"t": tenant_id, "r": role_id, "h": b"\x03" * 32, "p": person_id},
        ),
        "platform invitation without execution id": InvalidInsert(
            "INSERT INTO invitations (tenant_id, email, provider, role_id, token_hash,"
            " invited_by_kind, expires_at)"
            " VALUES (%(t)s, 'a@example.org', 'google', %(r)s, %(h)s, 'platform_job',"
            " now() + interval '7 days')",
            {"t": tenant_id, "r": role_id, "h": b"\x04" * 32},
        ),
        "revoked invitation with NULL revoked_by_kind (3VL guard)": InvalidInsert(
            "INSERT INTO invitations (tenant_id, email, provider, role_id, token_hash,"
            " invited_by_kind, invited_by_person_id, expires_at,"
            " revoked_at, revoked_by_kind, revoked_by_person_id)"
            " VALUES (%(t)s, 'a@example.org', 'google', %(r)s, %(h)s, 'person', %(p)s,"
            " now() + interval '7 days', now(), NULL, %(p)s)",
            {"t": tenant_id, "r": role_id, "h": b"\x0a" * 32, "p": person_id},
        ),
        "invitation both revoked and redeemed": InvalidInsert(
            "INSERT INTO invitations (tenant_id, email, provider, role_id, token_hash,"
            " invited_by_kind, invited_by_person_id, expires_at,"
            " revoked_at, revoked_by_kind, revoked_by_person_id,"
            " redeemed_at, redeemed_by_person_id)"
            " VALUES (%(t)s, 'a@example.org', 'google', %(r)s, %(h)s, 'person', %(p)s,"
            " now() + interval '7 days', now(), 'person', %(p)s, now(), %(p)s)",
            {"t": tenant_id, "r": role_id, "h": b"\x05" * 32, "p": person_id},
        ),
        "platform_audit_log person actor with actor_ref": InvalidInsert(
            "INSERT INTO platform_audit_log (action, actor_kind, actor_person_id, actor_ref,"
            " target_type, target_id)"
            " VALUES ('person.created', 'person', %(p)s, 'exec-1', 'person', %(p)s)",
            {"p": person_id},
        ),
        "platform_audit_log non-object details": InvalidInsert(
            "INSERT INTO platform_audit_log (action, actor_kind, actor_ref,"
            " target_type, target_id, details)"
            " VALUES ('tenant.created', 'platform_job', 'exec-1', 'tenant', %(t)s, '[]'::jsonb)",
            {"t": tenant_id},
        ),
        "change_sets invalid revision increment": InvalidInsert(
            "INSERT INTO change_sets (tenant_id, scope, kind, actor_kind, actor_ref,"
            " base_revision, revision, idempotency_key, request_hash)"
            " VALUES (%(t)s, 'access', 'access_change', 'system', 'test', 0, 2, 'bad-rev', %(h)s)",
            {"t": tenant_id, "h": b"\x06" * 32},
        ),
        "invitation exceeds 7-day max lifetime": InvalidInsert(
            "INSERT INTO invitations (tenant_id, email, provider, role_id, token_hash,"
            " invited_by_kind, invited_by_person_id, expires_at)"
            " VALUES (%(t)s, 'a@example.org', 'google', %(r)s, %(h)s, 'person', %(p)s,"
            " now() + interval '8 days')",
            {"t": tenant_id, "r": role_id, "h": b"\x0b" * 32, "p": person_id},
        ),
        "change_sets roadmap scope without scope_id": InvalidInsert(
            "INSERT INTO change_sets (tenant_id, scope, scope_id, kind, actor_kind, actor_ref,"
            " base_revision, revision, idempotency_key, request_hash)"
            " VALUES (%(t)s, 'roadmap', NULL, 'save', 'system', 'test', 0, 1, 'bad-scope', %(h)s)",
            {"t": tenant_id, "h": b"\x07" * 32},
        ),
        "blank family name_en": InvalidInsert(
            "INSERT INTO families (tenant_id, name_en, colour) VALUES (%(t)s, ' ', '#000000')",
            {"t": tenant_id},
        ),
        "blank family name_cy": InvalidInsert(
            "INSERT INTO families (tenant_id, name_en, name_cy, colour)"
            " VALUES (%(t)s, 'Valid', ' ', '#000000')",
            {"t": tenant_id},
        ),
        "uppercase family colour": InvalidInsert(
            "INSERT INTO families (tenant_id, name_en, colour) VALUES (%(t)s, 'Valid', '#ABCDEF')",
            {"t": tenant_id},
        ),
        "short family colour": InvalidInsert(
            "INSERT INTO families (tenant_id, name_en, colour) VALUES (%(t)s, 'Valid', '#abc')",
            {"t": tenant_id},
        ),
        "blank category name_en": InvalidInsert(
            "INSERT INTO categories (tenant_id, name_en) VALUES (%(t)s, '')",
            {"t": tenant_id},
        ),
        "blank category name_cy": InvalidInsert(
            "INSERT INTO categories (tenant_id, name_en, name_cy) VALUES (%(t)s, 'Valid', ' ')",
            {"t": tenant_id},
        ),
        **_roadmap_check_cases(tenant_id),
        **_publication_check_cases(tenant_id),
        **_roadmap_scratch_check_cases(tenant_id, person_id),
        **_over_length_cases(tenant_id, person_id, role_id),
        "sessions short token_hash": InvalidInsert(
            "INSERT INTO sessions (token_hash, person_id, identity_id, provider,"
            " idle_expires_at, absolute_expires_at)"
            " VALUES (%(h)s, %(p)s, %(i)s, 'google',"
            " now() + interval '1 hour', now() + interval '10 hours')",
            {"h": b"\x01" * 16, "p": person_id, "i": identity_id},
        ),
        "sessions idle past absolute": InvalidInsert(
            "INSERT INTO sessions (token_hash, person_id, identity_id, provider,"
            " idle_expires_at, absolute_expires_at)"
            " VALUES (%(h)s, %(p)s, %(i)s, 'google',"
            " now() + interval '5 hours', now() + interval '4 hours')",
            {"h": b"\x0c" * 32, "p": person_id, "i": identity_id},
        ),
        "sessions absolute over 10 hours": InvalidInsert(
            "INSERT INTO sessions (token_hash, person_id, identity_id, provider,"
            " idle_expires_at, absolute_expires_at)"
            " VALUES (%(h)s, %(p)s, %(i)s, 'google',"
            " now() + interval '1 hour', now() + interval '12 hours')",
            {"h": b"\x0d" * 32, "p": person_id, "i": identity_id},
        ),
        "sign_in_transactions invalid purpose": InvalidInsert(
            "INSERT INTO sign_in_transactions"
            " (state_hash, cookie_token_hash, nonce, code_verifier, provider, issuer,"
            "  purpose, return_path, expires_at)"
            " VALUES (%(s)s, %(c)s, 'n', 'v', 'google', 'https://accounts.google.com',"
            "  'other', '/', now() + interval '10 minutes')",
            {"s": b"\x0e" * 32, "c": b"\x0f" * 32},
        ),
        "sign_in_transactions redeem without invitation_id": InvalidInsert(
            "INSERT INTO sign_in_transactions"
            " (state_hash, cookie_token_hash, nonce, code_verifier, provider, issuer,"
            "  purpose, return_path, expires_at)"
            " VALUES (%(s)s, %(c)s, 'n', 'v', 'google', 'https://accounts.google.com',"
            "  'redeem', '/', now() + interval '10 minutes')",
            {"s": b"\x10" * 32, "c": b"\x11" * 32},
        ),
        "sign_in_transactions link without initiating session/person": InvalidInsert(
            "INSERT INTO sign_in_transactions"
            " (state_hash, cookie_token_hash, nonce, code_verifier, provider, issuer,"
            "  purpose, return_path, expires_at)"
            " VALUES (%(s)s, %(c)s, 'n', 'v', 'google', 'https://accounts.google.com',"
            "  'link', '/', now() + interval '10 minutes')",
            {"s": b"\x12" * 32, "c": b"\x13" * 32},
        ),
        "sign_in_transactions non-relative return_path": InvalidInsert(
            "INSERT INTO sign_in_transactions"
            " (state_hash, cookie_token_hash, nonce, code_verifier, provider, issuer,"
            "  purpose, return_path, expires_at)"
            " VALUES (%(s)s, %(c)s, 'n', 'v', 'google', 'https://accounts.google.com',"
            "  'sign-in', 'https://evil.example', now() + interval '10 minutes')",
            {"s": b"\x14" * 32, "c": b"\x15" * 32},
        ),
        "sign_in_transactions exceeds max lifetime": InvalidInsert(
            "INSERT INTO sign_in_transactions"
            " (state_hash, cookie_token_hash, nonce, code_verifier, provider, issuer,"
            "  purpose, return_path, expires_at)"
            " VALUES (%(s)s, %(c)s, 'n', 'v', 'google', 'https://accounts.google.com',"
            "  'sign-in', '/', now() + interval '1 hour')",
            {"s": b"\x16" * 32, "c": b"\x17" * 32},
        ),
    }

    for case_name, case in invalid_cases.items():
        with (
            worker_admin.transaction(force_rollback=True),
            pytest.raises(psycopg.errors.CheckViolation) as exc_info,
        ):
            worker_admin.execute(case.statement.encode(), case.params)
        assert exc_info.value.diag.constraint_name is not None, case_name
        if case.constraint is not None:
            assert exc_info.value.diag.constraint_name == case.constraint, case_name


def test_partial_unique_indexes_allow_ended_rejoin_and_custom_roles_while_enforcing_uniqueness(
    database_url: str,  # noqa: ARG001 - requests table teardown after test
    worker_admin: psycopg.Connection,
    worker_database: str,
) -> None:
    tenant_id, person_id, _identity_id, role_id = _seed_tenant_person_role(worker_database)

    # Raw SQL: the inserts are the subject, each one the index admits or refuses, inside
    # a psycopg transaction each block rolls back, under a change set opened on it.
    # D13: duplicate system_key per tenant fails; multiple NULL system_key custom roles succeed.
    with worker_admin.transaction(force_rollback=True):
        harness.open_access_change_set(worker_admin, tenant_id, "uniq-roles")
        worker_admin.execute(
            "INSERT INTO roles (tenant_id, name, system_key) VALUES (%s, 'Custom 1', NULL),"
            " (%s, 'Custom 2', NULL)",
            (tenant_id, tenant_id),
        )
        with pytest.raises(psycopg.errors.UniqueViolation):
            worker_admin.execute(
                "INSERT INTO roles (tenant_id, name, system_key) VALUES (%s, 'Admin 2', 'admin')",
                (tenant_id,),
            )

    # D8: two active memberships for one (tenant, person) fail; ended + active succeeds.
    with worker_admin.transaction(force_rollback=True):
        harness.open_access_change_set(worker_admin, tenant_id, "uniq-members")
        worker_admin.execute(
            "INSERT INTO memberships (tenant_id, person_id, role_id, ended_at)"
            " VALUES (%s, %s, %s, now() - interval '1 day')",
            (tenant_id, person_id, role_id),
        )
        worker_admin.execute(
            "INSERT INTO memberships (tenant_id, person_id, role_id) VALUES (%s, %s, %s)",
            (tenant_id, person_id, role_id),
        )
        with pytest.raises(psycopg.errors.UniqueViolation):
            worker_admin.execute(
                "INSERT INTO memberships (tenant_id, person_id, role_id) VALUES (%s, %s, %s)",
                (tenant_id, person_id, role_id),
            )
