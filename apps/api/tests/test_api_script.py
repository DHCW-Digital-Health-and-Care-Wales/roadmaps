"""Tests the safety guards of `apps/api/scripts/api.sh` that no CI run reaches.

Every command refuses a `.env.worktree` whose slot the registry does not hold for this
checkout, or whose slot, project or ports are invalid, and a linked worktree without one,
since each could aim Compose, the seed's truncation or `docker rm` at another slot's
database and containers. Within its own slot, `dev` and `e2e` take the slot's ports, `e2e`
seeds the suite's database, never the developer's, and the image commands' containers
carry the slot's name: CI runs one slot, on the default ports and an empty database, so
it would see none go wrong. The image commands need their images, publish each port on
127.0.0.1 alone, never on Docker's host network, and reach the database at the address
its container holds on Docker's default bridge (CHO-097); `test` holds the coverage
floor only on a run given no pytest arguments, as CI's is. CI's `container-verify` job
runs `image-smoke`, `image-smoke-stop` and `e2e-image` against real Docker; no CI job
runs `dev` or `e2e`. The stubs here only log, print a fixed line and return a fixed
status, or wait out another stub: the waits and the port check are `tools.readiness`'s,
held in `test_readiness.py` (CHO-071).
"""

import os
import shlex
import shutil
import stat
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from roadmaps_api.settings import CLOUD_RUN_MARKERS

API_DIR = Path(__file__).parent.parent
BASH = shutil.which("bash") or "/bin/bash"
# What the `docker` stub prints for every call, so a container's bridge address reads as
# this one.
BRIDGE_ADDRESS = "172.17.0.2"
WORKTREE_ENV = (
    "WORKTREE_SLOT=64\nDEV_PORT=21640\nAPI_PORT=21644\nDB_PORT=21645\nOIDC_PORT=21646\n"
    "EDITOR_FULL_STACK_PORT=21648\nAPI_DB_PROJECT=roadmaps-slot-64\n"
)


def _registry(root: Path) -> Path:
    """The sandbox's worktree slot registry, beside the checkout `root` it stages."""
    return root.parent / f"{root.name}-worktree-slots"


def _prepare_api_script_sandbox(tmp_path: Path, env_worktree: str | None) -> tuple[Path, Path]:
    """Stages a copy of `api.sh` with logging-only `docker` and `uv` stubs.

    With `STUB_LOG` set, each stub appends its call to that file, then a tab and the
    database URL its environment holds, if any. `docker` prints `BRIDGE_ADDRESS`, but
    for `ps`, which prints `STUB_DOCKER_PS`, no container unless set. The `uv` stub's
    `coverage report` fails, as a total under the floor would, unless given
    `--fail-under=0`, and its `tools.readiness process` returns once the process it names
    has ended, so a stub started in the background has logged its call before `api.sh`
    can stop it (DEF-078). Its `python -c` really runs, for the lock on Compose. Each stub
    fails a call holding `STUB_<NAME>_FAILS`, when set.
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
    log_call = (
        '[ -n "${STUB_LOG:-}" ] && printf "%s %s\\t%s\\n" "$(basename "$0")" "$*" '
        '"${ROADMAPS_ADMIN_DATABASE_URL:-}${ROADMAPS_MIGRATION_DATABASE_URL:-}'
        '${ROADMAPS_DATABASE_URL:-}" >> "$STUB_LOG"\n'
    )

    def fails(name: str) -> str:
        variable = f"STUB_{name.upper()}_FAILS"
        return (
            f'if [ -n "${{{variable}:-}}" ] && [[ "$*" == *"${variable}"* ]]; then\n  exit 1\nfi\n'
        )

    for name, body in (
        (
            "docker",
            log_call
            + fails("docker")
            + 'if [ "$1" = ps ]; then echo "${STUB_DOCKER_PS:-}"; '
            + f"else echo {BRIDGE_ADDRESS}; fi\n",
        ),
        (
            "uv",
            log_call
            # The lock on Compose is taken for real, on the descriptor the script opened.
            + f'if [ "$4" = -c ]; then exec {shlex.quote(sys.executable)} -c "$5"; fi\n'
            + 'if [[ "$*" == *"coverage report"* && "$*" != *"--fail-under=0"* ]]; then\n'
            "  exit 7\n"
            "fi\n"
            'if [[ "$*" =~ tools\\.readiness\\ process\\ ([0-9]+) ]]; then\n'
            '  while kill -0 "${BASH_REMATCH[1]}" 2>/dev/null; do sleep 0.01; done\n'
            "fi\n" + fails("uv"),
        ),
    ):
        exe = bin_dir / name
        exe.write_text(f"#!/usr/bin/env bash\n{body}exit 0\n", encoding="utf-8")
        exe.chmod(exe.stat().st_mode | stat.S_IXUSR)
    return script, bin_dir


def _run_script(
    script: Path,
    bin_dir: Path,
    *args: str,
    stub_log: Path | None = None,
    stubs: dict[str, str] | None = None,
) -> subprocess.CompletedProcess[str]:
    """Runs the staged script with the stubs first on `PATH`, and `stubs` their settings."""
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("ROADMAPS_") and k not in CLOUD_RUN_MARKERS
    }
    env["PATH"] = f"{bin_dir}:{env.get('PATH', '')}"
    env["RE_WORKTREE_REGISTRY"] = str(_registry(script.parents[3]))
    if stub_log is not None:
        env["STUB_LOG"] = str(stub_log)
    env.update(stubs or {})
    return subprocess.run(  # noqa: S603 - staged repo script with controlled PATH
        [BASH, str(script), *args],
        capture_output=True,
        text=True,
        env=env,
        check=False,
        timeout=60,  # a stub left waiting for a process that never ends would hang the suite
    )


@pytest.mark.parametrize(
    ("command", "missing_var"),
    [
        # Every command needs the slot's own database port: none falls back to the main
        # checkout's.
        ("db-down", "DB_PORT"),
        # A serving command needs its own ports too (`require_port`).
        ("e2e", "EDITOR_FULL_STACK_PORT"),
    ],
)
def test_api_script_fails_when_worktree_env_lacks_a_required_port(
    tmp_path: Path, command: str, missing_var: str
) -> None:
    env_without_var = "".join(
        line
        for line in WORKTREE_ENV.splitlines(keepends=True)
        if not line.startswith(f"{missing_var}=")
    )
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, env_without_var)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, command, stub_log=stub_log)

    assert result.returncode == 1
    assert missing_var in result.stderr
    # It fails before starting the database.
    assert not stub_log.exists()


@pytest.mark.parametrize(
    ("variable", "value"),
    [
        ("WORKTREE_SLOT", "0"),
        # Matched by `[1-9]` in some UTF-8 locales, such as en_GB's.
        ("WORKTREE_SLOT", "\uff16\uff14"),
        ("API_DB_PROJECT", "roadmaps-slot-65"),
        ("DEV_PORT", "0"),
        ("API_PORT", "65536"),
        ("DB_PORT", "021645"),
        ("OIDC_PORT", "x"),
        ("EDITOR_FULL_STACK_PORT", "-1"),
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
    """Each run on coverage data of its own, removed at its end whatever it returns."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    scratch, data_files = tmp_path / "scratch", tmp_path / "data-files"
    scratch.mkdir()
    uv_stub = bin_dir / "uv"
    uv_stub.write_text(
        '#!/usr/bin/env bash\n[ "$3" != coverage ] || echo "$COVERAGE_FILE" >> "$DATA_FILES"\n'
        + uv_stub.read_text(encoding="utf-8").removeprefix("#!/usr/bin/env bash\n"),
        encoding="utf-8",
    )

    for _ in range(2):
        result = _run_script(
            script,
            bin_dir,
            "test",
            *pytest_args,
            stubs={"TMPDIR": str(scratch), "DATA_FILES": str(data_files)},
        )
        assert result.returncode == expected_returncode, result.stderr

    # `run`, `combine` and `report` for each of the two runs.
    logged = data_files.read_text().splitlines()
    first, second = logged[0], logged[-1]
    assert logged == [first] * 3 + [second] * 3
    assert first != second
    assert list(scratch.iterdir()) == []


@pytest.mark.parametrize(
    ("command", "usage"),
    [
        (["e2e-image"], "e2e-image <image> <dev tools image>"),
        (["e2e-image", "example/image:1"], "e2e-image <image> <dev tools image>"),
        (["image-smoke"], "image-smoke <image>"),
    ],
)
def test_api_script_image_commands_need_their_images(
    tmp_path: Path, command: list[str], usage: str
) -> None:
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, *command, stub_log=stub_log)

    assert result.returncode == 2
    assert usage in result.stderr
    assert not stub_log.exists()


def _logged_calls(stub_log: Path) -> list[tuple[str, str]]:
    """Each logged call, with the database URL its environment held, if any."""
    return [
        (call, url)
        for call, _, url in (line.partition("\t") for line in stub_log.read_text().splitlines())
    ]


@pytest.mark.parametrize(("command", "editor_port"), [("dev", 21640), ("e2e", 21648)])
def test_api_script_serves_on_the_slot_s_ports(
    tmp_path: Path, command: str, editor_port: int
) -> None:
    """The main checkout's ports would reach its database, mock and editor instead."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    # The stubbed wait for the mock passes once its stub has ended, and the API's stub
    # returns at once.
    result = _run_script(script, bin_dir, command, stub_log=stub_log)

    assert result.returncode == 0, result.stderr
    calls = _logged_calls(stub_log)
    urls = [url for _, url in calls if url]
    assert urls
    assert all("@127.0.0.1:21645/" in url for url in urls)
    assert any(call.endswith("-m tools.mock_oidc --port 21646") for call, _ in calls)
    assert any(
        "-m tools.readiness process" in call and "http://127.0.0.1:21646/health mock OIDC" in call
        for call, _ in calls
    )
    assert any("-m roadmaps_api.server --port 21644" in call for call, _ in calls)
    assert f"for the editor at http://localhost:{editor_port}" in result.stderr


def test_api_script_e2e_drops_migrates_seeds_and_serves_only_the_suite_s_database(
    tmp_path: Path,
) -> None:
    """The seed truncates: aimed at `roadmaps`, it would wipe the developer's own data."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    _run_script(script, bin_dir, "e2e", stub_log=stub_log)

    calls = _logged_calls(stub_log)
    [drop] = [call for call, _ in calls if "DROP DATABASE" in call]
    assert "DROP DATABASE IF EXISTS roadmaps_e2e WITH (FORCE)" in drop
    steps = ("roadmaps_api.migrate", "tools.seed", "roadmaps_api.server")
    databases = {
        (step, url.rsplit("/", 1)[-1])
        for call, url in calls
        for step in steps
        if f"-m {step}" in call
    }
    assert databases == {(step, "roadmaps_e2e") for step in steps}


# Every container the image commands start, named for the slot's Compose project.
IMAGE_CONTAINERS = [
    "roadmaps-slot-64-image-smoke",
    "roadmaps-slot-64-image-e2e",
    "roadmaps-slot-64-image-e2e-oidc",
]


def _removed(calls: list[str]) -> list[list[str]]:
    """The containers each logged `docker rm --force` named."""
    return [call.split()[3:] for call in calls if call.startswith("docker rm --force")]


def test_api_script_names_the_image_containers_for_its_slot_and_fails_on_a_taken_port(
    tmp_path: Path,
) -> None:
    """A fixed name would let one worktree's `docker rm --force` stop another's run."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    # With the port taken, `image-smoke` stops once it has removed what an interrupted
    # run left behind, before anything migrates.
    result = _run_script(
        script,
        bin_dir,
        "image-smoke",
        "example/image:1",
        stub_log=stub_log,
        stubs={"STUB_UV_FAILS": "tools.readiness ports-free 21648"},
    )

    assert result.returncode == 1
    calls = [call for call, _ in _logged_calls(stub_log)]
    assert _removed(calls) == [IMAGE_CONTAINERS]
    assert not any("DROP DATABASE" in call or "roadmaps_api.migrate" in call for call in calls)


@pytest.mark.parametrize(
    ("stubs", "returncode"),
    [
        ({}, 0),
        ({"STUB_DOCKER_FAILS": "ps --all"}, 1),
        ({"STUB_DOCKER_PS": "0123456789ab"}, 1),
    ],
    ids=["removed", "Docker unreachable", "one left"],
)
def test_api_script_image_stop_removes_every_image_container_or_fails(
    tmp_path: Path, stubs: dict[str, str], returncode: int
) -> None:
    """A container left publishing a port would hold it.

    On rootless Docker that port's listener is Docker's own, which `pnpm verify:gate`'s
    `fuser -k` before a suite would otherwise stop, so `image-stop` succeeds only once
    Docker says none of them is left.
    """
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "image-stop", stub_log=stub_log, stubs=stubs)

    assert result.returncode == returncode, result.stderr
    calls = [call for call, _ in _logged_calls(stub_log)]
    assert _removed(calls) == [IMAGE_CONTAINERS]


def _docker_runs(stub_log: Path) -> dict[str, list[str]]:
    """Each logged `docker run`'s arguments, by its image's command's module."""
    runs = [
        call.split()[2:] for call, _ in _logged_calls(stub_log) if call.startswith("docker run")
    ]
    return {args[args.index("-m") + 1]: args for args in runs}


def _published(args: list[str]) -> list[str]:
    return [args[i + 1] for i, arg in enumerate(args) if arg == "--publish"]


def _bridge_url(login: str) -> str:
    return f"postgresql+psycopg://{login}:roadmaps@{BRIDGE_ADDRESS}:5432/roadmaps_e2e"


def test_api_script_image_smoke_publishes_on_loopback_and_reaches_the_database_on_the_bridge(
    tmp_path: Path,
) -> None:
    """A port published without 127.0.0.1 would open the image to the machine's network."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    result = _run_script(script, bin_dir, "image-smoke", "example/image:1", stub_log=stub_log)

    assert result.returncode == 0, result.stderr
    runs = _docker_runs(stub_log)
    assert set(runs) == {"roadmaps_api.migrate", "roadmaps_api.server"}
    # Docker's default bridge: no `--network` at all.
    assert all("--network" not in args for args in runs.values())
    assert _published(runs["roadmaps_api.migrate"]) == []
    assert _published(runs["roadmaps_api.server"]) == ["127.0.0.1:21648:21648"]
    assert (
        f"ROADMAPS_MIGRATION_DATABASE_URL={_bridge_url('roadmaps_migrator_login')}"
        in (runs["roadmaps_api.migrate"])
    )
    assert (
        f"ROADMAPS_DATABASE_URL={_bridge_url('roadmaps_app_login')}"
        in (runs["roadmaps_api.server"])
    )
    # Its container's interfaces, which the published port reaches.
    assert runs["roadmaps_api.server"][-4:] == ["--host", "0.0.0.0", "--port", "21648"]  # noqa: S104
    calls = [call for call, _ in _logged_calls(stub_log)]
    assert (
        "uv run --locked python -m tools.readiness container roadmaps-slot-64-image-smoke "
        "http://127.0.0.1:21648/ready --host-header localhost:21648"
    ) in calls


def test_api_script_e2e_image_shares_the_mock_s_namespace_published_on_loopback(
    tmp_path: Path,
) -> None:
    """The browser and the image reach the mock at one 127.0.0.1 origin, its issuer's."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"

    result = _run_script(
        script, bin_dir, "e2e-image", "example/image:1", "example/tools:1", stub_log=stub_log
    )

    assert result.returncode == 0, result.stderr
    runs = _docker_runs(stub_log)
    assert set(runs) == {"roadmaps_api.migrate", "tools.mock_oidc", "roadmaps_api.server"}
    mock, app = runs["tools.mock_oidc"], runs["roadmaps_api.server"]
    assert "example/tools:1" in mock
    assert "example/image:1" in app
    # The mock owns the namespace and publishes both ports; the app joins it.
    assert _published(mock) == ["127.0.0.1:21646:21646", "127.0.0.1:21648:21648"]
    assert mock[-3:] == ["--port", "21646", "--all-interfaces"]
    assert _published(app) == []
    assert app[app.index("--network") + 1] == "container:roadmaps-slot-64-image-e2e-oidc"
    assert "ROADMAPS_LOCAL_MOCK_OIDC_URL=http://127.0.0.1:21646" in app
    assert f"ROADMAPS_DATABASE_URL={_bridge_url('roadmaps_app_login')}" in app
    assert app[-4:] == ["--host", "0.0.0.0", "--port", "21648"]  # noqa: S104
    assert "--network" not in mock


def test_api_script_db_up_stamps_database_activity_before_compose_up(
    tmp_path: Path,
) -> None:
    """db_up stamps `.db-used/<slot>` ahead of `compose up` so a concurrent reap sees it."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stamp = _registry(tmp_path) / ".db-used" / "64"
    docker_stub = bin_dir / "docker"
    saw_stamp = tmp_path / "saw-stamp"
    docker_stub.write_text(
        f'#!/usr/bin/env bash\nif [ "$1" = compose ] && [ -f "{stamp}" ]; then\n'
        f'  touch "{saw_stamp}"\nfi\n'
        + docker_stub.read_text(encoding="utf-8").removeprefix("#!/usr/bin/env bash\n"),
        encoding="utf-8",
    )

    result = _run_script(script, bin_dir, "db-up")

    assert result.returncode == 0, result.stderr
    assert stamp.is_file()
    assert saw_stamp.is_file()


def test_api_script_db_up_waits_for_registry_lock_and_refuses_if_slot_was_reclaimed(
    tmp_path: Path,
) -> None:
    """If reap holds the registry lock and reclaims the slot, db-up refuses instead of racing."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    stub_log = tmp_path / "calls.log"
    reg = _registry(tmp_path)
    lock_path = reg / ".lock"
    slot_file = reg / "64"

    # Hold the lock from a live helper process that removes the slot and unlocks after 150 ms.
    holder = subprocess.Popen(  # noqa: S603 - test-owned bash subshell
        [
            BASH,
            "-c",
            f'ln -s "$$" "{lock_path}" && sleep 0.15 && rm -f "{slot_file}" "{lock_path}"',
        ],
    )
    try:
        # Wait briefly until the lock symlink is in place.
        deadline = 50
        while not lock_path.is_symlink() and deadline > 0:
            subprocess.run([BASH, "-c", "sleep 0.01"], check=False)  # noqa: S603
            deadline -= 1
        assert lock_path.is_symlink()
        result = _run_script(
            script,
            bin_dir,
            "db-up",
            stub_log=stub_log,
            stubs={"RE_WORKTREE_LOCK_POLL": "0.01", "RE_WORKTREE_LOCK_TRIES": "500"},
        )
    finally:
        holder.wait(timeout=5)

    assert result.returncode == 1
    assert "does not hold for this checkout" in result.stderr
    assert not stub_log.exists()


def test_api_script_db_up_runs_one_compose_up_at_a_time_even_after_one_fails(
    tmp_path: Path,
) -> None:
    """Two at once would both create the slot's container, and one fail on its name."""
    script, bin_dir = _prepare_api_script_sandbox(tmp_path, WORKTREE_ENV)
    running, overlapped, failed = (tmp_path / name for name in ("running", "overlapped", "failed"))
    docker_stub = bin_dir / "docker"
    # The first `compose up` fails. Each lasts long enough for another to overlap it.
    docker_stub.write_text(
        f"""#!/usr/bin/env bash
if [[ "$*" == *" up "* ]]; then
  mkdir "{running}" || touch "{overlapped}"
  sleep 0.3
  rmdir "{running}"
  mkdir "{failed}" 2>/dev/null && exit 1
fi
exit 0
""",
        encoding="utf-8",
    )

    with ThreadPoolExecutor(3) as pool:
        runs = list(pool.map(lambda _: _run_script(script, bin_dir, "db-up"), range(3)))

    assert not overlapped.exists()
    assert sorted(run.returncode for run in runs) == [0, 0, 1], [run.stderr for run in runs]
