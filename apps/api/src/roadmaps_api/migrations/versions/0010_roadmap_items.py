"""Roadmap items, their tags and organisations, and `'roadmap'` snapshot v2 (STY-135).

Creates the tenant-owned `roadmap_items` table (S1): a UUIDv7 key one across every
tenant and no other public id (ADR-015 _STY-135 to STY-138 amendments_), its roadmap in
its tenant through a composite foreign key, one of six placements, and a position no
other item of the roadmap holds in that placement. That uniqueness is `DEFERRABLE
INITIALLY IMMEDIATE`, so it is checked at the end of each statement and one statement may
reorder a placement (D4). Every `text` column is bounded, Welsh text needs its English,
and details hold canonical hyphen-per-level text (D3), checked by a regular pattern with
no back-reference or lookaround, so its match takes time linear in the value. Beside it,
`item_tags` and `item_organisations` link an item to its tenant's tags and organisations
as unordered sets, deleted with their item (D2, D5).

All three are under forced row-level security with the tenant policy (S2). `roadmaps_app`
reads, inserts and deletes them, and updates an item's domain columns alone, never its
keys or `created_at`, nor a link at all. `roadmaps_history_definer` reads their snapshot
columns through policies of its own.

Each write, cascaded deletes included, meets the item guard and summary triggers (S3):
`guard_roadmap_item_write()` admits it only inside the open `'roadmap'` change set on the
row's roadmap, and `record_roadmap_item_change_summary()` records it, an item by its
allow-listed domain columns and a link by the list entry it names. They read no
`revision`, which the roadmap guard does (D5). `sign_off_roadmap_change_set_internal`
stores a `schema_version = 2` snapshot, its roadmap without the interim `published` and
with its items, beside the version 1 snapshots already stored (S4, D1).

The routines are `roadmaps_history_definer`'s: it creates the triggers' and replaces the
sign-off's as that role (`ddl.as_definer`), keeping its owner and grants, and lends the
owner `EXECUTE` to attach the triggers (`ddl.lent_execute`). Their `CREATE [OR REPLACE]`
statements are in `0010_roadmap_items.sql`, run as written.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0010_roadmap_items"
down_revision: str | None = "0009_text_column_bounds"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
HISTORY_DEFINER = "roadmaps_history_definer"
ITEM_TABLES = ("roadmap_items", "item_tags", "item_organisations")
# Each link table and the list entry it names.
LINK_TABLES = {
    "item_tags": ("tag_id", "tags"),
    "item_organisations": ("organisation_id", "organisations"),
}
# In the order an item's page shows them (ADR-014).
PLACEMENTS = ("recently-delivered", "now", "next", "later", "delivered-this-year", "not-doing")
TITLE_MAX_LENGTH = 300
# Each optional bilingual field's bound, as the roadmap field it mirrors (D4).
OPTIONAL_BILINGUAL_MAX_LENGTHS = {
    "phase": 100,
    "expected_outcome": 2000,
    "description": 4000,
    "details": 8000,
}
# One line's text: no ASCII control character, no space at either end, no hyphen first (D3).
_DETAIL_TEXT = (
    r"[^\u0000-\u0020\u007f-]"
    r"(?:[^\u0000-\u001f\u007f]*[^\u0000-\u0020\u007f])?"
)
# The first line at level 0, `- ` at level 1, `-- ` at level 2 after a level 1 or 2 line.
DETAILS_PATTERN = (
    rf"^{_DETAIL_TEXT}(?:\n(?:{_DETAIL_TEXT}|- {_DETAIL_TEXT}(?:\n-- {_DETAIL_TEXT})*))*$"
)
# What `roadmaps_app` may change on an item: never `id`, `tenant_id`, `roadmap_id` or
# `created_at` (S2).
APP_ITEM_UPDATE_COLUMNS = (
    "placement",
    "position",
    "title_en",
    "title_cy",
    "description_en",
    "description_cy",
    "expected_outcome_en",
    "expected_outcome_cy",
    "phase_en",
    "phase_cy",
    "details_en",
    "details_cy",
    "updated_at",
)
# What a snapshot holds of each: never `created_at` or `updated_at` (ADR-015 _History_).
DEFINER_SNAPSHOT_COLUMNS = {
    "roadmap_items": (
        "id",
        "tenant_id",
        "roadmap_id",
        *(column for column in APP_ITEM_UPDATE_COLUMNS if column != "updated_at"),
    ),
    "item_tags": ("tenant_id", "roadmap_id", "item_id", "tag_id"),
    "item_organisations": ("tenant_id", "roadmap_id", "item_id", "organisation_id"),
}
ITEM_TRIGGER_ROUTINES = (
    "public.guard_roadmap_item_write()",
    "public.record_roadmap_item_change_summary()",
)


def _optional_bilingual_checks() -> list[sa.CheckConstraint]:
    """Welsh only beside English, both non-blank and bounded; Alembic prefixes each name."""
    checks: list[sa.CheckConstraint] = []
    for field, bound in OPTIONAL_BILINGUAL_MAX_LENGTHS.items():
        en, cy = f"{field}_en", f"{field}_cy"
        checks += [
            sa.CheckConstraint(f"{en} IS NULL OR btrim({en}) <> ''", name=f"{en}_non_blank"),
            sa.CheckConstraint(
                f"{cy} IS NULL OR ({en} IS NOT NULL AND btrim({cy}) <> '')",
                name=f"{cy}_needs_en",
            ),
            sa.CheckConstraint(
                f"{en} IS NULL OR char_length({en}) <= {bound}", name=f"{en}_max_length"
            ),
            sa.CheckConstraint(
                f"{cy} IS NULL OR char_length({cy}) <= {bound}", name=f"{cy}_max_length"
            ),
        ]
    return checks


def _create_roadmap_items() -> None:
    placements = ", ".join(f"'{placement}'" for placement in PLACEMENTS)
    op.create_table(
        "roadmap_items",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("roadmap_id", sa.Uuid(), nullable=False),
        sa.Column("placement", sa.Text(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("title_en", sa.Text(), nullable=False),
        sa.Column("title_cy", sa.Text(), nullable=True),
        sa.Column("description_en", sa.Text(), nullable=True),
        sa.Column("description_cy", sa.Text(), nullable=True),
        sa.Column("expected_outcome_en", sa.Text(), nullable=True),
        sa.Column("expected_outcome_cy", sa.Text(), nullable=True),
        sa.Column("phase_en", sa.Text(), nullable=True),
        sa.Column("phase_cy", sa.Text(), nullable=True),
        sa.Column("details_en", sa.Text(), nullable=True),
        sa.Column("details_cy", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        # One id across every tenant, as `pk_roadmaps` (ADR-015 _STY-135 to STY-138
        # amendments_).
        sa.PrimaryKeyConstraint("id", name="pk_roadmap_items"),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_items_tenant_id_tenants",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "roadmap_id"],
            ["roadmaps.tenant_id", "roadmaps.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_items_tenant_id_roadmap_id_roadmaps",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_roadmap_items_tenant_id_id"),
        # What an item's links refer to, so a link holds its item's roadmap.
        sa.UniqueConstraint(
            "tenant_id", "roadmap_id", "id", name="uq_roadmap_items_tenant_id_roadmap_id_id"
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "roadmap_id",
            "placement",
            "position",
            name="uq_roadmap_items_tenant_id_roadmap_id_placement_position",
            deferrable=True,
            initially="IMMEDIATE",
        ),
        sa.CheckConstraint(f"placement IN ({placements})", name="placement"),
        sa.CheckConstraint("position >= 1", name="position_positive"),
        sa.CheckConstraint("btrim(title_en) <> ''", name="title_en_non_blank"),
        sa.CheckConstraint("title_cy IS NULL OR btrim(title_cy) <> ''", name="title_cy_non_blank"),
        sa.CheckConstraint(
            f"char_length(title_en) <= {TITLE_MAX_LENGTH}", name="title_en_max_length"
        ),
        sa.CheckConstraint(
            f"title_cy IS NULL OR char_length(title_cy) <= {TITLE_MAX_LENGTH}",
            name="title_cy_max_length",
        ),
        *_optional_bilingual_checks(),
        sa.CheckConstraint(
            f"details_en IS NULL OR details_en ~ '{DETAILS_PATTERN}'", name="details_en_format"
        ),
        sa.CheckConstraint(
            f"details_cy IS NULL OR details_cy ~ '{DETAILS_PATTERN}'", name="details_cy_format"
        ),
    )


def _create_link_table(table: str) -> None:
    column, referred = LINK_TABLES[table]
    op.create_table(
        table,
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("roadmap_id", sa.Uuid(), nullable=False),
        sa.Column("item_id", sa.Uuid(), nullable=False),
        sa.Column(column, sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name=f"pk_{table}"),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], ondelete="RESTRICT", name=f"fk_{table}_tenant_id_tenants"
        ),
        # Deleted with its item (D5).
        sa.ForeignKeyConstraint(
            ["tenant_id", "roadmap_id", "item_id"],
            ["roadmap_items.tenant_id", "roadmap_items.roadmap_id", "roadmap_items.id"],
            ondelete="CASCADE",
            name=f"fk_{table}_tenant_id_item_id_roadmap_items",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", column],
            [f"{referred}.tenant_id", f"{referred}.id"],
            ondelete="RESTRICT",
            name=f"fk_{table}_tenant_id_{column}_{referred}",
        ),
        sa.UniqueConstraint("tenant_id", "id", name=f"uq_{table}_tenant_id_id"),
        # An unordered set: each entry once per item (D2).
        sa.UniqueConstraint(
            "tenant_id", "item_id", column, name=f"uq_{table}_tenant_id_item_id_{column}"
        ),
    )


def _secure_item_tables() -> None:
    ddl.force_row_level_security(*ITEM_TABLES)
    ddl.create_tenant_policy(*ITEM_TABLES)
    for table in ITEM_TABLES:
        op.execute(f"GRANT SELECT, INSERT, DELETE ON public.{table} TO roadmaps_app")
        # The definer's sign-off reads every tenant's rows, so it names its tenant itself.
        op.execute(
            f"GRANT SELECT ({', '.join(DEFINER_SNAPSHOT_COLUMNS[table])})"
            f" ON public.{table} TO {HISTORY_DEFINER}"
        )
        op.execute(
            f"CREATE POLICY history_definer_select ON public.{table}"
            f" FOR SELECT TO {HISTORY_DEFINER} USING (true)"
        )
    # A link is added or removed, never changed.
    op.execute(
        f"GRANT UPDATE ({', '.join(APP_ITEM_UPDATE_COLUMNS)})"
        " ON public.roadmap_items TO roadmaps_app"
    )


def _attach_item_triggers() -> None:
    """The item guard (01) and summary (02), AFTER, as on `roadmaps` (STY-116)."""
    with ddl.lent_execute(HISTORY_DEFINER, *ITEM_TRIGGER_ROUTINES):
        for table in ITEM_TABLES:
            op.execute(
                f"CREATE TRIGGER trg_{table}_01_roadmap_item_guard"
                f" AFTER INSERT OR UPDATE OR DELETE ON public.{table}"
                " FOR EACH ROW EXECUTE FUNCTION public.guard_roadmap_item_write()"
            )
            op.execute(
                f"CREATE TRIGGER trg_{table}_02_roadmap_item_summary"
                f" AFTER INSERT OR UPDATE OR DELETE ON public.{table}"
                " FOR EACH ROW EXECUTE FUNCTION public.record_roadmap_item_change_summary()"
            )


def upgrade() -> None:
    _create_roadmap_items()
    for table in LINK_TABLES:
        _create_link_table(table)
    _secure_item_tables()
    with ddl.as_definer(HISTORY_DEFINER):
        ddl.create_routines(revision)
        # Its default privileges grant `PUBLIC` nothing already; no role is granted any.
        ddl.revoke_from_public(*ITEM_TRIGGER_ROUTINES)
    _attach_item_triggers()


def downgrade() -> None:
    raise UpgradeOnlyError
