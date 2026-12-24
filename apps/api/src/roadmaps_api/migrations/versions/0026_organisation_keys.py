"""Each organisation's immutable `key`, the public site's stable name for it (DEF-065).

`organisations` gains a `key` as `categories` has one: unique within its tenant across
active and retired rows, bounded, and never updated, since `roadmaps_app` keeps its
table-level `INSERT` and is granted no `UPDATE` of it (S2, D1). The public site filters by
it, so organisations the API holds as different, such as `P&I` and `PI`, no longer meet
under one folded code and fail its sync. `roadmaps_site_reader`'s table-level `SELECT`
covers it.

Existing rows take their code in ASCII lower case, letters and digits alone, or
`organisation` when nothing is left, which is the site's own filter id for each built-in
organisation (`P&I` is `pi`). `-2`, `-3`, … follow in `id` order where a tenant's rows
would share one: no code leaves a hyphen, so a numbered key meets no other. The backfill is
the migration's, not a lists write: as in `0015`, it runs with the table's lists triggers
off, so it opens no change set and records no summary, and with row-level security
unforced, so the owner reads every tenant's rows. Both come back on before the revision
commits.

The lists sign-off adds each organisation's `key` to the `schema_version = 3` snapshots it
stores, beside every column they held, and the lists summary records it on an organisation
added or removed. Snapshots already stored are never rewritten, so a version 3 one from
before this revision holds none (S5). `roadmaps_history_definer` owns both routines, so it
replaces them as that role (`ddl.as_definer`), keeping their owner and grants, and reads the
new column. Their `CREATE OR REPLACE` statements are in `0026_organisation_keys.sql`, run as
written.

Deploy order (S5): migrate and deploy the API before building or syncing
`apps/public-site` with `ROADMAPS_SOURCE=api`. The site's sync requires `key` in the public
read, so against an older API it refuses the answer and leaves the last snapshot in place;
an older site ignores the new field.

The version before this one, which serves while a deploy migrates, writes no organisation
(only the seeder and the Sheets import do), reads its columns by name and signs off lists
through the routine replaced here, so it runs unchanged against this schema.
"""

from collections.abc import Sequence
from typing import Final

import sqlalchemy as sa
from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import HISTORY_DEFINER_ROLE

revision: str = "0026_organisation_keys"
down_revision: str | None = "0025_platform_person_control"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# As `models.LIST_KEY_*` state them; a revision keeps its own copy, since it never changes.
KEY_PATTERN: Final = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
KEY_MAX_LENGTH: Final = 64
LISTS_TRIGGERS: Final = (
    "trg_organisations_01_lists_guard",
    "trg_organisations_02_lists_summary",
)
# A code holds at most 32 code points, so no key nears its bound.
BACKFILL_KEYS: Final = """
    UPDATE public.organisations AS o
    SET key = numbered.base
        || CASE WHEN numbered.place = 1 THEN '' ELSE '-' || numbered.place END
    FROM (
        SELECT
            id,
            base,
            row_number() OVER (PARTITION BY tenant_id, base ORDER BY id) AS place
        FROM (
            SELECT
                id,
                tenant_id,
                coalesce(
                    nullif(regexp_replace(lower(code COLLATE "C"), '[^a-z0-9]', '', 'g'), ''),
                    'organisation'
                ) AS base
            FROM public.organisations
        ) AS derived
    ) AS numbered
    WHERE o.id = numbered.id
"""


def _add_key() -> None:
    op.add_column("organisations", sa.Column("key", sa.Text(), nullable=True))
    op.execute("ALTER TABLE public.organisations NO FORCE ROW LEVEL SECURITY")
    for trigger in LISTS_TRIGGERS:
        op.execute(f"ALTER TABLE public.organisations DISABLE TRIGGER {trigger}")
    op.execute(BACKFILL_KEYS)
    for trigger in LISTS_TRIGGERS:
        op.execute(f"ALTER TABLE public.organisations ENABLE TRIGGER {trigger}")
    ddl.force_row_level_security("organisations")
    op.alter_column("organisations", "key", nullable=False)
    op.create_check_constraint("key_format", "organisations", f"key ~ '{KEY_PATTERN}'")
    op.create_check_constraint(
        "key_max_length", "organisations", f"char_length(key) <= {KEY_MAX_LENGTH}"
    )
    op.create_unique_constraint(
        "uq_organisations_tenant_id_key", "organisations", ["tenant_id", "key"]
    )
    op.execute(f"GRANT SELECT (key) ON public.organisations TO {HISTORY_DEFINER_ROLE}")


def upgrade() -> None:
    _add_key()
    with ddl.as_definer(HISTORY_DEFINER_ROLE):
        ddl.create_routines(revision)


def downgrade() -> None:
    raise UpgradeOnlyError
