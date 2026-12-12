"""Bind a pending invitation at sign-in and redeem it atomically (STY-173 S3).

The new last argument of create_sign_in_transaction defaults to NULL so the previous
API can still start ordinary sign-ins during deployment. Replace the old signature in
the same migration transaction to avoid ambiguous overloads. 0018 supplies the pending
test and its reads. 0002 and 0003 already allow access sign-off and session creation.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import APP_ROLE, AUTH_DEFINER_ROLE

revision: str = "0019_invitation_redemption"
down_revision: str | None = "0018_invitation_lookup"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

START_ARGS: Final = "bytea, bytea, text, text, text, text, text, text, uuid, uuid, uuid, integer"
ROUTINES: Final = (
    f"public.create_sign_in_transaction({START_ARGS}, bytea)",
    "public.redeem_invitation(uuid, text, text, text, text, text, bytea)",
)


def upgrade() -> None:
    op.execute(
        "GRANT SELECT (id, email), UPDATE (redeemed_at, redeemed_by_person_id, updated_at)"
        f" ON public.invitations TO {AUTH_DEFINER_ROLE}"
    )
    op.execute(
        "CREATE POLICY auth_definer_update ON public.invitations"
        f" FOR UPDATE TO {AUTH_DEFINER_ROLE} USING (true) WITH CHECK (true)"
    )
    for table, grant in (
        ("memberships", "INSERT (tenant_id, person_id, role_id)"),
        ("people", "INSERT (display_name)"),
        ("identities", "INSERT (person_id, issuer, subject, email, last_sign_in_at)"),
        ("platform_audit_log", "INSERT"),
    ):
        op.execute(f"GRANT {grant} ON public.{table} TO {AUTH_DEFINER_ROLE}")
        op.execute(
            f"CREATE POLICY auth_definer_insert ON public.{table}"
            f" FOR INSERT TO {AUTH_DEFINER_ROLE} WITH CHECK (true)"
        )

    with ddl.as_role(AUTH_DEFINER_ROLE):
        op.execute(f"DROP FUNCTION public.create_sign_in_transaction({START_ARGS})")
    ddl.create_routines(revision)
    ddl.revoke_from_public(*ROUTINES)
    for routine in ROUTINES:
        op.execute(f"GRANT EXECUTE ON FUNCTION {routine} TO {APP_ROLE}")
    ddl.hand_over(AUTH_DEFINER_ROLE, *ROUTINES)


def downgrade() -> None:
    raise UpgradeOnlyError
