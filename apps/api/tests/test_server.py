"""The real server, run as `pnpm api:dev` runs it, logs only allow-listed fields.

`TestClient` never runs uvicorn, whose own loggers write the query string and the
message of an exception that reaches them, so these tests start uvicorn itself, with
reload and the log configuration `scripts/api.sh dev` uses, under production's rules,
which write no message; one local case shows the messages a developer's API writes.
"""

import json
import os
import signal
import socket
import subprocess
import sys
import warnings
from collections.abc import Generator, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

import httpx2
import pytest

from roadmaps_api import app, server
from roadmaps_api.settings import Settings, load_settings
from tests.support import PLANTED, SERVER_ENVIRONMENT, free_port, wait_until_serving

API_DIR = Path(__file__).parent.parent


@dataclass
class Run:
    stdout: str
    stderr: str

    def lines(self) -> list[dict[str, object]]:
        return [json.loads(line) for line in self.stdout.splitlines() if line]


def run_server(
    args: list[str], environment: dict[str, str], tmp_path: Path
) -> subprocess.Popen[bytes]:
    with (tmp_path / "stdout").open("wb") as stdout, (tmp_path / "stderr").open("wb") as stderr:
        return subprocess.Popen(  # noqa: S603 - the test's own interpreter and arguments
            [sys.executable, *args],
            cwd=API_DIR,
            env={**os.environ, **environment},
            stdout=stdout,
            stderr=stderr,
            # Its own process group, so the reloader and its worker both get the signal.
            start_new_session=True,
        )


def finish(process: subprocess.Popen[bytes], tmp_path: Path) -> Run:
    if process.poll() is None:
        os.killpg(process.pid, signal.SIGINT)
    process.wait(timeout=20)
    return Run(
        stdout=(tmp_path / "stdout").read_text(),
        stderr=(tmp_path / "stderr").read_text(),
    )


@contextmanager
def serving_with_reload(
    tmp_path: Path, environment: dict[str, str]
) -> Generator[tuple[str, subprocess.Popen[bytes]]]:
    port = free_port()
    serve = (
        "from roadmaps_api.server import serve; "
        "from roadmaps_api.settings import load_settings; "
        f"serve(host='127.0.0.1', port={port}, reload=True, app='tests.support:create_test_app', "
        "settings=load_settings())"
    )
    process = run_server(["-c", serve], environment, tmp_path)
    try:
        base = f"http://127.0.0.1:{port}"
        wait_until_serving(base, timeout=30.0)
        yield base, process
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGKILL)


@pytest.fixture
def served(tmp_path: Path) -> Iterator[tuple[str, subprocess.Popen[bytes]]]:
    with serving_with_reload(tmp_path, SERVER_ENVIRONMENT) as running:
        yield running


def test_the_server_logs_no_query_string_or_exception_text_on_either_stream(
    served: tuple[str, subprocess.Popen[bytes]], tmp_path: Path
) -> None:
    base, process = served
    port = int(base.rsplit(":", 1)[1])

    not_found = httpx2.get(f"{base}/api/v1/nothing?token={PLANTED}")
    failed = httpx2.get(f"{base}/test/boom?token={PLANTED}")
    with socket.create_connection(("127.0.0.1", port), timeout=10) as raw:
        raw.sendall(f"GET /?{PLANTED} HTTP/1.1\r\nHost: 127.0.0.1\r\n{PLANTED}\r\n\r\n".encode())
        raw.recv(1024)
    with socket.create_connection(("127.0.0.1", port), timeout=10) as raw:
        raw.sendall(f"{PLANTED} /health HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n".encode())
        raw.recv(1024)
    run = finish(process, tmp_path)

    assert PLANTED not in run.stdout
    assert PLANTED not in run.stderr
    lines = run.lines()
    assert all(isinstance(line, dict) for line in lines)
    access = [line for line in lines if line.get("message") == "request"]
    assert {(line["route"], line["status"], line["request_id"]) for line in access} >= {
        ("unmatched", 404, not_found.headers["X-Request-ID"]),
        ("/test/boom", 500, failed.headers["X-Request-ID"]),
    }
    assert any(line["method"] == "_OTHER" for line in access)
    [failure] = [line for line in lines if line.get("message") == "request.failed"]
    assert failure["exception_type"] == "builtins.ValueError"
    assert failure["request_id"] == failed.headers["X-Request-ID"]
    # uvicorn's warnings arrive (the request it could not parse); its start and stop
    # lines, which would hold no text, do not.
    uvicorn = [line for line in lines if str(line["logger"]).startswith("uvicorn")]
    assert uvicorn
    assert {line["level"] for line in uvicorn} <= {"warning", "error", "critical"}
    # Its warning for a request it could not parse carries no message, which may hold
    # what the caller sent (S5).
    assert not [line for line in uvicorn if "message" in line]


def test_a_local_server_writes_messages_and_uvicorn_s_information_lines(
    tmp_path: Path,
) -> None:
    with serving_with_reload(tmp_path, {**SERVER_ENVIRONMENT, "ROADMAPS_ENV": "local"}) as (
        base,
        process,
    ):
        httpx2.get(f"{base}/test/boom")
        run = finish(process, tmp_path)

    lines = run.lines()
    [failure] = [line for line in lines if line.get("message") == "request.failed"]
    assert failure["exception_message"] == PLANTED
    assert any(
        line["logger"] == "uvicorn.error" and line["level"] == "info" and line["message"]
        for line in lines
    )


BAD_DATABASE_URLS = {
    "another driver's": f"mysql://{PLANTED}",
    "a password with an unencoded @ and :": f"postgresql+psycopg://u:p@s:{PLANTED}@db/x",
}


@pytest.mark.parametrize("url", BAD_DATABASE_URLS.values(), ids=BAD_DATABASE_URLS)
def test_bad_settings_stop_the_server_naming_each_one_never_its_value(
    tmp_path: Path, url: str
) -> None:
    environment = {**SERVER_ENVIRONMENT, "ROADMAPS_ENV": PLANTED, "ROADMAPS_DATABASE_URL": url}

    process = run_server(
        ["-m", "roadmaps_api.server", "--port", str(free_port())], environment, tmp_path
    )
    returncode = process.wait(timeout=20)
    run = finish(process, tmp_path)

    assert returncode == 1
    assert PLANTED not in run.stdout
    assert PLANTED not in run.stderr
    [invalid] = [line for line in run.lines() if line.get("message") == "settings.invalid"]
    assert invalid["invalid_settings"] == ["ROADMAPS_ENV", "ROADMAPS_DATABASE_URL"]


# (arguments, PORT) -> (host, port): loopback unless told otherwise; the port named,
# else Cloud Run's PORT, else 8080 (STY-118 D7).
COMMAND_LINES = {
    "the defaults": ([], None, ("127.0.0.1", 8080)),
    "Cloud Run's PORT": ([], "9090", ("127.0.0.1", 9090)),
    "a named port over PORT": (["--port", "8123"], "9090", ("127.0.0.1", 8123)),
    "the image's command": (["--host", "0.0.0.0"], "9090", ("0.0.0.0", 9090)),  # noqa: S104
    "a sidecar's override": (
        ["--host", "127.0.0.1", "--port", "8000"],
        "9090",
        ("127.0.0.1", 8000),
    ),
}


@pytest.mark.parametrize(("args", "port", "expected"), COMMAND_LINES.values(), ids=COMMAND_LINES)
@pytest.mark.usefixtures("json_logging", "server_environment")
def test_the_command_line_picks_the_host_and_port(
    monkeypatch: pytest.MonkeyPatch, args: list[str], port: str | None, expected: tuple[str, int]
) -> None:
    started: list[dict[str, object]] = []
    monkeypatch.setattr(server, "serve", lambda **options: started.append(options))
    if port is None:
        monkeypatch.delenv("PORT", raising=False)
    else:
        monkeypatch.setenv("PORT", port)

    server.main(args)

    [options] = started
    assert (options["host"], options["port"], options["reload"]) == (*expected, False)
    assert options["settings"] == load_settings()


@pytest.mark.usefixtures("json_logging", "server_environment")
def test_reload_is_asked_for(monkeypatch: pytest.MonkeyPatch) -> None:
    started: list[dict[str, object]] = []
    monkeypatch.setattr(server, "serve", lambda **options: started.append(options))

    server.main(["--port", "8123", "--reload"])

    [options] = started
    assert options["reload"] is True


@pytest.mark.usefixtures("json_logging", "server_environment")
def test_a_port_that_is_not_a_number_stops_the_command(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(server, "serve", lambda **_options: pytest.fail("served"))
    monkeypatch.setenv("PORT", "eighty")

    with pytest.raises(SystemExit) as exited:
        server.main([])

    assert exited.value.code == 2


@pytest.mark.usefixtures("server_environment")
def test_uvicorn_runs_one_h11_worker_with_no_websockets_and_a_short_drain(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs: list[dict[str, object]] = []
    monkeypatch.setattr(server.uvicorn, "run", lambda _app, **options: runs.append(options))

    server.serve(host="0.0.0.0", port=8080, reload=False, settings=load_settings())  # noqa: S104

    [options] = runs
    assert {name: options[name] for name in ("host", "port", "http", "ws", "lifespan")} == {
        "host": "0.0.0.0",  # noqa: S104
        "port": 8080,
        "http": "h11",
        "ws": "none",
        "lifespan": "on",
    }
    assert options["workers"] == 1
    # Cloud Run sends SIGTERM and kills the instance 10 s later.
    graceful = options["timeout_graceful_shutdown"]
    assert isinstance(graceful, int)
    assert 0 < graceful < 10
    assert (options["proxy_headers"], options["server_header"], options["access_log"]) == (
        False,
        False,
        False,
    )


@pytest.mark.usefixtures("json_logging")
def test_the_factory_exits_logging_a_failure_s_type_never_its_text(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def fail(_url: str) -> None:
        raise ValueError(PLANTED)

    for name, value in SERVER_ENVIRONMENT.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(app, "create_database_engine", fail)

    with pytest.raises(SystemExit) as exited:
        app.factory()

    captured = capsys.readouterr()
    [line] = [json.loads(text) for text in captured.out.splitlines()]
    assert exited.value.code == 1
    assert (line["message"], line["exception_type"]) == ("app.failed", "builtins.ValueError")
    assert PLANTED not in captured.out + captured.err


@pytest.mark.usefixtures("json_logging")
def test_the_factory_exits_on_bad_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ROADMAPS_DATABASE_URL", raising=False)

    with pytest.raises(SystemExit) as exited:
        app.factory()

    assert exited.value.code == 1


@pytest.mark.usefixtures("json_logging")
def test_the_factory_sends_python_s_warnings_to_the_log_without_their_text(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    for name, value in SERVER_ENVIRONMENT.items():
        monkeypatch.setenv(name, value)
    app.factory()
    # What `warnings.warn` calls to show a warning, once the filters let it through.
    warnings.showwarning(UserWarning(PLANTED), UserWarning, "x.py", 1)

    captured = capsys.readouterr()
    [line] = [json.loads(text) for text in captured.out.splitlines()]
    assert line["logger"] == "py.warnings"
    assert PLANTED not in captured.out + captured.err


@contextmanager
def jaeger_port(*, answering: bool) -> Generator[tuple[str, int]]:
    """A port where a stand-in for Jaeger's OTLP port listens, or where nothing does."""
    with socket.create_server(("127.0.0.1", 0)) as listener:
        address = listener.getsockname()
        if answering:
            yield address
            return
    yield address


@dataclass(frozen=True)
class Launch:
    answering: bool
    # The endpoint the developer set, and the one the API then exports to.
    set_endpoint: str | None
    endpoint: str | None
    logged: list[str]


LAUNCHES = {
    "Jaeger answering": Launch(
        answering=True,
        set_endpoint=None,
        endpoint="http://127.0.0.1:{port}",
        logged=["tracing.to_jaeger"],
    ),
    "Jaeger not answering": Launch(
        answering=False, set_endpoint=None, endpoint=None, logged=["tracing.off"]
    ),
    "an endpoint already set, Jaeger not answering": Launch(
        answering=False,
        set_endpoint="http://collector.example:4318",
        endpoint="http://collector.example:4318",
        logged=[],
    ),
}


@pytest.mark.parametrize("case", LAUNCHES.values(), ids=LAUNCHES)
@pytest.mark.usefixtures("json_logging")
def test_the_launcher_checks_once_whether_jaeger_answers_unless_an_endpoint_is_set(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], case: Launch
) -> None:
    started: list[dict[str, object]] = []
    monkeypatch.setattr(server, "serve", lambda **options: started.append(options))
    for name, value in SERVER_ENVIRONMENT.items():
        monkeypatch.setenv(name, value)
    # Empty is unset to OpenTelemetry; set either way, so the test puts back what main sets.
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", case.set_endpoint or "")

    with jaeger_port(answering=case.answering) as (host, port):
        monkeypatch.setattr(server, "JAEGER_OTLP_ADDRESS", (host, port))
        server.main(["--port", "8123", "--local-traces"])

    [options] = started
    settings = options["settings"]
    assert isinstance(settings, Settings)
    expected = case.endpoint.format(port=port) if case.endpoint else None
    assert settings.otlp_endpoint == expected
    # The reload worker reads its settings from the environment it inherits.
    assert os.environ["OTEL_EXPORTER_OTLP_ENDPOINT"] == (expected or "")
    lines = [json.loads(line) for line in capsys.readouterr().out.splitlines()]
    assert [line["message"] for line in lines] == case.logged
