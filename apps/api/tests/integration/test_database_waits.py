"""CHO-049: each wait on the database has a deadline, and a route that meets one answers 503.

S1 at the engine's seam: a statement past `statement_timeout`, a lock wait past
`lock_timeout` and a connection whose peer stops taking data past `tcp_user_timeout` each
fail within their limit, shortened here so the run stays quick, and a route's engine
holds the limits a retention purge's does not (D3). S2 at `TestClient`'s: each way a
route's database wait fails answers `503 service.unavailable`, logged by its codes and
names alone, while a database error that is a bug stays `500 server.internal_error`. A
real route meeting a held lock wires the two together, its lock wait shortened too; the
route's own limits are the engine's settings, read above. A database process that freezes
while its kernel still acknowledges is bounded only by `/ready`'s own thread, which is
`test_readiness.py`'s (ADR-017 _CHO-049 amendments_).
"""

import socket
import time
from collections.abc import Callable, Generator
from contextlib import AbstractContextManager, ExitStack, contextmanager
from dataclasses import dataclass, replace
from typing import Any, NoReturn, cast

import psycopg
import pytest
from fastapi import FastAPI
from psycopg import waiting
from sqlalchemy import Connection, Engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError

from roadmaps_api import app as app_module
from roadmaps_api.database import (
    MAX_OVERFLOW,
    POOL_SIZE,
    ROUTE_DEADLINES,
    Deadlines,
    create_database_engine,
)
from roadmaps_api.database_url import DatabaseMode
from roadmaps_api.purge import runner
from roadmaps_api.settings import PURGE_DATABASE_URL
from tests import harness
from tests.harness import PROBE_TABLE
from tests.support import (
    DOWN_DATABASE_URL,
    PLANTED,
    Lines,
    freezing_proxy,
    make_settings,
    serving,
)
from tools.bootstrap_database import PURGE_LOGIN

# A limit short enough to keep the run quick; room beyond it for a loaded machine.
SHORT_MS = 500
MARGIN_SECONDS = 2.5

UNAVAILABLE = {
    "detail": "The service is temporarily unavailable.",
    "code": "service.unavailable",
    "params": {},
}


@contextmanager
def lock_held(database: str) -> Generator[None]:
    """The probe table locked by another transaction until the block ends."""
    with harness.admin(database) as admin, admin.transaction():
        admin.execute(f"LOCK TABLE {PROBE_TABLE} IN ACCESS EXCLUSIVE MODE")
        yield


@dataclass(frozen=True)
class Wait:
    deadlines: Deadlines
    # Run on an open connection once the wait is in place; it must fail.
    run: Callable[[Connection], object]
    # The SQLSTATE the database's own deadline reports, or None for the kernel's.
    sqlstate: str | None
    # Another transaction holds the probe table's lock while the case runs.
    holds_lock: bool = False
    # The connection runs through a proxy that, frozen, advertises a zero window.
    drops_peer: bool = False


def payload_beyond_any_window(connection: Connection) -> object:
    return connection.execute(text("SELECT length(:payload)"), {"payload": "x" * 1_000_000})


WAITS = {
    "a statement longer than statement_timeout": Wait(
        replace(ROUTE_DEADLINES, statement_timeout_ms=SHORT_MS),
        lambda connection: connection.execute(text("SELECT pg_sleep(30)")),
        "57014",
    ),
    "a lock wait longer than lock_timeout": Wait(
        replace(ROUTE_DEADLINES, lock_timeout_ms=SHORT_MS),
        lambda connection: connection.execute(text(f"SELECT FROM {PROBE_TABLE}")),
        "55P03",
        holds_lock=True,
    ),
    "a peer that stops taking data, past tcp_user_timeout": Wait(
        replace(ROUTE_DEADLINES, tcp_user_timeout_ms=SHORT_MS),
        payload_beyond_any_window,
        None,
        drops_peer=True,
    ),
}


@pytest.mark.parametrize("wait", WAITS.values(), ids=WAITS)
def test_a_wait_past_its_deadline_fails_within_it(
    database_url: str, worker_database: str, wait: Wait
) -> None:
    with ExitStack() as stack:
        target, proxy = (
            stack.enter_context(freezing_proxy(database_url, least_window=True))
            if wait.drops_peer
            else (database_url, None)
        )
        if wait.holds_lock:
            stack.enter_context(lock_held(worker_database))
        engine = create_database_engine(target, wait.deadlines, mode=DatabaseMode.PASSWORD)
        try:
            with engine.connect() as connection:
                connection.execute(text("SELECT 1"))
                if proxy is not None:
                    proxy.freeze()
                started = time.monotonic()
                with pytest.raises(OperationalError) as raised:
                    wait.run(connection)
                elapsed = time.monotonic() - started
        finally:
            engine.dispose()

    assert elapsed < SHORT_MS / 1000 + MARGIN_SECONDS
    orig = raised.value.orig
    assert isinstance(orig, psycopg.OperationalError)
    assert orig.sqlstate == wait.sqlstate
    # The database's own deadline ends a wait only once it has run its course.
    if not wait.drops_peer:
        assert elapsed >= SHORT_MS / 1000


# What psycopg's own wait raises when the socket reports only an error.
SOCKET_CLOSED = "connection socket closed"


def abandon_once_sent(
    gen: Generator[object, object, object], *_args: object, **_kwargs: object
) -> NoReturn:
    """The wait psycopg makes, meeting a lost peer before libpq reads that it is lost.

    As `waiting.wait_poll` does when the kernel's first report on the socket is an error
    alone, as it can be once `tcp_user_timeout` ends a connection: the command is sent,
    then psycopg raises, and libpq still holds the connection open with that command in
    progress (DEF-052).
    """
    next(gen)
    raise psycopg.OperationalError(SOCKET_CLOSED)


def test_an_error_that_leaves_a_command_in_progress_ends_the_connection(
    database_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine = create_database_engine(database_url, mode=DatabaseMode.PASSWORD)
    try:
        # Closing it sends no ROLLBACK, which libpq would refuse while the command runs.
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
            with monkeypatch.context() as patch:
                patch.setattr(waiting, "wait", abandon_once_sent)
                with pytest.raises(OperationalError) as raised:
                    connection.execute(text("SELECT 1"))
        with engine.connect() as connection:
            assert connection.execute(text("SELECT 1")).scalar_one() == 1
    finally:
        engine.dispose()

    assert raised.value.connection_invalidated


def test_an_error_on_reconnecting_an_invalidated_connection_tries_once(database_url: str) -> None:
    with freezing_proxy(database_url) as (target, proxy):
        engine = create_database_engine(target, mode=DatabaseMode.PASSWORD)
        attempts: list[object] = []
        event.listen(engine, "do_connect", lambda *_args: attempts.append(None))
        try:
            with engine.connect() as connection:
                connection.invalidate()
                connection.rollback()
                # Each new connection is now refused.
                proxy.close()
                attempts.clear()
                with pytest.raises(OperationalError):
                    connection.execute(text("SELECT 1"))
        finally:
            engine.dispose()

    assert len(attempts) == 1


def purge_engine(url: str, monkeypatch: pytest.MonkeyPatch) -> Engine:
    """The engine the retention purge runner makes, after one run of it."""
    made: list[Engine] = []

    def spy(url: str, deadlines: Deadlines, **options: Any) -> Engine:  # noqa: ANN401 - passed on
        engine = create_database_engine(url, deadlines, **options)
        made.append(engine)
        return engine

    monkeypatch.setattr(runner, "create_database_engine", spy)
    assert (
        runner.run_purge(
            table="probe", statement=text("SELECT 0"), argv=[], environ={PURGE_DATABASE_URL: url}
        )
        == 0
    )
    [engine] = made
    return engine


@dataclass(frozen=True)
class Kept:
    engine: Callable[[str, str, pytest.MonkeyPatch], AbstractContextManager[Engine]]
    statement_timeout: str
    lock_timeout: str


@contextmanager
def app_engine(url: str, _database: str, _monkeypatch: pytest.MonkeyPatch) -> Generator[Engine]:
    with serving(make_settings(url)) as client:
        yield cast("FastAPI", client.app).state.engine


@contextmanager
def runner_engine(_url: str, database: str, monkeypatch: pytest.MonkeyPatch) -> Generator[Engine]:
    engine = purge_engine(harness.login_url(PURGE_LOGIN, database), monkeypatch)
    try:
        yield engine
    finally:
        engine.dispose()


KEPT = {
    "the API's routes": Kept(app_engine, "10s", "5s"),
    # A large retention delete is never cut short mid-batch (D3).
    "the retention purge job": Kept(runner_engine, "0", "0"),
}


@pytest.mark.parametrize("kept", KEPT.values(), ids=KEPT)
def test_every_engine_bounds_the_network_and_only_a_route_s_its_statements_and_locks(
    database_url: str,
    worker_database: str,
    monkeypatch: pytest.MonkeyPatch,
    json_logging: None,  # noqa: ARG001 - the purge runner configures logging; this restores it
    kept: Kept,
) -> None:
    with (
        kept.engine(database_url, worker_database, monkeypatch) as engine,
        engine.connect() as connection,
    ):
        statement_timeout = connection.execute(text("SHOW statement_timeout")).scalar_one()
        lock_timeout = connection.execute(text("SHOW lock_timeout")).scalar_one()
        dbapi = connection.connection.dbapi_connection
        assert dbapi is not None
        with socket.socket(fileno=socket.dup(dbapi.fileno())) as sock:
            options = [
                sock.getsockopt(socket.IPPROTO_TCP, socket.TCP_USER_TIMEOUT),
                sock.getsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE),
                sock.getsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPIDLE),
                sock.getsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPINTVL),
                sock.getsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPCNT),
            ]

    assert (statement_timeout, lock_timeout) == (kept.statement_timeout, kept.lock_timeout)
    assert options == [10_000, 1, 5, 2, 3]


@dataclass(frozen=True)
class Failure:
    # The database URL the app is given, from the worker's.
    url: Callable[[str], str]
    path: str
    # Holds the app's pool while the request is sent, where the case needs it.
    hold_pool: bool = False


def wrong_password(url: str) -> str:
    return make_url(url).set(password=PLANTED).render_as_string(hide_password=False)


FAILURES = {
    "a connection the database refuses": Failure(lambda _url: DOWN_DATABASE_URL, "/test/query"),
    "a login the database refuses": Failure(wrong_password, "/test/query"),
    "a statement the database cancels at its deadline": Failure(lambda url: url, "/test/cancelled"),
    "no pooled connection free in time": Failure(lambda url: url, "/test/query", hold_pool=True),
}


@pytest.mark.parametrize("failure", FAILURES.values(), ids=FAILURES)
def test_a_route_s_failed_database_wait_answers_503_and_logs_no_value(
    database_url: str, lines: Lines, failure: Failure
) -> None:
    with serving(make_settings(failure.url(database_url))) as client:
        engine: Engine = cast("FastAPI", client.app).state.engine
        held = (
            [engine.connect() for _ in range(POOL_SIZE + MAX_OVERFLOW)] if failure.hold_pool else []
        )
        try:
            response = client.get(failure.path)
        finally:
            for connection in held:
                connection.close()

    assert (response.status_code, response.json()) == (503, UNAVAILABLE)
    # Under rules that write no message, as production's: `Lines` refuses the planted
    # password and parameter anywhere in the log.
    [line] = [line for line in lines.read() if line.get("message") != "request"]
    assert line["message"] == "database.unavailable"
    assert line["code"] == "service.unavailable"
    assert line["exception_type"].startswith("sqlalchemy.exc.")
    assert "exception_message" not in line


def test_a_database_error_that_is_a_bug_stays_a_500(database_url: str, lines: Lines) -> None:
    # The database refuses a value the code bound: the code's fault, not the database's.
    with serving(make_settings(database_url)) as client:
        response = client.get("/test/query")

    assert (response.status_code, response.json()["code"]) == (500, "server.internal_error")
    [line] = [line for line in lines.read() if line.get("message") != "request"]
    assert line["message"] == "request.failed"


def test_a_route_meeting_a_held_lock_answers_503_within_lock_timeout(
    database_url: str, worker_database: str, lines: Lines, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The app's engine with a short lock wait; that a route's is 5 s is read above.
    shortened = replace(ROUTE_DEADLINES, lock_timeout_ms=SHORT_MS)
    monkeypatch.setattr(
        app_module,
        "create_database_engine",
        lambda url, **options: create_database_engine(url, shortened, **options),
    )
    with (
        serving(make_settings(database_url)) as client,
        harness.admin(worker_database) as admin,
        admin.transaction(),
    ):
        # Every signed-in request looks its session up there first.
        admin.execute("LOCK TABLE sessions IN ACCESS EXCLUSIVE MODE")
        started = time.monotonic()
        response = client.get("/api/v1/me", headers={"Cookie": "__Host-session=any-token"})
        elapsed = time.monotonic() - started

    assert (response.status_code, response.json()) == (503, UNAVAILABLE)
    assert SHORT_MS / 1000 <= elapsed < SHORT_MS / 1000 + MARGIN_SECONDS
    [line] = [line for line in lines.read() if line.get("message") == "database.unavailable"]
    assert line["sqlstate"] == "55P03"
