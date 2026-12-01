"""CHO-064 S3: plpgsql_check passes every PL/pgSQL routine the migrations create.

PostgreSQL checks a routine's syntax at `CREATE FUNCTION` but plans each statement only
when it first runs, so a wrong column in a branch no test takes passes the migration and
every test. plpgsql_check reads each body against the migrated schema: each routine in
`public`, and each trigger routine against each table it fires on.

The API's local and CI database image carries the extension (`apps/api/db/Dockerfile`).
The test creates it in a schema of its own, in the worker's database, inside a
transaction it rolls back, so no migration, template or hosted database ever holds it
(ADR-015 _Engine_).
"""

from collections.abc import Iterator

import psycopg
import pytest

# Each PL/pgSQL routine in `public`: a trigger routine once per table it fires on, any
# other routine once, with no table.
ROUTINES_AND_TABLES = """
SELECT p.oid::regprocedure::text AS routine, 0::oid AS relation, NULL AS relation_name
FROM pg_proc AS p
JOIN pg_language AS l ON l.oid = p.prolang
WHERE p.pronamespace = 'public'::regnamespace
  AND l.lanname = 'plpgsql'
  AND p.prorettype <> 'trigger'::regtype
UNION ALL
SELECT DISTINCT p.oid::regprocedure::text, t.tgrelid, t.tgrelid::regclass::text
FROM pg_trigger AS t
JOIN pg_proc AS p ON p.oid = t.tgfoid
JOIN pg_language AS l ON l.oid = p.prolang
WHERE p.pronamespace = 'public'::regnamespace
  AND l.lanname = 'plpgsql'
  AND NOT t.tgisinternal
ORDER BY 1, 3
"""
PLPGSQL_ROUTINES = """
SELECT p.oid::regprocedure::text
FROM pg_proc AS p
JOIN pg_language AS l ON l.oid = p.prolang
WHERE p.pronamespace = 'public'::regnamespace AND l.lanname = 'plpgsql'
"""
# Every finding but the performance warnings, which CHO-064 leaves out of scope.
CHECK = """
SELECT level, message
FROM plpgsql_check.plpgsql_check_function_tb(
    %s::regprocedure,
    %s::oid::regclass,
    fatal_errors => false,
    other_warnings => true,
    extra_warnings => true,
    security_warnings => true,
    performance_warnings => false
)
"""


@pytest.fixture
def plpgsql_check(worker_admin: psycopg.Connection) -> Iterator[psycopg.Connection]:
    """The worker's superuser connection with the extension, until the test rolls it back."""
    with worker_admin.transaction(force_rollback=True):
        worker_admin.execute("CREATE SCHEMA plpgsql_check")
        worker_admin.execute("CREATE EXTENSION plpgsql_check SCHEMA plpgsql_check")
        yield worker_admin


def findings(connection: psycopg.Connection, routine: str, table: int = 0) -> list[tuple[str, str]]:
    return [(level, message) for level, message in connection.execute(CHECK, (routine, table))]


def test_plpgsql_check_finds_nothing_in_any_routine(plpgsql_check: psycopg.Connection) -> None:
    checked = plpgsql_check.execute(ROUTINES_AND_TABLES).fetchall()

    found = {
        (routine, name): result
        for routine, table, name in checked
        if (result := findings(plpgsql_check, routine, table))
    }

    assert found == {}
    routines = {routine for (routine,) in plpgsql_check.execute(PLPGSQL_ROUTINES)}
    assert routines, "the migrations create PL/pgSQL routines"
    assert {routine for routine, _table, _name in checked} == routines


def test_a_missing_column_in_an_untaken_branch_passes_postgresql_and_fails_the_check(
    plpgsql_check: psycopg.Connection,
) -> None:
    plpgsql_check.execute("CREATE SCHEMA probe")
    plpgsql_check.execute("""
        CREATE FUNCTION probe.reads_a_missing_column(p_take boolean)
        RETURNS bigint
        LANGUAGE plpgsql
        AS $fn$
        BEGIN
            IF p_take THEN
                RETURN (SELECT count(no_such_column) FROM public.tenants);
            END IF;
            RETURN 0;
        END;
        $fn$
    """)

    ran = plpgsql_check.execute("SELECT probe.reads_a_missing_column(false)").fetchone()

    assert ran == (0,)
    assert findings(plpgsql_check, "probe.reads_a_missing_column(boolean)") == [
        ("error", 'column "no_such_column" does not exist')
    ]
