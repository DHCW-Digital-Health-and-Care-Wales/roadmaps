"""Issue a tenant's replacement Admin invitation, and revoke any open one (STY-263).

`public.invite_admin` and `public.revoke_invitation`, in `0024_platform_invitations.sql`,
join `create_tenant` as routines of `roadmaps_platform_definer`, which `roadmaps_platform`
alone may execute; `revoke_open_invitations_internal`, which both call, is the definer's
alone. The definer gains the reads they need and one write: revoking an open
invitation as a platform job. It may also execute `public.lookup_invitation`, so the
valid-pending test stays in one place in SQL (STY-104 D15).

The version before this one, which serves while a deploy migrates, calls neither routine;
its own invitation writes take the same access lock.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import AUTH_DEFINER_ROLE, PLATFORM_DEFINER_ROLE, PLATFORM_ROLE

revision: str = "0024_platform_invitations"
down_revision: str | None = "0023_create_tenant"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

REVOKE_INTERNAL: Final = (
    "public.revoke_open_invitations_internal(text, uuid, text, uuid, text, text)"
)
ROUTINES: Final = (
    "public.invite_admin(text, text, text, text, bytea, bytea, text)",
    "public.revoke_invitation(text, text, uuid, text, bytea, text)",
)
# The columns the routines read, by table.
DEFINER_READS: Final = {
    "tenants": ("id", "slug"),
    "roles": ("id", "tenant_id", "system_key"),
    "invitations": (
        "id",
        "tenant_id",
        "email",
        "provider",
        "token_hash",
        "expires_at",
        "revoked_at",
        "redeemed_at",
    ),
}


def upgrade() -> None:
    for table, columns in DEFINER_READS.items():
        op.execute(
            f"GRANT SELECT ({', '.join(columns)}) ON public.{table} TO {PLATFORM_DEFINER_ROLE}"
        )
        op.execute(
            f"CREATE POLICY platform_definer_select ON public.{table}"
            f" FOR SELECT TO {PLATFORM_DEFINER_ROLE} USING (true)"
        )
    op.execute(
        "GRANT UPDATE (revoked_at, revoked_by_kind, revoked_by_platform_execution_id, updated_at)"
        f" ON public.invitations TO {PLATFORM_DEFINER_ROLE}"
    )
    op.execute(
        "CREATE POLICY platform_definer_update ON public.invitations"
        f" FOR UPDATE TO {PLATFORM_DEFINER_ROLE}"
        " USING (revoked_at IS NULL AND redeemed_at IS NULL)"
        " WITH CHECK (revoked_at IS NOT NULL AND revoked_by_kind = 'platform_job')"
    )
    with ddl.as_role(AUTH_DEFINER_ROLE):
        op.execute(
            f"GRANT EXECUTE ON FUNCTION public.lookup_invitation(bytea) TO {PLATFORM_DEFINER_ROLE}"
        )
    ddl.create_routines(revision)
    ddl.revoke_from_public(REVOKE_INTERNAL, *ROUTINES)
    op.execute(f"GRANT EXECUTE ON FUNCTION {', '.join(ROUTINES)} TO {PLATFORM_ROLE}")
    ddl.hand_over(PLATFORM_DEFINER_ROLE, REVOKE_INTERNAL, *ROUTINES)


def downgrade() -> None:
    raise UpgradeOnlyError
