"""Tenant families and categories with `lists`-scope change sets (STY-115).

Creates the tenant-owned `families` and `categories` tables under forced row-level
security, reserving each English name within its tenant across active and retired rows
(D3), grants `roadmaps_app` `SELECT`, `INSERT` and column-scoped `UPDATE` (D5), and
installs the `roadmaps_history_definer` `SECURITY DEFINER` routines that open and sign
off `'lists'` change sets, guard every list write and record its change summaries.

Until `snapshots` lands, no route, import, job or data fix writes lists (ADR-015 _STY-115
and STY-116 amendments_, STY-115 D6); that rule is held by review. The internal,
non-person routines are narrowed to match (D7): they accept only `list_change` and grant
`EXECUTE` to no other role.

Its routines' `CREATE FUNCTION` statements are in `0004_families_and_categories.sql`,
run as written.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0004_families_and_categories"
down_revision: str | None = "0003_sign_in_and_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
LIST_TABLES = ("families", "categories")


def _list_table_columns(table: str) -> list[sa.Column[object] | sa.Constraint]:
    """The columns and constraints `families` and `categories` share (S1)."""
    return [
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("name_en", sa.Text(), nullable=False),
        sa.Column("name_cy", sa.Text(), nullable=True),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name=f"pk_{table}"),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], ondelete="RESTRICT", name=f"fk_{table}_tenant_id_tenants"
        ),
        sa.UniqueConstraint("tenant_id", "id", name=f"uq_{table}_tenant_id_id"),
        sa.CheckConstraint("btrim(name_en) <> ''", name=f"ck_{table}_name_en_non_blank"),
        sa.CheckConstraint(
            "name_cy IS NULL OR btrim(name_cy) <> ''", name=f"ck_{table}_name_cy_non_blank"
        ),
    ]


def _create_list_tables() -> None:
    op.create_table(
        "families",
        *_list_table_columns("families"),
        sa.Column("colour", sa.Text(), nullable=False),
        sa.CheckConstraint("colour ~ '^#[0-9a-f]{6}$'", name="ck_families_colour_format"),
    )
    op.create_table("categories", *_list_table_columns("categories"))
    # A retired entry keeps its name reserved (ADR-015 Option 31, STY-115 D3).
    for table in LIST_TABLES:
        op.create_index(
            f"uq_{table}_tenant_id_name_en_key",
            table,
            ["tenant_id", sa.text("lower(btrim(name_en))")],
            unique=True,
        )


def _enable_rls_and_grant() -> None:
    ddl.force_row_level_security(*LIST_TABLES)
    ddl.create_tenant_policy(*LIST_TABLES)
    for table in LIST_TABLES:
        op.execute(f"GRANT SELECT, INSERT ON public.{table} TO roadmaps_app")
    # Column-scoped: id, tenant_id and created_at never change (D5).
    op.execute(
        "GRANT UPDATE (name_en, name_cy, colour, retired_at, updated_at)"
        " ON public.families TO roadmaps_app"
    )
    op.execute(
        "GRANT UPDATE (name_en, name_cy, retired_at, updated_at)"
        " ON public.categories TO roadmaps_app"
    )


def _create_lists_routines_and_triggers() -> None:
    ddl.create_routines(revision)

    definer_routines = (
        (
            "public.open_lists_change_set_internal"
            "(uuid, text, text, uuid, text, text, bytea, text, uuid)"
        ),
        "public.open_lists_change_set(text, bytea, text, uuid)",
        "public.sign_off_lists_change_set_internal(uuid, uuid)",
        "public.sign_off_lists_change_set(uuid)",
        "public.guard_lists_working_write()",
        "public.record_lists_change_summary()",
    )
    ddl.revoke_from_public(*definer_routines)
    op.execute(
        "GRANT EXECUTE ON FUNCTION public.open_lists_change_set(text, bytea, text, uuid)"
        " TO roadmaps_app"
    )
    op.execute("GRANT EXECUTE ON FUNCTION public.sign_off_lists_change_set(uuid) TO roadmaps_app")

    # AFTER triggers so CHECK constraints and RLS WITH CHECK run first; the numeric
    # prefixes run the guard (01) before the summary (02). Attached while roadmaps_owner
    # still owns the trigger functions.
    for table in LIST_TABLES:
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

    # Hand the routines to roadmaps_history_definer, revoking its temporary schema CREATE
    # before the migration commits (EPC-024 delivery notes, STY-103 D1).
    ddl.hand_over("roadmaps_history_definer", *definer_routines)


def upgrade() -> None:
    _create_list_tables()
    _enable_rls_and_grant()
    _create_lists_routines_and_triggers()


def downgrade() -> None:
    raise UpgradeOnlyError
