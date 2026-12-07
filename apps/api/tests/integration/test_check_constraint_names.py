"""No new CHECK constraint carries its `ck_<table>_` prefix twice (ADR-017 _Schema conventions_).

A revision that passes Alembic the full name (`name="ck_roadmaps_slug_format"`) gets the
prefix again from the naming convention, and the models-to-migrations drift check compares
no CHECK constraints, so only the migrated catalog shows it.
"""

import re
from typing import Final

import psycopg

# DEF-045: the doubled names revisions `0002`, `0004`, `0005` and `0006` made, left as they
# are until it settles whether to rename them. Never add to it: pass Alembic the bare name
# instead (`name="slug_format"`). Remove a name once a revision renames it.
LEGACY_DOUBLED: Final[frozenset[str]] = frozenset(
    {
        "ck_categories_ck_categories_name_cy_non_blank",
        "ck_categories_ck_categories_name_en_non_blank",
        "ck_change_sets_ck_change_sets_actor_exclusive",
        "ck_change_sets_ck_change_sets_actor_kind",
        "ck_change_sets_ck_change_sets_base_revision_non_negative",
        "ck_change_sets_ck_change_sets_idempotency_key_non_blank",
        "ck_change_sets_ck_change_sets_kind",
        "ck_change_sets_ck_change_sets_note_non_blank",
        "ck_change_sets_ck_change_sets_request_hash_sha256",
        "ck_change_sets_ck_change_sets_revision_increments_by_one",
        "ck_change_sets_ck_change_sets_scope",
        "ck_change_sets_ck_change_sets_scope_id_matches_scope",
        "ck_change_summaries_ck_change_summaries_action",
        "ck_change_summaries_ck_change_summaries_action_payload",
        "ck_change_summaries_ck_change_summaries_entity_type_format",
        "ck_families_ck_families_colour_format",
        "ck_families_ck_families_name_cy_non_blank",
        "ck_families_ck_families_name_en_non_blank",
        "ck_identities_ck_identities_email_non_blank",
        "ck_identities_ck_identities_issuer_canonical_url",
        "ck_identities_ck_identities_subject_non_blank",
        "ck_invitations_ck_invitations_email_non_blank",
        "ck_invitations_ck_invitations_expires_after_created",
        "ck_invitations_ck_invitations_invited_by_kind",
        "ck_invitations_ck_invitations_inviter_exclusive",
        "ck_invitations_ck_invitations_max_lifetime",
        "ck_invitations_ck_invitations_not_revoked_and_redeemed",
        "ck_invitations_ck_invitations_provider",
        "ck_invitations_ck_invitations_redemption_pair",
        "ck_invitations_ck_invitations_revoked_by_kind",
        "ck_invitations_ck_invitations_revoker_exclusive",
        "ck_invitations_ck_invitations_token_hash_sha256",
        "ck_people_ck_people_display_name_non_blank",
        "ck_platform_audit_log_ck_platform_audit_log_action_format",
        "ck_platform_audit_log_ck_platform_audit_log_actor_exclusive",
        "ck_platform_audit_log_ck_platform_audit_log_actor_kind",
        "ck_platform_audit_log_ck_platform_audit_log_details_object",
        "ck_platform_audit_log_ck_platform_audit_log_reason_non_blank",
        "ck_platform_audit_log_ck_platform_audit_log_target_type_format",
        "ck_roadmaps_ck_roadmaps_product_lead_non_blank",
        "ck_roadmaps_ck_roadmaps_revision_positive",
        "ck_roadmaps_ck_roadmaps_service_description_cy_needs_en",
        "ck_roadmaps_ck_roadmaps_service_description_en_non_blank",
        "ck_roadmaps_ck_roadmaps_short_name_max_length",
        "ck_roadmaps_ck_roadmaps_short_name_non_blank",
        "ck_roadmaps_ck_roadmaps_slug_format",
        "ck_roadmaps_ck_roadmaps_status_label_cy_needs_en",
        "ck_roadmaps_ck_roadmaps_status_label_en_non_blank",
        "ck_roadmaps_ck_roadmaps_title_cy_non_blank",
        "ck_roadmaps_ck_roadmaps_title_en_non_blank",
        "ck_roadmaps_ck_roadmaps_vision_cy_needs_en",
        "ck_roadmaps_ck_roadmaps_vision_en_non_blank",
        "ck_role_permissions_ck_role_permissions_permission_format",
        "ck_roles_ck_roles_name_non_blank",
        "ck_roles_ck_roles_system_key",
        "ck_tenant_scopes_ck_tenant_scopes_revision_non_negative",
        "ck_tenant_scopes_ck_tenant_scopes_scope",
        "ck_tenants_ck_tenants_name_cy_non_blank",
        "ck_tenants_ck_tenants_name_en_non_blank",
        "ck_tenants_ck_tenants_slug_format",
    }
)


def _doubled_check_names(connection: psycopg.Connection) -> set[str]:
    # Catalog probe: each CHECK constraint on a `public` table, beside its table's name.
    rows = connection.execute(
        "SELECT c.conrelid::regclass::text, c.conname FROM pg_constraint AS c"
        " WHERE c.contype = 'c' AND c.connamespace = 'public'::regnamespace"
    ).fetchall()
    assert rows, "the probe reads no CHECK constraint"
    # A name past 63 bytes is cut short, so only the repeated prefix's start is matched.
    return {name for table, name in rows if re.match(f"ck_{re.escape(table)}_ck_", name)}


def test_no_new_check_constraint_doubles_its_prefix(worker_admin: psycopg.Connection) -> None:
    doubled = _doubled_check_names(worker_admin)

    assert doubled - LEGACY_DOUBLED == set(), "pass Alembic the CHECK constraint's bare name"
    assert LEGACY_DOUBLED - doubled == set(), "remove each renamed constraint from the list"
