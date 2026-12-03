"""STY-124 D1: `tools.dev_start` readies hosted `dev`'s database, then becomes the mock."""

import json
import os
import subprocess
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path

import pytest

from roadmaps_api.settings import EDITOR_ORIGIN, ENV
from tests.support import Lines
from tools import dev_start
from tools.local_db import ADMIN_DATABASE_URL

SECRET = "SECRET-PASSWORD-24d1"  # noqa: S105 - planted, to show it is never written
ADMIN_URL = f"postgresql+psycopg://postgres:{SECRET}@127.0.0.1:5432/roadmaps"
API_DIR = Path(__file__).parent.parent
HOSTED_DEV = {
    ENV: "dev",
    "K_SERVICE": "roadmaps-dev",
    ADMIN_DATABASE_URL: ADMIN_URL,
    EDITOR_ORIGIN: "https://dev.example",
    "PATH": "/usr/bin",
}


class Steps:
    """Records each step `dev_start` takes, in order, in place of the real ones."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, *, failing: str | None = None) -> None:
        self.taken: list[tuple[str, object]] = []
        self.failing = failing
        monkeypatch.setattr(dev_start, "bootstrap", self._step("bootstrap"))
        monkeypatch.setattr(dev_start, "upgrade", self._step("migrate"))
        monkeypatch.setattr(dev_start, "run_seed", self._seed)

    def _step(self, name: str):  # noqa: ANN202 - a stand-in of each step's own shape
        def step(url: str) -> None:
            self.taken.append((name, url))
            if self.failing == name:
                msg = f"{name} failed: {SECRET}"
                raise RuntimeError(msg)

        return step

    def _seed(self, url: str, *, environ: Mapping[str, str]) -> None:
        self.taken.append(("seed", url))
        assert environ[ENV] == "dev"

    def execute(self, path: str, argv: Sequence[str], env: Mapping[str, str]) -> None:
        self.taken.append(("exec", (path, list(argv), dict(env))))


def test_dev_start_bootstraps_migrates_and_seeds_then_becomes_the_hosted_mock(
    monkeypatch: pytest.MonkeyPatch, lines: Lines
) -> None:
    steps = Steps(monkeypatch)

    dev_start.main(HOSTED_DEV, execute=steps.execute)

    migration_url = "postgresql+psycopg://roadmaps_migrator_login:roadmaps@127.0.0.1:5432/roadmaps"
    mock_env = {key: value for key, value in HOSTED_DEV.items() if key != ADMIN_DATABASE_URL}
    assert steps.taken == [
        ("bootstrap", ADMIN_URL),
        ("migrate", migration_url),
        ("seed", ADMIN_URL),
        (
            "exec",
            (
                sys.executable,
                [sys.executable, "-m", "tools.mock_oidc", "--port", "8001"],
                mock_env,
            ),
        ),
    ]
    assert [line["message"] for line in lines.read()] == ["dev_start.ready"]


REFUSED = {
    "dev off Cloud Run": ({"K_SERVICE": None}, [ENV]),
    "production on Cloud Run": ({ENV: "production"}, [ENV, "K_SERVICE"]),
    "a database off loopback": (
        {ADMIN_DATABASE_URL: ADMIN_URL.replace("127.0.0.1", "db.example")},
        [ADMIN_DATABASE_URL],
    ),
    "no editor origin": ({EDITOR_ORIGIN: None}, [EDITOR_ORIGIN]),
}


@pytest.mark.parametrize(("changes", "named"), REFUSED.values(), ids=REFUSED)
def test_dev_start_refuses_before_touching_the_database(
    monkeypatch: pytest.MonkeyPatch,
    lines: Lines,
    changes: dict[str, str | None],
    named: list[str],
) -> None:
    steps = Steps(monkeypatch)
    environ = {key: value for key, value in {**HOSTED_DEV, **changes}.items() if value}

    assert dev_start.main(environ, execute=steps.execute) == 1

    assert steps.taken == []
    [line] = lines.read()
    assert line["invalid_settings"] == named
    assert SECRET not in str(line)


@pytest.mark.parametrize("failing", ["bootstrap", "migrate"])
def test_a_failed_step_stops_dev_start_before_the_mock_starts(
    monkeypatch: pytest.MonkeyPatch, lines: Lines, failing: str
) -> None:
    steps = Steps(monkeypatch, failing=failing)

    assert dev_start.main(HOSTED_DEV, execute=steps.execute) == 1

    assert steps.taken[-1][0] == failing
    [line] = lines.read()
    assert line["message"] == "dev_start.failed"
    assert line["exception_type"] == "builtins.RuntimeError"
    assert SECRET not in str(line)


def test_python_m_tools_dev_start_runs_main() -> None:
    environ = {key: value for key, value in os.environ.items() if not key.startswith("ROADMAPS_")}
    completed = subprocess.run(
        [sys.executable, "-m", "tools.dev_start"],
        cwd=API_DIR,
        env={**environ, ENV: "production"},
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert completed.returncode == 1
    [line] = [json.loads(line) for line in completed.stdout.splitlines()]
    assert line["invalid_settings"] == [ENV, ADMIN_DATABASE_URL]
