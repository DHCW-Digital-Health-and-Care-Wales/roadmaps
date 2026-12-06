"""Roadmap scratches: one private JSONB scratch per person per roadmap.

Creates `roadmap_scratches` (STY-143 S1; ADR-015 _Editing_, _STY-143 to STY-150
amendments_): keyed by its tenant, roadmap and person, holding the scratch's schema
version, the draft revision it started from, its `uuidv7()` `version`, its payload and
when its expiry warning went out. The payload is a JSON object of at most 2 MiB as
`jsonb::text` spells it, twice the API's 1 MiB body limit, so PostgreSQL's spacing never
refuses a body the API took (D4).

It is under forced row-level security with one policy, for `roadmaps_app` alone, matching
both the session's tenant and its person on `USING` and `WITH CHECK`, so no other person,
a Tenant Admin included, reads, changes or deletes a scratch, and an unset or empty
`app.tenant_id` or `app.person_id` matches no row (D3). `roadmaps_app` selects, inserts
and deletes rows and updates only what a write replaces, never a key or `created_at`.
No other role is granted anything on it, `roadmaps_history_definer` included, and no
trigger guards or summarises it: a scratch is never history, so its writes need no
change set (ADR-015 _History_).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from roadmaps_api.database import TENANT_POLICY
from roadmaps_api.migrations import UpgradeOnlyError, ddl

revision: str = "0012_roadmap_scratches"
down_revision: str | None = "0011_publications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

APP_ROLE = "roadmaps_app"
# The tenant's policy and the person's beside it: no row matches while either is unset.
# The setting's name is written out, so the revision emits the same SQL once hosted
# (`migrations/ddl.py`).
OWNER_ONLY_POLICY = (
    f"{TENANT_POLICY} AND person_id = NULLIF(current_setting('app.person_id', true), '')::uuid"
)
APP_UPDATE_COLUMNS = (
    "schema_version",
    "base_revision",
    "version",
    "payload",
    "warned_at",
    "updated_at",
)


def _create_roadmap_scratches() -> None:
    op.create_table(
        "roadmap_scratches",
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("roadmap_id", sa.Uuid(), nullable=False),
        sa.Column("person_id", sa.Uuid(), nullable=False),
        sa.Column("schema_version", sa.Integer(), nullable=False),
        sa.Column("base_revision", sa.BigInteger(), nullable=False),
        sa.Column("version", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("warned_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint(
            "tenant_id", "roadmap_id", "person_id", name="pk_roadmap_scratches"
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id"],
            ["tenants.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_scratches_tenant_id_tenants",
        ),
        sa.ForeignKeyConstraint(
            ["person_id"],
            ["people.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_scratches_person_id_people",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "roadmap_id"],
            ["roadmaps.tenant_id", "roadmaps.id"],
            ondelete="RESTRICT",
            name="fk_roadmap_scratches_tenant_id_roadmap_id_roadmaps",
        ),
        # Alembic prefixes each CHECK name by the naming convention (DEF-045).
        sa.CheckConstraint("schema_version >= 1", name="schema_version_positive"),
        sa.CheckConstraint("base_revision >= 1", name="base_revision_positive"),
        sa.CheckConstraint("jsonb_typeof(payload) = 'object'", name="payload_object"),
        sa.CheckConstraint("octet_length(payload::text) <= 2097152", name="payload_max_bytes"),
    )


def _secure_roadmap_scratches() -> None:
    """Owner-only, for `roadmaps_app` alone (D3)."""
    ddl.force_row_level_security("roadmap_scratches")
    op.execute(
        f"CREATE POLICY app_own_scratch ON public.roadmap_scratches FOR ALL TO {APP_ROLE}"
        f" USING ({OWNER_ONLY_POLICY}) WITH CHECK ({OWNER_ONLY_POLICY})"
    )
    op.execute(f"GRANT SELECT, INSERT, DELETE ON public.roadmap_scratches TO {APP_ROLE}")
    op.execute(
        f"GRANT UPDATE ({', '.join(APP_UPDATE_COLUMNS)}) ON public.roadmap_scratches TO {APP_ROLE}"
    )


def upgrade() -> None:
    _create_roadmap_scratches()
    _secure_roadmap_scratches()


def downgrade() -> None:
    raise UpgradeOnlyError
