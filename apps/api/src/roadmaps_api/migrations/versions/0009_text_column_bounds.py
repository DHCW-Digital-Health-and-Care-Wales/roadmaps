"""Length bounds on the `text` columns that predate STY-130's (CHO-076 S1).

Bounds each of the 35 `text` columns on `tenants`, `people`, `identities`,
`sign_in_transactions`, `roles`, `role_permissions`, `invitations`, `platform_audit_log`,
`change_sets`, `change_summaries`, `change_set_signoffs` and `roadmaps` that STY-130 left
on its legacy allow-list, by a `char_length` CHECK counting code points, as the wire's
bounds and the list tables' do. A nullable column is bounded behind `col IS NULL OR`, so
a NULL still passes. Each constraint takes its bare name, `<column>_max_length`, and
Alembic adds the convention's `ck_<table>_` prefix (DEF-045).

No stored value can stop it: the only hosted database, `dev`'s, is an in-memory sidecar
seeded on every start (ADR-017 _EPC-023 amendments_), whose seed fits these bounds. The
version before this one writes nothing past them through its routes, whose wire bounds
are these or tighter, nor in the values it makes itself (nonces, transaction IDs, column
and table names). Only a provider's over-length sign-in claim, which this version refuses
or drops before it reaches the database (S3), would fail that version's write, and only
on a database it shares with this one, which none does yet.
"""

from collections.abc import Sequence

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError

revision: str = "0009_text_column_bounds"
down_revision: str | None = "0008_organisations_and_tags"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Each table's columns and their bound in code points; True marks a nullable column.
BOUNDS: dict[str, tuple[tuple[str, int, bool], ...]] = {
    "tenants": (("name_en", 300, False), ("name_cy", 300, True)),
    "people": (("display_name", 256, False),),
    "identities": (("issuer", 2048, False), ("subject", 255, False), ("email", 320, False)),
    "sign_in_transactions": (
        ("issuer", 2048, False),
        ("nonce", 256, False),
        ("code_verifier", 256, False),
    ),
    "roles": (("name", 100, False),),
    "role_permissions": (("permission", 64, False),),
    "invitations": (
        ("email", 320, False),
        ("issued_by_platform_execution_id", 256, True),
        ("revoked_by_platform_execution_id", 256, True),
    ),
    "platform_audit_log": (
        ("action", 64, False),
        ("actor_ref", 256, True),
        ("target_type", 64, False),
        ("reason", 1000, True),
    ),
    "change_sets": (
        ("actor_ref", 256, True),
        ("idempotency_key", 128, False),
        ("note", 1000, True),
        ("opened_xid", 32, False),
    ),
    "change_summaries": (("entity_type", 64, False), ("field", 64, True)),
    "change_set_signoffs": (("signed_off_xid", 32, False),),
    "roadmaps": (
        ("slug", 1000, False),
        ("title_en", 300, False),
        ("title_cy", 300, True),
        ("status_label_en", 100, True),
        ("status_label_cy", 100, True),
        ("product_lead", 200, True),
        ("vision_en", 2000, True),
        ("vision_cy", 2000, True),
        ("service_description_en", 4000, True),
        ("service_description_cy", 4000, True),
    ),
}


def upgrade() -> None:
    for table, columns in BOUNDS.items():
        for column, bound, nullable in columns:
            check = f"char_length({column}) <= {bound}"
            op.create_check_constraint(
                f"{column}_max_length",
                table,
                f"{column} IS NULL OR {check}" if nullable else check,
            )


def downgrade() -> None:
    raise UpgradeOnlyError
