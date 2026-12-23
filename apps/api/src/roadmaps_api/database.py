"""The engine, and the session factory a service takes.

Each transaction a session begins carries its tenant and person (ADR-017 _Tenant and
person_), and each wait its connection meets on the network, a statement or a lock has
a deadline (ADR-017 _CHO-049 amendments_). On Cloud Run a connection to Cloud SQL
authenticates with the service account's own token (ADR-017 _STY-120 amendments_).
"""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, replace
from typing import Annotated, Any, Final
from uuid import UUID

from fastapi import Depends, Request
from psycopg import Connection as DbapiConnection
from psycopg import OperationalError as DbapiOperationalError
from psycopg.pq import TransactionStatus
from sqlalchemy import Connection, Engine, create_engine, event, text
from sqlalchemy.engine import Dialect, ExceptionContext
from sqlalchemy.engine.interfaces import DBAPIConnection
from sqlalchemy.orm import (
    ORMExecuteState,
    Session,
    SessionTransaction,
    sessionmaker,
    with_loader_criteria,
)

from roadmaps_api.database_url import DatabaseMode, admits_database_url
from roadmaps_api.google_metadata import MetadataError, access_token
from roadmaps_api.models import SoftEndMixin

logger = logging.getLogger(__name__)

# About two seconds for a pooled connection, a new connection (libpq's floor) and, for
# the readiness check, its own queries. In Cloud SQL IAM mode a new connection first fetches
# its token, which has about two seconds of its own (`google_metadata`), so four in all.
TIMEOUT_SECONDS: Final = 2
# SQLAlchemy's defaults, named so a test can exhaust the pool.
POOL_SIZE: Final = 5
MAX_OVERFLOW: Final = 10
# libpq's TCP keepalives on every connection: a probe after five idle seconds, then every
# two, so a lost peer is noticed while a connection waits for an answer.
KEEPALIVES: Final = {
    "keepalives": 1,
    "keepalives_idle": 5,
    "keepalives_interval": 2,
    "keepalives_count": 3,
}

# The OAuth scope of a Cloud SQL IAM database login, and of nothing else.
CLOUD_SQL_LOGIN_SCOPE: Final = "https://www.googleapis.com/auth/sqlservice.login"
# How long a job goes on starting attempts at a connection, and its pause between two:
# Google documents Direct VPC egress taking "a minute or more" to pass traffic as a
# container starts (STY-254 S3).
CONNECT_RETRY_SECONDS: Final = 180
CONNECT_RETRY_PAUSE_SECONDS: Final = 5

# The settings ADR-015's row-level security policies read, and the keys of
# `Session.info` they are taken from.
TENANT_SETTING: Final = "app.tenant_id"
PERSON_SETTING: Final = "app.person_id"
# The public read's tenant, by its exact slug: the one `tenants` row the site reader's
# policy shows (STY-157 D4).
PUBLIC_TENANT_SLUG_SETTING: Final = "app.public_tenant_slug"
TENANT_KEY: Final = "tenant_id"
PERSON_KEY: Final = "person_id"
# A tenant-owned table's policy, for `USING` and `WITH CHECK`: no row matches while the
# tenant is unset or empty (ADR-015 _Tenancy_). Migrations emit it, so it is frozen once a
# database is hosted (`migrations/ddl.py`).
TENANT_POLICY: Final = f"tenant_id = NULLIF(current_setting('{TENANT_SETTING}', true), '')::uuid"


@dataclass(frozen=True)
class Deadlines:
    """How long each of a connection's waits may last, in ms (ADR-017 _CHO-049 amendments_).

    `tcp_user_timeout` ends a connection whose sent data the peer stops acknowledging or
    taking, as on a dropped network path; the kernel enforces it. `statement_timeout` and
    `lock_timeout` are the session's defaults, which PostgreSQL enforces; `None` leaves
    the server's own. A transaction may tighten either, as `/ready`'s does. Each bounds
    one wait, not a request that waits several times; none bounds a database process
    that freezes while its kernel still acknowledges TCP, which only `/ready`'s own thread
    answers.
    """

    tcp_user_timeout_ms: int
    statement_timeout_ms: int | None
    lock_timeout_ms: int | None

    def connect_args(self) -> dict[str, int | str]:
        """Libpq's connection parameters that hold these deadlines."""
        args: dict[str, int | str] = {
            "connect_timeout": TIMEOUT_SECONDS,
            "tcp_user_timeout": self.tcp_user_timeout_ms,
            **KEEPALIVES,
        }
        session_defaults = {
            "statement_timeout": self.statement_timeout_ms,
            "lock_timeout": self.lock_timeout_ms,
        }
        options = [f"-c {name}={ms}" for name, ms in session_defaults.items() if ms is not None]
        if options:
            args["options"] = " ".join(options)
        return args


# A route's: each statement within ten seconds and each lock wait within five.
ROUTE_DEADLINES: Final = Deadlines(
    tcp_user_timeout_ms=10_000, statement_timeout_ms=10_000, lock_timeout_ms=5_000
)
# A scheduled job's, the retention purge's: bounded on the network alone, so a large
# delete is never cut short mid-batch (CHO-049 D3).
JOB_DEADLINES: Final = replace(ROUTE_DEADLINES, statement_timeout_ms=None, lock_timeout_ms=None)


def create_database_engine(
    url: str,
    deadlines: Deadlines = ROUTE_DEADLINES,
    *,
    mode: DatabaseMode,
    retry_connect: bool = False,
) -> Engine:
    """The engine for a URL of `mode`; `install_cloud_sql_login` says what the last two add.

    `retry_connect` acts in Cloud SQL IAM mode alone.
    """
    engine = create_engine(
        url,
        # SQL parameters never reach an exception's text, and so never a log line.
        hide_parameters=True,
        pool_pre_ping=True,
        pool_size=POOL_SIZE,
        max_overflow=MAX_OVERFLOW,
        pool_timeout=TIMEOUT_SECONDS,
        connect_args=deadlines.connect_args(),
    )
    event.listen(engine, "handle_error", _end_a_connection_left_mid_command)
    install_cloud_sql_login(engine, url, mode, retry_connect=retry_connect)
    return engine


def install_cloud_sql_login(
    engine: Engine, url: str, mode: DatabaseMode, *, retry_connect: bool
) -> None:
    """In Cloud SQL IAM mode, gives each new connection a fresh token as its password.

    Any other mode's URL holds its own password. The URL is checked here again, so no
    engine sends a token where the settings did not verify it may go. `retry_connect`, a
    job's, tries a connection that fails again for a while (`_retried`); a service leaves
    that to Cloud Run's startup probe.
    """
    if mode is not DatabaseMode.CLOUD_SQL_IAM:
        return
    if not admits_database_url(url, mode):
        msg = "A Cloud SQL IAM engine needs a URL that verifies the server's certificate."
        raise ValueError(msg)

    def connect(
        dialect: Dialect, _record: object, cargs: list[Any], cparams: dict[str, Any]
    ) -> DBAPIConnection:
        def attempt() -> DBAPIConnection:
            try:
                cparams["password"] = access_token(CLOUD_SQL_LOGIN_SCOPE)
            except MetadataError as error:
                # A connection that could not be made, as SQLAlchemy and `/ready` know it.
                msg = "No token for the database."
                raise DbapiOperationalError(msg) from error
            # Encrypted by GSSAPI, libpq would leave the certificate unverified.
            cparams["gssencmode"] = "disable"
            return dialect.connect(*cargs, **cparams)

        return _retried(attempt) if retry_connect else attempt()

    event.listen(engine, "do_connect", connect)


def _retried(attempt: Callable[[], DBAPIConnection]) -> DBAPIConnection:
    """The connection `attempt` makes, tried again while it fails (STY-254 S3).

    Only the physical connection is tried again, so no statement ever runs twice. The
    driver does not tell a network not yet up from a refused login, so each is tried until
    the window closes, then raised.
    """
    closes = time.monotonic() + CONNECT_RETRY_SECONDS
    while True:
        try:
            return attempt()
        except DbapiOperationalError as error:
            if time.monotonic() + CONNECT_RETRY_PAUSE_SECONDS > closes:
                raise
            logger.warning("database.connect_retried", exc_info=error)
        time.sleep(CONNECT_RETRY_PAUSE_SECONDS)  # noqa: TID251 - a retry interval between attempts


def _end_a_connection_left_mid_command(context: ExceptionContext) -> None:
    """Treats an error that leaves a command in progress as a lost connection (DEF-052).

    psycopg can fail its own wait on the socket before libpq reads that the peer is lost,
    as when `tcp_user_timeout` ends a connection and the kernel first reports only an
    error: libpq then holds the connection open with the command still in progress, so
    SQLAlchemy's psycopg dialect takes it for a live one and its `ROLLBACK` fails with
    "another command is already in progress". No further command can run on such a
    connection, so it is invalidated, as a disconnect's is, rather than rolled back. A
    connection already invalidated is left alone: reading its DBAPI connection would
    reconnect it.
    """
    if context.connection is None or context.connection.invalidated:
        return
    dbapi_connection = context.connection.connection.dbapi_connection
    if (
        isinstance(dbapi_connection, DbapiConnection)
        and dbapi_connection.info.transaction_status == TransactionStatus.ACTIVE
    ):
        context.is_disconnect = True


def create_sessions(engine: Engine) -> sessionmaker[Session]:
    """Sessions carrying per-transaction tenant/person settings and soft-end filtering."""
    sessions = sessionmaker(engine)
    event.listen(sessions, "after_begin", _apply_tenant_and_person)
    event.listen(sessions, "do_orm_execute", _filter_soft_ended)
    return sessions


def _filter_soft_ended(execute_state: ORMExecuteState) -> None:
    """Filters `ended_at IS NULL` on ORM selects of `SoftEndMixin` models (STY-103 D11).

    Callers that need ended rows pass `.execution_options(include_ended=True)`.
    """
    if (
        execute_state.is_select
        and not execute_state.is_column_load
        and not execute_state.execution_options.get("include_ended", False)
    ):
        execute_state.statement = execute_state.statement.options(
            with_loader_criteria(
                SoftEndMixin,
                lambda cls: cls.ended_at.is_(None),
                include_aliases=True,
            )
        )


def begin_one_snapshot(session: Session) -> None:
    """Begins the session's transaction as one read-only snapshot (STY-137 S2, STY-161 S1).

    A write committed between two of its reads is then seen whole or not at all. Call it
    before the session's first statement: SQLAlchemy drops options given to a transaction
    already begun.
    """
    session.connection(
        execution_options={"isolation_level": "REPEATABLE READ", "postgresql_readonly": True}
    )


def session_info(
    *, tenant_id: UUID | None = None, person_id: UUID | None = None
) -> dict[str, UUID | None]:
    """The `info` a session takes for its transactions' tenant and person."""
    return {TENANT_KEY: tenant_id, PERSON_KEY: person_id}


def _apply_tenant_and_person(
    session: Session, _transaction: SessionTransaction, connection: Connection
) -> None:
    """Sets each of the session's tenant and person for this transaction alone.

    `set_config(…, true)` lasts until the transaction ends, so neither outlives it on a
    pooled connection; an absent one is left unset, and policies that need it match no
    row. The values are bound parameters, never SQL text.
    """
    for setting, key in ((TENANT_SETTING, TENANT_KEY), (PERSON_SETTING, PERSON_KEY)):
        value: UUID | None = session.info.get(key)
        if value is not None:
            connection.execute(
                text("SELECT set_config(:setting, :value, true)"),
                {"setting": setting, "value": str(value)},
            )


def get_sessions(request: Request) -> sessionmaker[Session]:
    sessions: sessionmaker[Session] = request.app.state.sessions
    return sessions


Sessions = Annotated[sessionmaker[Session], Depends(get_sessions)]
