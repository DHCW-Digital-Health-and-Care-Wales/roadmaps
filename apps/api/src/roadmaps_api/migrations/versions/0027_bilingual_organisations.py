"""An organisation's optional bilingual abbreviation and bilingual short name (STY-272).

`organisations.code` gives way to an optional abbreviation, `abbreviation_en` and
`abbreviation_cy`, Welsh only beside English, each bounded as the code was. Existing rows
keep their trimmed code as the English one, but for All Wales's `National`, which stood in
for having none; every Welsh one starts absent (S3). `short_name` becomes `short_name_en`,
keeping its values and grants, beside an optional `short_name_cy` (S4).

Two partial unique indexes reserve what each language shows, across active and retired rows:
the English abbreviation, and the Welsh one or the English it falls back to. The English
index is created first, so PostgreSQL, which checks a table's indexes in the order they were
made, names it when a row meets both (DEF-065 D7).

`roadmaps_app` updates the new columns as it did the old, and `roadmaps_history_definer`
reads them for the lists sign-off, which keeps `schema_version = 3`, and the lists summary.
That role owns both routines, so it replaces them (`ddl.as_definer`), keeping their owner and
grants. Snapshots and summaries already stored are never rewritten, so a version 3 one from
before this revision holds `code` and `short_name` (S5). Their `CREATE OR REPLACE` statements
are in `0027_bilingual_organisations.sql`, run as written.

**Not compatible with the version before it.** The owner waived ADR-017's rule that a
revision is, for this one alone (DEF-065 D4): it drops `code` and renames `short_name` in one
step, not by expanding and later contracting, because no production service or data exists
yet and hosted `dev` holds fake data only. The version before it, while it still serves,
fails every read of an organisation from the moment this commits, and a deploy cannot roll
back past this revision.

Deploy order: migrate and deploy the API before building or syncing `apps/public-site` with
`ROADMAPS_SOURCE=api`. Against an older API the site's sync refuses the answer, as an older
site does this one's, and the last snapshot stays in place.
"""

from collections.abc import Sequence
from typing import Final

import sqlalchemy as sa
from alembic import op

from roadmaps_api.migrations import UpgradeOnlyError, ddl
from roadmaps_api.roles import APP_ROLE, HISTORY_DEFINER_ROLE

revision: str = "0027_bilingual_organisations"
down_revision: str | None = "0026_organisation_keys"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# As `models.py` bounds them; a revision keeps its own copy, since it never changes.
ABBREVIATION_MAX_LENGTH: Final = 32
SHORT_NAME_MAX_LENGTH: Final = 100
# `short_name_en` keeps the grants `short_name` had.
NEW_COLUMNS: Final = "abbreviation_en, abbreviation_cy, short_name_cy"


def _replace_code_with_abbreviation() -> None:
    op.add_column("organisations", sa.Column("abbreviation_en", sa.Text(), nullable=True))
    op.add_column("organisations", sa.Column("abbreviation_cy", sa.Text(), nullable=True))
    with ddl.lists_backfill("organisations"):
        op.execute(
            "UPDATE public.organisations SET abbreviation_en = btrim(code)"
            " WHERE lower(btrim(code)) <> 'national'"
        )
    # Its unique index, checks and grants go with it.
    op.drop_column("organisations", "code")
    op.create_check_constraint(
        "abbreviation_en_non_blank",
        "organisations",
        "abbreviation_en IS NULL OR btrim(abbreviation_en) <> ''",
    )
    op.create_check_constraint(
        "abbreviation_cy_needs_en",
        "organisations",
        "abbreviation_cy IS NULL OR (abbreviation_en IS NOT NULL AND btrim(abbreviation_cy) <> '')",
    )
    for column in ("abbreviation_en", "abbreviation_cy"):
        op.create_check_constraint(
            f"{column}_max_length",
            "organisations",
            f"{column} IS NULL OR char_length({column}) <= {ABBREVIATION_MAX_LENGTH}",
        )
    # English before Welsh: see the module's docstring.
    for language, shown in (
        ("en", "abbreviation_en"),
        ("cy", "coalesce(abbreviation_cy, abbreviation_en)"),
    ):
        op.create_index(
            f"uq_organisations_tenant_id_abbreviation_{language}_key",
            "organisations",
            ["tenant_id", sa.text(f"lower(btrim({shown}))")],
            unique=True,
            postgresql_where=sa.text("abbreviation_en IS NOT NULL"),
        )


def _make_short_name_bilingual() -> None:
    op.alter_column("organisations", "short_name", new_column_name="short_name_en")
    for check in ("non_blank", "max_length"):
        op.execute(
            "ALTER TABLE public.organisations RENAME CONSTRAINT"
            f" ck_organisations_short_name_{check} TO ck_organisations_short_name_en_{check}"
        )
    op.add_column("organisations", sa.Column("short_name_cy", sa.Text(), nullable=True))
    op.create_check_constraint(
        "short_name_cy_non_blank",
        "organisations",
        "short_name_cy IS NULL OR btrim(short_name_cy) <> ''",
    )
    op.create_check_constraint(
        "short_name_cy_max_length",
        "organisations",
        f"short_name_cy IS NULL OR char_length(short_name_cy) <= {SHORT_NAME_MAX_LENGTH}",
    )


def upgrade() -> None:
    _replace_code_with_abbreviation()
    _make_short_name_bilingual()
    op.execute(f"GRANT UPDATE ({NEW_COLUMNS}) ON public.organisations TO {APP_ROLE}")
    op.execute(f"GRANT SELECT ({NEW_COLUMNS}) ON public.organisations TO {HISTORY_DEFINER_ROLE}")
    with ddl.as_definer(HISTORY_DEFINER_ROLE):
        ddl.create_routines(revision)


def downgrade() -> None:
    raise UpgradeOnlyError
