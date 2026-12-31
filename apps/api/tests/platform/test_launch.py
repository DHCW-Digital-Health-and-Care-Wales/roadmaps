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
def test_a_job_runs_as_its_execution_with_no_home_or_pwd() -> None:
    environ = dict(JOB_ENVIRON)

    started = _launch(environ)

    assert (started.hosted, started.execution_id) == (True, EXECUTION)
    assert started.arguments == {**ARGUMENTS, "--name-cy": None, "--reason": None}
    assert environ["HOME"] == "/nonexistent"
    assert "PWD" not in environ


# None of these is the image's or Cloud Run's: a setting, libpq's, a proxy, another
# certificate authority, Python's, the loader's and one Cloud Run does not document.
UNEXPECTED = (
    "HOSTNAME",
    "LD_PRELOAD",
    "PGSSLMODE",
    "PYTHONPATH",
    "ROADMAPS_ENV",
    "SSL_CERT_FILE",
    "https_proxy",
)
REFUSED = {
    "a variable of any other name": (dict.fromkeys(UNEXPECTED, PLANTED), [*UNEXPECTED]),
    "a value typed as a name": ({f"{PLANTED}@dhcw.example": "x"}, ["environment"]),
    "a changed value": (
        {"PATH": PLANTED, "LANG": PLANTED, "CLOUD_RUN_TASK_COUNT": "2"},
        ["CLOUD_RUN_TASK_COUNT", "LANG", "PATH"],
    ),
    "no task count": ({"CLOUD_RUN_TASK_COUNT": None}, ["CLOUD_RUN_TASK_COUNT"]),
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


@pytest.mark.usefixtures("mount")
def test_a_mounted_configuration_takes_production_s_rules_even_in_local(lines: Lines) -> None:
    assert _refused(LOCAL_ENVIRON, lines) == ["CLOUD_RUN_JOB", ENV]


def test_a_developer_s_command_keeps_its_environment_and_makes_an_execution() -> None:
    environ = {**LOCAL_ENVIRON, "HOME": "/home/dev", "PWD": "/home/dev/work", "HOSTNAME": "laptop"}

    first, second = _launch(environ), _launch(environ)

    assert not first.hosted
    assert first.execution_id != second.execution_id
    assert environ["HOME"] == "/home/dev"
    assert environ["PWD"] == "/home/dev/work"  # noqa: S105 - POSIX working-directory env var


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


@pytest.mark.parametrize(
    ("module", "main"),
    [
        ("create_tenant", "main"),
        ("invite_admin", "main"),
        ("person_commands", "lookup_person"),
        ("revoke_invitation", "main"),
    ],
)
def test_nothing_outside_the_standard_library_loads_before_a_refusal(
    module: str, main: str, tmp_path: Path
) -> None:
    """In a process of its own, as this one has loaded everything."""
    script = (
        "import json, sys\n"
        f"from roadmaps_api.platform.{module} import {main} as main\n"
        "from roadmaps_api.platform.launch import is_isolated\n"
        "assert is_isolated()\n"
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
