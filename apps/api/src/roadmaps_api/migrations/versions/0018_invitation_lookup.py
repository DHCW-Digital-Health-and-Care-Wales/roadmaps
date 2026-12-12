"""The invitation lookup definer and only the reads it needs (STY-172 S2).

Whoever holds an invitation's token previews it, signed out, without redeeming it: the
API hashes the token and calls `public.lookup_invitation`, which `roadmaps_auth_definer`
owns and `roadmaps_app` alone may execute. It answers one row for a valid pending
invitation, as `InvitationsRepository._valid_pending` tests it (STY-110 D9), and none
for any other hash; it is `STABLE`, so it can write nothing. Its `CREATE FUNCTION`
statement is in `0018_invitation_lookup.sql`, run as written.

`roadmaps_auth_definer` gains `SELECT` on only the columns the routine reads, never an
invitation's email, and a `FOR SELECT` policy on each of those tables. It already reads
`people`. Redemption and the 90-day purge (STY-173, STY-174) add their own writes
(STY-110 D14, D17).

The version before this one, which serves while a deploy migrates, never calls the
routine, so it runs unchanged against this schema.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import APP_ROLE, AUTH_DEFINER_ROLE

revision: str = "0018_invitation_lookup"
down_revision: str | None = "0017_sheets_import_grants"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LOOKUP_ROUTINE: Final = "public.lookup_invitation(bytea)"

# The columns the routine reads, by table.
DEFINER_READS: Final = {
    "invitations": (
        "tenant_id",
        "role_id",
        "token_hash",
        "provider",
        "invited_by_kind",
        "invited_by_person_id",
        "expires_at",
        "revoked_at",
        "redeemed_at",
    ),
    "tenants": ("id", "slug", "name_en", "name_cy"),
    "roles": ("id", "tenant_id", "name", "system_key"),
    "role_permissions": ("tenant_id", "role_id", "permission"),
    "memberships": ("tenant_id", "person_id", "role_id", "ended_at"),
}


def upgrade() -> None:
    for table, columns in DEFINER_READS.items():
        op.execute(f"GRANT SELECT ({', '.join(columns)}) ON public.{table} TO {AUTH_DEFINER_ROLE}")
        op.execute(
            f"CREATE POLICY auth_definer_select ON public.{table}"
            f" FOR SELECT TO {AUTH_DEFINER_ROLE} USING (true)"
        )
    ddl.create_routines(revision)
    ddl.revoke_from_public(LOOKUP_ROUTINE)
    op.execute(f"GRANT EXECUTE ON FUNCTION {LOOKUP_ROUTINE} TO {APP_ROLE}")
    ddl.hand_over(AUTH_DEFINER_ROLE, LOOKUP_ROUTINE)


def downgrade() -> None:
    raise UpgradeOnlyError
