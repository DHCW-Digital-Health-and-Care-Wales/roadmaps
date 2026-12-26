"""The database test harness (STY-091 S9, ADR-017 _Tests_; `tests/integration/AGENTS.md`).

Once per run the controller builds a template database through the code
`pnpm api:migrate` runs, then adds the probe table; each pytest-xdist worker clones its
own database from it, owned by the owner role and given the bootstrap file's
database-scoped part, and its tests connect as a login of the application's role.
Between tests a superuser connection, which exists only here, empties every table but
`alembic_version`.
"""

import hashlib
import os
import uuid
from collections.abc import Callable, Generator
from contextlib import contextmanager
from typing import Any, Final, LiteralString

import psycopg
from psycopg import sql
from sqlalchemy import ColumnElement, Connection, Engine, create_engine, event, func, select
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from roadmaps_api.database import TENANT_POLICY
from roadmaps_api.database_url import DatabaseMode
from roadmaps_api.migrate import upgrade
from roadmaps_api.models import Base
from roadmaps_api.roles import APP_ROLE, OWNER_ROLE, database_scoped_sql
from tools.bootstrap_database import (
    APP_LOGIN,
    LOCAL_PASSWORD,
    MIGRATION_LOGIN,
    PLATFORM_LOGIN,
    PURGE_LOGIN,
    SITE_READER_LOGIN,
    libpq_url,
)
from tools.local_db import ADMIN_DATABASE_URL, PUBLIC_TABLES_QUERY, VERSION_TABLE

# Owned by the owner role, under forced row-level security with the policy ADR-015's
# tenant-owned tables use (STY-091 D13, D33). Not a migration's: the drift check leaves
# it out.
PROBE_TABLE: Final = "harness_probe"
# Where a test that needs `/ready` to find no version table moves it (`versions`).
MOVED_VERSION_TABLE: Final = "alembic_version_moved"
# A test that leaves a connection holding a lock fails the emptying, not the run.
LOCK_TIMEOUT: Final = "5s"
OPEN_ACCESS_CHANGE_SET: Final = (
    b"SELECT change_set_id FROM public.open_access_change_set_internal("
    b" %s, 'access_change', 'system', NULL, 'test', %s, %s, NULL, NULL)"
)


def admin_url(database: str | None = None) -> str:
    """Compose's superuser, from `ROADMAPS_ADMIN_DATABASE_URL`, on the database."""
    url = os.environ.get(ADMIN_DATABASE_URL)
    if not url:
        msg = f"Run the tests with pnpm api:test, which sets {ADMIN_DATABASE_URL}."
        raise RuntimeError(msg)
    parsed = make_url(url)
    return parsed.set(database=database or parsed.database).render_as_string(hide_password=False)


def login_url(login: str, database: str, password: str = LOCAL_PASSWORD) -> str:
    """A login's SQLAlchemy URL for the database, on the admin's server."""
    return (
        make_url(admin_url(database))
        .set(username=login, password=password)
        .render_as_string(hide_password=False)
    )


def app_url(database: str) -> str:
    return login_url(APP_LOGIN, database)


def migration_url(database: str) -> str:
    return login_url(MIGRATION_LOGIN, database)


def platform_url(database: str) -> str:
    return login_url(PLATFORM_LOGIN, database)


def purge_url(database: str) -> str:
    return login_url(PURGE_LOGIN, database)


def site_reader_url(database: str) -> str:
    return login_url(SITE_READER_LOGIN, database)


@contextmanager
def admin(database: str | None = None) -> Generator[psycopg.Connection]:
    """A superuser connection, committing each statement."""
    with psycopg.connect(libpq_url(admin_url(database)), autocommit=True) as connection:
        yield connection


# The superuser's engine for each database a test has opened, until `drop_database`.
_admin_engines: dict[str, Engine] = {}


def _admin_engine(database: str) -> Engine:
    """The superuser's engine for a database, made on its first use.

    A test opens several admin sessions, and a new connection costs far more than what
    most of them send. A connection goes back to the pool with none of its session's state
    (`DISCARD ALL`), so each block starts as on a new one, `LOCK_TIMEOUT` its default.
    """
    if database in _admin_engines:
        return _admin_engines[database]
    engine = create_engine(
        admin_url(database),
        hide_parameters=True,
        # A test may hold any number at once.
        max_overflow=-1,
        pool_reset_on_return=None,
        connect_args={
            "options": f"-c lock_timeout={LOCK_TIMEOUT}",
            # `DISCARD ALL` drops the statements psycopg would believe still prepared.
            "prepare_threshold": None,
        },
    )

    def discard_session(connection: psycopg.Connection, *_: object) -> None:
        if connection.closed:
            return
        connection.rollback()
        connection.autocommit = True
        connection.execute("DISCARD ALL")
        connection.autocommit = False

    event.listen(engine, "reset", discard_session)
    _admin_engines[database] = engine
    return engine


@contextmanager
def admin_connection(database: str) -> Generator[Connection]:
    """A SQLAlchemy superuser connection with `LOCK_TIMEOUT` set, its session a new one."""
    with _admin_engine(database).connect() as connection:
        yield connection


@contextmanager
def admin_session(database: str) -> Generator[Session]:
    """A SQLAlchemy superuser session with `LOCK_TIMEOUT` and `autoflush=False`.

    `autoflush=False` ensures factory tests prove each factory flushes for itself.
    """
    with (
        admin_connection(database) as connection,
        Session(bind=connection, autoflush=False) as s,
    ):
        yield s


def sqlstate(error: DBAPIError) -> str | None:
    """The SQLSTATE PostgreSQL answered a statement SQLAlchemy wrapped with."""
    assert isinstance(error.orig, psycopg.Error)
    return error.orig.sqlstate


def count_rows(database: str, model: type[Base], *where: ColumnElement[bool]) -> int:
    """How many of a model's rows match `where`, read as the superuser after a commit."""
    with admin_session(database) as session:
        return session.scalars(select(func.count()).select_from(model).where(*where)).one()


def unique_name(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def open_access_change_set(
    connection: psycopg.Connection, tenant_id: uuid.UUID, key: str
) -> uuid.UUID:
    """Opens a `'system'` access change set on a psycopg connection, never signed off.

    For raw access-row writes inside a transaction the test rolls back; an ORM session
    takes `seeding.access_change_set`, which signs its change set off.
    """
    row = connection.execute(
        OPEN_ACCESS_CHANGE_SET, (tenant_id, key, hashlib.sha256(key.encode()).digest())
    ).fetchone()
    assert row is not None
    assert isinstance(row[0], uuid.UUID)
    return row[0]


def create_database(name: str, template: str | None = None) -> None:
    """A database owned by the owner role, with the bootstrap's database-scoped part."""
    statement = sql.SQL("CREATE DATABASE {} OWNER {}").format(
        sql.Identifier(name), sql.Identifier(OWNER_ROLE)
    )
    if template is not None:
        statement += sql.SQL(" TEMPLATE {}").format(sql.Identifier(template))
    with admin() as connection:
        connection.execute(statement)
    with admin(name) as connection, connection.transaction():
        connection.execute(database_scoped_sql().encode())


def drop_database(name: str) -> None:
    if engine := _admin_engines.pop(name, None):
        engine.dispose()
    with admin() as connection:
        connection.execute(
            sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(name))
        )


def build_template(name: str) -> None:
    """The template: migrated as `pnpm api:migrate` does, plus the probe table."""
    create_database(name)
    upgrade(migration_url(name), mode=DatabaseMode.PASSWORD)
    with admin(name) as connection, connection.transaction():
        connection.execute(sql.SQL("SET LOCAL ROLE {}").format(sql.Identifier(OWNER_ROLE)))
        connection.execute(
            sql.SQL(
                "CREATE TABLE {table} ("
                " id uuid CONSTRAINT {key} PRIMARY KEY DEFAULT uuidv7(),"
                " tenant_id uuid NOT NULL)"
            ).format(table=sql.Identifier(PROBE_TABLE), key=sql.Identifier(f"pk_{PROBE_TABLE}"))
        )
        connection.execute(
            sql.SQL("ALTER TABLE {} ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY").format(
                sql.Identifier(PROBE_TABLE)
            )
        )
        connection.execute(
            sql.SQL("CREATE POLICY tenant ON {} USING ({policy}) WITH CHECK ({policy})").format(
                sql.Identifier(PROBE_TABLE), policy=sql.SQL(TENANT_POLICY)
            )
        )
        connection.execute(
            sql.SQL("GRANT SELECT, INSERT, UPDATE, DELETE ON {} TO {}").format(
                sql.Identifier(PROBE_TABLE), sql.Identifier(APP_ROLE)
            )
        )


def empty_tables(connection: psycopg.Connection) -> None:
    """Empties every table in `public` but `alembic_version`, so the revision stays."""
    tables = connection.execute(PUBLIC_TABLES_QUERY, (VERSION_TABLE,)).fetchall()
    if tables:
        # Superuser-only replica mode bypasses immutability BEFORE TRUNCATE triggers
        # during test teardown without adding any superuser backdoor to production SQL.
        with connection.transaction():
            connection.execute("SET LOCAL session_replication_role = 'replica'")
            connection.execute(
                sql.SQL("TRUNCATE {} CASCADE").format(
                    sql.SQL(", ").join(sql.Identifier("public", table) for (table,) in tables)
                )
            )


def stored_rows(connection: psycopg.Connection) -> dict[str, str]:
    """Every row of every table in `public`, as JSON text in a stable order, by table.

    Raw, since it reads every table, column for column, models or not: a test searches it
    for a value no table may hold, or compares it before and after a call that writes
    nothing.
    """
    tables = connection.execute(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
    ).fetchall()
    return {
        table: "\n".join(
            sorted(
                row
                for (row,) in connection.execute(
                    sql.SQL("SELECT row_to_json(t)::text FROM public.{} AS t").format(
                        sql.Identifier(table)
                    )
                ).fetchall()
            )
        )
        for (table,) in tables
    }


def open_admin(database: str) -> psycopg.Connection:
    """The worker's superuser connection for emptying, failing on a held lock."""
    connection = psycopg.connect(libpq_url(admin_url(database)), autocommit=True)
    connection.execute(sql.SQL("SET lock_timeout = {}").format(sql.Literal(LOCK_TIMEOUT)))
    return connection


def holding(*revisions: str) -> Callable[[psycopg.Connection], None]:
    """Changes `alembic_version` to hold these rows, for the `versions` fixture to put back."""

    def change(connection: psycopg.Connection) -> None:
        connection.execute("DELETE FROM alembic_version")
        for revision in revisions:
            connection.execute("INSERT INTO alembic_version VALUES (%s)", (revision,))

    return change


def without_the_version_table(connection: psycopg.Connection) -> None:
    connection.execute(f"ALTER TABLE alembic_version RENAME TO {MOVED_VERSION_TABLE}".encode())


def corrupt_snapshot(database: str, statement: LiteralString, params: tuple[Any, ...]) -> None:
    """Rewrites a stored snapshot row as superuser, bypassing the immutability trigger.

    For tests proving that preview and publish paths refuse unreadable or non-v2 snapshots.
    """
    with admin(database) as connection:
        # The snapshot's immutability trigger refuses writes: a replica session runs no triggers.
        connection.execute("SET session_replication_role = replica")
        connection.execute(statement, params)
