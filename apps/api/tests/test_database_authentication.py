"""STY-254 S1, S3: a hosted connection carries a metadata server token, or fails as one.

The metadata server is a stub on loopback and psycopg's `connect` a recorder, so these
hold what is sent where; no Cloud SQL server is reached.
"""

import json
import traceback
from collections.abc import Callable, Generator, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from types import SimpleNamespace
from typing import Any, override
from urllib.parse import parse_qs, urlsplit

import psycopg
import pytest
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from roadmaps_api import database, google_metadata, migrate
from roadmaps_api.database import (
    CONNECT_RETRY_PAUSE_SECONDS,
    CONNECT_RETRY_SECONDS,
    JOB_DEADLINES,
    ROUTE_DEADLINES,
    create_database_engine,
)
from roadmaps_api.google_metadata import MetadataTokenError, access_token
from roadmaps_api.purge import runner
from roadmaps_api.settings import (
    ENV,
    MIGRATION_DATABASE_URL,
    PURGE_DATABASE_URL,
    DatabaseMode,
    Environment,
    PublicSettings,
)
from tests.support import CLOUD_SQL_URL, DOWN_DATABASE_URL, PLANTED, Lines, free_port, serving
from tools.bootstrap_database import libpq_url

LOGIN_SCOPE = "https://www.googleapis.com/auth/sqlservice.login"
IAM = DatabaseMode.CLOUD_SQL_IAM


class MetadataServer:
    """What the stub answers, and each request it was sent."""

    def __init__(self) -> None:
        self.status = 200
        self.body = json.dumps({"access_token": PLANTED, "expires_in": 3599}).encode()
        self.requests: list[tuple[str, str | None]] = []


@contextmanager
def _serving(stub: MetadataServer) -> Generator[str]:
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            stub.requests.append((self.path, self.headers["Metadata-Flavor"]))
            self.send_response(stub.status)
            self.end_headers()
            self.wfile.write(stub.body)

        @override
        def log_message(self, format: str, *args: object) -> None:
            pass

    with HTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/token"
        finally:
            server.shutdown()
            thread.join()


@pytest.fixture
def metadata(monkeypatch: pytest.MonkeyPatch) -> Iterator[MetadataServer]:
    stub = MetadataServer()
    with _serving(stub) as url:
        monkeypatch.setattr(google_metadata, "TOKEN_URL", url)
        yield stub


@pytest.fixture
def connects(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    """Each physical connection's parameters; none is made."""
    seen: list[dict[str, Any]] = []

    def connect(**params: Any) -> None:  # noqa: ANN401 - libpq's
        seen.append(params)
        message = "unreachable"
        raise psycopg.OperationalError(message)

    monkeypatch.setattr(psycopg, "connect", connect)
    return seen


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    """Each pause between two attempts, which moves the clock on and waits for nothing."""
    pauses: list[float] = []
    monkeypatch.setattr(database, "time", SimpleNamespace(monotonic=lambda: sum(pauses)))
    monkeypatch.setattr(database, "_pause", pauses.append)
    return pauses


def test_a_token_is_asked_of_the_metadata_server_itself_for_one_scope(
    metadata: MetadataServer, monkeypatch: pytest.MonkeyPatch
) -> None:
    # No proxy the environment names sees the request, or the token.
    monkeypatch.setenv("http_proxy", f"http://127.0.0.1:{free_port()}")
    monkeypatch.delenv("no_proxy", raising=False)

    assert access_token("scope-a") == PLANTED

    [(path, flavor)] = metadata.requests
    assert parse_qs(urlsplit(path).query) == {"scopes": ["scope-a"]}
    assert flavor == "Google"


BAD_ANSWERS = {
    "an error": (500, PLANTED.encode()),
    "no JSON": (200, f'{{"access_token": "{PLANTED}'.encode()),
    "not an object": (200, f'["{PLANTED}"]'.encode()),
    "no token": (200, b'{"token_type": "Bearer"}'),
    "an empty token": (200, b'{"access_token": ""}'),
    "a blank token": (200, b'{"access_token": " "}'),
    "a token the driver cannot send": (200, b'{"access_token": "\\ud800"}'),
}


@pytest.mark.parametrize(("status", "body"), BAD_ANSWERS.values(), ids=BAD_ANSWERS)
def test_an_answer_without_a_token_is_refused_and_never_repeated(
    metadata: MetadataServer, status: int, body: bytes
) -> None:
    metadata.status, metadata.body = status, body

    with pytest.raises(MetadataTokenError) as raised:
        access_token(LOGIN_SCOPE)

    assert PLANTED not in "".join(traceback.format_exception(raised.value))


def test_each_new_cloud_sql_connection_carries_a_token_and_keeps_its_deadlines(
    metadata: MetadataServer, connects: list[dict[str, Any]]
) -> None:
    engine = create_database_engine(CLOUD_SQL_URL, mode=IAM)

    for _ in range(2):
        with pytest.raises(OperationalError):
            engine.connect()

    assert [parse_qs(urlsplit(path).query)["scopes"] for path, _ in metadata.requests] == [
        [LOGIN_SCOPE]
    ] * 2
    # One attempt each: a service leaves trying again to its startup probe.
    assert len(connects) == 2
    sent = {name: value for name, value in connects[0].items() if name != "context"}
    assert sent == {
        "host": "192.0.2.1",
        "dbname": "roadmaps",
        "user": "roadmaps-editor@example.iam",
        "password": PLANTED,
        "sslmode": "verify-ca",
        "sslrootcert": "/run/cloud-sql/server-ca.pem",
        "gssencmode": "disable",
        **ROUTE_DEADLINES.connect_args(),
    }


@pytest.mark.parametrize("mode", [DatabaseMode.PASSWORD, DatabaseMode.LOOPBACK])
def test_any_other_connection_keeps_its_url_s_password_and_asks_for_no_token(
    metadata: MetadataServer, connects: list[dict[str, Any]], mode: DatabaseMode
) -> None:
    with pytest.raises(OperationalError):
        create_database_engine(DOWN_DATABASE_URL, mode=mode).connect()

    assert connects[0]["password"] == "roadmaps"  # noqa: S105 - the synthetic URL's
    assert metadata.requests == []


def test_no_engine_sends_a_token_to_a_url_the_settings_would_refuse() -> None:
    with pytest.raises(ValueError, match="verifies the server's certificate") as raised:
        create_database_engine(CLOUD_SQL_URL.replace("verify-ca", "require"), mode=IAM)

    assert "192.0.2.1" not in str(raised.value)


def test_ready_answers_503_when_the_metadata_server_gives_no_token(
    metadata: MetadataServer, connects: list[dict[str, Any]], lines: Lines
) -> None:
    metadata.body = PLANTED.encode()
    settings = PublicSettings(
        environment=Environment.PRODUCTION,
        database_url=CLOUD_SQL_URL,
        allowed_hosts=("testserver",),
        on_cloud_run=True,
    )

    with serving(settings) as client:
        response = client.get("/ready")

    assert (response.status_code, response.json()["code"]) == (503, "service.not_ready")
    [failed] = [line for line in lines.read() if line.get("message") == "readiness.failed"]
    assert failed["cause"] == "readiness.no_connection"
    assert failed["exception_type"] == "sqlalchemy.exc.OperationalError"
    assert "roadmaps_api.google_metadata.MetadataTokenError" in failed["exception_causes"]
    assert connects == []


def _migrate() -> int:
    return migrate.main({"CLOUD_RUN_JOB": "migrate", MIGRATION_DATABASE_URL: CLOUD_SQL_URL})


def _purge() -> int:
    return runner.run_purge(
        table="probe",
        statement=text("SELECT 0"),
        argv=[],
        environ={"CLOUD_RUN_JOB": "purge", PURGE_DATABASE_URL: CLOUD_SQL_URL},
    )


@dataclass(frozen=True)
class Job:
    run: Callable[[], int]
    # What its connection keeps, beside the URL's own parameters.
    deadlines: dict[str, int | str]
    ended: str


JOBS = {
    # libpq's own defaults (ADR-017 _CHO-049 amendments_).
    "the migration": Job(_migrate, {}, "migrate.failed"),
    "a retention purge": Job(_purge, JOB_DEADLINES.connect_args(), "purge.failed"),
}


@pytest.mark.usefixtures("metadata")
@pytest.mark.parametrize("job", JOBS.values(), ids=JOBS)
def test_a_job_tries_its_connection_again_until_its_window_closes(
    connects: list[dict[str, Any]], clock: list[float], lines: Lines, job: Job
) -> None:
    assert job.run() == 1

    assert clock == [CONNECT_RETRY_PAUSE_SECONDS] * (
        CONNECT_RETRY_SECONDS // CONNECT_RETRY_PAUSE_SECONDS
    )
    assert [sent["password"] for sent in connects] == [PLANTED] * (len(clock) + 1)
    of_the_url = {"host", "dbname", "user", "password", "sslmode", "sslrootcert"}
    of_the_hook = {"gssencmode", "context"}
    assert {
        name: value for name, value in connects[0].items() if name not in of_the_url | of_the_hook
    } == job.deadlines
    messages = [line["message"] for line in lines.read()]
    assert messages == ["database.connect_retried"] * len(clock) + [job.ended]


# A purge on Cloud Run -> the settings it refuses, beside those every purge refuses.
PURGE_BAD = {
    "a password's URL": ({PURGE_DATABASE_URL: DOWN_DATABASE_URL}, [PURGE_DATABASE_URL]),
    "libpq's other address": (
        {PURGE_DATABASE_URL: CLOUD_SQL_URL, "PGHOSTADDR": PLANTED},
        ["PGHOSTADDR"],
    ),
    "hosted dev": ({PURGE_DATABASE_URL: CLOUD_SQL_URL, ENV: "dev"}, [ENV, PURGE_DATABASE_URL]),
}


@pytest.mark.parametrize(("environ", "named"), PURGE_BAD.values(), ids=PURGE_BAD)
def test_a_purge_refuses_a_database_cloud_run_must_not_reach(
    connects: list[dict[str, Any]], lines: Lines, environ: dict[str, str], named: list[str]
) -> None:
    code = runner.run_purge(
        table="probe",
        statement=text("SELECT 0"),
        argv=[],
        environ={"CLOUD_RUN_JOB": "purge", **environ},
    )

    assert code == 1
    [line] = lines.read()
    assert line["invalid_settings"] == named
    assert connects == []


@pytest.mark.usefixtures("metadata")
def test_a_job_s_connection_is_the_first_that_answers(
    database_url: str, clock: list[float], monkeypatch: pytest.MonkeyPatch
) -> None:
    real = psycopg.connect
    failures = [psycopg.OperationalError("cold")]

    def connect(*, context: Any, **_params: Any) -> Any:  # noqa: ANN401 - libpq's
        if failures:
            raise failures.pop()
        return real(libpq_url(database_url), context=context)

    monkeypatch.setattr(psycopg, "connect", connect)
    engine = create_database_engine(CLOUD_SQL_URL, mode=IAM, retry_connect=True)

    with engine.connect() as connection:
        assert connection.execute(text("SELECT 1")).scalar_one() == 1
    engine.dispose()
    assert len(clock) == 1
