"""Tests `apps/api/scripts/api.sh`'s `dev`, `e2e`, image and `test` commands.

`dev` wires `.env.worktree` into settings; `e2e` serves the editor's full-stack suite from
its own database (CHO-061); `e2e-image` serves a built image under `test`, and
`image-smoke` under production's settings, each from that database on 127.0.0.1 and the
slot's port (CHO-070); `test` holds the coverage floor only on a run given no pytest
arguments; and every command refuses a `.env.worktree` whose slot the registry does not
hold for this checkout, or whose project or ports are invalid, and a linked worktree
without one. CI's `container-verify` runs the image commands against real Docker, so
these tests hold only the wiring it cannot tell apart, such as which database, port,
container name and settings each command passes.
"""

import os
import shlex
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
WORKTREE_ENV = (
    "WORKTREE_SLOT=64\nDEV_PORT=21640\nAPI_PORT=21644\nDB_PORT=21645\nOIDC_PORT=21646\n"
    "EDITOR_FULL_STACK_PORT=21648\nAPI_DB_PROJECT=roadmaps-slot-64\n"
)


def _registry(root: Path) -> Path:
    """The sandbox's worktree slot registry, beside the checkout `root` it stages."""
    return root.parent / f"{root.name}-worktree-slots"


def _prepare_api_script_sandbox(tmp_path: Path, env_worktree: str | None) -> tuple[Path, Path]:
    """Stages a copy of `api.sh` with stub `docker`/`uv`/`curl` executables.

    The `uv` stub's `coverage report` fails, as a total under the floor would, unless
    given `--fail-under=0`. With `STUB_LOG` set, `docker` and `uv` append each call, its
    arguments joined by spaces, and `uv` the database URLs and `ROADMAPS_ENV` it was given,
    to that file. Once `docker` has started any container detached, `curl` reaches the
    port, so the host-network probe finds it free and then reachable; `curl` always
    reaches `/health` and `/ready`, and `docker inspect` reports a container running.
    The slot registry holds `WORKTREE_ENV`'s slot 64 for the staged checkout.
    """
    script_dir = tmp_path / "apps" / "api" / "scripts"
    script_dir.mkdir(parents=True)
    script = script_dir / "api.sh"
    shutil.copy2(API_DIR / "scripts" / "api.sh", script)
    if env_worktree is not None:
        (tmp_path / ".env.worktree").write_text(env_worktree, encoding="utf-8")
    _registry(tmp_path).mkdir()
    (_registry(tmp_path) / "64").write_text(f"{tmp_path}\n", encoding="utf-8")

    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    serving = tmp_path / "serving"
    uv_stub = (
        "#!/usr/bin/env bash\n"
        'if [ -n "${STUB_LOG:-}" ]; then\n'
        '  printf "uv %s ADMIN=%s MIGRATION=%s ENV=%s\\n" "$*" "${ROADMAPS_ADMIN_DATABASE_URL:-}"'
        ' "${ROADMAPS_MIGRATION_DATABASE_URL:-}" "${ROADMAPS_ENV:-}" >> "$STUB_LOG"\n'
        "fi\n"
        'if [[ "$*" == *"tools.mock_oidc"* ]]; then\n'
        "  exec sleep 10\n"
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
                'case "$*" in\n'
                f'  "run --detach"*) touch "{serving}"; echo container-id ;;\n'
                "  inspect*) echo true ;;\n"
                "esac\n"
                "exit 0\n"
            ),
        ),
        (
            "curl",
            (
                "#!/usr/bin/env bash\n"
                'if [[ "$*" == */health* || "$*" == */ready* ]]; then exit 0; fi\n'
                f'[ -e "{serving}" ]\n'
            ),
        ),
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
    unset: tuple[str, ...] = (),
) -> subprocess.CompletedProcess[str]:
    """Runs the staged script, with the variables named in `unset` removed."""
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("ROADMAPS_") and k not in CLOUD_RUN_MARKERS
    }
    env["PATH"] = f"{bin_dir}:{env.get('PATH', '')}"
    env["RE_WORKTREE_REGISTRY"] = str(_registry(script.parents[3]))
    if stub_log is not None:
        env["STUB_LOG"] = str(stub_log)
    for name in unset:
        env.pop(name, None)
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


def _logged_calls(stub_log: Path) -> list[str]:
    return stub_log.read_text(encoding="utf-8").splitlines()


@dataclass(frozen=True)
class _DockerRun:
    """One logged `docker run`: its valued flags, then the image and the command it runs."""

    call: str
    options: dict[str, list[str]]
    image: str
    command: tuple[str, ...]

    def option(self, flag: str) -> str:
        """The value of a flag given once, such as `--name`."""
        [value] = self.options[flag]
        return value

    @property
    def env(self) -> dict[str, str]:
        """The `--env` settings, by name."""
        return dict(pair.split("=", 1) for pair in self.options.get("--env", []))


# The `docker run` flags `api.sh` gives a value; any other flag is a switch.
_DOCKER_RUN_VALUED_FLAGS = frozenset({"--env", "--name", "--network"})


def _parse_docker_run(call: str) -> _DockerRun:
    """Parses a logged `docker run`, its arguments split as the shell would."""
    tokens = iter(shlex.split(call)[2:])
    options: dict[str, list[str]] = {}
    for token in tokens:
        if token in _DOCKER_RUN_VALUED_FLAGS:
            options.setdefault(token, []).append(next(tokens))
        elif not token.startswith("--"):
            return _DockerRun(call, options, token, tuple(tokens))
    pytest.fail(f"no image in {call!r}")


def _image_run(calls: list[str], module: str) -> _DockerRun:
    """The one `docker run` of the image under test that runs `python -m <module>`."""
    [run] = [
        run
        for run in (_parse_docker_run(call) for call in calls if call.startswith("docker run "))
        if run.image == IMAGE and run.command[:3] == ("python", "-m", module)
    ]
    return run


def _removes(call: str, container: str) -> bool:
    """Whether a logged call is `docker rm --force <container>`, and nothing more."""
    return shlex.split(call) == ["docker", "rm", "--force", container]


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
    calls = _logged_calls(stub_log)
    e2e_database = f"@127.0.0.1:{expected.db}/roadmaps_e2e"
    recreate = next(call for call in calls if "DROP DATABASE" in call)
    migrate = _image_run(calls, "roadmaps_api.migrate")
    assert migrate.env == {
        "ROADMAPS_MIGRATION_DATABASE_URL": f"postgresql+psycopg://roadmaps_migrator_login:roadmaps{e2e_database}"
    }
    seed = next(call for call in calls if "tools.seed" in call)
    assert e2e_database in seed
    mock = next(call for call in calls if "tools.mock_oidc" in call)
    assert mock.endswith("ENV=test")
    # `test`, for the suite's origin and the mock, on 127.0.0.1 alone.
    serve = _image_run(calls, "roadmaps_api.server")
    assert serve.command[3:] == ("--host", "127.0.0.1", "--port", str(expected.api))
    assert {
        key: serve.env.get(key)
        for key in (
            "ROADMAPS_ENV",
            "ROADMAPS_DATABASE_URL",
            "ROADMAPS_ALLOWED_HOSTS",
            "ROADMAPS_EDITOR_ORIGIN",
            "ROADMAPS_LOCAL_MOCK_OIDC_URL",
        )
    } == {
        "ROADMAPS_ENV": "test",
        "ROADMAPS_DATABASE_URL": f"postgresql+psycopg://roadmaps_app_login:roadmaps{e2e_database}",
        "ROADMAPS_ALLOWED_HOSTS": "localhost",
        "ROADMAPS_EDITOR_ORIGIN": expected.editor_origin,
        "ROADMAPS_LOCAL_MOCK_OIDC_URL": expected.mock_url,
    }
    # Made afresh, then migrated from the image, then seeded, then served.
    order = [calls.index(call) for call in (recreate, migrate.call, seed, serve.call)]
    assert order == sorted(order)
    # The container is removed once it stops, whatever stopped it.
    project = "roadmaps-slot-64" if env_worktree else "roadmaps-api"
    container = f"{project}-image-e2e"
    assert serve.option("--name") == container
    assert any(_removes(call, container) for call in calls[calls.index(serve.call) + 1 :])


def test_api_script_image_smoke_serves_the_image_under_productions_settings(
    tmp_path: Path,
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "image-smoke", IMAGE, stub_log=stub_log)

    assert result.returncode == 0, result.stderr
    calls = _logged_calls(stub_log)
    e2e_database = "@127.0.0.1:21645/roadmaps_e2e"
    migrate = _image_run(calls, "roadmaps_api.migrate")
    assert migrate.env["ROADMAPS_MIGRATION_DATABASE_URL"].endswith(e2e_database)
    # Production's settings, as Cloud Run sets them, on 127.0.0.1 alone.
    serve = _image_run(calls, "roadmaps_api.server")
    assert serve.option("--name") == "roadmaps-slot-64-image-smoke"
    assert serve.command[3:] == ("--host", "127.0.0.1", "--port", "21648")
    assert serve.env["ROADMAPS_ENV"] == "production"
    assert serve.env["K_SERVICE"] == "roadmaps-editor"
    assert serve.env["ROADMAPS_EDITOR_ORIGIN"] == "https://localhost"
    assert serve.env["ROADMAPS_DATABASE_URL"].endswith(e2e_database)

    stopped = _run_script(script, bin_dir, "image-smoke-stop", stub_log=stub_log)

    assert stopped.returncode == 0, stopped.stderr
    assert _removes(_logged_calls(stub_log)[-1], "roadmaps-slot-64-image-smoke")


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
    ("variable", "value"),
    [
        ("WORKTREE_SLOT", "0"),
        ("WORKTREE_SLOT", "07"),
        ("WORKTREE_SLOT", "100"),
        ("WORKTREE_SLOT", "x"),
        # Matched by `[1-9]` in some UTF-8 locales, such as en_GB's.
        ("WORKTREE_SLOT", "\uff16\uff14"),
        ("API_DB_PROJECT", "roadmaps-slot-65"),
        ("API_DB_PROJECT", "roadmaps-api"),
        ("API_DB_PROJECT", "roadmaps-slot-640"),
        ("DEV_PORT", "0"),
        ("API_PORT", "65536"),
        ("DB_PORT", "021645"),
        ("DB_PORT", "21645\r"),
        ("OIDC_PORT", "x"),
        ("OIDC_PORT", "1.5"),
        ("EDITOR_FULL_STACK_PORT", "-1"),
        ("EDITOR_FULL_STACK_PORT", "bad_port"),
    ],
)
def test_api_script_refuses_an_invalid_worktree_env(
    tmp_path: Path, variable: str, value: str
) -> None:
    """An edited `.env.worktree` could aim Compose at another slot's database."""
    tampered = "".join(
        f"{variable}={value}\n" if line.startswith(f"{variable}=") else line
        for line in WORKTREE_ENV.splitlines(keepends=True)
    )
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, tampered)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "db-down", stub_log=stub_log)

    assert result.returncode == 1
    assert f"no valid {variable}" in result.stderr
    # It fails before Docker or uv runs.
    assert not stub_log.exists()


@pytest.mark.parametrize(
    "registered",
    ["another checkout", "this checkout, by a relative path", None],
    ids=[
        "slot held for another checkout",
        "slot held for a relative path",
        "slot held for none",
    ],
)
def test_api_script_refuses_a_slot_the_registry_does_not_hold_for_this_checkout(
    tmp_path: Path, registered: str | None
) -> None:
    """A self-consistent `.env.worktree` can still name another checkout's database.

    So can one copied whole from another worktree, or left after this checkout's slot
    was released. worktree.sh registers only absolute paths, so a relative one, which
    would resolve against wherever api.sh runs, holds no slot.
    """
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    slot_file = _registry(tmp_path) / "64"
    if registered is None:
        slot_file.unlink()
    elif registered == "another checkout":
        (tmp_path / "other").mkdir()
        slot_file.write_text(f"{tmp_path / 'other'}\n", encoding="utf-8")
    else:
        slot_file.write_text(f"{os.path.relpath(tmp_path)}\n", encoding="utf-8")
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "db-down", stub_log=stub_log)

    assert result.returncode == 1
    assert "does not hold for this checkout" in result.stderr
    assert not stub_log.exists()


def test_api_script_takes_a_slot_registered_through_a_symlink_to_this_checkout(
    tmp_path: Path,
) -> None:
    """The registry holds the path setup ran from, which may reach the checkout by a link."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    link = tmp_path.parent / f"{tmp_path.name}-link"
    link.symlink_to(tmp_path)
    (_registry(tmp_path) / "64").write_text(f"{link}\n", encoding="utf-8")

    result = _run_script(script, bin_dir, "db-down")

    assert result.returncode == 0, result.stderr


def test_api_script_needs_no_home_outside_a_worktree(tmp_path: Path) -> None:
    """Only a worktree's `.env.worktree` sends api.sh to the slot registry under HOME."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, None)

    result = _run_script(
        script,
        bin_dir,
        "db-down",
        unset=("HOME", "XDG_STATE_HOME", "RE_WORKTREE_REGISTRY"),
    )

    assert result.returncode == 0, result.stderr


def test_api_script_refuses_a_linked_worktree_without_a_worktree_env(tmp_path: Path) -> None:
    """Its defaults are the main checkout's database and ports, as in dev-ports.ts."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, None)
    (tmp_path / ".git").write_text("gitdir: /elsewhere/.git/worktrees/x\n", encoding="utf-8")
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "db-down", stub_log=stub_log)

    assert result.returncode == 1
    assert "linked git worktree has no .env.worktree" in result.stderr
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

    result = _run_script(script, bin_dir, "test", *pytest_args)

    assert result.returncode == expected_returncode, result.stderr
