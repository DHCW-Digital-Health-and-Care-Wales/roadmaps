"""STY-104 S4, D8, D12, D16: where a platform command agrees to run, before it does.

Production's rules hold on any sign of a hosted run, and every refusal names what is
wrong and never its value.
"""

import json
import os
import subprocess
import sys
from collections.abc import Mapping
from pathlib import Path

import pytest

from roadmaps_api.platform.create_tenant import OPTIONS, main
from roadmaps_api.platform.launch import Launch, launch
from roadmaps_api.settings import CLOUD_RUN_MARKERS, ENV
from tests.platform.conftest import Mount
from tests.platform.support import EXECUTION, JOB_ENVIRON, LOCAL_ENVIRON
from tests.support import PLANTED, Lines

ARGUMENTS = {
    "--tenant-slug": "dhcw",
    "--name-en": "Digital Health and Care Wales",
    "--email": "first.admin@dhcw.example",
    "--provider": "google",
}
ARGV = [part for pair in ARGUMENTS.items() for part in pair]


def _launch(environ: dict[str, str], argv: list[str] | None = None) -> Launch:
    return launch("create-tenant", "Creates.", OPTIONS, ARGV if argv is None else argv, environ)


def _refused(environ: Mapping[str, str], lines: Lines, argv: list[str] | None = None) -> list[str]:
    with pytest.raises(SystemExit) as raised:
        _launch(dict(environ), argv)
    [line] = lines.read()
    expected = ("settings.invalid", 1) if argv is None else ("platform.invalid_arguments", 2)
    assert (line["message"], raised.value.code) == expected
    names: list[str] = line["invalid_settings"]
    return names


@pytest.mark.usefixtures("mount", "isolated")
def test_a_job_runs_as_its_execution_with_no_home() -> None:
    environ = dict(JOB_ENVIRON)

    started = _launch(environ)

    assert (started.hosted, started.execution_id) == (True, EXECUTION)
    assert started.arguments == {**ARGUMENTS, "--name-cy": None, "--reason": None}
    assert environ["HOME"] == "/nonexistent"


REFUSED = {
    "another setting": ({"ROADMAPS_ENV": PLANTED}, ["ROADMAPS_ENV"]),
    "libpq's": ({"PGSSLMODE": PLANTED}, ["PGSSLMODE"]),
    "a proxy": ({"https_proxy": PLANTED}, ["https_proxy"]),
    "another certificate authority": ({"SSL_CERT_FILE": PLANTED}, ["SSL_CERT_FILE"]),
    "Python's": ({"PYTHONPATH": PLANTED}, ["PYTHONPATH"]),
    "the loader's": ({"LD_PRELOAD": PLANTED}, ["LD_PRELOAD"]),
    "one Cloud Run does not document": ({"HOSTNAME": PLANTED}, ["HOSTNAME"]),
    "another PATH": ({"PATH": PLANTED}, ["PATH"]),
    "another LANG": ({"LANG": PLANTED}, ["LANG"]),
    "more tasks": ({"CLOUD_RUN_TASK_COUNT": "2"}, ["CLOUD_RUN_TASK_COUNT"]),
    "no task count": ({"CLOUD_RUN_TASK_COUNT": None}, ["CLOUD_RUN_TASK_COUNT"]),
    "no execution": ({"CLOUD_RUN_EXECUTION": None}, ["CLOUD_RUN_EXECUTION"]),
    "no execution's name": ({"CLOUD_RUN_EXECUTION": f"{PLANTED}\n"}, ["CLOUD_RUN_EXECUTION"]),
    "a service": ({"CLOUD_RUN_JOB": None, "K_SERVICE": PLANTED}, ["CLOUD_RUN_JOB", ENV]),
}


@pytest.mark.usefixtures("mount", "isolated")
@pytest.mark.parametrize(("changes", "names"), REFUSED.values(), ids=REFUSED)
def test_a_job_refuses_any_environment_but_the_image_s_and_cloud_run_s(
    changes: dict[str, str | None], names: list[str], lines: Lines
) -> None:
    environ = {name: value for name, value in (JOB_ENVIRON | changes).items() if value is not None}

    assert _refused(environ, lines) == names


@pytest.mark.usefixtures("mount")
def test_a_job_refuses_to_run_outside_isolated_mode(lines: Lines) -> None:
    assert _refused(JOB_ENVIRON, lines) == ["python -I"]


HOSTED = {
    "no environment": {},
    "production": {ENV: "production"},
    "hosted dev's": {ENV: "dev"},
    "no environment there is": {ENV: PLANTED},
    **{f"local with {marker}": {ENV: "local", marker: "x"} for marker in CLOUD_RUN_MARKERS},
}


@pytest.mark.usefixtures("isolated")
@pytest.mark.parametrize("environ", HOSTED.values(), ids=HOSTED)
def test_any_sign_of_a_hosted_run_takes_production_s_rules(
    environ: dict[str, str], lines: Lines
) -> None:
    assert ENV in _refused(environ, lines)


def test_a_mounted_configuration_takes_production_s_rules_even_in_local(
    mount: Mount,  # noqa: ARG001 - mounts the file
    lines: Lines,
) -> None:
    assert _refused(LOCAL_ENVIRON, lines) == ["CLOUD_RUN_JOB", ENV]


def test_a_developer_s_command_keeps_its_environment_and_makes_an_execution() -> None:
    environ = {**LOCAL_ENVIRON, "HOME": "/home/dev", "HOSTNAME": "laptop"}

    first, second = _launch(environ), _launch(environ)

    assert not first.hosted
    assert first.execution_id != second.execution_id
    assert environ["HOME"] == "/home/dev"


BAD_ARGUMENTS = {
    "an unknown option": ([*ARGV, f"--{PLANTED}", PLANTED], ["arguments"]),
    "a stray value": ([*ARGV, PLANTED], ["arguments"]),
    "an option without its value": ([*ARGV, "--reason"], ["--reason"]),
    "a missing option": (ARGV[2:], ["--tenant-slug"]),
    # `allow_abbrev` would take it for `--tenant-slug`.
    "a shortened option": (["--tenant", PLANTED, *ARGV[2:]], ["--tenant-slug"]),
    "no option": ([], list(ARGUMENTS)),
}


@pytest.mark.parametrize(("argv", "names"), BAD_ARGUMENTS.values(), ids=BAD_ARGUMENTS)
def test_a_command_line_it_cannot_read_is_refused_without_echoing_it(
    argv: list[str], names: list[str], lines: Lines
) -> None:
    assert _refused(LOCAL_ENVIRON, lines, argv) == names


def test_help_needs_no_environment(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as raised:
        main(["--help"], {})

    assert raised.value.code == 0
    printed = capsys.readouterr().out
    assert all(option.name in printed for option in OPTIONS)


def test_nothing_outside_the_standard_library_loads_before_a_refusal(tmp_path: Path) -> None:
    """In a process of its own, as this one has loaded everything."""
    script = (
        "import json, sys\n"
        "from roadmaps_api.platform.create_tenant import main\n"
        "try:\n"
        "    main([], {'ROADMAPS_ENV': 'production'})\n"
        "except SystemExit:\n"
        "    known = sys.stdlib_module_names | {'roadmaps_api', '__main__'}\n"
        "    loaded = {name.partition('.')[0] for name in sys.modules} - known - before\n"
        "    print(json.dumps(sorted(loaded)))\n"
    )
    # What site-packages' own start-up files load is not the command's.
    script = "import sys\nbefore = {name.partition('.')[0] for name in sys.modules}\n" + script

    result = subprocess.run(  # noqa: S603 - this interpreter and the script above
        [sys.executable, "-I", "-c", script],
        capture_output=True,
        text=True,
        cwd=tmp_path,
        env={"PATH": os.environ["PATH"]},
        check=True,
    )

    assert result.stderr == ""
    refusal, loaded = result.stdout.splitlines()
    assert json.loads(refusal)["invalid_settings"] == ["CLOUD_RUN_JOB", ENV]
    assert json.loads(loaded) == []


def test_isolated_mode_is_read_from_the_interpreter(tmp_path: Path) -> None:
    script = "from roadmaps_api.platform.launch import is_isolated; print(is_isolated())"
    for flags, expected in (([], "False"), (["-I"], "True")):
        result = subprocess.run(  # noqa: S603 - this interpreter and the script above
            [sys.executable, *flags, "-c", script],
            capture_output=True,
            text=True,
            cwd=tmp_path,
            check=True,
        )
        assert result.stdout.strip() == expected
