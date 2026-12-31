"""What a platform command checks before it imports anything outside the standard library.

Whoever may run a job may override its arguments and environment, never its image, its
command or its mounted files. So under production's rules a command takes nothing from its
environment but what Cloud Run and the image put there, and runs isolated (`python -I`),
which its job's fixed command sets (STY-104 D8, ADR-019 _STY-104 / STY-259 amendments_).

Its refusals are JSON lines as `roadmaps_api.logs` writes them, which itself imports the
database driver and the tracer: names alone, never a value.
"""

import argparse
import json
import os
import re
import sys
from collections.abc import Iterable, Mapping, MutableMapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Final, NoReturn

from roadmaps_api.environment import (
    CLOUD_RUN_EXECUTION,
    CLOUD_RUN_JOB,
    ENV,
    Environment,
    is_on_cloud_run,
    run_id,
)

# The one file every hosted command reads, a pinned version of a secret (`config`).
CONFIG_FILE: Final = Path("/run/roadmaps/platform.json")
_TASK_COUNT: Final = "CLOUD_RUN_TASK_COUNT"
# What the image sets, exactly as `Dockerfile` and its base image leave it, and a value
# `RunJob` can change; `scripts/container/verify-image.sh` runs a command in the image.
PINNED: Final = {
    "PATH": (
        "/opt/roadmaps/venv/bin:/usr/local/bin:/usr/local/sbin:/usr/local/bin"
        ":/usr/sbin:/usr/bin:/sbin:/bin"
    ),
    "LANG": "C.UTF-8",
    "PYTHONDONTWRITEBYTECODE": "1",
    "PYTHONUNBUFFERED": "1",
    # More tasks would each run the command (D16).
    _TASK_COUNT: "1",
}
# Read by nothing here, or checked or replaced below: the base image's, and the rest of
# what Cloud Run sets in a job (including Gen 2's runtime-supplied HOME and PWD, which
# `launch` pins/clears before third-party imports; DEF-092).
_ALLOWED: Final = frozenset(
    {
        "PYTHON_VERSION",
        "PYTHON_SHA256",
        "HOME",
        "PWD",
        CLOUD_RUN_JOB,
        CLOUD_RUN_EXECUTION,
        "CLOUD_RUN_TASK_INDEX",
        "CLOUD_RUN_TASK_ATTEMPT",
    }
)
# A name `reported_names` gives as it came.
_VARIABLE_NAME: Final = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,63}", re.ASCII)
# No file libpq or a library looks for in a home directory is found there.
_NO_HOME: Final = "/nonexistent"

EXIT_REFUSED: Final = 1
EXIT_USAGE: Final = 2


@dataclass(frozen=True)
class Option:
    """One `--name value` a command takes; its name also names it in a refusal."""

    name: str
    help: str
    required: bool = True


# The options several commands share.
PROVIDER: Final = Option(
    "--provider", "how they sign in: google, or local_mock on a developer's machine"
)
REASON: Final = Option(
    "--reason",
    "why, kept in the platform audit log for good: a ticket's reference, never personal data",
    required=False,
)

# Who a person command is about: `people` takes the first alone, or the other two together.
PERSON: Final = (
    Option("--person-id", "the person's ID: this, or --tenant-slug and --email", required=False),
    Option("--tenant-slug", "the address of a tenant they are or were a member of", required=False),
    Option("--email", "the email address they last signed in with", required=False),
)


@dataclass(frozen=True)
class Launch:
    """A command cleared to run."""

    command: str
    # Each option's value as typed, `None` where it was left out.
    # Both are out of the repr, so nothing typed or secret reaches an error's text.
    arguments: Mapping[str, str | None] = field(repr=False)
    environ: Mapping[str, str] = field(repr=False)
    # Under production's rules, as a Cloud Run Job; else on a developer's machine or in a
    # test run.
    hosted: bool
    execution_id: str


def launch(
    command: str,
    description: str,
    options: Sequence[Option],
    argv: Sequence[str] | None,
    environ: MutableMapping[str, str] | None,
) -> Launch:
    """Clears a command to run, or logs why not and exits.

    `--help` prints and exits 0 anywhere, before the environment is checked.
    """
    environ = os.environ if environ is None else environ
    arguments, invalid_arguments = _parsed(command, description, options, argv)
    hosted = _is_hosted(environ)
    if hosted:
        invalid = _hosted_refusals(environ)
        if invalid:
            _refuse("settings.invalid", invalid, EXIT_REFUSED)
        environ["HOME"] = _NO_HOME
        environ.pop("PWD", None)
    if invalid_arguments:
        _refuse("platform.invalid_arguments", invalid_arguments, EXIT_USAGE)
    try:
        execution_id = run_id(environ)
    except ValueError:
        _refuse("settings.invalid", [CLOUD_RUN_EXECUTION], EXIT_REFUSED)
    return Launch(command, arguments, environ, hosted, execution_id)


def _parsed(
    command: str, description: str, options: Sequence[Option], argv: Sequence[str] | None
) -> tuple[Mapping[str, str | None], list[str]]:
    """The options' values, and the options in error: argparse's own text quotes values."""
    parser = argparse.ArgumentParser(
        prog=f"roadmaps-{command}",
        description=description,
        allow_abbrev=False,
        exit_on_error=False,
    )
    for option in options:
        parser.add_argument(
            option.name,
            dest=option.name,
            required=option.required,
            help=option.help,
            metavar="VALUE",
        )
    given = sys.argv[1:] if argv is None else argv
    try:
        return vars(parser.parse_args(given)), []
    except argparse.ArgumentError as error:
        if error.argument_name is not None:
            return {}, [error.argument_name]
        names = {argument.partition("=")[0] for argument in given}
        missing = [
            option.name for option in options if option.required and option.name not in names
        ]
        return {}, missing or ["arguments"]


def _is_hosted(environ: Mapping[str, str]) -> bool:
    return (
        CONFIG_FILE.exists()
        or is_on_cloud_run(environ)
        or environ.get(ENV) not in {Environment.LOCAL, Environment.TEST}
    )


def reported_names(names: Iterable[str]) -> list[str]:
    """Variables' names for a refusal: one out of form might be a value typed in its place."""
    return sorted({name if _VARIABLE_NAME.fullmatch(name) else "environment" for name in names})


def is_isolated() -> bool:
    return sys.flags.isolated == 1


def _hosted_refusals(environ: Mapping[str, str]) -> list[str]:
    """The names of what a job refuses: its environment, then not running isolated."""
    if CLOUD_RUN_JOB not in environ:
        # Production's rules hold, but this is no job: never a developer's whole shell.
        return [CLOUD_RUN_JOB, ENV]
    invalid = reported_names(
        name
        for name, value in environ.items()
        if (value != PINNED[name] if name in PINNED else name not in _ALLOWED)
    )
    if _TASK_COUNT not in environ:
        invalid.append(_TASK_COUNT)
    if not is_isolated():
        invalid.append("python -I")
    return invalid


def _refuse(message: str, names: list[str], code: int) -> NoReturn:
    line = {
        "time": datetime.now(UTC).isoformat(),
        "level": "error",
        "logger": __name__,
        "message": message,
        "invalid_settings": names,
    }
    print(json.dumps(line), flush=True)  # noqa: T201 - a log line, before logging can be
    raise SystemExit(code)
