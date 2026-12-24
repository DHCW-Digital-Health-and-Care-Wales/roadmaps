"""DEF-065 S2: `0026` gives each existing organisation a key from its code, collision-free.

Runs the revisions up to the one before on a database of its own, writes organisations as
they stood there, then runs `0026`, and reads the keys it derived.
"""

from collections.abc import Iterator
from uuid import UUID, uuid7

import pytest
from sqlalchemy import select

from roadmaps_api.database_url import DatabaseMode
from roadmaps_api.migrate import upgrade
from roadmaps_api.models import ChangeSummary, Organisation
from tests import harness

BEFORE: str = "0025_platform_person_control"
TARGET: str = "0026_organisation_keys"


@pytest.fixture
def before_keys() -> Iterator[str]:
    """A database at the revision before organisation keys."""
    name = harness.unique_name("keys")
    harness.create_database(name)
    upgrade(harness.migration_url(name), BEFORE, mode=DatabaseMode.PASSWORD)
    yield name
    harness.drop_database(name)


# Each tenant's codes, in `id` order, and the key each takes. Alpha's are the built-in ones,
# whose keys are the ids the public site's filter already gives them.
CODES = {
    "alpha": (
        ("National", "national"),
        ("ABUHB", "abuhb"),
        ("BCUHB", "bcuhb"),
        ("CAVUHB", "cavuhb"),
        ("CTMUHB", "ctmuhb"),
        ("HDUHB", "hduhb"),
        ("PTHB", "pthb"),
        ("SBUHB", "sbuhb"),
        ("VUNHST", "vunhst"),
        ("WAST", "wast"),
        ("PHW", "phw"),
        ("HEIW", "heiw"),
        ("DHCW", "dhcw"),
        ("P&I", "pi"),
    ),
    "beta": (
        ("P&I", "pi"),
        ("PI", "pi-2"),
        # Only ASCII is folded, so the accented capital goes.
        ("Môn 1", "mn1"),
        # Nothing left, then the key that takes when a code gives it too.
        ("&&", "organisation"),
        ("Organisation", "organisation-2"),
        ("Ŵ", "organisation-3"),
    ),
}


def test_the_migration_keys_each_tenant_s_organisations_by_their_code(before_keys: str) -> None:
    expected: dict[UUID, str] = {}
    with harness.admin(before_keys) as connection:
        # The rows as they stood before `0026`, which no model describes, and without the
        # lists triggers, which need a change set the test does not exercise.
        connection.execute("SET session_replication_role = replica")
        for slug, codes in CODES.items():
            [(tenant,)] = connection.execute(
                "INSERT INTO public.tenants (slug, name_en) VALUES (%s, %s) RETURNING id",
                (slug, slug),
            ).fetchall()
            rows = [(uuid7(), code, key) for code, key in codes]
            # Written last first, so only the numbering's order by `id` keys them as listed.
            for organisation_id, code, key in reversed(rows):
                connection.execute(
                    "INSERT INTO public.organisations"
                    " (id, tenant_id, code, short_name, name_en, retired_at)"
                    # A retired organisation takes its key as an active one does.
                    " VALUES (%s, %s, %s, %s, %s, CASE WHEN %s = 'P&I' THEN now() END)",
                    (organisation_id, tenant, code, code, code, code),
                )
                expected[organisation_id] = key

    upgrade(harness.migration_url(before_keys), TARGET, mode=DatabaseMode.PASSWORD)

    with harness.admin_session(before_keys) as session:
        assert dict(session.execute(select(Organisation.id, Organisation.key)).all()) == expected
        # The backfill is no lists write, and the table's guards are back on after it.
        assert session.scalars(select(ChangeSummary.id)).all() == []
    with harness.admin(before_keys) as connection:
        [(forced, triggers_off)] = connection.execute(
            "SELECT c.relrowsecurity AND c.relforcerowsecurity,"
            " (SELECT count(*) FROM pg_trigger AS t"
            "  WHERE t.tgrelid = c.oid AND t.tgenabled <> 'O')"
            " FROM pg_class AS c WHERE c.oid = 'public.organisations'::regclass"
        ).fetchall()
    assert (forced, triggers_off) == (True, 0)
