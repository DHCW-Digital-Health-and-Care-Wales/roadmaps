"""S1 & S4: schema tables, constraints, forced RLS, exact privileges and definer bounds.

Verifies the migrated PostgreSQL 18 catalog directly against ADR-015, ADR-017, ADR-018,
ADR-019 and STY-103 D1-D16.
"""

import uuid
from collections.abc import Mapping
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
    SCRATCH_DEFINER_ROLE,
    SITE_READER_ROLE,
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
        "key",
        "abbreviation_en",
        "abbreviation_cy",
        "short_name_en",
        "short_name_cy",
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
    # A category's key and position are inserted, never updated (STY-157 D8).
    ("categories", "INSERT"): frozenset(
        {
            "id",
            "tenant_id",
            "key",
            "position",
            "name_en",
            "name_cy",
            "retired_at",
            "created_at",
            "updated_at",
        }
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
    # As families and categories (STY-130 D3), an organisation's key too (DEF-065 S2).
    ("organisations", "INSERT"): ORGANISATION_COLUMNS,
    ("organisations", "UPDATE"): ORGANISATION_COLUMNS - {"id", "tenant_id", "key", "created_at"},
    ("tags", "INSERT"): TAG_COLUMNS,
    ("tags", "UPDATE"): TAG_COLUMNS - {"id", "tenant_id", "created_at"},
    # An item's keys never change, and a link is added or removed alone (STY-135 S2).
    ("roadmap_items", "INSERT"): ROADMAP_ITEM_COLUMNS,
    ("roadmap_items", "UPDATE"): ROADMAP_ITEM_COLUMNS
    - {"id", "tenant_id", "roadmap_id", "created_at"},
    ("item_tags", "INSERT"): ITEM_TAG_COLUMNS,
    ("item_organisations", "INSERT"): ITEM_ORGANISATION_COLUMNS,
    # Inserted active by its keys, so `published_at` is `clock_timestamp()`, and only ended
    # (STY-140 S1, DEF-053).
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
    ("categories", "SELECT"): frozenset(
        {"id", "tenant_id", "key", "position", "name_en", "name_cy", "retired_at"}
    ),
    ("organisations", "SELECT"): ORGANISATION_COLUMNS - {"created_at", "updated_at"},
    # Never `tags`, which no snapshot holds (CHO-134 S1).
    # What a roadmap snapshot holds of its items (STY-135 S2, S4).
    ("roadmap_items", "SELECT"): ROADMAP_ITEM_COLUMNS - {"created_at", "updated_at"},
    ("item_tags", "SELECT"): ITEM_TAG_COLUMNS - {"id", "created_at"},
    ("item_organisations", "SELECT"): ITEM_ORGANISATION_COLUMNS - {"id", "created_at"},
    # What sign-off reads to hold the publication invariants (STY-140 S1, S2).
    ("publications", "SELECT"): PUBLICATION_COLUMNS - {"published_at"},
}

# What a published roadmap shows, and the revision `/ready` reads, all the public read
# may see (STY-157 S5): every other table, `memberships` among them, grants it nothing.
EXPECTED_SITE_READER_PRIVILEGES: dict[str, frozenset[str]] = {
    table: frozenset({"SELECT"})
    for table in (
        "publications",
        "snapshots",
        "families",
        "categories",
        "organisations",
        "tags",
        "alembic_version",
    )
}
EXPECTED_SITE_READER_COLUMN_PRIVILEGES: dict[tuple[str, str], frozenset[str]] = {
    ("tenants", "SELECT"): frozenset({"id", "slug", "name_en", "name_cy"}),
}

EXPECTED_AUTH_DEFINER_PRIVILEGES: dict[str, frozenset[str]] = {
    "platform_audit_log": frozenset({"INSERT"}),
    "invitations": frozenset({"DELETE"}),
    "people": frozenset({"SELECT"}),
    "identities": frozenset({"SELECT"}),
    "sessions": frozenset({"SELECT", "INSERT", "UPDATE", "DELETE"}),
    "sign_in_transactions": frozenset({"SELECT", "INSERT", "UPDATE", "DELETE"}),
}

EXPECTED_AUTH_DEFINER_COLUMN_PRIVILEGES: dict[tuple[str, str], frozenset[str]] = {
    # Purge reuses id and the terminal timestamps. Only redemption reads email.
    ("invitations", "SELECT"): frozenset(
        {
            "id",
            "email",
            "tenant_id",
            "role_id",
            "token_hash",
            "provider",
            "invited_by_kind",
            "invited_by_person_id",
            "expires_at",
            "revoked_at",
            "redeemed_at",
        }
    ),
    ("tenants", "SELECT"): frozenset({"id", "slug", "name_en", "name_cy"}),
    ("roles", "SELECT"): frozenset({"id", "tenant_id", "name", "system_key"}),
    ("role_permissions", "SELECT"): frozenset({"tenant_id", "role_id", "permission"}),
    ("memberships", "SELECT"): frozenset({"tenant_id", "person_id", "role_id", "ended_at"}),
    ("invitations", "UPDATE"): frozenset({"redeemed_at", "redeemed_by_person_id", "updated_at"}),
    ("memberships", "INSERT"): frozenset({"tenant_id", "person_id", "role_id"}),
    # A platform-issued Admin invitation promotes an active member (STY-104 D10).
    ("memberships", "UPDATE"): frozenset({"role_id", "updated_at"}),
    ("roadmap_assignments", "SELECT"): frozenset(
        {"id", "tenant_id", "roadmap_id", "person_id", "ended_at", "updated_at"}
    ),
    ("roadmap_assignments", "UPDATE"): frozenset({"ended_at", "updated_at"}),
    ("people", "INSERT"): frozenset({"display_name"}),
    ("identities", "INSERT"): frozenset(
        {"person_id", "issuer", "subject", "email", "last_sign_in_at"}
    ),
    ("people", "UPDATE"): frozenset({"display_name", "updated_at"}),
    ("identities", "UPDATE"): frozenset({"email", "last_sign_in_at", "updated_at"}),
}

# PostgreSQL grants `DELETE` on a whole table alone (STY-259 S4).
EXPECTED_PLATFORM_DEFINER_PRIVILEGES: dict[str, frozenset[str]] = {
    "identities": frozenset({"DELETE"}),
}
# The columns the platform's routines write, and those they read, revoke and look people
# up by (STY-104 S1, STY-263 S1, STY-259 S5).
EXPECTED_PLATFORM_DEFINER_COLUMN_PRIVILEGES: dict[tuple[str, str], frozenset[str]] = {
    ("tenants", "INSERT"): frozenset({"id", "slug", "name_en", "name_cy"}),
    ("tenant_scopes", "INSERT"): frozenset({"tenant_id", "scope"}),
    ("roles", "INSERT"): frozenset({"id", "tenant_id", "name", "system_key"}),
    ("role_permissions", "INSERT"): frozenset({"tenant_id", "role_id", "permission"}),
    ("invitations", "INSERT"): frozenset(
        {
            "id",
            "tenant_id",
            "email",
            "provider",
            "role_id",
            "token_hash",
            "invited_by_kind",
            "issued_by_platform_execution_id",
            "expires_at",
        }
    ),
    ("platform_audit_log", "INSERT"): frozenset(
        {
            "action",
            "actor_kind",
            "actor_ref",
            "target_type",
            "target_id",
            "reason",
            "details",
        }
    ),
    ("platform_audit_log", "SELECT"): frozenset({"action", "actor_ref"}),
    ("tenants", "SELECT"): frozenset({"id", "slug"}),
    ("roles", "SELECT"): frozenset({"id", "tenant_id", "name", "system_key"}),
    ("people", "SELECT"): frozenset({"id", "display_name", "disabled_at"}),
    ("people", "UPDATE"): frozenset({"disabled_at", "updated_at"}),
    # Never the subject (STY-259 D5).
    ("identities", "SELECT"): frozenset(
        {"id", "person_id", "issuer", "email", "linked_at", "last_sign_in_at"}
    ),
    ("memberships", "SELECT"): frozenset(
        {"id", "tenant_id", "person_id", "role_id", "created_at", "ended_at"}
    ),
    ("sessions", "SELECT"): frozenset({"id", "person_id", "identity_id", "revoked_at"}),
    ("sessions", "UPDATE"): frozenset({"revoked_at"}),
    ("tenant_scopes", "SELECT"): frozenset({"tenant_id", "scope"}),
    # To lock a tenant's access: its policy admits no update.
    ("tenant_scopes", "UPDATE"): frozenset({"updated_at"}),
    ("invitations", "SELECT"): frozenset(
        {
            "id",
            "tenant_id",
            "email",
            "provider",
            "token_hash",
            "invited_by_person_id",
            "expires_at",
            "revoked_at",
            "redeemed_at",
        }
    ),
    ("invitations", "UPDATE"): frozenset(
        {"revoked_at", "revoked_by_kind", "revoked_by_platform_execution_id", "updated_at"}
    ),
}

# A scratch's keys, never its payload, and what the deletion routines check: the caller's
# open access change set and the person's edit right (STY-166 D2).
EXPECTED_SCRATCH_DEFINER_PRIVILEGES: dict[str, frozenset[str]] = {
    "roadmap_scratches": frozenset({"DELETE"}),
}
EXPECTED_SCRATCH_DEFINER_COLUMN_PRIVILEGES: dict[tuple[str, str], frozenset[str]] = {
    ("roadmap_scratches", "SELECT"): frozenset({"tenant_id", "roadmap_id", "person_id"}),
    ("change_sets", "SELECT"): frozenset(
        {"id", "tenant_id", "scope", "actor_kind", "actor_person_id", "opened_xid"}
    ),
    ("change_set_signoffs", "SELECT"): frozenset({"tenant_id", "change_set_id"}),
    ("memberships", "SELECT"): frozenset({"tenant_id", "person_id", "role_id", "ended_at"}),
    ("role_permissions", "SELECT"): frozenset({"tenant_id", "role_id", "permission"}),
    ("roadmap_assignments", "SELECT"): frozenset(
        {"tenant_id", "roadmap_id", "person_id", "ended_at"}
    ),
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

# Only the owner opens or signs off a lists or roadmap change set without a person: the
# temporary Sheets import, run as `roadmaps_migrator` switched to `roadmaps_owner`
# (STY-165 S1, ADR-015 _STY-165 amendments_). No caller role does (STY-115 D7, STY-116
# D8); the person-scoped sign-offs call the internal ones as their owner (STY-127).
OWNER_CALLABLE_INTERNAL_ROUTINES = frozenset(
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
            "bytea,bytea,text,text,text,text,text,text,uuid,uuid,uuid,integer,bytea)"
        ),
        "consume_sign_in_transaction(bytea,bytea[],text,text)",
        "lookup_sign_in_identity(text,text)",
        # Previews a valid pending invitation by its token's hash, writing nothing (STY-172).
        "lookup_invitation(bytea)",
        "redeem_invitation(uuid,text,text,text,text,text,bytea)",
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
        "purge_invitations()",
    }
)

# Each deletes another person's scratches inside the caller's open access change set,
# only where that person can no longer edit (STY-166 D7).
APP_CALLABLE_SCRATCH_ROUTINES = frozenset(
    {
        "delete_person_uneditable_scratches(uuid)",
        "delete_person_roadmap_scratch(uuid,uuid)",
    }
)

INVOKER_TRIGGER_ROUTINES = frozenset({"forbid_immutable_history_mutation()"})


PLATFORM_CALLABLE_ROUTINES = frozenset(
    {
        "create_tenant(text,text,text,text,jsonb,text,text,bytea,bytea,text)",
        "invite_admin(text,text,text,text,bytea,bytea,text)",
        "revoke_invitation(text,text,uuid,text,bytea,text)",
        "lookup_person(text,uuid,text,text,text)",
        "disable_person(text,uuid,text,text,bytea,text)",
        "enable_person(text,uuid,text,text,text)",
        "remove_identity(text,uuid,text,text,text,text)",
    }
)


# What the platform's own routines share, and nothing else may call.
INTERNAL_PLATFORM_ROUTINES = frozenset(
    {
        "revoke_open_invitations_internal(text,uuid,text,uuid,text,text,uuid)",
        "identity_provider_internal(text)",
        "find_people_internal(uuid,text,text)",
        "find_person_to_change_internal(text,text,uuid,text,text)",
        "lock_person_to_change_internal(uuid,text,text,uuid,text,text)",
        "person_inviting_tenants_internal(uuid)",
        "person_access_tenants_internal(uuid)",
    }
)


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


def _column_privileges(
    connection: psycopg.Connection, role: str, table_grants: Mapping[str, frozenset[str]]
) -> dict[tuple[str, str], frozenset[str]]:
    """Only privileges granted per column, excluding those implied by table grants."""
    rows = connection.execute(
        "SELECT table_name, privilege_type, column_name"
        " FROM information_schema.column_privileges"
        " WHERE table_schema = 'public' AND grantee = %s AND table_name <> %s",
        (role, harness.PROBE_TABLE),
    ).fetchall()
    result: dict[tuple[str, str], set[str]] = {}
    for table_name, privilege, column_name in rows:
        if privilege not in table_grants.get(table_name, ()):
            result.setdefault((table_name, privilege), set()).add(column_name)
    return {key: frozenset(columns) for key, columns in result.items()}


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


def test_every_list_s_summary_trigger_is_on(worker_admin: psycopg.Connection) -> None:
    # A lists sign-off decides by the summaries whether to store a snapshot, and they are a
    # tag's only history (CHO-134 S1). `O`: on for every session but a replica's.
    triggers = worker_admin.execute(
        "SELECT tgrelid::regclass::text, tgname, tgenabled::text FROM pg_trigger"
        " WHERE tgfoid = 'public.record_lists_change_summary()'::regprocedure ORDER BY 1"
    ).fetchall()
    assert triggers == [
        (table, f"trg_{table}_02_lists_summary", "O")
        for table in ("categories", "families", "organisations", "tags")
    ]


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


def _assert_public_routines(worker_admin: psycopg.Connection) -> dict[str, set[int]]:
    """Asserts routine ownership, DEFINER/INVOKER mode, search_path and EXECUTE grants.

    Returns the oids of the routines each definer role owns.
    """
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
        | OWNER_CALLABLE_INTERNAL_ROUTINES
        | DEFINER_TRIGGER_ROUTINES
    )
    expected_platform_routines = PLATFORM_CALLABLE_ROUTINES | INTERNAL_PLATFORM_ROUTINES
    expected_auth_routines = APP_CALLABLE_AUTH_ROUTINES | PURGE_CALLABLE_AUTH_ROUTINES
    assert {name for _oid, name, *_ in routine_rows} == (
        expected_history_routines
        | expected_auth_routines
        | APP_CALLABLE_SCRATCH_ROUTINES
        | expected_platform_routines
        | INVOKER_TRIGGER_ROUTINES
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
            elif name in OWNER_CALLABLE_INTERNAL_ROUTINES:
                assert grantee_set == {OWNER_ROLE}, f"{name} grantees={grantee_set}"
            else:
                # Triggers: no grantee at all.
                assert grantee_set == set(), f"{name} granted EXECUTE to {grantee_set}"
        elif name in APP_CALLABLE_SCRATCH_ROUTINES:
            assert owner == SCRATCH_DEFINER_ROLE, f"{name} owned by {owner}"
            assert grantee_set == {APP_ROLE}, f"{name} grantees={grantee_set}"
        elif name in expected_platform_routines:
            assert owner == PLATFORM_DEFINER_ROLE, f"{name} owned by {owner}"
            callers = {PLATFORM_ROLE} if name in PLATFORM_CALLABLE_ROUTINES else set()
            assert grantee_set == callers, f"{name} grantees={grantee_set}"
        else:
            assert owner == AUTH_DEFINER_ROLE, f"{name} owned by {owner}"
            if name in APP_CALLABLE_AUTH_ROUTINES:
                # `invite_admin` shares the lookup's valid-pending test (STY-104 D15).
                also = {PLATFORM_DEFINER_ROLE} if name == "lookup_invitation(bytea)" else set()
                assert grantee_set == {APP_ROLE, *also}, f"{name} grantees={grantee_set}"
            else:
                assert grantee_set == {PURGE_ROLE}, f"{name} grantees={grantee_set}"
    owned_by = {
        HISTORY_DEFINER_ROLE: expected_history_routines,
        AUTH_DEFINER_ROLE: expected_auth_routines,
        SCRATCH_DEFINER_ROLE: APP_CALLABLE_SCRATCH_ROUTINES,
        PLATFORM_DEFINER_ROLE: expected_platform_routines,
    }
    return {
        role: {oid for oid, name, *_ in routine_rows if name in routines}
        for role, routines in owned_by.items()
    }


def test_exact_privileges_and_definer_bounds_after_migration(
    worker_admin: psycopg.Connection,
) -> None:
    # The maps below read named roles only. No other role holds a grant on a relation or
    # a column in `public`: not `PUBLIC` (grantee 0), whose grants every login inherits.
    acl_grantees = worker_admin.execute(
        "SELECT CASE g.grantee WHEN 0 THEN 'PUBLIC' ELSE g.grantee::regrole::text END"
        " FROM pg_class AS c, aclexplode(c.relacl) AS g"
        " WHERE c.relnamespace = 'public'::regnamespace AND c.relname <> %(probe)s"
        " UNION"
        " SELECT CASE g.grantee WHEN 0 THEN 'PUBLIC' ELSE g.grantee::regrole::text END"
        " FROM pg_attribute AS a"
        " JOIN pg_class AS c ON c.oid = a.attrelid, aclexplode(a.attacl) AS g"
        " WHERE c.relnamespace = 'public'::regnamespace AND c.relname <> %(probe)s",
        {"probe": harness.PROBE_TABLE},
    ).fetchall()
    assert {grantee for (grantee,) in acl_grantees} == {
        OWNER_ROLE,
        APP_ROLE,
        HISTORY_DEFINER_ROLE,
        AUTH_DEFINER_ROLE,
        SCRATCH_DEFINER_ROLE,
        PLATFORM_DEFINER_ROLE,
        SITE_READER_ROLE,
    }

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
    assert (
        _column_privileges(worker_admin, HISTORY_DEFINER_ROLE, hist_privs)
        == EXPECTED_HISTORY_DEFINER_COLUMN_PRIVILEGES
    )

    # roadmaps_auth_definer holds only minimal table/column grants for auth & purge (STY-106).
    auth_privs = _table_privileges(worker_admin, AUTH_DEFINER_ROLE)
    assert auth_privs == EXPECTED_AUTH_DEFINER_PRIVILEGES
    assert (
        _column_privileges(worker_admin, AUTH_DEFINER_ROLE, auth_privs)
        == EXPECTED_AUTH_DEFINER_COLUMN_PRIVILEGES
    )

    # roadmaps_scratch_definer deletes scratches and reads their keys alone (STY-166 D2).
    scratch_privs = _table_privileges(worker_admin, SCRATCH_DEFINER_ROLE)
    assert scratch_privs == EXPECTED_SCRATCH_DEFINER_PRIVILEGES
    assert (
        _column_privileges(worker_admin, SCRATCH_DEFINER_ROLE, scratch_privs)
        == EXPECTED_SCRATCH_DEFINER_COLUMN_PRIVILEGES
    )

    # roadmaps_site_reader only reads, and of `tenants` four columns (STY-157 S5).
    site_reader_privs = _table_privileges(worker_admin, SITE_READER_ROLE)
    assert site_reader_privs == EXPECTED_SITE_READER_PRIVILEGES
    assert (
        _column_privileges(worker_admin, SITE_READER_ROLE, site_reader_privs)
        == EXPECTED_SITE_READER_COLUMN_PRIVILEGES
    )

    # roadmaps_platform_definer holds only what its routines read and write, by column.
    platform_privs = _table_privileges(worker_admin, PLATFORM_DEFINER_ROLE)
    assert platform_privs == EXPECTED_PLATFORM_DEFINER_PRIVILEGES
    assert (
        _column_privileges(worker_admin, PLATFORM_DEFINER_ROLE, platform_privs)
        == EXPECTED_PLATFORM_DEFINER_COLUMN_PRIVILEGES
    )

    # The platform and purge caller roles hold zero table grants.
    for role in (PLATFORM_ROLE, PURGE_ROLE):
        assert _table_privileges(worker_admin, role) == {}, f"{role} has unexpected table grants"
        assert _column_privileges(worker_admin, role, {}) == {}, (
            f"{role} has unexpected column grants"
        )

    definer_routine_oids = _assert_public_routines(worker_admin)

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
    for role in CALLER_ROLES:
        owned_objects = worker_admin.execute(owned_query, (role,)).fetchall()
        assert owned_objects == [], f"{role} owns objects {owned_objects}"

    for role, routine_oids in definer_routine_oids.items():
        owned = worker_admin.execute(owned_query, (role,)).fetchall()
        assert {cls for cls, _oid in owned} == {"pg_proc"}, f"{role} owns {owned}"
        assert {oid for _cls, oid in owned} == routine_oids, f"{role} owns {owned}"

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

    # Exact role-scoped RLS policies for the definer roles.
    definer_policies = worker_admin.execute(
        "SELECT role_name, tablename, cmd"
        " FROM pg_policies, LATERAL unnest(roles) AS role_name"
        " WHERE schemaname = 'public' AND role_name = ANY(%s)"
        " ORDER BY 1, 2, 3",
        (list(DEFINER_ROLES),),
    ).fetchall()
    assert definer_policies == [
        (AUTH_DEFINER_ROLE, "identities", "INSERT"),
        (AUTH_DEFINER_ROLE, "identities", "SELECT"),
        (AUTH_DEFINER_ROLE, "identities", "UPDATE"),
        (AUTH_DEFINER_ROLE, "invitations", "DELETE"),
        (AUTH_DEFINER_ROLE, "invitations", "SELECT"),
        (AUTH_DEFINER_ROLE, "invitations", "UPDATE"),
        (AUTH_DEFINER_ROLE, "memberships", "INSERT"),
        (AUTH_DEFINER_ROLE, "memberships", "SELECT"),
        (AUTH_DEFINER_ROLE, "memberships", "UPDATE"),
        (AUTH_DEFINER_ROLE, "people", "INSERT"),
        (AUTH_DEFINER_ROLE, "people", "SELECT"),
        (AUTH_DEFINER_ROLE, "people", "UPDATE"),
        (AUTH_DEFINER_ROLE, "platform_audit_log", "INSERT"),
        (AUTH_DEFINER_ROLE, "roadmap_assignments", "SELECT"),
        (AUTH_DEFINER_ROLE, "roadmap_assignments", "UPDATE"),
        (AUTH_DEFINER_ROLE, "role_permissions", "SELECT"),
        (AUTH_DEFINER_ROLE, "roles", "SELECT"),
        (AUTH_DEFINER_ROLE, "sessions", "DELETE"),
        (AUTH_DEFINER_ROLE, "sessions", "INSERT"),
        (AUTH_DEFINER_ROLE, "sessions", "SELECT"),
        (AUTH_DEFINER_ROLE, "sessions", "UPDATE"),
        (AUTH_DEFINER_ROLE, "sign_in_transactions", "DELETE"),
        (AUTH_DEFINER_ROLE, "sign_in_transactions", "INSERT"),
        (AUTH_DEFINER_ROLE, "sign_in_transactions", "SELECT"),
        (AUTH_DEFINER_ROLE, "sign_in_transactions", "UPDATE"),
        (AUTH_DEFINER_ROLE, "tenants", "SELECT"),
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
        (HISTORY_DEFINER_ROLE, "tenant_scopes", "SELECT"),
        (HISTORY_DEFINER_ROLE, "tenant_scopes", "UPDATE"),
        (PLATFORM_DEFINER_ROLE, "identities", "DELETE"),
        (PLATFORM_DEFINER_ROLE, "identities", "SELECT"),
        (PLATFORM_DEFINER_ROLE, "invitations", "INSERT"),
        (PLATFORM_DEFINER_ROLE, "invitations", "SELECT"),
        (PLATFORM_DEFINER_ROLE, "invitations", "UPDATE"),
        (PLATFORM_DEFINER_ROLE, "memberships", "SELECT"),
        (PLATFORM_DEFINER_ROLE, "people", "SELECT"),
        (PLATFORM_DEFINER_ROLE, "people", "UPDATE"),
        (PLATFORM_DEFINER_ROLE, "platform_audit_log", "INSERT"),
        (PLATFORM_DEFINER_ROLE, "platform_audit_log", "SELECT"),
        (PLATFORM_DEFINER_ROLE, "role_permissions", "INSERT"),
        (PLATFORM_DEFINER_ROLE, "roles", "INSERT"),
        (PLATFORM_DEFINER_ROLE, "roles", "SELECT"),
        (PLATFORM_DEFINER_ROLE, "sessions", "SELECT"),
        (PLATFORM_DEFINER_ROLE, "sessions", "UPDATE"),
        (PLATFORM_DEFINER_ROLE, "tenant_scopes", "INSERT"),
        (PLATFORM_DEFINER_ROLE, "tenant_scopes", "SELECT"),
        (PLATFORM_DEFINER_ROLE, "tenant_scopes", "UPDATE"),
        (PLATFORM_DEFINER_ROLE, "tenants", "INSERT"),
        (PLATFORM_DEFINER_ROLE, "tenants", "SELECT"),
        (SCRATCH_DEFINER_ROLE, "roadmap_scratches", "DELETE"),
        (SCRATCH_DEFINER_ROLE, "roadmap_scratches", "SELECT"),
    ]

    # The auth definer changes only an active membership or assignment, and reads ended
    # ones, as PostgreSQL checks the updated row against `SELECT` policies (STY-104 D10).
    assert worker_admin.execute(
        "SELECT tablename, cmd, qual, with_check FROM pg_policies"
        " WHERE schemaname = 'public' AND roles = ARRAY[%s]::name[]"
        " AND tablename = ANY(%s) AND cmd <> 'INSERT' ORDER BY 1, 2",
        (AUTH_DEFINER_ROLE, ["memberships", "roadmap_assignments"]),
    ).fetchall() == [
        ("memberships", "SELECT", "true", None),
        ("memberships", "UPDATE", "(ended_at IS NULL)", "true"),
        ("roadmap_assignments", "SELECT", "true", None),
        ("roadmap_assignments", "UPDATE", "(ended_at IS NULL)", "true"),
    ]

    # The platform definer revokes an open invitation, as a platform job (STY-263 S1), and
    # a session, and locks a tenant's access without updating it (STY-259 S2).
    assert worker_admin.execute(
        "SELECT tablename, qual, with_check FROM pg_policies"
        " WHERE schemaname = 'public' AND roles = ARRAY[%s]::name[]"
        " AND cmd = 'UPDATE' ORDER BY 1",
        (PLATFORM_DEFINER_ROLE,),
    ).fetchall() == [
        (
            "invitations",
            "((revoked_at IS NULL) AND (redeemed_at IS NULL))",
            "((revoked_at IS NOT NULL) AND (revoked_by_kind = 'platform_job'::text))",
        ),
        ("people", "true", "true"),
        ("sessions", "(revoked_at IS NULL)", "(revoked_at IS NOT NULL)"),
        ("tenant_scopes", "(scope = 'access'::text)", "false"),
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
                "SELECT 1 FROM public.people",
                "SELECT 1 FROM public.identities",
                "SELECT 1 FROM public.memberships",
                "SELECT 1 FROM public.platform_audit_log",
                "SELECT 1 FROM public.invitations",
                "DELETE FROM public.invitations",
                "SELECT 1 FROM public.sessions",
                "SELECT 1 FROM public.sign_in_transactions",
                (
                    "SELECT * FROM public.open_access_change_set("
                    "'k', decode(repeat('00', 32), 'hex'), NULL, NULL)"
                ),
                "SELECT * FROM public.lookup_session(decode(repeat('00', 32), 'hex'))",
                "SELECT * FROM public.lookup_invitation(decode(repeat('00', 32), 'hex'))",
                "SELECT * FROM public.redeem_invitation(NULL,NULL,NULL,NULL,NULL,NULL,NULL)",
                "SELECT * FROM public.revoke_all_person_sessions()",
                "SELECT public.delete_person_uneditable_scratches(NULL)",
                "SELECT public.delete_person_roadmap_scratch(NULL, NULL)",
            ):
                with (
                    conn.transaction(force_rollback=True),
                    pytest.raises(psycopg.errors.InsufficientPrivilege),
                ):
                    conn.execute(stmt.encode())

    # Neither roadmaps_app nor roadmaps_purge may call a platform routine (STY-104 S1,
    # STY-263 S1, STY-259 S5).
    for url in (harness.app_url(worker_database), harness.purge_url(worker_database)):
        with psycopg.connect(libpq_url(url)) as conn:
            for stmt in (
                "SELECT public.create_tenant(" + "NULL, " * 9 + "NULL)",
                "SELECT public.invite_admin(" + "NULL, " * 6 + "NULL)",
                "SELECT public.revoke_invitation(" + "NULL, " * 5 + "NULL)",
                "SELECT public.lookup_person(" + "NULL, " * 4 + "NULL)",
                "SELECT public.disable_person(" + "NULL, " * 5 + "NULL)",
                "SELECT public.enable_person(" + "NULL, " * 4 + "NULL)",
                "SELECT public.remove_identity(" + "NULL, " * 5 + "NULL)",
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
                "SELECT public.purge_invitations()",
                "SELECT 1 FROM public.sessions",
                "SELECT 1 FROM public.sign_in_transactions",
            ):
                with (
                    conn.transaction(force_rollback=True),
                    pytest.raises(psycopg.errors.InsufficientPrivilege),
                ):
                    conn.execute(stmt.encode())


def _seed_tenant_person_role(worker_database: str) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID]:
    with harness.admin_session(worker_database) as session:
        tenant = seeding.tenant(session, "dhcw")
        person, _identity = seeding.person(session, "Aled Jones")
        with seeding.access_change_set(session, tenant.id, "seed-role"):
            role = seeding.role(session, tenant.id, "Admin", system_key=ShippedRoleKey.ADMIN)
        session.commit()
        return tenant.id, person.id, role.id


def test_partial_unique_indexes_allow_ended_rejoin_and_custom_roles_while_enforcing_uniqueness(
    database_url: str,  # noqa: ARG001 - requests table teardown after test
    worker_admin: psycopg.Connection,
    worker_database: str,
) -> None:
    tenant_id, person_id, role_id = _seed_tenant_person_role(worker_database)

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
