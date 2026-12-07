"""Each CHECK constraint takes the name its model gives it, `ck_<table>_<name>` (DEF-045 D1).

Revisions `0002`, `0004`, `0005` and `0006` passed Alembic CHECK constraints' full names
(`ck_roadmaps_slug_format`), and the naming convention prefixed them again
(`ck_roadmaps_ck_roadmaps_slug_format`). This renames each of those 60 constraints to the
name in `NAMING_CONVENTION` (ADR-017 _Schema conventions_), as the models declare it. No
name before or after reaches PostgreSQL's 63 bytes, so none is cut short.

A rename changes only the catalog: no row is checked again and no table rewritten. The
version before this one, which serves while a deploy migrates, names no CHECK constraint:
it maps only unique violations by name (`services/unique_violations.py`), and its logs
report whichever name PostgreSQL gives.
"""

from collections.abc import Sequence

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError

revision: str = "0014_check_constraint_names"
down_revision: str | None = "0013_roadmap_item_id_check"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Each table's doubled CHECK constraints, by the bare name the convention prefixes.
DOUBLED: dict[str, tuple[str, ...]] = {
    "tenants": ("name_cy_non_blank", "name_en_non_blank", "slug_format"),
    "people": ("display_name_non_blank",),
    "identities": ("email_non_blank", "issuer_canonical_url", "subject_non_blank"),
    "platform_audit_log": (
        "action_format",
        "actor_exclusive",
        "actor_kind",
        "details_object",
        "reason_non_blank",
        "target_type_format",
    ),
    "tenant_scopes": ("revision_non_negative", "scope"),
    "roles": ("name_non_blank", "system_key"),
    "role_permissions": ("permission_format",),
    "invitations": (
        "email_non_blank",
        "expires_after_created",
        "invited_by_kind",
        "inviter_exclusive",
        "max_lifetime",
        "not_revoked_and_redeemed",
        "provider",
        "redemption_pair",
        "revoked_by_kind",
        "revoker_exclusive",
        "token_hash_sha256",
    ),
    "change_sets": (
        "actor_exclusive",
        "actor_kind",
        "base_revision_non_negative",
        "idempotency_key_non_blank",
        "kind",
        "note_non_blank",
        "request_hash_sha256",
        "revision_increments_by_one",
        "scope",
        "scope_id_matches_scope",
    ),
    "change_summaries": ("action", "action_payload", "entity_type_format"),
    "families": ("colour_format", "name_cy_non_blank", "name_en_non_blank"),
    "categories": ("name_cy_non_blank", "name_en_non_blank"),
    "roadmaps": (
        "product_lead_non_blank",
        "revision_positive",
        "service_description_cy_needs_en",
        "service_description_en_non_blank",
        "short_name_max_length",
        "short_name_non_blank",
        "slug_format",
        "status_label_cy_needs_en",
        "status_label_en_non_blank",
        "title_cy_non_blank",
        "title_en_non_blank",
        "vision_cy_needs_en",
        "vision_en_non_blank",
    ),
}


def upgrade() -> None:
    for table, names in DOUBLED.items():
        for name in names:
            op.execute(
                f"ALTER TABLE {table}"
                f" RENAME CONSTRAINT ck_{table}_ck_{table}_{name} TO ck_{table}_{name}"
            )


def downgrade() -> None:
    raise UpgradeOnlyError
