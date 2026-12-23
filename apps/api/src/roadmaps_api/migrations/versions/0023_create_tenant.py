"""Create a tenant, its shipped roles and its first Admin invitation (STY-104 S1).

`public.create_tenant`, in `0023_create_tenant.sql`, is the first routine of
`roadmaps_platform_definer`, and `roadmaps_platform` alone may execute it. The definer
gains `INSERT` on only the columns the routine writes, and reads only which execution
has already created a tenant, so an execution applies once (D15).

A tenant's slug is never one of the editor's own root path segments, which
`/#/<slug>/…` would collide with (D5, D13).

The version before this one, which serves while a deploy migrates, creates no tenant and
never calls the routine. No hosted tenant holds a reserved slug: only hosted `dev` has
tenants, seeded afresh on every start, none so named.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import PLATFORM_DEFINER_ROLE, PLATFORM_ROLE

revision: str = "0023_create_tenant"
down_revision: str | None = "0022_platform_admin_promotion"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CREATE_TENANT: Final = (
    "public.create_tenant(text, text, text, text, jsonb, text, text, bytea, bytea, text)"
)
# The columns the routine writes, by table.
DEFINER_INSERTS: Final = {
    "tenants": ("id", "slug", "name_en", "name_cy"),
    "tenant_scopes": ("tenant_id", "scope"),
    "roles": ("id", "tenant_id", "name", "system_key"),
    "role_permissions": ("tenant_id", "role_id", "permission"),
    "invitations": (
        "id",
        "tenant_id",
        "email",
        "provider",
        "role_id",
        "token_hash",
        "invited_by_kind",
        "issued_by_platform_execution_id",
        "expires_at",
    ),
    "platform_audit_log": (
        "action",
        "actor_kind",
        "actor_ref",
        "target_type",
        "target_id",
        "reason",
        "details",
    ),
}


def upgrade() -> None:
    op.create_check_constraint(
        "slug_not_reserved",
        "tenants",
        "slug NOT IN ('account', 'api', 'auth', 'families', 'invitations', 'roadmaps', 'sign-in')",
    )
    for table, columns in DEFINER_INSERTS.items():
        op.execute(
            f"GRANT INSERT ({', '.join(columns)}) ON public.{table} TO {PLATFORM_DEFINER_ROLE}"
        )
        op.execute(
            f"CREATE POLICY platform_definer_insert ON public.{table}"
            f" FOR INSERT TO {PLATFORM_DEFINER_ROLE} WITH CHECK (true)"
        )
    op.execute(
        f"GRANT SELECT (action, actor_ref) ON public.platform_audit_log TO {PLATFORM_DEFINER_ROLE}"
    )
    op.execute(
        "CREATE POLICY platform_definer_select ON public.platform_audit_log"
        f" FOR SELECT TO {PLATFORM_DEFINER_ROLE} USING (true)"
    )
    ddl.create_routines(revision)
    ddl.revoke_from_public(CREATE_TENANT)
    op.execute(f"GRANT EXECUTE ON FUNCTION {CREATE_TENANT} TO {PLATFORM_ROLE}")
    ddl.hand_over(PLATFORM_DEFINER_ROLE, CREATE_TENANT)


def downgrade() -> None:
    raise UpgradeOnlyError
