"""STY-124 D1, STY-163 D2: `tools.dev_start` readies hosted `dev`'s database, then execs.

What it execs serves 8001: the mock, or, seed-only, `tools.dev_health`, never the mock.
"""

import json
import os
import subprocess
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path

import pytest

from roadmaps_api.settings import EDITOR_ORIGIN, ENV
from tests.support import DEV_OIDC_ENVIRON, Lines
from tools import dev_start
from tools.local_db import ADMIN_DATABASE_URL

SECRET = "SECRET-PASSWORD-24d1"  # noqa: S105 - planted, to show it is never written
ADMIN_URL = f"postgresql+psycopg://postgres:{SECRET}@127.0.0.1:5432/roadmaps"
API_DIR = Path(__file__).parent.parent
HOSTED_DEV = {**DEV_OIDC_ENVIRON, ADMIN_DATABASE_URL: ADMIN_URL, "PATH": "/usr/bin"}
# The public read's service's `dev-seed`: no editor origin, as public mode refuses one.
HOSTED_PUBLIC_DEV = {
    ENV: "dev",
    "K_SERVICE": "roadmaps-public",
    ADMIN_DATABASE_URL: ADMIN_URL,
    "PATH": "/usr/bin",
}
SEED_ONLY = ["--seed-only"]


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


EXECS = {
    "dev-oidc": ([], HOSTED_DEV, "tools.mock_oidc"),
    "dev-seed": (SEED_ONLY, HOSTED_PUBLIC_DEV, "tools.dev_health"),
}


@pytest.mark.parametrize(("argv", "environ", "module"), EXECS.values(), ids=EXECS)
def test_dev_start_bootstraps_migrates_and_seeds_then_execs_without_the_admin_url(
    monkeypatch: pytest.MonkeyPatch,
    lines: Lines,
    argv: list[str],
    environ: dict[str, str],
    module: str,
) -> None:
    steps = Steps(monkeypatch)

    dev_start.main(argv, environ, execute=steps.execute)

    migration_url = "postgresql+psycopg://roadmaps_migrator_login:roadmaps@127.0.0.1:5432/roadmaps"
    next_env = {key: value for key, value in environ.items() if key != ADMIN_DATABASE_URL}
    assert steps.taken == [
        ("bootstrap", ADMIN_URL),
        ("migrate", migration_url),
        ("seed", ADMIN_URL),
        (
            "exec",
            (sys.executable, [sys.executable, "-m", module, "--port", "8001"], next_env),
        ),
    ]
    assert [line["message"] for line in lines.read()] == ["dev_start.ready"]


REFUSED = {
    "dev off Cloud Run": ([], {"K_SERVICE": None}, [ENV]),
    "production on Cloud Run": ([], {ENV: "production"}, [ENV, "K_SERVICE"]),
    "a database off loopback": (
        [],
        {ADMIN_DATABASE_URL: ADMIN_URL.replace("127.0.0.1", "db.example")},
        [ADMIN_DATABASE_URL],
    ),
    "no editor origin": ([], {EDITOR_ORIGIN: None}, [EDITOR_ORIGIN]),
    "seed-only off Cloud Run": (SEED_ONLY, {"K_SERVICE": None}, [ENV]),
    "seed-only in production": (SEED_ONLY, {ENV: "production"}, [ENV, "K_SERVICE"]),
    "seed-only with no admin URL": (SEED_ONLY, {ADMIN_DATABASE_URL: None}, [ADMIN_DATABASE_URL]),
}


@pytest.mark.parametrize(("argv", "changes", "named"), REFUSED.values(), ids=REFUSED)
def test_dev_start_refuses_before_touching_the_database(
    monkeypatch: pytest.MonkeyPatch,
    lines: Lines,
    argv: list[str],
    changes: dict[str, str | None],
    named: list[str],
) -> None:
    steps = Steps(monkeypatch)
    environ = {key: value for key, value in {**HOSTED_DEV, **changes}.items() if value}

    assert dev_start.main(argv, environ, execute=steps.execute) == 1

    assert steps.taken == []
    [line] = lines.read()
    assert line["invalid_settings"] == named
    assert SECRET not in str(line)


@pytest.mark.parametrize("failing", ["bootstrap", "migrate"])
def test_a_failed_step_stops_dev_start_before_the_mock_starts(
    monkeypatch: pytest.MonkeyPatch, lines: Lines, failing: str
) -> None:
    steps = Steps(monkeypatch, failing=failing)

    assert dev_start.main([], HOSTED_DEV, execute=steps.execute) == 1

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


def test_seed_only_never_imports_the_mock() -> None:
    """`dev-seed`'s modules load the mock nowhere, and `tools.dev_health` the stdlib alone."""
    script = """
import json, sys
before = set(sys.modules)
import tools.dev_health
health = sorted(set(sys.modules) - before)
import tools.dev_start
mock = sorted(name for name in sys.modules if name.split(".")[:2] == ["tools", "mock_oidc"])
print(json.dumps({"health": health, "mock": mock}))
"""
    completed = subprocess.run(  # noqa: S603 - the test's own interpreter and script
        [sys.executable, "-c", script],
        cwd=API_DIR,
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    loaded = json.loads(completed.stdout)
    assert loaded["mock"] == []
    packages = {name.split(".")[0] for name in loaded["health"]}
    assert {name for name in loaded["health"] if name.startswith("tools")} == {
        "tools",
        "tools.dev_health",
    }
    assert packages - {"tools"} <= sys.stdlib_module_names
