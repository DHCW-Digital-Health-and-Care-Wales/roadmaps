"""Snapshots, the `'create'` roadmap kind and roadmap assignments (STY-127).

Creates the append-only, tenant-owned `snapshots` table under forced row-level security:
`roadmaps_app` reads it, `roadmaps_history_definer` alone inserts into it, and
`forbid_immutable_history_mutation` refuses any update, delete or truncate (S1). The
lists and roadmap sign-off routines now build one `schema_version = 1` snapshot of their
scope from its tenant's working rows, so the definer reads those rows' snapshot columns,
through policies of its own, since the internal routines run without a tenant setting.
That lifts ADR-015's pre-snapshot write bound (_STY-127 and STY-128 amendments_).

Adds the `'create'` kind: a person creates a roadmap, and opening `'create'` or
`'import'` refuses a roadmap that already exists, `'save'` or `'retire'` one that does
not, after an idempotent replay is answered (S2, D2).

Creates `roadmap_assignments`, soft-ended like `memberships`: `roadmaps_app` inserts its
tenant, roadmap and person and updates only `ended_at` and `updated_at` of an active row,
with no `DELETE`, inside an `'access'` change set whose guard and summary triggers it
joins (S3, D3). `lock_tenant_scope` lets a transaction lock its tenant's `'access'` scope
before any roadmap lock (ADR-015 lock order).

The routines it replaces are `roadmaps_history_definer`'s, so it writes them, and
creates `lock_tenant_scope`, as that role (`ddl.as_definer`). Its routines' `CREATE`
statements are in `0006_snapshots_and_assignments.sql`, run as written.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from roadmaps_api.database import TENANT_POLICY
from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0006_snapshots_and_assignments"
down_revision: str | None = "0005_roadmaps"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
HISTORY_DEFINER = "roadmaps_history_definer"
# What a snapshot holds of each scope's rows: never a key of another table's but by key,
# nor `created_at`, `updated_at` or `revision` (ADR-015 _History_).
DEFINER_SNAPSHOT_COLUMNS = {
    "families": ("id", "tenant_id", "name_en", "name_cy", "colour", "retired_at"),
    "categories": ("id", "tenant_id", "name_en", "name_cy", "retired_at"),
    # Beyond 0005's `(id, tenant_id, revision)`.
    "roadmaps": (
        "short_name",
        "slug",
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
    ),
}
ACCESS_TRIGGER_ROUTINES = (
    "public.guard_access_working_write()",
    "public.record_access_change_summary()",
)


def _allow_the_create_kind() -> None:
    # The full name, which Alembic prefixes again, finds the constraint under the doubled
    # name `0002` gave it (DEF-045); a bare `kind` would not.
    op.drop_constraint("ck_change_sets_kind", "change_sets", type_="check")
    op.create_check_constraint(
        "ck_change_sets_kind",
        "change_sets",
        "kind IN ('access_change', 'list_change', 'create', 'save', 'discard', 'restore',"
        " 'retire', 'reinstate', 'publish', 'unpublish', 'import', 'migration', 'redaction')",
    )


def _create_snapshots_table() -> None:
    op.create_table(
        "snapshots",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("change_set_id", sa.Uuid(), nullable=False),
        sa.Column("scope", sa.Text(), nullable=False),
        sa.Column("scope_id", sa.Uuid(), nullable=True),
        sa.Column("schema_version", sa.Integer(), nullable=False),
        sa.Column("lists_revision", sa.BigInteger(), nullable=True),
        sa.Column("content", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_snapshots"),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            ondelete="RESTRICT",
            name="fk_snapshots_tenant_id_tenants",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "change_set_id"],
            ["change_sets.tenant_id", "change_sets.id"],
            ondelete="RESTRICT",
            name="fk_snapshots_tenant_id_change_set_id_change_sets",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_snapshots_tenant_id_id"),
        # One snapshot per change set.
        sa.UniqueConstraint(
            "tenant_id", "change_set_id", name="uq_snapshots_tenant_id_change_set_id"
        ),
        # Alembic prefixes each CHECK name by the naming convention, so it takes the bare
        # name (DEF-045).
        sa.CheckConstraint("scope IN ('lists', 'roadmap')", name="scope"),
        sa.CheckConstraint(
            "((scope = 'lists' AND scope_id IS NULL AND lists_revision IS NULL)"
            " OR (scope = 'roadmap' AND scope_id IS NOT NULL AND lists_revision IS NOT NULL"
            " AND lists_revision >= 0)) IS TRUE",
            name="scope_fields_match_scope",
        ),
        sa.CheckConstraint("schema_version >= 1", name="schema_version_positive"),
        sa.CheckConstraint("jsonb_typeof(content) = 'object'", name="content_object"),
    )


def _secure_snapshots() -> None:
    ddl.force_row_level_security("snapshots")
    # As `change_sets`: tenant reads, and the definer's own reads and appends, whose
    # routines name the tenant themselves.
    op.execute(
        f"CREATE POLICY tenant_select ON public.snapshots FOR SELECT USING ({TENANT_POLICY})"
    )
    op.execute(
        "CREATE POLICY history_definer_select ON public.snapshots"
        f" FOR SELECT TO {HISTORY_DEFINER} USING (true)"
    )
    op.execute(
        "CREATE POLICY history_definer_insert ON public.snapshots"
        f" FOR INSERT TO {HISTORY_DEFINER} WITH CHECK (true)"
    )
    op.execute("GRANT SELECT ON public.snapshots TO roadmaps_app")
    op.execute(f"GRANT SELECT, INSERT ON public.snapshots TO {HISTORY_DEFINER}")
    op.execute(
        "CREATE TRIGGER trg_snapshots_immutable"
        " BEFORE UPDATE OR DELETE OR TRUNCATE ON public.snapshots"
        " FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_immutable_history_mutation()"
    )


def _let_the_definer_read_what_it_snapshots() -> None:
    """The definer reads each snapshot's columns, by the tenant its routine is given."""
    for table, columns in DEFINER_SNAPSHOT_COLUMNS.items():
        op.execute(f"GRANT SELECT ({', '.join(columns)}) ON public.{table} TO {HISTORY_DEFINER}")
    # `roadmaps` has its definer policies from 0005.
    for table in ("families", "categories"):
        op.execute(
            f"CREATE POLICY history_definer_select ON public.{table}"
            f" FOR SELECT TO {HISTORY_DEFINER} USING (true)"
        )


def _create_roadmap_assignments_table() -> None:
    op.create_table(
        "roadmap_assignments",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("roadmap_id", sa.Uuid(), nullable=False),
        sa.Column("person_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_roadmap_assignments"),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_assignments_tenant_id_tenants",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "roadmap_id"],
            ["roadmaps.tenant_id", "roadmaps.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_assignments_tenant_id_roadmap_id_roadmaps",
        ),
        sa.ForeignKeyConstraint(
            ["person_id"],
            ["people.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_assignments_person_id_people",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_roadmap_assignments_tenant_id_id"),
    )
    op.create_index(
        "uq_roadmap_assignments_tenant_id_roadmap_id_person_id_active",
        "roadmap_assignments",
        ["tenant_id", "roadmap_id", "person_id"],
        unique=True,
        postgresql_where=sa.text("ended_at IS NULL"),
    )


def _secure_roadmap_assignments() -> None:
    """As `memberships` (ADR-015 _STY-103 amendments_), with an app insert (D3)."""
    ddl.force_row_level_security("roadmap_assignments")
    op.execute(
        "CREATE POLICY tenant_select ON public.roadmap_assignments"
        f" FOR SELECT USING ({TENANT_POLICY})"
    )
    op.execute(
        "CREATE POLICY app_insert ON public.roadmap_assignments FOR INSERT TO roadmaps_app"
        f" WITH CHECK ({TENANT_POLICY} AND ended_at IS NULL)"
    )
    op.execute(
        "CREATE POLICY app_update ON public.roadmap_assignments FOR UPDATE TO roadmaps_app"
        f" USING ({TENANT_POLICY} AND ended_at IS NULL) WITH CHECK ({TENANT_POLICY})"
    )
    op.execute(
        "CREATE POLICY owner_all ON public.roadmap_assignments FOR ALL TO roadmaps_owner"
        f" USING ({TENANT_POLICY}) WITH CHECK ({TENANT_POLICY})"
    )
    op.execute("GRANT SELECT ON public.roadmap_assignments TO roadmaps_app")
    op.execute(
        "GRANT INSERT (tenant_id, roadmap_id, person_id) ON public.roadmap_assignments"
        " TO roadmaps_app"
    )
    op.execute("GRANT UPDATE (ended_at, updated_at) ON public.roadmap_assignments TO roadmaps_app")


def _write_routines_as_the_definer() -> None:
    with ddl.as_definer(HISTORY_DEFINER):
        ddl.create_routines(revision)
        ddl.revoke_from_public("public.lock_tenant_scope(text)")
        op.execute("GRANT EXECUTE ON FUNCTION public.lock_tenant_scope(text) TO roadmaps_app")


def _attach_access_triggers() -> None:
    """The access guard (01) and summary (02), AFTER, as on `memberships` (STY-103)."""
    # The owner attaching a trigger needs EXECUTE on its function, which only the
    # definer, its owner, holds: lent for the attachment alone.
    with ddl.as_role(HISTORY_DEFINER):
        for routine in ACCESS_TRIGGER_ROUTINES:
            op.execute(f"GRANT EXECUTE ON FUNCTION {routine} TO roadmaps_owner")
    op.execute(
        "CREATE TRIGGER trg_roadmap_assignments_01_access_guard"
        " AFTER INSERT OR UPDATE OR DELETE ON public.roadmap_assignments"
        " FOR EACH ROW EXECUTE FUNCTION public.guard_access_working_write()"
    )
    op.execute(
        "CREATE TRIGGER trg_roadmap_assignments_02_access_summary"
        " AFTER INSERT OR UPDATE OR DELETE ON public.roadmap_assignments"
        " FOR EACH ROW EXECUTE FUNCTION public.record_access_change_summary()"
    )
    with ddl.as_role(HISTORY_DEFINER):
        for routine in ACCESS_TRIGGER_ROUTINES:
            op.execute(f"REVOKE EXECUTE ON FUNCTION {routine} FROM roadmaps_owner")


def upgrade() -> None:
    _allow_the_create_kind()
    _create_snapshots_table()
    _secure_snapshots()
    _let_the_definer_read_what_it_snapshots()
    _create_roadmap_assignments_table()
    _secure_roadmap_assignments()
    _write_routines_as_the_definer()
    _attach_access_triggers()


def downgrade() -> None:
    raise UpgradeOnlyError
