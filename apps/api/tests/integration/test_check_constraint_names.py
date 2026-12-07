"""Each CHECK constraint carries the name its model gives it (ADR-017 _Schema conventions_).

A revision that passes Alembic the full name (`name="ck_roadmaps_slug_format"`) gets the
`ck_<table>_` prefix again from the naming convention, and the models-to-migrations drift
check compares no CHECK constraints, so only the migrated catalog shows it (DEF-045).
"""

import re

import psycopg
from sqlalchemy import CheckConstraint

from roadmaps_api.models import Base


def _migrated_check_names(connection: psycopg.Connection) -> set[tuple[str, str]]:
    # Catalog probe: each CHECK constraint on a `public` table, beside its table's name.
    rows = connection.execute(
        "SELECT c.conrelid::regclass::text, c.conname FROM pg_constraint AS c"
        " WHERE c.contype = 'c' AND c.connamespace = 'public'::regnamespace"
    ).fetchall()
    assert rows, "the probe reads no CHECK constraint"
    return {(table, name) for table, name in rows}


def test_each_check_constraint_takes_the_name_its_model_gives_it(
    worker_admin: psycopg.Connection,
) -> None:
    modelled = {
        (table.name, str(constraint.name))
        for table in Base.metadata.tables.values()
        for constraint in table.constraints
        if isinstance(constraint, CheckConstraint)
    }

    assert _migrated_check_names(worker_admin) == modelled


def test_no_check_constraint_doubles_its_prefix(worker_admin: psycopg.Connection) -> None:
    # A name past 63 bytes is cut short, so only the repeated prefix's start is matched.
    doubled = {
        name
        for table, name in _migrated_check_names(worker_admin)
        if re.match(f"ck_{re.escape(table)}_ck_", name)
    }

    assert doubled == set(), "pass Alembic the CHECK constraint's bare name"
