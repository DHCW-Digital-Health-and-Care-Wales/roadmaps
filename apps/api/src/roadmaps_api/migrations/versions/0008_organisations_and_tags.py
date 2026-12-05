"""Tenant organisations and tags, list name bounds and `'lists'` snapshot v2 (STY-130).

Creates the tenant-owned `organisations` and `tags` tables beside `families` and
`categories` (S1): forced row-level security with the tenant policy, each English name
(and an organisation's code) reserved, folded, within its tenant across active and
retired rows, and every `text` column bounded by a `char_length` CHECK, as this revision
also bounds the names of `families` and `categories` (D2). A tag's names hold no comma or
line break, the separators it is written between (D2).

`roadmaps_app` reads and inserts them and updates their mutable columns only, as on
`families` and `categories` (D3, S2). `roadmaps_history_definer` reads their snapshot
columns through policies of its own (S2), and the lists guard and summary triggers join
them (S3).

`record_lists_change_summary` gains the two tables' allow-lists, and the lists sign-off
stores a `schema_version = 2` snapshot holding all four lists, beside the version 1
snapshots already stored (S3). Both routines are `roadmaps_history_definer`'s, so it
replaces them as that role (`ddl.as_definer`), keeping their owner and grants. Their
`CREATE OR REPLACE` statements are in `0008_organisations_and_tags.sql`, run as written.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0008_organisations_and_tags"
down_revision: str | None = "0007_roadmap_ids_across_tenants"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
HISTORY_DEFINER = "roadmaps_history_definer"
NEW_LIST_TABLES = ("organisations", "tags")
# Each list's name bound (D2).
NAME_MAX_LENGTH = {"families": 300, "categories": 300, "organisations": 300, "tags": 100}
# What `roadmaps_app` may change: never `id`, `tenant_id` or `created_at` (D3).
APP_UPDATE_COLUMNS = {
    "organisations": (
        "code",
        "short_name",
        "name_en",
        "name_cy",
        "national",
        "retired_at",
        "updated_at",
    ),
    "tags": ("name_en", "name_cy", "retired_at", "updated_at"),
}
# What a snapshot holds of each: never `created_at` or `updated_at` (ADR-015 _History_).
DEFINER_SNAPSHOT_COLUMNS = {
    "organisations": (
        "id",
        "tenant_id",
        "code",
        "short_name",
        "name_en",
        "name_cy",
        "national",
        "retired_at",
    ),
    "tags": ("id", "tenant_id", "name_en", "name_cy", "retired_at"),
}
LISTS_TRIGGER_ROUTINES = (
    "public.guard_lists_working_write()",
    "public.record_lists_change_summary()",
)


def _name_checks(table: str) -> list[sa.CheckConstraint]:
    """A list entry's bilingual name checks; Alembic prefixes each bare name (DEF-045)."""
    bound = NAME_MAX_LENGTH[table]
    return [
        sa.CheckConstraint("btrim(name_en) <> ''", name="name_en_non_blank"),
        sa.CheckConstraint("name_cy IS NULL OR btrim(name_cy) <> ''", name="name_cy_non_blank"),
        sa.CheckConstraint(f"char_length(name_en) <= {bound}", name="name_en_max_length"),
        sa.CheckConstraint(
            f"name_cy IS NULL OR char_length(name_cy) <= {bound}", name="name_cy_max_length"
        ),
    ]


def _list_table_keys(table: str) -> list[sa.Constraint]:
    return [
        sa.PrimaryKeyConstraint("id", name=f"pk_{table}"),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], ondelete="RESTRICT", name=f"fk_{table}_tenant_id_tenants"
        ),
        sa.UniqueConstraint("tenant_id", "id", name=f"uq_{table}_tenant_id_id"),
    ]


def _bound_existing_list_names() -> None:
    for table in ("families", "categories"):
        bound = NAME_MAX_LENGTH[table]
        op.create_check_constraint("name_en_max_length", table, f"char_length(name_en) <= {bound}")
        op.create_check_constraint(
            "name_cy_max_length", table, f"name_cy IS NULL OR char_length(name_cy) <= {bound}"
        )


def _create_organisations() -> None:
    op.create_table(
        "organisations",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("short_name", sa.Text(), nullable=False),
        sa.Column("name_en", sa.Text(), nullable=False),
        sa.Column("name_cy", sa.Text(), nullable=True),
        sa.Column("national", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        *_list_table_keys("organisations"),
        sa.CheckConstraint("btrim(code) <> ''", name="code_non_blank"),
        sa.CheckConstraint("char_length(code) <= 32", name="code_max_length"),
        sa.CheckConstraint("btrim(short_name) <> ''", name="short_name_non_blank"),
        sa.CheckConstraint("char_length(short_name) <= 100", name="short_name_max_length"),
        *_name_checks("organisations"),
    )
    # A retired organisation keeps its name and code reserved (ADR-015 Option 31, D2).
    op.create_index(
        "uq_organisations_tenant_id_name_en_key",
        "organisations",
        ["tenant_id", sa.text("lower(btrim(name_en))")],
        unique=True,
    )
    op.create_index(
        "uq_organisations_tenant_id_code_key",
        "organisations",
        ["tenant_id", sa.text("lower(btrim(code))")],
        unique=True,
    )


def _create_tags() -> None:
    op.create_table(
        "tags",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("name_en", sa.Text(), nullable=False),
        sa.Column("name_cy", sa.Text(), nullable=True),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        *_list_table_keys("tags"),
        *_name_checks("tags"),
        # Tags are written between commas and on one line (D2).
        sa.CheckConstraint("name_en !~ '[,\\r\\n]'", name="name_en_format"),
        sa.CheckConstraint("name_cy IS NULL OR name_cy !~ '[,\\r\\n]'", name="name_cy_format"),
    )
    op.create_index(
        "uq_tags_tenant_id_name_en_key",
        "tags",
        ["tenant_id", sa.text("lower(btrim(name_en))")],
        unique=True,
    )


def _secure_new_lists() -> None:
    ddl.force_row_level_security(*NEW_LIST_TABLES)
    ddl.create_tenant_policy(*NEW_LIST_TABLES)
    for table in NEW_LIST_TABLES:
        op.execute(f"GRANT SELECT, INSERT ON public.{table} TO roadmaps_app")
        op.execute(
            f"GRANT UPDATE ({', '.join(APP_UPDATE_COLUMNS[table])})"
            f" ON public.{table} TO roadmaps_app"
        )
        # The definer's sign-off reads every tenant's rows, so it names its tenant itself.
        op.execute(
            f"GRANT SELECT ({', '.join(DEFINER_SNAPSHOT_COLUMNS[table])})"
            f" ON public.{table} TO {HISTORY_DEFINER}"
        )
        op.execute(
            f"CREATE POLICY history_definer_select ON public.{table}"
            f" FOR SELECT TO {HISTORY_DEFINER} USING (true)"
        )


def _attach_lists_triggers() -> None:
    """The lists guard (01) and summary (02), AFTER, as on `families` (STY-115)."""
    # The owner attaching a trigger needs EXECUTE on its function, which only the
    # definer, its owner, holds: lent for the attachment alone.
    with ddl.as_role(HISTORY_DEFINER):
        for routine in LISTS_TRIGGER_ROUTINES:
            op.execute(f"GRANT EXECUTE ON FUNCTION {routine} TO roadmaps_owner")
    for table in NEW_LIST_TABLES:
        op.execute(
            f"CREATE TRIGGER trg_{table}_01_lists_guard"
            f" AFTER INSERT OR UPDATE OR DELETE ON public.{table}"
            " FOR EACH ROW EXECUTE FUNCTION public.guard_lists_working_write()"
        )
        op.execute(
            f"CREATE TRIGGER trg_{table}_02_lists_summary"
            f" AFTER INSERT OR UPDATE OR DELETE ON public.{table}"
            " FOR EACH ROW EXECUTE FUNCTION public.record_lists_change_summary()"
        )
    with ddl.as_role(HISTORY_DEFINER):
        for routine in LISTS_TRIGGER_ROUTINES:
            op.execute(f"REVOKE EXECUTE ON FUNCTION {routine} FROM roadmaps_owner")


def upgrade() -> None:
    _bound_existing_list_names()
    _create_organisations()
    _create_tags()
    _secure_new_lists()
    with ddl.as_definer(HISTORY_DEFINER):
        ddl.create_routines(revision)
    _attach_lists_triggers()


def downgrade() -> None:
    raise UpgradeOnlyError
