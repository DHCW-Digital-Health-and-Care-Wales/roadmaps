"""Set `publications.published_at`'s default to `clock_timestamp()` (DEF-053 S1).

`0011_publications` defaulted `publications.published_at` to `now()`, the transaction's
start time, while `roadmaps_app` inserts only a publication's keys so it cannot supply a
timestamp itself. When a publish transaction begins before another publish of the same
roadmap commits, it waits for the roadmap's lock, ends the other publication at
`GREATEST(clock_timestamp(), published_at)` (`PublicationsRepository.end`), and then
inserts its own: under `now()`, the superseding publication started before the one it
ended.

Changes `publications.published_at`'s column default to `clock_timestamp()`, matching the
statement-time clock used when ending a publication. Metadata-only (`ALTER COLUMN … SET
DEFAULT`): no table rewrite, and no change to column privileges, row-level security
policies or triggers (`roadmaps_app` still omits `published_at` on insert). Compatible
with the release before this one while a deploy migrates, since that release already
omits `published_at` on insert and uses `GREATEST(clock_timestamp(), published_at)` on
update.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError

revision: str = "0016_publication_published_at"
down_revision: str | None = "0015_site_reader_categories"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column(
        "publications",
        "published_at",
        existing_type=sa.DateTime(timezone=True),
        existing_nullable=False,
        existing_server_default=sa.text("now()"),
        server_default=sa.text("clock_timestamp()"),
    )


def downgrade() -> None:
    raise UpgradeOnlyError
