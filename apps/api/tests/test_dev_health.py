"""STY-163 S1, D2: `dev-seed`'s `/health`, the public `dev` service's sidecar once seeded."""

import signal
import subprocess
import sys
from pathlib import Path

import httpx2

from tests.support import free_port, wait_until_serving

API_DIR = Path(__file__).parent.parent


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
    # SIGTERM ends it cleanly, having written no line, neither an access line nor an error.
    assert process.returncode == 0
    assert (stdout, stderr) == (b"", b"")
