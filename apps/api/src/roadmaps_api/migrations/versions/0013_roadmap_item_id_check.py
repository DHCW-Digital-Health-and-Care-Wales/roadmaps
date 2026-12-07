"""A save asks whether its new items' ids are held elsewhere, across tenants (TM-40).

A save (STY-147 S2) adds each new item under the id the editor made for it, and an id
already on the roadmap is a new item saved already (ADR-012 _STY-045_). An id another
roadmap holds must be refused before anything else is checked, and refused alike
whichever tenant holds it, so no later answer tells another tenant's id from this one's,
as `0007_roadmap_ids_across_tenants` does for a new roadmap (STY-128 S3). `roadmaps_app`
reads only its own tenant's items under forced row-level security, so
`roadmap_item_ids_taken_elsewhere` reads every tenant's, as the definer's `roadmap_items`
policy and its `(id, tenant_id, roadmap_id)` grant already let it, and answers yes or no
alone. It asks for the roadmap's open `'save'` change set in the transaction, so only a
save holding the roadmap's lock asks it.

The routine is `roadmaps_history_definer`'s: it creates it as that role
(`ddl.as_definer`), takes `PUBLIC`'s `EXECUTE` and grants `roadmaps_app` its own, beside
the change-set routines on ADR-015's closed definer list. Its `CREATE` statement is in
`0013_roadmap_item_id_check.sql`, run as written.
"""

from collections.abc import Sequence

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0013_roadmap_item_id_check"
down_revision: str | None = "0012_roadmap_scratches"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROUTINE = "public.roadmap_item_ids_taken_elsewhere(uuid, uuid[])"


def upgrade() -> None:
    with ddl.as_definer("roadmaps_history_definer"):
        ddl.create_routines(revision)
        ddl.revoke_from_public(ROUTINE)
        op.execute(f"GRANT EXECUTE ON FUNCTION {ROUTINE} TO roadmaps_app")


def downgrade() -> None:
    raise UpgradeOnlyError
