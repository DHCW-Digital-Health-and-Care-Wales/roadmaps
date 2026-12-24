"""STY-272 S3, S4: `0027` keeps each organisation's code and short name as its English ones.

Runs the revisions up to the one before on a database of its own, writes organisations as
they stood there, then runs `0027` and reads what it made of them.
"""

from collections.abc import Iterator

import pytest
from sqlalchemy import select

from roadmaps_api.database_url import DatabaseMode
from roadmaps_api.migrate import upgrade
from roadmaps_api.models import ChangeSummary, Organisation
from tests import harness

BEFORE: str = "0026_organisation_keys"
TARGET: str = "0027_bilingual_organisations"

# Each organisation's key and code, and the English abbreviation it keeps.
CODES = (
    ("national", " National ", None),
    ("cavuhb", " CAVUHB ", "CAVUHB"),
    ("pi", "P&I", "P&I"),
)


@pytest.fixture
def before_abbreviations() -> Iterator[str]:
    """A database at the revision before bilingual organisations."""
    name = harness.unique_name("bilingual")
    harness.create_database(name)
    upgrade(harness.migration_url(name), BEFORE, mode=DatabaseMode.PASSWORD)
    yield name
    harness.drop_database(name)


def test_the_migration_keeps_codes_as_english_abbreviations_but_national(
    before_abbreviations: str,
) -> None:
    with harness.admin(before_abbreviations) as connection:
        # The rows as they stood before `0027`, which no model describes, and without the
        # lists triggers, which need a change set the test does not exercise.
        connection.execute("SET session_replication_role = replica")
        [(tenant,)] = connection.execute(
            "INSERT INTO public.tenants (slug, name_en) VALUES ('alpha', 'Alpha') RETURNING id"
        ).fetchall()
        for key, code, _ in CODES:
            connection.execute(
                "INSERT INTO public.organisations"
                " (tenant_id, key, code, short_name, name_en, retired_at)"
                # A retired organisation keeps its code as an active one does.
                " VALUES (%s, %s, %s, %s, %s, CASE WHEN %s = 'pi' THEN now() END)",
                (tenant, key, code, f"{key} short", key, key),
            )

    upgrade(harness.migration_url(before_abbreviations), TARGET, mode=DatabaseMode.PASSWORD)

    with harness.admin_session(before_abbreviations) as session:
        kept = session.execute(
            select(
                Organisation.key,
                Organisation.abbreviation_en,
                Organisation.abbreviation_cy,
                Organisation.short_name_en,
                Organisation.short_name_cy,
            )
        ).all()
        # The backfill is no lists write, and the table's guards are back on after it.
        assert session.scalars(select(ChangeSummary.id)).all() == []
    assert set(kept) == {
        (key, abbreviation, None, f"{key} short", None) for key, _, abbreviation in CODES
    }
    with harness.admin(before_abbreviations) as connection:
        [(forced, triggers_off)] = connection.execute(
            "SELECT c.relrowsecurity AND c.relforcerowsecurity,"
            " (SELECT count(*) FROM pg_trigger AS t"
            "  WHERE t.tgrelid = c.oid AND t.tgenabled <> 'O')"
            " FROM pg_class AS c WHERE c.oid = 'public.organisations'::regclass"
        ).fetchall()
    assert (forced, triggers_off) == (True, 0)
