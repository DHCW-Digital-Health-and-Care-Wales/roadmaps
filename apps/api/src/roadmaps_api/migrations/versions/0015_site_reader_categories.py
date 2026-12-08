"""The public site's read-only caller role, its published-only RLS, and category keys.

`roadmaps_site_reader`, the fifth caller role `bootstrap.sql` makes, is what the API's
public mode connects as (STY-157 S5, D3, D4, D9; ADR-015 _STY-157 amendments_). It
only reads: `SELECT` on `publications`, `snapshots`, the four lists and
`alembic_version` (for `/ready`), and on `tenants`'s `id`, `slug` and English and Welsh
names alone. It holds nothing on any other table, and `EXECUTE` on no routine, since
every routine's `EXECUTE` is granted by name. The lists it reads whole within the
transaction's tenant, retired entries and ones no published roadmap names included, so
the public read filters them.

The tenant policies already bound each of those tables to the transaction's tenant; two
`AS RESTRICTIVE` policies narrow them further for this role alone, inside PostgreSQL, so
a query it runs sees no ended publication and no snapshot but a roadmap's that an active
publication pins: no draft, no `'lists'` snapshot, no history. On `tenants` it finds
one row only, by its exact slug in `app.public_tenant_slug`, set per transaction, and
none with the setting unset or empty. `tenant_or_active_member_select`, whose other
branch reads `memberships`, applies from here to `roadmaps_app` and `roadmaps_owner`
only, the two roles that held `SELECT` on `tenants`, so their lookup is unchanged and
the site reader never evaluates a `memberships` subquery it holds no privilege for.

`categories` gains a `key`, the public site's stable name for a category, unique within
its tenant across active and retired rows and never updated, and a display `position`
(S7, D8). Existing rows take a key derived from their English name (lower case, each run
of anything but `a-z0-9` a hyphen, trimmed and cut to 54 code points, or
`category` when nothing is left) with `-2`, `-3`, … appended, in `id` order, to a key
already taken in the tenant; and positions `1..n` in `id` order within the tenant. The
backfill is the migration's, not a lists write: it runs with the table's lists triggers
off, so it opens no change set and records no summary, and with row-level security
unforced, so the owner reads every tenant's rows. Both come back on before the
revision commits. `roadmaps_app` keeps its table-level `INSERT`, which covers both new
columns, and is granted no `UPDATE` of either.

The lists sign-off stores `schema_version = 3` `'lists'` snapshots, each category with
its `key` and `position`, beside the version 1 and 2 snapshots already stored, and the
lists summary records both on a category added. `roadmaps_history_definer` owns both
routines, so it replaces them as that role (`ddl.as_definer`), keeping their owner and
grants, and reads the two new columns. Their `CREATE OR REPLACE` statements are in
`0015_site_reader_categories.sql`, run as written.

The version before this one, which serves while a deploy migrates, inserts no category
(only the seeder does), never reads `tenants` as the site reader, and signs off lists
through the routine replaced here, so it runs unchanged against this schema.
"""

from collections.abc import Sequence
from typing import Final

import sqlalchemy as sa
from alembic import op

from roadmaps_api.database import PUBLIC_TENANT_SLUG_SETTING
from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import APP_ROLE, HISTORY_DEFINER_ROLE, OWNER_ROLE, SITE_READER_ROLE

revision: str = "0015_site_reader_categories"
down_revision: str | None = "0014_check_constraint_names"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# As `models.Category` states them; a revision keeps its own copy, since it never changes.
CATEGORY_KEY_PATTERN: Final = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
CATEGORY_KEY_MAX_LENGTH: Final = 64
# What the site reader reads whole; of `tenants`, only `TENANT_COLUMNS`.
SITE_READER_TABLES: Final = (
    "publications",
    "snapshots",
    "families",
    "categories",
    "organisations",
    "tags",
    "alembic_version",
)
TENANT_COLUMNS: Final = ("id", "slug", "name_en", "name_cy")
LISTS_TRIGGERS: Final = ("trg_categories_01_lists_guard", "trg_categories_02_lists_summary")
# A derived key's base is cut to 54 code points, leaving room for `-<n>` within the
# key's bound of 64.
BACKFILL_CATEGORIES: Final = """
DO $backfill$
DECLARE
    entry record;
    base text;
    candidate text;
    suffix integer;
BEGIN
    FOR entry IN SELECT id, tenant_id, name_en FROM public.categories ORDER BY tenant_id, id
    LOOP
        base := rtrim(
            left(btrim(regexp_replace(lower(entry.name_en), '[^a-z0-9]+', '-', 'g'), '-'),
                54),
            '-'
        );
        IF base = '' THEN
            base := 'category';
        END IF;
        candidate := base;
        suffix := 1;
        WHILE EXISTS (
            SELECT FROM public.categories
            WHERE tenant_id = entry.tenant_id AND key = candidate
        ) LOOP
            suffix := suffix + 1;
            candidate := base || '-' || suffix;
        END LOOP;
        UPDATE public.categories SET key = candidate WHERE id = entry.id;
    END LOOP;

    UPDATE public.categories AS c
    SET position = ordered.position
    FROM (
        SELECT id, row_number() OVER (PARTITION BY tenant_id ORDER BY id) AS position
        FROM public.categories
    ) AS ordered
    WHERE c.id = ordered.id;
END
$backfill$
"""


def _add_category_key_and_position() -> None:
    op.add_column("categories", sa.Column("key", sa.Text(), nullable=True))
    op.add_column("categories", sa.Column("position", sa.Integer(), nullable=True))
    op.execute("ALTER TABLE public.categories NO FORCE ROW LEVEL SECURITY")
    for trigger in LISTS_TRIGGERS:
        op.execute(f"ALTER TABLE public.categories DISABLE TRIGGER {trigger}")
    op.execute(BACKFILL_CATEGORIES)
    for trigger in LISTS_TRIGGERS:
        op.execute(f"ALTER TABLE public.categories ENABLE TRIGGER {trigger}")
    ddl.force_row_level_security("categories")
    op.alter_column("categories", "key", nullable=False)
    op.alter_column("categories", "position", nullable=False)
    op.create_check_constraint("key_format", "categories", f"key ~ '{CATEGORY_KEY_PATTERN}'")
    op.create_check_constraint(
        "key_max_length", "categories", f"char_length(key) <= {CATEGORY_KEY_MAX_LENGTH}"
    )
    op.create_check_constraint("position_positive", "categories", "position >= 1")
    op.create_unique_constraint("uq_categories_tenant_id_key", "categories", ["tenant_id", "key"])
    op.execute(f"GRANT SELECT (key, position) ON public.categories TO {HISTORY_DEFINER_ROLE}")


def _secure_site_reader() -> None:
    tables = ", ".join(f"public.{table}" for table in SITE_READER_TABLES)
    op.execute(f"GRANT SELECT ON {tables} TO {SITE_READER_ROLE}")
    op.execute(
        f"GRANT SELECT ({', '.join(TENANT_COLUMNS)}) ON public.tenants TO {SITE_READER_ROLE}"
    )
    op.execute(
        f"CREATE POLICY site_reader_active_only ON public.publications AS RESTRICTIVE"
        f" FOR SELECT TO {SITE_READER_ROLE} USING (ended_at IS NULL)"
    )
    op.execute("""
        CREATE POLICY site_reader_published_only ON public.snapshots AS RESTRICTIVE
        FOR SELECT TO roadmaps_site_reader USING (
            scope = 'roadmap'
            AND EXISTS (
                SELECT 1 FROM public.publications AS p
                WHERE p.snapshot_id = snapshots.id
                  AND p.ended_at IS NULL
            )
        )
    """)
    op.execute(
        f"ALTER POLICY tenant_or_active_member_select ON public.tenants TO {APP_ROLE}, {OWNER_ROLE}"
    )
    op.execute(
        f"CREATE POLICY site_reader_slug_select ON public.tenants"
        f" FOR SELECT TO {SITE_READER_ROLE}"
        f" USING (slug = NULLIF(current_setting('{PUBLIC_TENANT_SLUG_SETTING}', true), ''))"
    )


def upgrade() -> None:
    _add_category_key_and_position()
    with ddl.as_definer(HISTORY_DEFINER_ROLE):
        ddl.create_routines(revision)
    _secure_site_reader()


def downgrade() -> None:
    raise UpgradeOnlyError
