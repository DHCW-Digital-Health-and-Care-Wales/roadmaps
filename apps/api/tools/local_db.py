"""Shared superuser guards, table-teardown metadata and SQLAlchemy truncate helper.

`tools.bootstrap_database` and `tools.seed` share the environment/URL/superuser guards here,
which admit a developer's machine or hosted `dev` alone (`admits_mock`, STY-124 D3);
`tests.harness.empty_tables` and `truncate_public_tables` share `VERSION_TABLE` and
`PUBLIC_TABLES_QUERY`.
"""

from collections.abc import Mapping
from typing import Final

from sqlalchemy import Connection

from roadmaps_api.database_url import database_loopback_ip, libpq_address_overrides
from roadmaps_api.settings import mock_refusals, refuse

ADMIN_DATABASE_URL: Final = "ROADMAPS_ADMIN_DATABASE_URL"
VERSION_TABLE: Final = "alembic_version"

SUPERUSER_QUERY: Final = "SELECT rolsuper FROM pg_roles WHERE rolname = current_user"
PUBLIC_TABLES_QUERY: Final = (
    "SELECT tablename FROM pg_tables"
    " WHERE schemaname = 'public' AND tablename <> %s"
    " ORDER BY tablename"
)


def validated_admin_url(environ: Mapping[str, str]) -> str:
    """The admin URL where `admits_mock` holds and its host is a literal loopback IP.

    Refuses otherwise, naming only the settings (`mock_refusals`, a libpq variable that could
    take the connection elsewhere, `ADMIN_DATABASE_URL`).
    """
    invalid = mock_refusals(environ) + libpq_address_overrides(environ)
    url = environ.get(ADMIN_DATABASE_URL, "").strip()
    if database_loopback_ip(url) is None:
        invalid.append(ADMIN_DATABASE_URL)
    if invalid:
        refuse(invalid)
    return url


def truncate_public_tables(connection: Connection) -> None:
    """Truncates every `public` table except `alembic_version`, then restores `'origin'` mode."""
    tables = list(connection.exec_driver_sql(PUBLIC_TABLES_QUERY, (VERSION_TABLE,)).scalars())
    if not tables:
        return
    quote = connection.dialect.identifier_preparer.quote
    targets = ", ".join(f"public.{quote(table)}" for table in tables)
    # Replica mode is scoped strictly to teardown so immutable history tables can be cleared;
    # origin mode is restored immediately before any write.
    connection.exec_driver_sql("SET LOCAL session_replication_role = 'replica'")
    connection.exec_driver_sql(f"TRUNCATE {targets} CASCADE")
    connection.exec_driver_sql("SET LOCAL session_replication_role = 'origin'")
