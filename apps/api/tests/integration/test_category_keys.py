"""STY-157 S7: `0015` gives each existing category a key and a position, collision-free.

Runs the revisions up to the one before on a database of its own, writes categories as
they stood there, then runs `0015`, and reads the keys and positions it derived.
"""

from collections.abc import Iterator
from datetime import UTC, datetime
from uuid import UUID, uuid7

import psycopg
import pytest
from alembic import command
from sqlalchemy import create_engine, select
from sqlalchemy.pool import NullPool

from roadmaps_api.migrations import alembic_config
from roadmaps_api.models import Category
from tests import harness

BEFORE: str = "0014_check_constraint_names"
TARGET: str = "0015_site_reader_categories"


def upgrade_to(database: str, revision: str) -> None:
    engine = create_engine(harness.migration_url(database), poolclass=NullPool)
    try:
        with engine.connect() as connection:
            command.upgrade(alembic_config(connection), revision)
            connection.commit()
    finally:
        engine.dispose()


@pytest.fixture
def before_keys() -> Iterator[str]:
    """A database at the revision before category keys."""
    name = harness.unique_name("keys")
    harness.create_database(name)
    upgrade_to(name, BEFORE)
    yield name
    harness.drop_database(name)


def add_tenant(connection: psycopg.Connection, slug: str) -> UUID:
    row = connection.execute(
        "INSERT INTO public.tenants (slug, name_en) VALUES (%s, %s) RETURNING id", (slug, slug)
    ).fetchone()
    assert row is not None
    return row[0]


# Alpha's categories, in `id` order, and the key each takes.
ALPHA = (
    ("GP & Community Services", "gp-community-services"),
    # Its natural key is the suffix the next one would take first.
    ("GP Community Services 2", "gp-community-services-2"),
    ("GP & Community Services!", "gp-community-services-3"),
    # Nothing left once each run of anything but a-z0-9 is a hyphen.
    ("Ŵŷ", "category"),
    ("Âê", "category-2"),
    # Cut to 54 code points, then the hyphen it ends on trimmed.
    ("a" * 53 + " b", "a" * 53),
    ("  Tests,  Scans & Results  ", "tests-scans-results"),
)


def test_the_migration_keys_and_orders_each_tenant_s_categories(before_keys: str) -> None:
    created_at = datetime(2026, 1, 1, tzinfo=UTC)
    alpha_ids = [uuid7() for _ in ALPHA]
    beta_id = uuid7()
    with harness.admin(before_keys) as connection:
        # The rows as they stood before `0015`, which no model describes, and without the
        # lists triggers, which need a change set the test does not exercise.
        connection.execute("SET session_replication_role = replica")
        alpha = add_tenant(connection, "alpha")
        beta = add_tenant(connection, "beta")
        rows = [(alpha, i, name) for i, (name, _key) in zip(alpha_ids, ALPHA, strict=True)]
        rows.append((beta, beta_id, "GP & Community Services"))
        for tenant, category_id, name in rows:
            # A retired category takes its key and position as an active one does.
            retired_at = created_at if category_id == alpha_ids[1] else None
            connection.execute(
                "INSERT INTO public.categories"
                " (id, tenant_id, name_en, retired_at, created_at, updated_at)"
                " VALUES (%s, %s, %s, %s, %s, %s)",
                (category_id, tenant, name, retired_at, created_at, created_at),
            )

    upgrade_to(before_keys, TARGET)

    with harness.admin_session(before_keys) as session:
        found = {row.id: (row.key, row.position) for row in session.scalars(select(Category))}
    assert found == {
        **{
            category_id: (key, position)
            for position, (category_id, (_name, key)) in enumerate(
                zip(alpha_ids, ALPHA, strict=True), start=1
            )
        },
        beta_id: ("gp-community-services", 1),
    }
