"""Delete another person's scratches only where their edit right has ended (STY-166).

`roadmaps_scratch_definer`, which `bootstrap.sql` makes (D2), owns two routines
`roadmaps_app` calls inside its own open person `'access'` change set (D7): one deletes
every scratch of a person on the tenant's roadmaps they can no longer edit, after their
membership ends or their role changes, and one deletes their scratch of one roadmap they
can no longer edit, after their assignment to it ends. Each reads the person's edit right
as it stands from their active membership, its role's permissions and their active
assignments (D3): `roadmaps:edit-any` keeps every scratch, `roadmaps:edit` those of the
roadmaps they are assigned to, anything else none.

The definer reads a scratch's keys alone, never its payload, and deletes under paired
`SELECT` and `DELETE` policies scoped to the session's tenant: PostgreSQL applies `SELECT`
policies to the rows a `DELETE … WHERE` reads. It reads only the columns the routines
check of the five tables they consult, under those tables' existing tenant policies.
"""

from collections.abc import Sequence
from typing import Final

from alembic import op

from roadmaps_api.database import TENANT_POLICY
from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import APP_ROLE, SCRATCH_DEFINER_ROLE

revision: str = "0021_scratch_deletion"
down_revision: str | None = "0020_invitation_purge"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCRATCH_ROUTINES: Final = (
    "public.delete_person_uneditable_scratches(uuid)",
    "public.delete_person_roadmap_scratch(uuid, uuid)",
)
# What the routines read: the caller's open change set, and the person's edit right.
PRECONDITION_COLUMNS: Final = {
    "change_sets": ("id", "tenant_id", "scope", "actor_kind", "actor_person_id", "opened_xid"),
    "change_set_signoffs": ("tenant_id", "change_set_id"),
    "memberships": ("tenant_id", "person_id", "role_id", "ended_at"),
    "role_permissions": ("tenant_id", "role_id", "permission"),
    "roadmap_assignments": ("tenant_id", "roadmap_id", "person_id", "ended_at"),
}


def _grant_scratch_definer() -> None:
    op.execute(f"GRANT DELETE ON public.roadmap_scratches TO {SCRATCH_DEFINER_ROLE}")
    op.execute(
        "GRANT SELECT (tenant_id, roadmap_id, person_id) ON public.roadmap_scratches"
        f" TO {SCRATCH_DEFINER_ROLE}"
    )
    for command in ("SELECT", "DELETE"):
        op.execute(
            f"CREATE POLICY scratch_definer_{command.lower()} ON public.roadmap_scratches"
            f" FOR {command} TO {SCRATCH_DEFINER_ROLE} USING ({TENANT_POLICY})"
        )
    for table, columns in PRECONDITION_COLUMNS.items():
        op.execute(
            f"GRANT SELECT ({', '.join(columns)}) ON public.{table} TO {SCRATCH_DEFINER_ROLE}"
        )


def upgrade() -> None:
    _grant_scratch_definer()
    ddl.create_routines(revision)
    ddl.revoke_from_public(*SCRATCH_ROUTINES)
    for routine in SCRATCH_ROUTINES:
        op.execute(f"GRANT EXECUTE ON FUNCTION {routine} TO {APP_ROLE}")
    ddl.hand_over(SCRATCH_DEFINER_ROLE, *SCRATCH_ROUTINES)


def downgrade() -> None:
    raise UpgradeOnlyError
