"""Opening a `'create'` or `'import'` refuses a roadmap id in any tenant (STY-128 S3).

`open_roadmap_change_set_internal` refused a new roadmap whose id its tenant already
held, naming no constraint, while another tenant's id passed the open and failed later,
at the insert, on `pk_roadmaps`. A caller who chose a family the tenant does not list
was answered between the two, so the answer told which tenant held the id. The routine
now refuses an id any tenant holds at the open, before anything else is checked; the
definer reads every tenant's roadmap ids through its 0005 policy. A creation racing
another tenant's still meets `pk_roadmaps`, which answers the same.

The routine is `roadmaps_history_definer`'s, so it replaces it as that role
(`ddl.as_definer`), keeping its owner and grants. Its `CREATE OR REPLACE` statement is in
`0007_roadmap_ids_across_tenants.sql`, run as written.
"""

from collections.abc import Sequence

from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0007_roadmap_ids_across_tenants"
down_revision: str | None = "0006_snapshots_and_assignments"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with ddl.as_definer("roadmaps_history_definer"):
        ddl.create_routines(revision)


def downgrade() -> None:
    raise UpgradeOnlyError
