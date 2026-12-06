"""Publications, the `'publish'` and `'unpublish'` kinds and a frozen `roadmaps.published`.

Creates the tenant-owned, soft-ended `publications` table (STY-140 S1, D3): each row pins
one snapshot of its own roadmap, through a composite foreign key onto the new
`uq_snapshots_tenant_id_scope_id_id`, so it can name neither another roadmap's snapshot
nor a `'lists'` one, and names the change set that published it and, once ended, the
one that ended it. Its actor is that change set's, so it has no person column of its
own. At most one row of a roadmap is active (`ended_at IS NULL`). It is under forced
row-level security: `roadmaps_app` reads it, inserts an active row by its keys alone, so
`published_at` always takes `now()`, and only ends an active one, with no `DELETE`;
`roadmaps_history_definer` reads every column but `published_at`.

Each write meets `guard_publication_write()` and `record_publication_change_summary()`
(S2): only a `'publish'` change set open on the row's roadmap inserts one, naming itself,
and never on a retired roadmap; `'publish'`, `'unpublish'` or `'retire'` ends an active one
and changes nothing else; nothing deletes one. The roadmap and item guards refuse any
write but the open's revision move in a `'publish'` or `'unpublish'` change set, so they
change no draft content, and `sign_off_roadmap_change_set_internal` stores no snapshot
for them, since they pin one (ADR-015 _History_). Sign-off refuses a `'publish'` that
leaves no publication of its own active, an `'unpublish'` that ended none or leaves one
active, and any roadmap change set that leaves a retired roadmap published (D4).

Freezes `roadmaps.published` until `CHO-074` drops it (S3, D5): `roadmaps_app` loses
`UPDATE (published)` but keeps its table-level `INSERT`, so the release before this one,
which inserts `published = false`, still runs while a deploy migrates. The definer loses
`SELECT (published)`, which no routine reads since `0010_roadmap_items`'s version 2
sign-off, and the roadmap summary no longer records it. No row is copied from
`roadmaps.published` into `publications` (D2): no hosted database holds roadmaps yet,
and the seeder writes publications itself.

The routines are `roadmaps_history_definer`'s: it creates and replaces them as that role
(`ddl.as_definer`), keeping the replaced ones' owner and grants, and lends the owner
`EXECUTE` to attach the new triggers (`ddl.lent_execute`). Their `CREATE [OR REPLACE]`
statements are in `0011_publications.sql`, run as written.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from roadmaps_api.database import TENANT_POLICY
from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0011_publications"
down_revision: str | None = "0010_roadmap_items"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUIDV7 = sa.text("uuidv7()")
NOW = sa.text("now()")
APP_ROLE = "roadmaps_app"
HISTORY_DEFINER = "roadmaps_history_definer"
# An app insert names the row's keys alone: `published_at` takes `now()`, and a row is
# inserted active (S1).
APP_INSERT_COLUMNS = ("tenant_id", "roadmap_id", "snapshot_id", "published_by_change_set_id")
APP_UPDATE_COLUMNS = ("ended_at", "ended_by_change_set_id")
# What the sign-off reads to hold its invariants: never `published_at` (S1).
DEFINER_SELECT_COLUMNS = (
    "id",
    "tenant_id",
    "roadmap_id",
    "snapshot_id",
    "published_by_change_set_id",
    "ended_at",
    "ended_by_change_set_id",
)
PUBLICATION_TRIGGER_ROUTINES = (
    "public.guard_publication_write()",
    "public.record_publication_change_summary()",
)


def _let_publications_pin_their_roadmap_s_snapshots() -> None:
    """What a publication's snapshot key refers to, so it names its own roadmap's alone."""
    op.create_unique_constraint(
        "uq_snapshots_tenant_id_scope_id_id", "snapshots", ["tenant_id", "scope_id", "id"]
    )


def _create_publications() -> None:
    op.create_table(
        "publications",
        sa.Column("id", sa.Uuid(), server_default=UUIDV7, nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("roadmap_id", sa.Uuid(), nullable=False),
        sa.Column("snapshot_id", sa.Uuid(), nullable=False),
        sa.Column("published_by_change_set_id", sa.Uuid(), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_by_change_set_id", sa.Uuid(), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_publications"),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            ondelete="RESTRICT",
            name="fk_publications_tenant_id_tenants",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "roadmap_id"],
            ["roadmaps.tenant_id", "roadmaps.id"],
            ondelete="RESTRICT",
            name="fk_publications_tenant_id_roadmap_id_roadmaps",
        ),
        # Its own roadmap's snapshot: a `'lists'` snapshot has no `scope_id` to match.
        sa.ForeignKeyConstraint(
            ["tenant_id", "roadmap_id", "snapshot_id"],
            ["snapshots.tenant_id", "snapshots.scope_id", "snapshots.id"],
            ondelete="RESTRICT",
            name="fk_publications_tenant_id_snapshot_id_snapshots",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "published_by_change_set_id"],
            ["change_sets.tenant_id", "change_sets.id"],
            ondelete="RESTRICT",
            name="fk_publications_published_by_change_set_id_change_sets",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "ended_by_change_set_id"],
            ["change_sets.tenant_id", "change_sets.id"],
            ondelete="RESTRICT",
            name="fk_publications_ended_by_change_set_id_change_sets",
        ),
        sa.UniqueConstraint("tenant_id", "id", name="uq_publications_tenant_id_id"),
        # Alembic prefixes each CHECK name by the naming convention (DEF-045).
        sa.CheckConstraint(
            "(ended_at IS NULL) = (ended_by_change_set_id IS NULL)", name="ended_together"
        ),
        sa.CheckConstraint(
            "ended_at IS NULL OR ended_at >= published_at", name="ended_after_published"
        ),
        sa.CheckConstraint(
            "ended_by_change_set_id IS NULL"
            " OR ended_by_change_set_id <> published_by_change_set_id",
            name="ended_by_another_change_set",
        ),
    )
    # One active publication per roadmap; ended ones are its history.
    op.create_index(
        "uq_publications_tenant_id_roadmap_id_active",
        "publications",
        ["tenant_id", "roadmap_id"],
        unique=True,
        postgresql_where=sa.text("ended_at IS NULL"),
    )


def _secure_publications() -> None:
    """As `roadmap_assignments` (STY-127 S3), with the definer's reads beside."""
    ddl.force_row_level_security("publications")
    op.execute(
        f"CREATE POLICY tenant_select ON public.publications FOR SELECT USING ({TENANT_POLICY})"
    )
    op.execute(
        f"CREATE POLICY app_insert ON public.publications FOR INSERT TO {APP_ROLE}"
        f" WITH CHECK ({TENANT_POLICY} AND ended_at IS NULL)"
    )
    op.execute(
        f"CREATE POLICY app_update ON public.publications FOR UPDATE TO {APP_ROLE}"
        f" USING ({TENANT_POLICY} AND ended_at IS NULL) WITH CHECK ({TENANT_POLICY})"
    )
    op.execute(
        "CREATE POLICY owner_all ON public.publications FOR ALL TO roadmaps_owner"
        f" USING ({TENANT_POLICY}) WITH CHECK ({TENANT_POLICY})"
    )
    # The sign-off reads every tenant's rows, so it names its tenant itself.
    op.execute(
        "CREATE POLICY history_definer_select ON public.publications"
        f" FOR SELECT TO {HISTORY_DEFINER} USING (true)"
    )
    op.execute(f"GRANT SELECT ON public.publications TO {APP_ROLE}")
    op.execute(
        f"GRANT INSERT ({', '.join(APP_INSERT_COLUMNS)}) ON public.publications TO {APP_ROLE}"
    )
    op.execute(
        f"GRANT UPDATE ({', '.join(APP_UPDATE_COLUMNS)}) ON public.publications TO {APP_ROLE}"
    )
    op.execute(
        f"GRANT SELECT ({', '.join(DEFINER_SELECT_COLUMNS)})"
        f" ON public.publications TO {HISTORY_DEFINER}"
    )


def _freeze_roadmaps_published() -> None:
    """Nothing changes or snapshots `roadmaps.published` again (D5); inserts still may."""
    op.execute("REVOKE UPDATE (published) ON public.roadmaps FROM roadmaps_app")
    op.execute("REVOKE SELECT (published) ON public.roadmaps FROM roadmaps_history_definer")


def _attach_publication_triggers() -> None:
    """The guard (01) and summary (02), AFTER, as on `roadmaps` (STY-116)."""
    with ddl.lent_execute(HISTORY_DEFINER, *PUBLICATION_TRIGGER_ROUTINES):
        op.execute(
            "CREATE TRIGGER trg_publications_01_publication_guard"
            " AFTER INSERT OR UPDATE OR DELETE ON public.publications"
            " FOR EACH ROW EXECUTE FUNCTION public.guard_publication_write()"
        )
        op.execute(
            "CREATE TRIGGER trg_publications_02_publication_summary"
            " AFTER INSERT OR UPDATE OR DELETE ON public.publications"
            " FOR EACH ROW EXECUTE FUNCTION public.record_publication_change_summary()"
        )


def upgrade() -> None:
    _let_publications_pin_their_roadmap_s_snapshots()
    _create_publications()
    _secure_publications()
    _freeze_roadmaps_published()
    with ddl.as_definer(HISTORY_DEFINER):
        ddl.create_routines(revision)
        # Its default privileges grant `PUBLIC` nothing already; no role is granted any.
        ddl.revoke_from_public(*PUBLICATION_TRIGGER_ROUTINES)
    _attach_publication_triggers()


def downgrade() -> None:
    raise UpgradeOnlyError
