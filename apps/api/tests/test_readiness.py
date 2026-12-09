"""CHO-071 S1, CHO-097: `tools.readiness`, the waits and port check `scripts/api.sh` runs.

The loop's rules are held on `wait_until` with stand-ins for the server and the process;
`main` is held once per command, its HTTP, process and Docker boundaries replaced; the
boundaries themselves against a real socket and process.
"""

import subprocess
import sys
import threading
from collections.abc import Callable, Generator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import override

import pytest

from tests.support import free_port
from tools import readiness
from tools.readiness import Outcome, wait_until


def _sequence(values: list[bool]) -> Callable[[], bool]:
    """Answers each value in turn, then the last one for ever."""
    answers = iter(values)
    last = values[-1]

    def next_value() -> bool:
        nonlocal last
        last = next(answers, last)
        return last

    return next_value


@pytest.mark.parametrize(
    ("ready", "alive", "outcome", "sleeps"),
    [
        (_sequence([True]), _sequence([True]), Outcome.READY, 0),
        (_sequence([False, False, True]), _sequence([True]), Outcome.READY, 2),
        # An answer counts even when the process has gone by the time it is checked.
        (_sequence([True]), _sequence([False]), Outcome.READY, 0),
        (_sequence([False]), _sequence([True, False]), Outcome.EXITED, 1),
        (_sequence([False]), _sequence([True]), Outcome.TIMEOUT, 4),
    ],
    ids=["at once", "after two waits", "answered as it exited", "exited", "never answered"],
)
def test_wait_until_stops_at_the_first_answer_or_exit_and_otherwise_after_its_attempts(
    monkeypatch: pytest.MonkeyPatch,
    ready: Callable[[], bool],
    alive: Callable[[], bool],
    outcome: Outcome,
    sleeps: int,
) -> None:
    slept: list[float] = []
    monkeypatch.setattr(readiness.time, "sleep", slept.append)

    result = wait_until(ready, alive, attempts=5, interval=0.25)

    assert result is outcome
    # No wait after the last attempt.
    assert slept == [0.25] * sleeps


# What the server and the process do: whether the URL answers, whether it runs.
READY = (True, True)
EXITED = (False, False)
SILENT = (False, True)


def _patch(monkeypatch: pytest.MonkeyPatch, state: tuple[bool, bool]) -> list[str | None]:
    """Stands `state` in for the server and the process; returns each `Host` asked for."""
    answers, running = state
    host_headers: list[str | None] = []

    def answer(_url: str, host_header: str | None = None) -> bool:
        host_headers.append(host_header)
        return answers

    monkeypatch.setattr(readiness.time, "sleep", lambda _seconds: None)
    monkeypatch.setattr(readiness, "answers", answer)
    monkeypatch.setattr(readiness, "process_alive", lambda _pid: running)
    monkeypatch.setattr(readiness, "container_running", lambda _name: running)
    return host_headers


@pytest.mark.parametrize(
    ("state", "message"),
    [
        (READY, None),
        (EXITED, "mock OIDC exited before becoming ready on http://127.0.0.1:21646/health"),
        (SILENT, "mock OIDC did not become ready on http://127.0.0.1:21646/health"),
    ],
    ids=["ready", "exited", "never answered"],
)
def test_process_waits_for_the_process_to_answer(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    state: tuple[bool, bool],
    message: str | None,
) -> None:
    _patch(monkeypatch, state)

    result = readiness.main(["process", "4242", "http://127.0.0.1:21646/health", "mock OIDC"])

    assert result == (0 if message is None else 1)
    assert capsys.readouterr().err == ("" if message is None else f"api: {message}\n")


@pytest.mark.parametrize(
    ("state", "message"),
    [
        (READY, None),
        (EXITED, "container slot-64-smoke is not running"),
        (SILENT, "container slot-64-smoke never answered http://127.0.0.1:21648/ready"),
    ],
    ids=["ready", "stopped", "never answered"],
)
def test_container_waits_for_the_container_and_shows_its_log_on_failure(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    state: tuple[bool, bool],
    message: str | None,
) -> None:
    host_headers = _patch(monkeypatch, state)
    logs: list[list[str]] = []
    monkeypatch.setattr(
        readiness.subprocess,
        "run",
        lambda args, **_kw: logs.append(args) or subprocess.CompletedProcess(args, 0),
    )

    result = readiness.main(
        [
            "container",
            "slot-64-smoke",
            "http://127.0.0.1:21648/ready",
            "--host-header",
            "localhost:21648",
        ]
    )

    assert set(host_headers) == {"localhost:21648"}
    if message is None:
        assert result == 0
        assert capsys.readouterr().err == ""
        assert logs == []
    else:
        assert result == 1
        assert capsys.readouterr().err == f"api: {message}\n"
        assert logs == [["docker", "logs", "slot-64-smoke"]]


def test_ports_free_names_each_taken_port(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(readiness, "port_taken", lambda port: port == 21648)

    assert readiness.main(["ports-free", "21646"]) == 0
    assert readiness.main(["ports-free", "21646", "21648"]) == 1
    assert capsys.readouterr().err == (
        "api: 127.0.0.1:21648 is already taken: stop the server there first\n"
    )


class _Handler(BaseHTTPRequestHandler):
    """Answers `/ready` with 200 when the request names the host `localhost:1`, else 503."""

    def do_GET(self) -> None:
        self.send_response(200 if self.headers["Host"] == "localhost:1" else 503)
        self.end_headers()

    @override
    def log_message(self, format: str, *args: object) -> None:
        pass


@contextmanager
def _serving() -> Generator[str]:
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}/ready"
    finally:
        server.shutdown()
        server.server_close()


def test_answers_takes_a_success_alone_sent_as_the_given_host(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A proxy a developer set must not answer for the server.
    monkeypatch.setenv("http_proxy", "http://127.0.0.1:9")
    with _serving() as url:
        assert readiness.answers(url, host_header="localhost:1")
        assert not readiness.answers(url)
    assert not readiness.answers(f"http://127.0.0.1:{free_port()}/ready")


def test_port_taken_and_process_alive_read_the_machine() -> None:
    with _serving() as url:
        taken = int(url.rsplit(":", 1)[1].split("/", 1)[0])
        assert readiness.port_taken(taken)
    assert not readiness.port_taken(free_port())

    child = subprocess.Popen([sys.executable, "-c", "pass"])
    child.wait()
    assert readiness.process_alive(readiness.os.getpid())
    assert not readiness.process_alive(child.pid)
