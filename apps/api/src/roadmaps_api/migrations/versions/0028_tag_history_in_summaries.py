"""`'lists'` snapshots without tags, whose history is their change summaries (CHO-134).

A tag is added by any Product Lead and never deleted, so copying the whole tag table on
every list write grew with the square of the number of tags. The lists sign-off now stores
`schema_version = 4` snapshots of `families`, `categories` and `organisations` alone, and
only for a change set that wrote one of them (D2): one that wrote tags alone, or nothing,
is signed off and moves the lists revision on without a snapshot. `'lists'` snapshots
therefore skip revisions, and a reader takes the latest at or below the one it wants.
`trg_tags_02_lists_summary` records every tag write as before, and is a tag's only history.

`roadmaps_history_definer` owns the routine, so it replaces it (`ddl.as_definer`), keeping its
owner and grants. Its `CREATE OR REPLACE` statement is in `0028_tag_history_in_summaries.sql`,
run as written. That role then reads `tags` nowhere, since the lists triggers see only the
row written, so it loses its `SELECT` and its policy there (D3). `roadmaps_owner` takes both
back outside `ddl.as_definer`: it granted them, and the definer's own `REVOKE` would do
nothing and raise no error.

Snapshots already stored are never rewritten; nothing reads a `'lists'` snapshot yet, so the
version before this one runs unchanged against this schema.
"""

from collections.abc import Sequence

from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import HISTORY_DEFINER_ROLE

revision: str = "0028_tag_history_in_summaries"
down_revision: str | None = "0027_bilingual_organisations"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with ddl.as_definer(HISTORY_DEFINER_ROLE):
        ddl.create_routines(revision)
    # A table's `REVOKE` takes the column grants `0008` made with it.
    op.execute("REVOKE SELECT ON public.tags FROM roadmaps_history_definer")
    op.execute("DROP POLICY history_definer_select ON public.tags")


def downgrade() -> None:
    raise UpgradeOnlyError
