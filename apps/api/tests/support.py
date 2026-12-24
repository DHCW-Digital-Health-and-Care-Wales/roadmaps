"""The test app: the API as `create_app` builds it, plus routes that only tests mount.

The probes take no input and never fail unexpectedly, so the 422 and 500 cases need a
route of their own, and the body limit a route that reads no body. The server test runs
`create_test_app` under uvicorn.
"""

import contextlib
import hashlib
import json
import logging
import re
import socket
import threading
import time
from collections.abc import Callable, Generator
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from http import HTTPStatus
from pathlib import Path
from typing import Annotated, Any, Final, override
from uuid import UUID

import httpx2
import pytest
import requests
import uvicorn
from fastapi import APIRouter, FastAPI, Query, Request
from fastapi.testclient import TestClient
from opentelemetry import trace
from opentelemetry.sdk.trace import ReadableSpan
from opentelemetry.sdk.trace.export import SpanExporter
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import SpanKind, Status, StatusCode
from requests.adapters import BaseAdapter
from sqlalchemy import Connection, Engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

# Imported only to raise one, as FastAPI's routing would for a status it never uses.
from starlette.exceptions import HTTPException  # noqa: TID251

from roadmaps_api.app import create_app
from roadmaps_api.authz import (
    SHIPPED_ROLES,
    AuthenticatedPrincipal,
    PolicyAPIRoute,
    ShippedRoleKey,
    TenantContext,
    get_current_principal,
    public,
)
from roadmaps_api.settings import (
    EditorSettings,
    Environment,
    PublicSettings,
    Settings,
    load_settings,
)
from roadmaps_api.wire import ApiRequestModel
from tests import harness
from tools.mock_oidc.app import create_mock_oidc_app

TEST_HOST: Final = "testserver"
TEST_EDITOR_ORIGIN: Final = f"http://{TEST_HOST}"
SAME_ORIGIN_HEADERS: Final = {"Sec-Fetch-Site": "same-origin"}
SAME_ORIGIN_JSON_HEADERS: Final = {
    "Sec-Fetch-Site": "same-origin",
    "Content-Type": "application/json",
}
# ADR-020's headers on every response the API answers itself (its _STY-118 amendments'
# API tier), beside which none may be a CORS header. HSTS is left out only on local
# plain-HTTP loopback.
RESPONSE_HEADERS: Final = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "cross-origin-resource-policy": "same-origin",
    "referrer-policy": "no-referrer",
    "strict-transport-security": "max-age=31536000",
}
# A port where nothing listens: the database is down.
DOWN_DATABASE_URL: Final = "postgresql+psycopg://roadmaps:roadmaps@127.0.0.1:1/roadmaps"
# Cloud SQL as a hosted process other than `dev` names it (STY-254 S2), at an address
# reserved for documentation, where nothing answers.
CLOUD_SQL_URL: Final = (
    "postgresql+psycopg://roadmaps-editor%40example.iam@192.0.2.1/roadmaps"
    "?sslmode=verify-ca&sslrootcert=/run/cloud-sql/server-ca.pem"
)
# Production's settings for the editor on `localhost`, as a server test or the factory
# reads them from the environment.
SERVER_ENVIRONMENT: Final = {
    "ROADMAPS_ENV": "production",
    "ROADMAPS_DATABASE_URL": DOWN_DATABASE_URL,
    "ROADMAPS_ALLOWED_HOSTS": "127.0.0.1,localhost",
    "ROADMAPS_EDITOR_ORIGIN": "https://localhost",
    "ROADMAPS_GOOGLE_CLIENT_ID": "test-google-client-id",
    "ROADMAPS_GOOGLE_CLIENT_SECRET": "test-google-client-secret",
    "ROADMAPS_GOOGLE_ALLOWED_HD": "wales.nhs.uk",
}
PLANTED: Final = "PLANTED-VALUE-7f3a"

# Hosted `dev` as its Cloud Run service sets the app and the ingress: the loopback
# database and mock beside them, the editor's own HTTPS origin, no Google setting
# (STY-124). The `dev-oidc` container takes its editor origin and markers.
DEV_EDITOR_ORIGIN: Final = "https://dev.example"
DEV_MOCK_URL: Final = "http://127.0.0.1:8001"
DEV_DATABASE_URL: Final = (
    "postgresql+psycopg://roadmaps_app_login:SECRET-PASSWORD@127.0.0.1:5432/roadmaps"
)
HOSTED_DEV_ENVIRON: Final = {
    "ROADMAPS_ENV": "dev",
    "K_SERVICE": "roadmaps-dev",
    "ROADMAPS_DATABASE_URL": DEV_DATABASE_URL,
    "ROADMAPS_ALLOWED_HOSTS": "dev.example",
    "ROADMAPS_EDITOR_ORIGIN": DEV_EDITOR_ORIGIN,
    "ROADMAPS_LOCAL_MOCK_OIDC_URL": DEV_MOCK_URL,
}
DEV_OIDC_ENVIRON: Final = {
    key: HOSTED_DEV_ENVIRON[key] for key in ("ROADMAPS_ENV", "K_SERVICE", "ROADMAPS_EDITOR_ORIGIN")
}

# Applies the API's log configuration for the settings (`configure_logging` in conftest).
type ConfigureLogging = Callable[[Settings | None], None]


class Lines:
    """The JSON lines written on stdout, none holding the planted value."""

    def __init__(self, capsys: pytest.CaptureFixture[str]) -> None:
        self._capsys = capsys

    def read(self) -> list[dict[str, Any]]:
        captured = self._capsys.readouterr()
        assert captured.err == ""
        assert PLANTED not in captured.out
        parsed = [json.loads(line) for line in captured.out.splitlines()]
        # The test client's own lines, one per request it sends.
        return [line for line in parsed if line["logger"] != "httpx2"]


# What the formatter writes on a request's every line, beside its level and own fields.
_EVERY_LINE: Final = frozenset({"time", "logger", "message", "request_id", "trace_id", "span_id"})


def security_events(logged: list[dict[str, Any]], message: str) -> list[dict[str, Any]]:
    """The level and own fields of each line logged under `message`, whatever they are."""
    return [
        {key: value for key, value in line.items() if key not in _EVERY_LINE}
        for line in logged
        if line.get("message") == message
    ]


def assert_unreadable_snapshot_logged(
    lines: Lines,
    *,
    tenant_id: UUID,
    roadmap_id: UUID,
    snapshot_id: UUID,
    reason: str,
) -> None:
    """Asserts one clean `roadmap_snapshot.unreadable` error log with allow-listed fields alone."""
    logged = lines.read()
    [event] = [line for line in logged if line.get("message") == "roadmap_snapshot.unreadable"]
    assert (
        event["level"],
        event["tenant_id"],
        event["roadmap_id"],
        event["snapshot_id"],
        event["reason"],
        event["code"],
    ) == (
        "error",
        str(tenant_id),
        str(roadmap_id),
        str(snapshot_id),
        reason,
        "roadmap.snapshot_unreadable",
    )
    assert all(PLANTED not in str(line) for line in logged)


def logged_lines(capsys: pytest.CaptureFixture[str]) -> list[dict[str, Any]]:
    """The JSON lines written on stdout, as `Lines` reads them but unchecked."""
    return [json.loads(line) for line in capsys.readouterr().out.splitlines()]


def log_failure(fail: Callable[[], object]) -> None:
    """Logs the exception `fail` raises, as the API logs one it does not expect."""
    try:
        fail()
    except Exception:
        logging.getLogger("roadmaps_api.test").exception("failed")


def server_span(spans: InMemorySpanExporter) -> ReadableSpan:
    """The one request span the exporter holds."""
    [span] = [span for span in spans.get_finished_spans() if span.kind is SpanKind.SERVER]
    return span


def free_port() -> int:
    """A port nothing listens on now."""
    with socket.create_server(("127.0.0.1", 0)) as probe:
        return probe.getsockname()[1]


DEFAULT_TEST_SESSION_ID: Final = UUID("01950000-0000-7000-8000-000000000099")
# A row lock a statement takes, of any strength.
ROW_LOCK: Final = re.compile(r"\bFOR (?:NO KEY UPDATE|UPDATE|KEY SHARE|SHARE)\b")


@contextmanager
def statements_run(engine: Engine) -> Generator[list[str]]:
    """The SQL each statement the engine runs inside the block sends, in order."""
    statements: list[str] = []

    def record(
        _connection: Connection,
        _cursor: object,
        statement: str,
        _parameters: object,
        _context: object,
        _executemany: bool,  # noqa: FBT001 - SQLAlchemy's event signature
    ) -> None:
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", record)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", record)


def transaction_mode(connection: Connection) -> tuple[str, str]:
    """PostgreSQL's isolation level and read-only setting on the observed connection."""
    isolation, read_only = connection.execute(
        text(
            "SELECT current_setting('transaction_isolation'),"
            " current_setting('transaction_read_only')"
        )
    ).one()
    return isolation, read_only


@contextmanager
def _on_first(
    engine: Engine,
    event_name: str,
    sql: str,
    act: Callable[[Connection], None],
) -> Generator[list[str]]:
    triggered_by: list[str] = []

    def act_once(
        connection: Connection,
        _cursor: object,
        statement: str,
        _parameters: object,
        _context: object,
        _executemany: bool,  # noqa: FBT001 - SQLAlchemy's event signature
    ) -> None:
        if triggered_by or sql not in statement:
            return
        triggered_by.append(statement)
        act(connection)

    event.listen(engine, event_name, act_once)
    try:
        yield triggered_by
    finally:
        event.remove(engine, event_name, act_once)


@contextmanager
def before_first(
    engine: Engine, sql: str, act: Callable[[Connection], None]
) -> Generator[list[str]]:
    """Runs `act` once, just before the engine first sends a statement holding `sql`.

    `act` is given the connection about to send it. Yields a list that holds that one
    statement once `act` has run, so a test can assert it did: a commit from `act` on
    another connection lands between this transaction's statements.
    """
    with _on_first(engine, "before_cursor_execute", sql, act) as triggered_by:
        yield triggered_by


@contextmanager
def after_first(
    engine: Engine, sql: str, act: Callable[[Connection], None]
) -> Generator[list[str]]:
    """Runs `act` once, right after the engine first runs a statement holding `sql`.

    `act` is given the connection that just ran it, while the transaction is still open
    and holds whatever locks that statement took. Yields the one triggering statement.
    """
    with _on_first(engine, "after_cursor_execute", sql, act) as triggered_by:
        yield triggered_by


def canonical_hash(canonical: dict[str, Any]) -> bytes:
    """The hash a change set keeps of its request, worked out apart from the code under test."""
    text = json.dumps(canonical, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(text.encode()).digest()


def make_principal(
    person_id: UUID,
    *,
    session_id: UUID = DEFAULT_TEST_SESSION_ID,
    provider: str = "local_mock",
) -> AuthenticatedPrincipal:
    """Builds a complete `AuthenticatedPrincipal` for dependency-override tests."""
    now = datetime.now(UTC)
    return AuthenticatedPrincipal(
        person_id=person_id,
        session_id=session_id,
        provider=provider,
        signed_in_at=now,
        idle_expires_at=now + timedelta(minutes=60),
        absolute_expires_at=now + timedelta(hours=10),
    )


def app_as(database_url: str, person_id: UUID) -> FastAPI:
    """The editor API with the principal injected and tenant resolution left intact."""
    app = create_app(make_settings(database_url))
    principal = make_principal(person_id)
    app.dependency_overrides[get_current_principal] = lambda: principal
    return app


def resolved_as(  # noqa: PLR0913 - one keyword per field the tenant dependency resolves
    sessions: sessionmaker[Session],
    *,
    tenant_id: UUID,
    person_id: UUID,
    role_id: UUID,
    role: ShippedRoleKey,
    tenant_slug: str = "alpha",
) -> TenantContext:
    """The person as the tenant dependency resolved them, in the shipped `role` at `role_id`."""
    return TenantContext(
        tenant_id=tenant_id,
        tenant_slug=tenant_slug,
        person_id=person_id,
        role_id=role_id,
        permissions=SHIPPED_ROLES[role],
        _sessions=sessions,
    )


class RecordingAdapter(BaseAdapter):
    """In-memory `requests.adapters.BaseAdapter` capturing outbound calls without sockets."""

    def __init__(
        self,
        handler: Callable[[requests.PreparedRequest, Any], tuple[int, dict[str, str], bytes]],
    ) -> None:
        super().__init__()
        self._handler = handler

    @override
    def send(
        self,
        request: requests.PreparedRequest,
        stream: bool = False,
        timeout: float | tuple[float | None, float | None] | None = None,
        verify: bool | str = True,
        cert: bytes | str | tuple[bytes | str, bytes | str] | None = None,
        proxies: dict[str, str] | None = None,
    ) -> requests.Response:
        assert request.url is not None
        assert request.method is not None
        status, headers, body = self._handler(request, timeout)
        response = requests.Response()
        response.status_code = status
        response.headers.update(headers)
        response._content = body  # noqa: SLF001 - standard BaseAdapter response construction
        response.url = request.url
        response.request = request
        return response

    def close(self) -> None:
        return None


class FreezingProxy:
    """Forwards to the database until frozen, then reads nothing more from either side.

    As a paused container or a stalled server does to a connection already in the pool:
    its kernel still acknowledges what fits in its receive buffer, so a client waiting on
    an answer waits for ever. With `least_window`, that buffer is the least the kernel
    allows, so a frozen proxy soon advertises a zero window: what a client sends beyond it
    stays unsent, as what a dropped network path never acknowledges does, and only the
    client's `tcp_user_timeout` ends the connection (tcp(7)).
    """

    def __init__(self, target: tuple[str, int], *, least_window: bool = False) -> None:
        self._target = target
        self._listener = socket.socket()
        if least_window:
            # Before listening, so each connection it accepts takes it from the start.
            self._listener.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 1)
        self._listener.bind(("127.0.0.1", 0))
        self._listener.listen()
        self._listener.settimeout(0.1)
        self._sockets: list[socket.socket] = []
        self._flowing = threading.Event()
        self._flowing.set()
        self._stop = threading.Event()
        self._threads = [threading.Thread(target=self._accept)]
        self._threads[0].start()

    @property
    def port(self) -> int:
        return self._listener.getsockname()[1]

    def _accept(self) -> None:
        while not self._stop.is_set():
            try:
                client = self._listener.accept()[0]
            except TimeoutError:
                continue
            server = socket.create_connection(self._target)
            self._sockets += [client, server]
            for source, sink in ((client, server), (server, client)):
                thread = threading.Thread(target=self._pipe, args=(source, sink))
                self._threads.append(thread)
                thread.start()

    def freeze(self) -> None:
        """Stops reading: what either side sends waits in the kernel until the proxy closes."""
        self._flowing.clear()

    def _pipe(self, source: socket.socket, sink: socket.socket) -> None:
        source.settimeout(0.1)
        while not self._stop.is_set():
            self._flowing.wait()
            try:
                data = source.recv(65536)
            except TimeoutError:
                continue
            except OSError:
                return
            if not data:
                return
            # A read under way as the proxy froze is held, not forwarded.
            self._flowing.wait()
            if self._stop.is_set():
                return
            with contextlib.suppress(OSError):
                sink.sendall(data)

    def close(self) -> None:
        self._stop.set()
        self._flowing.set()
        for thread in self._threads:
            thread.join()
        for sock in [*self._sockets, self._listener]:
            sock.close()


@contextmanager
def freezing_proxy(url: str, *, least_window: bool = False) -> Generator[tuple[str, FreezingProxy]]:
    """The database URL through a `FreezingProxy`, and the proxy, closed on exit."""
    parsed = make_url(url)
    proxy = FreezingProxy(
        (parsed.host or "127.0.0.1", parsed.port or 5432), least_window=least_window
    )
    try:
        yield parsed.set(port=proxy.port).render_as_string(hide_password=False), proxy
    finally:
        proxy.close()


def poll_until(condition: Callable[[], bool], *, timeout: float, failure: str) -> None:
    """Checks `condition` until it holds, failing the test with `failure` after `timeout`.

    The one pause the tests allow, `time.sleep` being banned elsewhere: an interval
    between checks of a condition, never a fixed wait standing in for one.
    """
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.05)  # noqa: TID251 - a poll interval, not a wait for an outcome
    pytest.fail(failure)


def until_a_lock_waits(database: str, other: Future[object], *, failure: str) -> None:
    """Returns once a transaction in `database` waits for a lock, failing if `other` ends first.

    For a test that queues a second write behind a first holding a lock: `other` runs the
    second, and it must still be running when its wait is seen.
    """

    def waiting() -> bool:
        if other.done():
            other.result()
            pytest.fail(failure)
        with harness.admin(database) as admin:
            row = admin.execute(
                "SELECT count(*) FROM pg_stat_activity"
                " WHERE datname = current_database() AND wait_event_type = 'Lock'"
            ).fetchone()
        return row is not None and row[0] > 0

    poll_until(waiting, timeout=20.0, failure=failure)


def queue_behind(
    engine: Engine,
    database: str,
    holding: str,
    first: Callable[[], object],
    second: Callable[[], object],
) -> tuple[object, Future[object]]:
    """Starts `second` just before `first` sends `holding`, and sees it wait for a lock.

    Returns what `first` gave, and `second` once it has ended.
    """
    queued: list[Future[object]] = []

    def start_second(_connection: Connection) -> None:
        queued.append(pool.submit(second))
        until_a_lock_waits(database, queued[0], failure="the second never waited for the first")

    with ThreadPoolExecutor(max_workers=1) as pool:
        with before_first(engine, holding, start_second) as triggered:
            given = first()
        assert triggered
        queued[0].exception(timeout=20.0)
    return given, queued[0]


def wait_until_serving(base_url: str, *, timeout: float) -> None:
    """Polls `base_url`'s `/health` until it answers 200, failing the test after `timeout`."""

    def serving() -> bool:
        with contextlib.suppress(httpx2.TransportError):
            return httpx2.get(f"{base_url}/health").status_code == HTTPStatus.OK
        return False

    poll_until(serving, timeout=timeout, failure=f"no server answered at {base_url}")


@contextmanager
def serving_mock_oidc() -> Generator[str]:
    """Starts the in-repo local mock OIDC FastAPI app on an ephemeral loopback port."""
    port = free_port()
    base_url = f"http://127.0.0.1:{port}"
    mock_app = create_mock_oidc_app(base_url=base_url)
    server = uvicorn.Server(
        uvicorn.Config(mock_app, host="127.0.0.1", port=port, log_level="critical")
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    wait_until_serving(base_url, timeout=10.0)
    try:
        yield base_url
    finally:
        server.should_exit = True
        thread.join(timeout=5.0)


def make_settings(
    url: str = DOWN_DATABASE_URL,
    environment: Environment = Environment.TEST,
    hosts: tuple[str, ...] = (TEST_HOST,),
    editor_origin: str = TEST_EDITOR_ORIGIN,
    *,
    local_mock_oidc_url: str | None = None,
) -> EditorSettings:
    return EditorSettings(
        environment=environment,
        database_url=url,
        allowed_hosts=hosts,
        editor_origin=editor_origin,
        local_mock_oidc_url=local_mock_oidc_url,
    )


def make_public_settings(
    url: str = DOWN_DATABASE_URL,
    environment: Environment = Environment.TEST,
    hosts: tuple[str, ...] = (TEST_HOST,),
) -> PublicSettings:
    return PublicSettings(environment=environment, database_url=url, allowed_hosts=hosts)


def load_editor_settings(environ: dict[str, str] | None = None) -> EditorSettings:
    """`load_settings` for a test of the editor mode's own settings."""
    settings = load_settings(environ)
    assert isinstance(settings, EditorSettings)
    return settings


def write_editor_files(directory: Path) -> Path:
    """A built editor's files, as the image holds them, in `directory`."""
    (directory / "assets").mkdir(parents=True)
    (directory / "index.html").write_text(
        '<!doctype html><script src="/theme-init.js"></script>'
        '<script type="module" src="/assets/index-abc123.js"></script>'
    )
    (directory / "favicon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg"/>')
    (directory / "theme-init.js").write_text("document.documentElement;\n")
    (directory / "assets" / "index-abc123.js").write_text("export {};\n")
    (directory / "assets" / "index-abc123.css").write_text("body{}\n")
    return directory


class Echo(ApiRequestModel):
    name: str


def add_test_routes(app: FastAPI) -> FastAPI:
    router = APIRouter(prefix="/test", route_class=PolicyAPIRoute)
    own = APIRouter(route_class=PolicyAPIRoute, dependencies=[public()])
    app.state.unread_calls = 0

    @own.post("/echo")
    def echo(body: Echo, count: Annotated[int, Query()] = 1) -> dict[str, object]:
        return {"name": body.name, "count": count}

    @own.post("/unread")
    def unread(request: Request) -> dict[str, str]:
        """Answers without reading the body, counting each call."""
        request.app.state.unread_calls += 1
        return {"status": "ok"}

    @own.get("/boom")
    def boom() -> None:
        raise ValueError(PLANTED)

    @own.get("/teapot")
    def teapot() -> None:
        raise HTTPException(status_code=418, detail=PLANTED)

    @own.get("/items/{item_id}")
    def item(item_id: str) -> dict[str, str]:
        return {"item": item_id}

    # Routers included in another, under a prefix of their own and one given at include
    # time, as the contract's resources will be under /api/v1.
    nested = APIRouter(prefix="/nested", route_class=PolicyAPIRoute, dependencies=[public()])

    @nested.get("/{item_id}")
    def nested_item(item_id: str) -> dict[str, str]:
        return {"item": item_id}

    admin = APIRouter(route_class=PolicyAPIRoute, dependencies=[public()])

    @admin.get("/things/{thing_id}")
    def thing(thing_id: str) -> dict[str, str]:
        return {"thing": thing_id}

    @admin.get("/health")
    def admin_health() -> dict[str, str]:
        return {"status": "ok"}

    add_tracing_routes(own)
    router.include_router(own)
    router.include_router(nested)
    router.include_router(admin, prefix="/admin")
    app.include_router(router)
    return app


def add_tracing_routes(router: APIRouter) -> None:
    """Routes that plant values where a span might take them up."""

    @router.get("/annotated")
    def annotated() -> dict[str, str]:
        """Writes a span attribute, an event and a status description no list allows."""
        span = trace.get_current_span()
        span.set_attribute("user.email", PLANTED)
        span.add_event(PLANTED, {"value": PLANTED})
        span.set_status(Status(StatusCode.ERROR, PLANTED))
        return {"status": "ok"}

    @router.get("/recorded")
    def recorded(request: Request) -> dict[str, str]:
        """Has the SDK record exceptions holding the planted value, as its own calls do."""
        tracer: trace.Tracer = request.app.state.tracer
        with contextlib.suppress(ValueError), tracer.start_as_current_span("child"):
            raise ValueError(PLANTED)
        trace.get_current_span().record_exception(ValueError(PLANTED))
        return {"status": "ok"}

    @router.get("/query")
    def query(request: Request) -> dict[str, str]:
        """Binds the planted value to a query, then to one that fails echoing it."""
        sessions: sessionmaker[Session] = request.app.state.sessions
        with sessions() as session:
            session.execute(text("SELECT :value"), {"value": PLANTED})
            session.execute(text("SELECT CAST(:value AS integer)"), {"value": PLANTED})
        return {"status": "ok"}

    @router.get("/cancelled")
    def cancelled(request: Request) -> dict[str, str]:
        """Binds the planted value to a statement the database cancels at its deadline."""
        sessions: sessionmaker[Session] = request.app.state.sessions
        with sessions() as session:
            session.execute(text("SELECT set_config('statement_timeout', '10ms', true)"))
            session.execute(text("SELECT pg_sleep(1), :value"), {"value": PLANTED})
        return {"status": "ok"}


def mounted_app() -> FastAPI:
    """An app with a route of its own, to mount."""
    mounted = FastAPI()

    @mounted.get("/items/{item_id}")
    def mounted_item(item_id: str) -> dict[str, str]:
        return {"item": item_id}

    return mounted


@contextmanager
def serving(settings: Settings, span_exporter: SpanExporter | None = None) -> Generator[TestClient]:
    """A client of the test app, with its lifespan run, its spans sent to the exporter."""
    with TestClient(add_test_routes(create_app(settings, span_exporter=span_exporter))) as client:
        yield client


def iso_utc(moment: datetime) -> str:
    """Formats a UTC datetime as the API serialises it on the wire (`…Z`)."""
    return moment.isoformat().replace("+00:00", "Z")


def create_test_app() -> FastAPI:
    """Uvicorn's factory for the server test: the settings come from the environment."""
    return add_test_routes(create_app(load_settings()))
