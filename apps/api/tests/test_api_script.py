"""Tests `apps/api/scripts/api.sh`'s `dev`, `e2e`, image and `test` commands.

`dev` wires `.env.worktree` into settings; `e2e` serves the editor's full-stack suite from
its own database (CHO-061), and `e2e-image` from a built image under `test`, as
`image-smoke` serves it under production's settings, each on 127.0.0.1 alone and only
where the host reaches a container on Docker's host network (CHO-070); `test` holds the
coverage floor only on a run given no pytest arguments.
"""

import os
import shutil
import stat
import subprocess
from dataclasses import dataclass
from pathlib import Path

import pytest

from roadmaps_api.settings import CLOUD_RUN_MARKERS
from tests.support import load_editor_settings

API_DIR = Path(__file__).parent.parent
BASH = shutil.which("bash") or "/bin/bash"
SLEEP = shutil.which("sleep") or "/bin/sleep"
WORKTREE_ENV = (
    "WORKTREE_SLOT=64\nDEV_PORT=21640\nAPI_PORT=21644\nDB_PORT=21645\nOIDC_PORT=21646\n"
    "EDITOR_FULL_STACK_PORT=21648\nAPI_DB_PROJECT=roadmaps-slot-64\n"
)


def _prepare_api_script_sandbox(tmp_path: Path, env_worktree: str | None) -> tuple[Path, Path]:
    """Stages a copy of `api.sh` with stub `docker`/`uv`/`curl`/`sleep` executables.

    The `uv` stub's `coverage report` fails, as a total under the floor would, unless
    given `--fail-under=0`. With `STUB_LOG` set, `docker` and `uv` append each call, and
    `uv` the database URLs and `ROADMAPS_ENV` it was given, to that file. A container the
    `docker` stub starts detached serves on the host, so `curl` reaches it, until removed by
    name, unless `STUB_NO_HOST_NETWORK` is set; a `serving-<name>` file in `tmp_path` is one
    serving, and `STUB_EXITED` makes `docker inspect` report it stopped. `curl` always
    reaches the mock's `/health`.
    """
    script_dir = tmp_path / "apps" / "api" / "scripts"
    script_dir.mkdir(parents=True)
    script = script_dir / "api.sh"
    shutil.copy2(API_DIR / "scripts" / "api.sh", script)
    if env_worktree is not None:
        (tmp_path / ".env.worktree").write_text(env_worktree, encoding="utf-8")

    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    uv_stub = (
        "#!/usr/bin/env bash\n"
        'if [ -n "${STUB_LOG:-}" ]; then\n'
        '  printf "uv %s ADMIN=%s MIGRATION=%s ENV=%s\\n" "$*" "${ROADMAPS_ADMIN_DATABASE_URL:-}"'
        ' "${ROADMAPS_MIGRATION_DATABASE_URL:-}" "${ROADMAPS_ENV:-}" >> "$STUB_LOG"\n'
        "fi\n"
        'if [[ "$*" == *"tools.mock_oidc"* ]]; then\n'
        f"  exec {SLEEP} 10\n"
        "fi\n"
        'if [[ "$*" == *"roadmaps_api.server"* ]]; then\n'
        '  printf "ORIGIN=%s\\n" "${ROADMAPS_EDITOR_ORIGIN:-}"\n'
        '  printf "HOSTS=%s\\n" "${ROADMAPS_ALLOWED_HOSTS:-}"\n'
        '  printf "ENV=%s\\n" "${ROADMAPS_ENV:-}"\n'
        '  printf "DB=%s\\n" "${ROADMAPS_DATABASE_URL:-}"\n'
        '  printf "MOCK_URL=%s\\n" "${ROADMAPS_LOCAL_MOCK_OIDC_URL:-}"\n'
        '  printf "SERVER_ARGS=%s\\n" "$*"\n'
        "fi\n"
        'if [[ "$*" == *"coverage report"* && "$*" != *"--fail-under=0"* ]]; then\n'
        "  exit 7\n"
        "fi\n"
        "exit 0\n"
    )
    for name, body in (
        (
            "docker",
            (
                "#!/usr/bin/env bash\n"
                '[ -n "${STUB_LOG:-}" ] && printf "docker %s\\n" "$*" >> "$STUB_LOG"\n'
                # Each container serving, by name, until removed.
                'name=""; prev=""\n'
                'for arg in "$@"; do [ "$prev" = --name ] && name="$arg"; prev="$arg"; done\n'
                'case "$*" in\n'
                '  "run --detach"*)\n'
                '    if [[ "$*" != *http.server* || -z "${STUB_NO_HOST_NETWORK:-}" ]]; then\n'
                f'      touch "{tmp_path}/serving-$name"\n'
                "    fi\n"
                "    echo container-id ;;\n"
                f'  "rm --force"*) rm -f "{tmp_path}/serving-$3" ;;\n'
                "  inspect*)\n"
                f'    if [ -e "{tmp_path}/serving-${{!#}}" ] && [ -z "${{STUB_EXITED:-}}" ]; then'
                " echo true; else echo false; fi ;;\n"
                "esac\n"
                "exit 0\n"
            ),
        ),
        (
            "curl",
            (
                "#!/usr/bin/env bash\n"
                'if [[ "$*" == */health* ]]; then exit 0; fi\n'
                f'compgen -G "{tmp_path}/serving-*" > /dev/null\n'
            ),
        ),
        ("sleep", "#!/usr/bin/env bash\nexit 0\n"),
        ("uv", uv_stub),
    ):
        exe = bin_dir / name
        exe.write_text(body, encoding="utf-8")
        exe.chmod(exe.stat().st_mode | stat.S_IXUSR)
    return script, bin_dir


def _run_script(
    script: Path,
    bin_dir: Path,
    *args: str,
    stub_log: Path | None = None,
    stub_env: dict[str, str] | None = None,
) -> subprocess.CompletedProcess[str]:
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("ROADMAPS_", "STUB_")) and k not in CLOUD_RUN_MARKERS
    }
    env["PATH"] = f"{bin_dir}:{env.get('PATH', '')}"
    if stub_log is not None:
        env["STUB_LOG"] = str(stub_log)
    env.update(stub_env or {})
    return subprocess.run(  # noqa: S603 - staged repo script with controlled PATH
        [BASH, str(script), *args],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )


@pytest.mark.parametrize(
    ("env_worktree", "expected_origin", "expected_mock_url"),
    [
        (WORKTREE_ENV, "http://localhost:21640", "http://127.0.0.1:21646"),
        (None, "http://localhost:5173", "http://127.0.0.1:8001"),
    ],
    ids=[
        "worktree DEV_PORT and OIDC_PORT reach settings",
        "non-worktree falls back to 5173 and 8001",
    ],
)
def test_api_script_dev_exports_editor_origin_from_worktree_dev_port(
    tmp_path: Path, env_worktree: str | None, expected_origin: str, expected_mock_url: str
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, env_worktree)

    result = _run_script(script, bin_dir, "dev")

    assert result.returncode == 0, result.stderr
    exported = dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)
    assert exported["ORIGIN"] == expected_origin
    assert exported["MOCK_URL"] == expected_mock_url
    loaded = load_editor_settings(
        {
            "ROADMAPS_ENV": exported["ENV"],
            "ROADMAPS_DATABASE_URL": exported["DB"],
            "ROADMAPS_ALLOWED_HOSTS": exported["HOSTS"],
            "ROADMAPS_EDITOR_ORIGIN": exported["ORIGIN"],
            "ROADMAPS_LOCAL_MOCK_OIDC_URL": exported["MOCK_URL"],
        }
    )
    assert loaded.editor_origin == expected_origin
    assert loaded.local_mock_oidc_url == expected_mock_url


@dataclass(frozen=True)
class _Ports:
    """The ports `e2e` should serve on, and the database's, for one `.env.worktree`."""

    editor_origin: str
    mock_url: str
    api: int
    db: int


@pytest.mark.parametrize(
    ("env_worktree", "expected"),
    [
        (WORKTREE_ENV, _Ports("http://localhost:21648", "http://127.0.0.1:21646", 21644, 21645)),
        (None, _Ports("http://localhost:4176", "http://127.0.0.1:8001", 8000, 15432)),
    ],
    ids=[
        "worktree EDITOR_FULL_STACK_PORT and OIDC_PORT reach settings",
        "non-worktree falls back to 4176 and 8001",
    ],
)
def test_api_script_e2e_serves_the_full_stack_editor_from_its_own_database(
    tmp_path: Path, env_worktree: str | None, expected: _Ports
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, env_worktree)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "e2e", stub_log=stub_log)

    assert result.returncode == 0, result.stderr
    exported = dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)
    e2e_database = f"@127.0.0.1:{expected.db}/roadmaps_e2e"
    assert exported["ORIGIN"] == expected.editor_origin
    assert exported["MOCK_URL"] == expected.mock_url
    assert exported["DB"].endswith(e2e_database)
    assert exported["DB"].startswith("postgresql+psycopg://roadmaps_app_login:")
    # No reload or traces: a run serves one fixed tree to one suite.
    assert exported["SERVER_ARGS"] == (
        f"run --locked python -m roadmaps_api.server --port {expected.api}"
    )
    calls = stub_log.read_text(encoding="utf-8").splitlines()
    recreate = next(call for call in calls if "DROP DATABASE" in call)
    assert "DROP DATABASE IF EXISTS roadmaps_e2e WITH (FORCE)" in recreate
    assert "CREATE DATABASE roadmaps_e2e" in recreate
    migrations = [call for call in calls if "roadmaps_api.migrate" in call]
    seeds = [call for call in calls if "tools.seed" in call]
    assert len(migrations) == 1
    assert e2e_database in migrations[0]
    assert len(seeds) == 1
    assert e2e_database in seeds[0]
    # Made afresh, then migrated, then seeded; the dev database is neither.
    assert calls.index(recreate) < calls.index(migrations[0]) < calls.index(seeds[0])


IMAGE = "roadmaps:test"


def _image_runs(calls: list[str]) -> list[str]:
    """The `docker run` calls of the image under test, the host-network probe's aside."""
    return [
        call
        for call in calls
        if call.startswith("docker run") and IMAGE in call and "http.server" not in call
    ]


@pytest.mark.parametrize(
    ("env_worktree", "expected"),
    [
        (WORKTREE_ENV, _Ports("http://localhost:21648", "http://127.0.0.1:21646", 21648, 21645)),
        (None, _Ports("http://localhost:4176", "http://127.0.0.1:8001", 4176, 15432)),
    ],
    ids=["worktree ports", "non-worktree falls back to 4176, 8001 and 15432"],
)
def test_api_script_e2e_image_serves_the_image_under_test_over_its_own_database(
    tmp_path: Path, env_worktree: str | None, expected: _Ports
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, env_worktree)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "e2e-image", IMAGE, stub_log=stub_log)

    assert result.returncode == 0, result.stderr
    calls = stub_log.read_text(encoding="utf-8").splitlines()
    e2e_database = f"@127.0.0.1:{expected.db}/roadmaps_e2e"
    probe = next(call for call in calls if "http.server" in call)
    assert f"--network host {IMAGE} python -m http.server --bind 127.0.0.1 {expected.api}" in (
        probe
    )
    recreate = next(call for call in calls if "DROP DATABASE" in call)
    migrate, serve = _image_runs(calls)
    assert "--network host --env ROADMAPS_MIGRATION_DATABASE_URL=" in migrate
    assert f"roadmaps_migrator_login:roadmaps{e2e_database} {IMAGE}" in migrate
    assert migrate.endswith("python -m roadmaps_api.migrate")
    seed = next(call for call in calls if "tools.seed" in call)
    assert e2e_database in seed
    mock = next(call for call in calls if "tools.mock_oidc" in call)
    assert mock.endswith("ENV=test")
    # `test`, off Cloud Run, for the suite's origin and the mock, on 127.0.0.1 alone; no
    # privileged login reaches it.
    for setting in (
        "--network host",
        "--env ROADMAPS_ENV=test",
        f"--env ROADMAPS_DATABASE_URL=postgresql+psycopg://roadmaps_app_login:roadmaps{e2e_database}",
        "--env ROADMAPS_ALLOWED_HOSTS=localhost",
        f"--env ROADMAPS_EDITOR_ORIGIN={expected.editor_origin}",
        f"--env ROADMAPS_LOCAL_MOCK_OIDC_URL={expected.mock_url}",
    ):
        assert setting in serve
    assert serve.endswith(
        f"{IMAGE} python -m roadmaps_api.server --host 127.0.0.1 --port {expected.api}"
    )
    assert not any(marker in serve for marker in (*CLOUD_RUN_MARKERS, "MIGRATION", "ADMIN"))
    order = [probe, recreate, migrate, seed, mock, serve]
    assert [calls.index(call) for call in order] == sorted(calls.index(call) for call in order)
    # The container is removed once it stops, whatever stopped it.
    project = "roadmaps-slot-64" if env_worktree else "roadmaps-api"
    assert f"docker rm --force {project}-image-e2e" in calls[calls.index(serve) + 1 :]


def test_api_script_image_smoke_serves_the_image_under_productions_settings(
    tmp_path: Path,
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "image-smoke", IMAGE, stub_log=stub_log)

    assert result.returncode == 0, result.stderr
    calls = stub_log.read_text(encoding="utf-8").splitlines()
    migrate, serve = _image_runs(calls)
    assert "/roadmaps_e2e" in migrate
    assert migrate.endswith("python -m roadmaps_api.migrate")
    for setting in (
        "--detach --name roadmaps-slot-64-image-smoke --network host",
        "--env ROADMAPS_ENV=production --env K_SERVICE=roadmaps-editor",
        "@127.0.0.1:21645/roadmaps_e2e",
        "--env ROADMAPS_EDITOR_ORIGIN=https://localhost",
    ):
        assert setting in serve
    assert serve.endswith(f"{IMAGE} python -m roadmaps_api.server --host 127.0.0.1 --port 21648")
    # Left running for the browser's check, after checking it is what answered.
    assert calls[-1] == "docker inspect --format {{.State.Running}} roadmaps-slot-64-image-smoke"

    stopped = _run_script(script, bin_dir, "image-smoke-stop", stub_log=stub_log)

    assert stopped.returncode == 0, stopped.stderr
    last = stub_log.read_text(encoding="utf-8").splitlines()[-1]
    assert last == "docker rm --force roadmaps-slot-64-image-smoke"


def test_api_script_image_smoke_fails_when_its_container_is_not_what_answers(
    tmp_path: Path,
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)

    result = _run_script(script, bin_dir, "image-smoke", IMAGE, stub_env={"STUB_EXITED": "1"})

    assert result.returncode == 1
    assert "roadmaps-slot-64-image-smoke is not running" in result.stderr


@pytest.mark.parametrize("command", ["e2e-image", "image-smoke"])
@pytest.mark.parametrize(
    ("no_host_network", "taken", "named"),
    [
        (True, False, "Docker host networking is unavailable"),
        # Another server, not a probe a run left behind, already serves on the port.
        (False, True, "127.0.0.1:21648 is already taken"),
    ],
    ids=["no host network", "port taken"],
)
def test_api_script_image_commands_fail_before_migrating_unless_the_host_reaches_the_image(
    tmp_path: Path, command: str, *, no_host_network: bool, taken: bool, named: str
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    if taken:
        (tmp_path / "serving-another-server").touch()
    # A probe an interrupted run left behind, which the command removes first.
    (tmp_path / "serving-roadmaps-slot-64-host-network-probe").touch()
    stub_log = tmp_path / "calls.log"
    stub_env = {"STUB_NO_HOST_NETWORK": "1"} if no_host_network else {}

    result = _run_script(script, bin_dir, command, IMAGE, stub_log=stub_log, stub_env=stub_env)

    assert result.returncode == 1
    assert named in result.stderr
    calls = stub_log.read_text(encoding="utf-8")
    assert "DROP DATABASE" not in calls
    assert "roadmaps_api.migrate" not in calls


@pytest.mark.parametrize("command", ["e2e-image", "image-smoke"])
def test_api_script_image_commands_need_an_image(tmp_path: Path, command: str) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, command, stub_log=stub_log)

    assert result.returncode == 2
    assert f"{command} <image>" in result.stderr
    assert not stub_log.exists()


@pytest.mark.parametrize(
    ("command", "missing_var"),
    [
        ("dev", "DEV_PORT"),
        ("dev", "OIDC_PORT"),
        ("e2e", "OIDC_PORT"),
        ("e2e", "EDITOR_FULL_STACK_PORT"),
        ("e2e-image", "OIDC_PORT"),
        ("e2e-image", "EDITOR_FULL_STACK_PORT"),
        ("image-smoke", "EDITOR_FULL_STACK_PORT"),
    ],
)
def test_api_script_serving_fails_when_worktree_env_lacks_required_port(
    tmp_path: Path, command: str, missing_var: str
) -> None:
    env_without_var = "".join(
        line
        for line in WORKTREE_ENV.splitlines(keepends=True)
        if not line.startswith(f"{missing_var}=")
    )
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, env_without_var)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, command, IMAGE, stub_log=stub_log)

    assert result.returncode == 1
    assert missing_var in result.stderr
    # It fails before starting the database.
    assert not stub_log.exists()


@pytest.mark.parametrize(
    ("pytest_args", "expected_returncode"),
    [((), 7), (("tests/test_wire.py",), 0)],
    ids=["a run given no arguments holds the floor", "a run given arguments does not"],
)
def test_api_script_test_holds_the_coverage_floor_only_without_arguments(
    tmp_path: Path, pytest_args: tuple[str, ...], expected_returncode: int
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    env = {"PATH": f"{bin_dir}:{os.environ.get('PATH', '')}"}

    result = subprocess.run(  # noqa: S603 - staged repo script with controlled PATH
        [BASH, str(script), "test", *pytest_args],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )

    assert result.returncode == expected_returncode, result.stderr
