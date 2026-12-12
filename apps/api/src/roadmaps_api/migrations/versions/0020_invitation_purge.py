"""Purge spent and expired invitations through the retention job alone (STY-174).

0003, 0018 and 0019 already grant the definer the reads and policies it needs.
0002 exempts its invitation deletes from the access guard and summary triggers.
The application may set `revoked_at`, which now starts the retention clock, so it may
no longer predate the invitation: a revocation brings a purge forward by no more than the
invitation's lifetime.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import AUTH_DEFINER_ROLE, PURGE_ROLE

revision: str = "0020_invitation_purge"
down_revision: str | None = "0019_invitation_redemption"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PURGE_ROUTINE: Final = "public.purge_invitations()"


def upgrade() -> None:
    op.create_check_constraint(
        "revoked_after_created", "invitations", "revoked_at IS NULL OR revoked_at >= created_at"
    )
    op.execute(f"GRANT DELETE ON public.invitations TO {AUTH_DEFINER_ROLE}")
    op.execute(
        "CREATE POLICY auth_definer_delete ON public.invitations"
        f" FOR DELETE TO {AUTH_DEFINER_ROLE} USING (true)"
    )
    ddl.create_routines(revision)
    ddl.revoke_from_public(PURGE_ROUTINE)
    op.execute(f"GRANT EXECUTE ON FUNCTION {PURGE_ROUTINE} TO {PURGE_ROLE}")
    ddl.hand_over(AUTH_DEFINER_ROLE, PURGE_ROUTINE)


def downgrade() -> None:
    raise UpgradeOnlyError
