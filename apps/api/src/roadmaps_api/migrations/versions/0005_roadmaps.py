"""Tenant roadmaps with `roadmap`-scope change sets (STY-116).

Creates the tenant-owned `roadmaps` table under forced row-level security: its family
and category belong to its tenant through composite foreign keys, its slug stays
reserved within its tenant across active and retired roadmaps, Welsh text needs its
English, and it holds no colour of its own (D3) and an interim `published` flag (D2).
`roadmaps_app` holds `SELECT`, `INSERT` and a column-scoped `UPDATE` that leaves out the
keys, `created_at` and `revision` (D6), and the slug and short name, which never change
(D10).

Installs the `roadmaps_history_definer` `SECURITY DEFINER` routines that open and sign
off a `'roadmap'` change set on one roadmap, guard every roadmap write and record its
change summaries. Opening takes a lock on the roadmap's id, so opens on one roadmap queue
even before it exists, then locks an existing roadmap's row and moves its revision on,
the definer holding `UPDATE` on that column alone. The guard refuses a row whose revision
is not its change set's (D6), sign-off refuses a change set whose roadmap is not at its
revision, and no two change sets on one roadmap share a revision (D11). A person saves or
retires; the internal routines, which grant `EXECUTE` to no other role, also import.
Until `snapshots` lands, no route, import, job or data fix writes roadmaps (ADR-015
_STY-115 and STY-116 amendments_, D7); that rule is held by review.

Its routines' `CREATE FUNCTION` statements are in `0005_roadmaps.sql`, run as written.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0005_roadmaps"
down_revision: str | None = "0004_families_and_categories"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
OPTIONAL_BILINGUAL_FIELDS = ("status_label", "vision", "service_description")
# Every column but the keys, `created_at`, the definer's `revision` (D6) and the slug and
# short name, which never change (ADR-015 _Names stay reserved_, D10).
APP_UPDATABLE_COLUMNS = (
    "title_en",
    "title_cy",
    "published",
    "family_id",
    "category_id",
    "status_label_en",
    "status_label_cy",
    "product_lead",
    "last_updated",
    "vision_en",
    "vision_cy",
    "service_description_en",
    "service_description_cy",
    "retired_at",
    "updated_at",
)


def _optional_bilingual_columns() -> list[sa.Column[object] | sa.Constraint]:
    items: list[sa.Column[object] | sa.Constraint] = []
    for field in OPTIONAL_BILINGUAL_FIELDS:
        items += [
            sa.Column(f"{field}_en", sa.Text(), nullable=True),
            sa.Column(f"{field}_cy", sa.Text(), nullable=True),
            sa.CheckConstraint(
                f"{field}_en IS NULL OR btrim({field}_en) <> ''",
                name=f"ck_roadmaps_{field}_en_non_blank",
            ),
            sa.CheckConstraint(
                f"{field}_cy IS NULL OR ({field}_en IS NOT NULL AND btrim({field}_cy) <> '')",
                name=f"ck_roadmaps_{field}_cy_needs_en",
            ),
        ]
    return items


def _create_roadmaps_table() -> None:
    op.create_table(
        "roadmaps",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("short_name", sa.Text(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("title_en", sa.Text(), nullable=False),
        sa.Column("title_cy", sa.Text(), nullable=True),
        sa.Column("published", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("family_id", sa.Uuid(), nullable=True),
        sa.Column("category_id", sa.Uuid(), nullable=True),
        sa.Column("product_lead", sa.Text(), nullable=True),
        sa.Column("last_updated", sa.Date(), nullable=True),
        *_optional_bilingual_columns(),
        sa.Column("revision", sa.BigInteger(), nullable=False),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_roadmaps"),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], ondelete="RESTRICT", name="fk_roadmaps_tenant_id_tenants"
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "family_id"],
            ["families.tenant_id", "families.id"],
            ondelete="RESTRICT",
            name="fk_roadmaps_tenant_id_family_id_families",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "category_id"],
            ["categories.tenant_id", "categories.id"],
            ondelete="RESTRICT",
            name="fk_roadmaps_tenant_id_category_id_categories",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_roadmaps_tenant_id_id"),
        # A retired roadmap keeps its slug reserved.
        sa.UniqueConstraint("tenant_id", "slug", name="uq_roadmaps_tenant_id_slug"),
        sa.CheckConstraint("btrim(short_name) <> ''", name="ck_roadmaps_short_name_non_blank"),
        sa.CheckConstraint(
            "char_length(short_name) <= 100", name="ck_roadmaps_short_name_max_length"
        ),
        sa.CheckConstraint("slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'", name="ck_roadmaps_slug_format"),
        sa.CheckConstraint("btrim(title_en) <> ''", name="ck_roadmaps_title_en_non_blank"),
        sa.CheckConstraint(
            "title_cy IS NULL OR btrim(title_cy) <> ''", name="ck_roadmaps_title_cy_non_blank"
        ),
        sa.CheckConstraint(
            "product_lead IS NULL OR btrim(product_lead) <> ''",
            name="ck_roadmaps_product_lead_non_blank",
        ),
        sa.CheckConstraint("revision >= 1", name="ck_roadmaps_revision_positive"),
    )


def _enable_rls_and_grant() -> None:
    ddl.force_row_level_security("roadmaps")
    ddl.create_tenant_policy("roadmaps")
    # The internal routines run without a tenant setting, so the definer reads and moves
    # a revision by the tenant and roadmap it is given, as it does `tenant_scopes`.
    op.execute(
        "CREATE POLICY history_definer_select ON public.roadmaps"
        " FOR SELECT TO roadmaps_history_definer USING (true)"
    )
    op.execute(
        "CREATE POLICY history_definer_update ON public.roadmaps"
        " FOR UPDATE TO roadmaps_history_definer USING (true) WITH CHECK (true)"
    )
    op.execute("GRANT SELECT, INSERT ON public.roadmaps TO roadmaps_app")
    op.execute(
        f"GRANT UPDATE ({', '.join(APP_UPDATABLE_COLUMNS)}) ON public.roadmaps TO roadmaps_app"
    )
    op.execute(
        "GRANT SELECT (id, tenant_id, revision) ON public.roadmaps TO roadmaps_history_definer"
    )
    op.execute("GRANT UPDATE (revision) ON public.roadmaps TO roadmaps_history_definer")


def _index_roadmap_revisions() -> None:
    """One change set per revision of a roadmap, whoever writes it (D11)."""
    op.create_index(
        "uq_change_sets_roadmap_revision",
        "change_sets",
        ["tenant_id", "scope_id", "revision"],
        unique=True,
        postgresql_where=sa.text("scope = 'roadmap'"),
    )


DEFINER_ROUTINES = (
    (
        "public.open_roadmap_change_set_internal"
        "(uuid, uuid, text, text, uuid, text, text, bytea, text, uuid)"
    ),
    "public.open_roadmap_change_set(uuid, text, text, bytea, text, uuid)",
    "public.sign_off_roadmap_change_set_internal(uuid, uuid)",
    "public.sign_off_roadmap_change_set(uuid)",
    "public.guard_roadmap_working_write()",
    "public.record_roadmap_change_summary()",
)


def _grant_attach_and_hand_over() -> None:
    ddl.revoke_from_public(*DEFINER_ROUTINES)
    op.execute(
        "GRANT EXECUTE ON FUNCTION"
        " public.open_roadmap_change_set(uuid, text, text, bytea, text, uuid) TO roadmaps_app"
    )
    op.execute("GRANT EXECUTE ON FUNCTION public.sign_off_roadmap_change_set(uuid) TO roadmaps_app")

    # AFTER triggers so CHECK constraints and RLS WITH CHECK run first; the numeric
    # prefixes run the guard (01) before the summary (02). Attached while roadmaps_owner
    # still owns the trigger functions.
    op.execute(
        "CREATE TRIGGER trg_roadmaps_01_roadmap_guard"
        " AFTER INSERT OR UPDATE OR DELETE ON public.roadmaps"
        " FOR EACH ROW EXECUTE FUNCTION public.guard_roadmap_working_write()"
    )
    op.execute(
        "CREATE TRIGGER trg_roadmaps_02_roadmap_summary"
        " AFTER INSERT OR UPDATE OR DELETE ON public.roadmaps"
        " FOR EACH ROW EXECUTE FUNCTION public.record_roadmap_change_summary()"
    )

    # Hand the routines to roadmaps_history_definer, revoking its temporary schema CREATE
    # before the migration commits (EPC-024 delivery notes, STY-103 D1).
    ddl.hand_over("roadmaps_history_definer", *DEFINER_ROUTINES)


def upgrade() -> None:
    _create_roadmaps_table()
    _enable_rls_and_grant()
    _index_roadmap_revisions()
    ddl.create_routines(revision)
    _grant_attach_and_hand_over()


def downgrade() -> None:
    raise UpgradeOnlyError
