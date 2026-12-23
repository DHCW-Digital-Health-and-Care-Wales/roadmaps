"""Promote an active member who redeems a platform-issued Admin invitation (STY-262 S5).

`redeem_invitation` keeps its signature, owner and grants, so the previous API calls it
unchanged while a deploy migrates. `roadmaps_auth_definer` gains only the promotion's
writes (STY-104 D10): an active membership's role, and the end of an active assignment.
PostgreSQL checks `SELECT` policies against the updated row too, so the assignment read
policy admits ended rows; `0018_invitation_lookup` made that of `memberships`.
"""

from collections.abc import Sequence

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import AUTH_DEFINER_ROLE

revision: str = "0022_platform_admin_promotion"
down_revision: str | None = "0021_scratch_deletion"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(f"GRANT UPDATE (role_id, updated_at) ON public.memberships TO {AUTH_DEFINER_ROLE}")
    op.execute(
        "GRANT SELECT (id, tenant_id, roadmap_id, person_id, ended_at, updated_at),"
        " UPDATE (ended_at, updated_at)"
        f" ON public.roadmap_assignments TO {AUTH_DEFINER_ROLE}"
    )
    op.execute(
        "CREATE POLICY auth_definer_select ON public.roadmap_assignments"
        f" FOR SELECT TO {AUTH_DEFINER_ROLE} USING (true)"
    )
    for table in ("memberships", "roadmap_assignments"):
        op.execute(
            f"CREATE POLICY auth_definer_update ON public.{table}"
            f" FOR UPDATE TO {AUTH_DEFINER_ROLE} USING (ended_at IS NULL) WITH CHECK (true)"
        )
    with ddl.as_definer(AUTH_DEFINER_ROLE):
        ddl.create_routines(revision)


def downgrade() -> None:
    raise UpgradeOnlyError
