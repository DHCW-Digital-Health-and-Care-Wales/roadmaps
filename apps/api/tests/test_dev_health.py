"""STY-163 S1, D2: `dev-seed`'s `/health`, the public `dev` service's sidecar once seeded."""

import signal
import socket
import struct
import subprocess
import sys
from pathlib import Path

import httpx2

from tests.support import free_port, wait_until_serving

API_DIR = Path(__file__).parent.parent


def raw_status(port: int, request_line: bytes) -> bytes:
    """The status line answering a request-target an HTTP client would not send."""
    with socket.create_connection(("127.0.0.1", port), timeout=10) as connection:
        connection.sendall(request_line + b"\r\nHost: x\r\n\r\n")
        return connection.makefile("rb").readline().strip()


def reset_after_sending(port: int) -> None:
    """Sends `GET /health` and resets the connection before the answer is read."""
    connection = socket.create_connection(("127.0.0.1", port), timeout=10)
    connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
    connection.sendall(b"GET /health HTTP/1.1\r\nHost: x\r\n\r\n")
    connection.close()


def test_dev_health_serves_get_health_alone_writes_nothing_and_stops_on_sigterm() -> None:
    port = free_port()
    base_url = f"http://127.0.0.1:{port}"
    process = subprocess.Popen(  # noqa: S603 - the test's own interpreter and arguments
        [sys.executable, "-m", "tools.dev_health", "--port", str(port)],
        cwd=API_DIR,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        wait_until_serving(base_url, timeout=30)
        answers = {
            (method, path): httpx2.request(method, f"{base_url}{path}")
            for method, path in (
                ("GET", "/health"),
                ("GET", "/health?probe=1"),
                ("GET", "/health/"),
                ("GET", "/ready"),
                ("GET", "/authorize"),
                ("GET", "/.well-known/openid-configuration"),
                ("HEAD", "/health"),
                ("POST", "/health"),
                ("DELETE", "/health"),
                ("OPTIONS", "/health"),
                ("BREW", "/health"),
            )
        }
        # A target `urlsplit` refuses, holding a caller's value, and a client gone early.
        bracketed = raw_status(port, b"GET http://[tok3n-value]/health HTTP/1.1")
        for _ in range(5):
            reset_after_sending(port)
        wait_until_serving(base_url, timeout=30)
    finally:
        process.send_signal(signal.SIGTERM)
        stdout, stderr = process.communicate(timeout=10)

    assert {key: answer.status_code for key, answer in answers.items()} == {
        ("GET", "/health"): 200,
        ("GET", "/health?probe=1"): 200,
        ("GET", "/health/"): 404,
        ("GET", "/ready"): 404,
        ("GET", "/authorize"): 404,
        ("GET", "/.well-known/openid-configuration"): 404,
        ("HEAD", "/health"): 405,
        ("POST", "/health"): 405,
        ("DELETE", "/health"): 405,
        ("OPTIONS", "/health"): 405,
        ("BREW", "/health"): 501,
    }
    health = answers["GET", "/health"]
    assert health.text == "ok"
    assert health.headers["cache-control"] == "no-store"
    assert health.headers["server"] == "dev-seed"
    assert answers["POST", "/health"].headers["allow"] == "GET"
    assert bracketed.startswith(b"HTTP/1.0 404 ")
    # SIGTERM ends it cleanly, having written no line: no access line, no error, no traceback.
    assert process.returncode == 0
    assert (stdout, stderr) == (b"", b"")
