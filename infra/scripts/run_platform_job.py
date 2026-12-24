#!/usr/bin/env python3
"""Runs one platform operator job on Cloud Run and hands its output to the operator
(docs/operations/google-cloud-hosting.md, Run a platform operator job).

    infra/scripts/run_platform_job.py --project "$PROJECT_ID" --prompt-email \\
      roadmaps-invite-admin -- --tenant-slug demo --provider google

    infra/scripts/run_platform_job.py --project "$PROJECT_ID" --resume <execution>

It uses the operator's own `gcloud` session. A job's output, a link or a person's details,
is in one version of a secret, which this reads only once the run is known to have written
it, checks, prints once to stdout and destroys. Everything else goes to stderr, and never
with a value typed, `gcloud`'s own errors or a payload that did not match.

It exits 0 when the job did its work, and otherwise:

    1    the job refused, and this run changed nothing
    2    nothing was started
    3    the outcome is not known, or the output was not read: follow what stderr says
    4    the output's version still has to be destroyed: run the command on stderr
    130  interrupted, which does not stop a job already started

Standard library only, for Python 3.11 or later; its unit tests are
infra/tests/test_run_platform_job.py.
"""

from __future__ import annotations

import argparse
import contextlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import Enum, auto
from typing import Any, NoReturn, TextIO

# Each job, and the event it logs once its output is in the secret: None for a job that
# has no output, whose operator holds no right to the secret, so none is ever used.
JOBS: dict[str, str | None] = {
    "roadmaps-create-tenant": "platform.tenant_created",
    "roadmaps-invite-admin": "platform.invitation_issued",
    "roadmaps-lookup-person": "platform.person_looked_up",
    "roadmaps-revoke-invitation": None,
    "roadmaps-disable-person": None,
    "roadmaps-enable-person": None,
    "roadmaps-remove-identity": None,
}
# These hand their link over before they commit, so a failed run may have left a dead one.
DELIVERS_BEFORE_COMMIT = {"roadmaps-create-tenant", "roadmaps-invite-admin"}
OUTPUT_SECRET = "platform-operator-output"

# What a job logs before it changes anything, and what it logs when it cannot tell.
REFUSALS = ("platform.refused", "platform.invalid_arguments", "settings.invalid")
FAILED = "platform.failed"
# The two a job can log before it has read its own execution's name.
EARLY_REFUSALS = ("platform.invalid_arguments", "settings.invalid")
# Refused because an earlier attempt of the same execution was applied.
ALREADY_APPLIED = "execution.already_applied"

EXIT_REFUSED = 1
EXIT_NOT_STARTED = 2
EXIT_UNKNOWN = 3
EXIT_NOT_DESTROYED = 4
EXIT_INTERRUPTED = 130

CALL_SECONDS = 120
POLL_SECONDS = 5
# Past the jobs' own 600 seconds, with time to be scheduled.
COMPLETION_SECONDS = 900
DESCRIBE_FAILURES = 5
LOG_ATTEMPTS = 12
DESTROY_ATTEMPTS = 3

PROJECT = re.compile(r"[a-z][a-z0-9-]{4,28}[a-z0-9]")
REGION = re.compile(r"[a-z]+(?:-[a-z]+)+[0-9]{1,2}")
# As the jobs themselves check it (apps/api/src/roadmaps_api/environment.py).
EXECUTION = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
VERSION = re.compile(r"[1-9][0-9]*")
VERSION_NAME = re.compile(rf"projects/[^/]+/secrets/{OUTPUT_SECRET}/versions/([1-9][0-9]*)")

# The only parts of a refusal that are shown, each only in the form a job writes it.
CODE = re.compile(r"[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+")
EXCEPTION_TYPE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*")
SETTING = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,63}")
NAMED_SETTINGS = {
    "--tenant-slug",
    "--name-en",
    "--name-cy",
    "--email",
    "--provider",
    "--reason",
    "--person-id",
    "--invitation-id",
    "python -I",
    "/run/roadmaps/platform.json",
}
# The only parts of gcloud's own errors that are shown: the rest can quote a value.
CAUSE = re.compile(
    r"PERMISSION_DENIED|does not have permission|UNAUTHENTICATED|gcloud auth login|NOT_FOUND"
    r"|Cannot find (?:job|execution)|FAILED_PRECONDITION|INVALID_ARGUMENT|RESOURCE_EXHAUSTED"
    r"|UNAVAILABLE"
)


class GcloudError(Exception):
    """A `gcloud` call failed; its text holds nothing of what was sent or answered."""


class UnverifiedError(Exception):
    """Something is not what this run should have written; its text quotes none of it."""


class StopError(Exception):
    """There is nothing more to do: why, and the exit code."""

    def __init__(self, message: str, code: int) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class Run:
    """An execution, as Cloud Run describes it."""

    job: str
    name: str
    created: datetime
    completed: datetime | None
    # None until it completes.
    succeeded: bool | None

    @property
    def has_output(self) -> bool:
        return JOBS[self.job] is not None

    @property
    def endings(self) -> list[str]:
        """The events that can say how it ended."""
        event = JOBS[self.job]
        if self.succeeded:
            return [] if event is None else [event]
        return [*REFUSALS, FAILED]


@dataclass(frozen=True)
class Version:
    """An enabled version of the output secret: never what it holds."""

    number: str
    created: datetime


class Outcome(Enum):
    DONE = auto()
    # Nothing was changed or handed over.
    REFUSED = auto()
    # A version is named as its output, which is still to be verified.
    OUTPUT = auto()
    # It may have committed, or may have left an output nobody can name.
    UNKNOWN = auto()


# What is typed


def matching(pattern: re.Pattern[str]) -> Callable[[str], str]:
    def check(value: str) -> str:
        if pattern.fullmatch(value) is None:
            raise ValueError
        return value

    return check


class Parser(argparse.ArgumentParser):
    def error(self, message: str) -> NoReturn:
        say(f"{self.format_usage()}{self.prog}: error: {message}")
        raise SystemExit(EXIT_NOT_STARTED)


def parse(argv: Sequence[str]) -> tuple[argparse.Namespace, list[str]]:
    """This script's options, and the job's own arguments, which follow `--`."""
    split = argv.index("--") if "--" in argv else len(argv)
    arguments = list(argv[split + 1 :])
    parser = Parser(
        description="Run a platform operator job, or pick up one already started.",
        usage="%(prog)s --project ID [--region REGION] [--prompt-email] JOB -- ARGUMENT...\n"
        "       %(prog)s --project ID [--region REGION] --resume EXECUTION [--version NUMBER]",
        allow_abbrev=False,
        exit_on_error=False,
    )
    parser.add_argument("--project", required=True, type=matching(PROJECT))
    parser.add_argument("--region", default="europe-west2", type=matching(REGION))
    parser.add_argument(
        "--prompt-email",
        action="store_true",
        help="ask for the job's --email, which keeps it out of the shell's history",
    )
    parser.add_argument(
        "--resume",
        metavar="EXECUTION",
        type=matching(EXECUTION),
        help="watch a run already started, and never start one",
    )
    parser.add_argument(
        "--version",
        metavar="NUMBER",
        type=matching(VERSION),
        help="with --resume, the version of the secret to check for its output",
    )
    parser.add_argument("job", nargs="?", choices=JOBS, metavar="JOB", help=", ".join(JOBS))
    # Its own errors would quote what was typed, which may be a value whose `--` was left out.
    try:
        options, unknown = parser.parse_known_args(argv[:split])
    except argparse.ArgumentError as error:
        parser.error(f"{error.argument_name} is not given as it should be: see --help")
    if unknown:
        parser.error("not an option here: the job's own arguments follow --")
    if options.resume is not None:
        if options.job or arguments or options.prompt_email:
            parser.error("--resume starts nothing, so it takes no job, arguments or --prompt-email")
        return options, arguments
    if options.job is None:
        parser.error("name a job, or an execution to --resume")
    if options.version is not None:
        parser.error("--version goes with --resume")
    if options.prompt_email and any(name.split("=")[0] == "--email" for name in arguments):
        parser.error("give --email or --prompt-email, not both")
    if not arguments and not options.prompt_email:
        parser.error("the job's own arguments follow --")
    if refusal := unusable(arguments):
        parser.error(refusal)
    return options, arguments


def unusable(arguments: Sequence[str]) -> str | None:
    """Why a job cannot be given these arguments, quoting none, or None if it can.

    gcloud reads them as YAML, which changes some characters that do not print.
    """
    for position, argument in enumerate(arguments, 1):
        # A job's parser takes -help, or any other word that begins -h, as -h.
        if argument == "--help" or argument.startswith("-h"):
            return "a job asked for help would succeed having done nothing"
        if not argument.isprintable():
            return f"argument {position} after -- holds a character that does not print"
    return None


def prompted_email(typed: TextIO) -> list[str]:
    say("Email: ", end="")
    email = ""
    with contextlib.suppress(OSError, UnicodeDecodeError):
        email = typed.readline().strip()
    if not email or not email.isprintable():
        raise StopError("That is not an email address. Nothing was started.", EXIT_NOT_STARTED)
    return ["--email", email]


# What gcloud is given


def child_environment(environ: Mapping[str, str]) -> dict[str, str]:
    """The operator's environment, with every way gcloud could write a value down turned off.

    A variable outranks what `gcloud config set` left in the operator's configuration.
    """
    return {
        **environ,
        "CLOUDSDK_CORE_DISABLE_FILE_LOGGING": "1",
        "CLOUDSDK_CORE_LOG_HTTP": "false",
        "CLOUDSDK_CORE_VERBOSITY": "error",
        "CLOUDSDK_CORE_DISABLE_PROMPTS": "1",
        # Its answers are read here, and `flags_file` is UTF-8 whatever the locale.
        "CLOUDSDK_CORE_USER_OUTPUT_ENABLED": "true",
        "CLOUDSDK_ENCODING": "UTF-8",
    }


def flags_file(arguments: Sequence[str]) -> bytes:
    """`--flags-file`'s contents, which keep a value whole and out of gcloud's own argv.

    As UTF-8, since gcloud's YAML breaks the escaped pair JSON would write for an emoji.
    """
    return json.dumps({"--args": list(arguments)}, ensure_ascii=False).encode()


def log_filter(project: str, region: str, run: Run) -> str:
    """Finds the line that says how a completed run ended.

    Only a success must name the execution here: a job can refuse before it knows its own
    name, which `logged_event` allows for. gcloud reads one day back unless it is given a
    timestamp.
    """
    clauses = [
        'resource.type="cloud_run_job"',
        f'resource.labels.project_id="{project}"',
        f'resource.labels.location="{region}"',
        f'resource.labels.job_name="{run.job}"',
        f'labels."run.googleapis.com/execution_name"="{run.name}"',
        'log_id("run.googleapis.com/stdout")',
        f'timestamp>="{run.created.isoformat()}"',
        "jsonPayload.message=(" + " OR ".join(f'"{message}"' for message in run.endings) + ")",
    ]
    if run.succeeded:
        clauses.append(f'jsonPayload.execution_id="{run.name}"')
    return " AND ".join(clauses)


# What Google answers


def described_run(answer: Mapping[str, Any], project: str, region: str, name: str) -> Run:
    """The execution, once it is the one asked for, of a platform job, in this region.

    Cloud Run looks an execution up in the project it was asked in, and may answer with that
    project's number, which nothing here can turn into its ID.
    """
    metadata = answer["metadata"]
    labels = metadata["labels"]
    if metadata["name"] != name or labels["cloud.googleapis.com/location"] != region:
        raise UnverifiedError("Cloud Run described another execution.")
    if metadata["namespace"] != project and not metadata["namespace"].isdecimal():
        raise UnverifiedError("The execution is in another project.")
    job = labels["run.googleapis.com/job"]
    if job not in JOBS:
        raise UnverifiedError("The execution is not one of a platform operator job.")
    status = answer.get("status") or {}
    completed = {
        condition["type"]: condition["status"] for condition in status.get("conditions") or []
    }.get("Completed")
    ended = status.get("completionTime")
    return Run(
        job=job,
        name=name,
        created=timestamp(metadata["creationTimestamp"]),
        completed=None if ended is None else timestamp(ended),
        succeeded={"True": True, "False": False}.get(completed),
    )


def timestamp(value: str) -> datetime:
    return datetime.fromisoformat(value).astimezone(UTC)


def enabled_versions(answer: Iterable[Mapping[str, Any]]) -> list[Version]:
    versions = []
    for version in answer:
        named = VERSION_NAME.fullmatch(version["name"])
        if named is None:
            raise UnverifiedError("The list of versions is of another secret.")
        if version["state"] == "ENABLED":
            versions.append(Version(named[1], timestamp(version["createTime"])))
    return versions


def logged_event(entries: Iterable[Mapping[str, Any]], run: Run) -> dict[str, Any] | None:
    """The one event these lines tell of, or None if there is no line yet."""
    events: dict[tuple[str, ...], dict[str, Any]] = {}
    for entry in entries:
        event = entry["jsonPayload"]
        message = event["message"]
        if message not in run.endings:
            raise UnverifiedError("A log line of this run is not one its job writes.")
        early = message in EARLY_REFUSALS and "execution_id" not in event
        if not early and event.get("execution_id") != run.name:
            raise UnverifiedError("A log line of this run names another execution.")
        told = (message, str(event.get("code")), str(event.get("secret_version")))
        events[told] = event
    if len(events) > 1:
        raise UnverifiedError("The run's log lines contradict each other.")
    return next(iter(events.values()), None)


def logged_version(event: Mapping[str, Any] | None) -> str | None:
    version = None if event is None else event.get("secret_version")
    return version if isinstance(version, str) and VERSION.fullmatch(version) else None


def decide(
    run: Run, event: Mapping[str, Any] | None, asked: str | None
) -> tuple[Outcome, str | None]:
    """How a completed run ended, and the one version that may be read for it, if any.

    `asked` is the version the operator named, where the log names none.
    """
    if run.succeeded and not run.has_output:
        return Outcome.DONE, None
    refused = not run.succeeded and event is not None and event["message"] in REFUSALS
    if refused and event.get("code") != ALREADY_APPLIED:
        return Outcome.REFUSED, None
    # A failed run's output is read only when the operator names its version.
    version = asked or (logged_version(event) if run.succeeded else None)
    if version is None or not run.has_output:
        return Outcome.UNKNOWN, None
    return Outcome.OUTPUT, version


def reported(event: Mapping[str, Any]) -> str:
    """A refusal or failure as it may be shown: its known fields, each only if in form."""
    shown = [event["message"]]
    forms: dict[str, Callable[[str], object]] = {
        "code": CODE.fullmatch,
        "instead": JOBS.__contains__,
        "exception_type": EXCEPTION_TYPE.fullmatch,
    }
    for name, in_form in forms.items():
        if name in event:
            value = event[name]
            safe = isinstance(value, str) and in_form(value)
            shown.append(f"{name}={value if safe else '(withheld)'}")
    if "invalid_settings" in event:
        settings = event["invalid_settings"]
        names = [
            setting
            if isinstance(setting, str)
            and (setting in NAMED_SETTINGS or SETTING.fullmatch(setting))
            else "(withheld)"
            for setting in (settings if isinstance(settings, list) else [None])
        ]
        shown.append("invalid_settings=" + ", ".join(names))
    return " ".join(shown)


def verified_output(payload: bytes, run: Run) -> dict[str, Any]:
    """The output, only if it says that this run wrote it."""
    try:
        output = json.loads(payload)
    except ValueError:
        output = None
    if (
        not isinstance(output, dict)
        or output.get("execution_id") != run.name
        or output.get("command") != run.job.removeprefix("roadmaps-")
    ):
        raise UnverifiedError("does not hold this run's output")
    return output


def candidates(versions: Iterable[Version], run: Run) -> list[Version]:
    """The versions added while the run was going, any of which may be its output."""
    # Cloud Run may leave out when it completed, but not run it for longer than this.
    last = run.completed or run.created + timedelta(seconds=COMPLETION_SECONDS)
    return [version for version in versions if run.created <= version.created <= last]


def leftover_warning(versions: Sequence[Version]) -> str | None:
    if not versions:
        return None
    return (
        f"Still enabled in {OUTPUT_SECRET}: "
        + ", ".join(version.number for version in versions)
        + ". Each may hold a link that works or a person's details, so find out whose run left"
        " it and have it destroyed."
    )


# What is run


class Cloud:
    """The operator's `gcloud` session, in one project and region."""

    def __init__(self, project: str, region: str) -> None:
        self.project = project
        self.region = region
        self._destroyed: set[str] = set()

    def _gcloud(self, doing: str, command: str, *arguments: str, stdin: bytes = b"") -> bytes:
        try:
            answered = subprocess.run(
                ["gcloud", *command.split(), f"--project={self.project}", *arguments],
                input=stdin,
                capture_output=True,
                check=False,
                env=child_environment(os.environ),
                timeout=CALL_SECONDS,
                # Ctrl-C reaches this script alone, which decides what may be cut short.
                start_new_session=True,
            )
        except subprocess.TimeoutExpired:
            raise GcloudError(f"gcloud did not finish {doing} in time.") from None
        except OSError:
            raise GcloudError("gcloud could not be run.") from None
        if answered.returncode != 0:
            cause = CAUSE.search(answered.stderr.decode(errors="replace"))
            shown = cause[0] if cause else "it gave no cause that is safe to show"
            raise GcloudError(f"gcloud failed {doing}: {shown}.")
        return answered.stdout

    def _json(self, doing: str, command: str, *arguments: str, read: Callable[[Any], Any]) -> Any:
        answer = self._gcloud(doing, command, "--format=json", *arguments)
        try:
            return read(json.loads(answer))
        except (AttributeError, KeyError, TypeError, ValueError):
            raise GcloudError(f"gcloud's answer {doing} is not in a form this knows.") from None

    def launch(self, job: str, arguments: Sequence[str]) -> str:
        answer = self._gcloud(
            "starting the job",
            "run jobs execute",
            job,
            f"--region={self.region}",
            "--async",
            "--format=value(metadata.name)",
            "--flags-file=-",
            stdin=flags_file(arguments),
        )
        name = answer.decode(errors="replace").strip()
        if EXECUTION.fullmatch(name) is None:
            raise GcloudError("gcloud did not name the execution.")
        return name

    def completed_run(self, name: str) -> Run:
        """Watches an execution until it completes, for longer than any may run."""
        deadline = time.monotonic() + COMPLETION_SECONDS
        failures = 0
        while True:
            try:
                run = self._json(
                    "reading the run",
                    "run jobs executions describe",
                    name,
                    f"--region={self.region}",
                    read=lambda answer: described_run(answer, self.project, self.region, name),
                )
            except GcloudError:
                failures += 1
                if failures == DESCRIBE_FAILURES:
                    raise
            else:
                failures = 0
                if run.succeeded is not None:
                    return run
            if time.monotonic() > deadline:
                raise GcloudError("The run has not completed in the time any may take.")
            time.sleep(POLL_SECONDS)

    def event(self, run: Run) -> dict[str, Any]:
        """How a completed run says it ended, once its line has reached Cloud Logging."""
        missing = "No log line says how the run ended."
        for attempt in range(LOG_ATTEMPTS):
            if attempt:
                time.sleep(POLL_SECONDS)
            try:
                event = self._json(
                    "reading the logs",
                    "logging read",
                    log_filter(self.project, self.region, run),
                    "--limit=20",
                    read=lambda entries: logged_event(entries, run),
                )
            except GcloudError as error:
                missing = str(error)
                continue
            if event is not None:
                return event
        raise UnverifiedError(missing)

    def enabled_versions(self) -> list[Version]:
        versions = self._json(
            "listing the output secret's versions",
            "secrets versions list",
            OUTPUT_SECRET,
            "--filter=state=ENABLED",
            read=enabled_versions,
        )
        # Google can list a version for a while after it is destroyed.
        return [version for version in versions if version.number not in self._destroyed]

    def access(self, version: str) -> bytes:
        return self._gcloud(
            "reading the output",
            "secrets versions access",
            f"--secret={OUTPUT_SECRET}",
            "--",
            version,
        )

    def destroy(self, version: str) -> bool:
        for attempt in range(DESTROY_ATTEMPTS):
            if attempt:
                time.sleep(POLL_SECONDS)
            with contextlib.suppress(GcloudError):
                self._gcloud(
                    "destroying the output",
                    "secrets versions destroy",
                    f"--secret={OUTPUT_SECRET}",
                    "--",
                    version,
                )
                self._destroyed.add(version)
                return True
        return False

    def destroy_command(self, version: str) -> str:
        return (
            f"gcloud secrets versions destroy --project={self.project}"
            f" --secret={OUTPUT_SECRET} -- {version}"
        )

    def resume_command(self, name: str, version: str | None = None) -> str:
        chosen = "" if version is None else f" --version {version}"
        return (
            f"infra/scripts/run_platform_job.py --project {self.project}"
            f" --region {self.region} --resume {name}{chosen}"
        )


def say(text: str, end: str = "\n") -> None:
    """To stderr, if anyone is there to read it."""
    if sys.stderr is None:
        return
    try:
        print(text, end=end, file=sys.stderr, flush=True)
    except OSError:
        # Or Python tries it again as it exits, and fails with a code of its own.
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stderr.fileno())


def show(output: Mapping[str, Any]) -> bool:
    """Whether the whole output was written to stdout.

    Not by `print`, which can lose it without an error where stdout never waits.
    """
    left = json.dumps(output, ensure_ascii=True, indent=2).encode() + b"\n"
    try:
        while left:
            left = left[os.write(sys.stdout.fileno(), left) :]
    except OSError:
        return False
    return True


def warn_of_leftovers(versions: Sequence[Version]) -> None:
    if warning := leftover_warning(versions):
        say(warning)


def start(cloud: Cloud, job: str, arguments: Sequence[str]) -> str:
    """Asks for the job once, and never again: whether a failed request started it is unknown.

    gcloud may still send the one request again when Google's answer is lost, and names only
    the last run. A job run twice refuses, finds nothing left to do or repeats a lookup.
    """
    if JOBS[job] is not None:
        try:
            warn_of_leftovers(cloud.enabled_versions())
        except (GcloudError, UnverifiedError) as error:
            # The output could not be read either.
            raise StopError(f"{error} Nothing was started.", EXIT_NOT_STARTED) from None
    try:
        name = cloud.launch(job, arguments)
        say(f"Started {name}.")
    except (GcloudError, KeyboardInterrupt) as error:
        reason = str(error) or "Interrupted."
        raise StopError(
            f"{reason} The job may still have started, so do not run it again until you have"
            f" looked:\n  gcloud run jobs executions list --project={cloud.project}"
            f" --region={cloud.region} --job={job}\nPick up one that you started, and"
            " nobody else's, with --resume and its name.",
            EXIT_UNKNOWN,
        ) from None
    return name


def hand_over(cloud: Cloud, run: Run, version: str) -> int:
    """Prints the run's output from this version and destroys it, or leaves it untouched."""
    try:
        output = verified_output(cloud.access(version), run)
    except UnverifiedError as error:
        say(f"Version {version} {error}. It was not shown or destroyed.")
        return EXIT_UNKNOWN
    except GcloudError as error:
        say(f"{error} If version {version} was destroyed, its output is lost. If not, try again:")
        say(f"  {cloud.resume_command(run.name, version)}")
        return EXIT_UNKNOWN
    if not run.succeeded and run.job in DELIVERS_BEFORE_COMMIT:
        say("The run failed, and hands its link over before it commits: it may open nothing.")
    # From here nothing but a kill cuts this short: an output that is shown is destroyed.
    for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(number, signal.SIG_IGN)
    printed = False
    try:
        printed = show(output)
    finally:
        destroyed = cloud.destroy(version)
    if not printed:
        say("The output could not be printed, or not all of it.")
    if destroyed:
        say(f"Destroyed version {version}{'' if printed else ', so its output is lost'}.")
        return 0 if run.succeeded and printed else EXIT_UNKNOWN
    say(f"Version {version} could not be destroyed. Destroy it now with:")
    say(f"  {cloud.destroy_command(version)}")
    if not printed:
        say("Or read it, which tries to destroy it again, with:")
        say(f"  {cloud.resume_command(run.name, version)}")
    return EXIT_NOT_DESTROYED


def finish(cloud: Cloud, run: Run, asked: str | None) -> int:
    """Says how a completed run ended, and hands over its output if it has any."""
    say(f"{run.name} {'succeeded' if run.succeeded else 'failed'}.")
    event = None
    if not run.succeeded or (run.has_output and asked is None):
        try:
            event = cloud.event(run)
        except UnverifiedError as error:
            say(str(error))
    if event is not None and not run.succeeded:
        say(reported(event))
    ended, version = decide(run, event, asked)
    if ended is Outcome.DONE:
        code = 0
    elif ended is Outcome.REFUSED:
        say("This run changed nothing and handed nothing over.")
        code = EXIT_REFUSED
    elif version is not None:
        code = hand_over(cloud, run, version)
    else:
        say("Outcome unknown: find out what the run did before you run the job again.")
        code = EXIT_UNKNOWN
    if run.has_output:
        list_leftovers(cloud, run, unknown=ended is Outcome.UNKNOWN)
    return code


def list_leftovers(cloud: Cloud, run: Run, *, unknown: bool) -> None:
    """Names the versions still enabled, and how to check any an unknown run may have left."""
    try:
        versions = cloud.enabled_versions()
    except (GcloudError, UnverifiedError) as error:
        say(f"{error} Versions may still be enabled.")
        return
    if unknown:
        added = candidates(versions, run)
        say("Versions added while it ran:" if added else "No version was added while it ran.")
        for version in added:
            say(f"  {version.number}, at {version.created:%Y-%m-%d %H:%M:%S} UTC. To check it:")
            say(f"    {cloud.resume_command(run.name, version.number)}")
    warn_of_leftovers(versions)


def drive(cloud: Cloud, options: argparse.Namespace, arguments: Sequence[str]) -> int:
    name = options.resume
    try:
        if name is None:
            if options.prompt_email:
                arguments = [*arguments, *prompted_email(sys.stdin)]
            name = start(cloud, options.job, arguments)
        run = cloud.completed_run(name)
        if options.version is not None and not run.has_output:
            raise StopError(f"{run.job} has no output, so take off --version.", EXIT_NOT_STARTED)
        return finish(cloud, run, options.version)
    except StopError as stop:
        say(str(stop))
        return stop.code
    except UnverifiedError as error:
        say(str(error))
        return EXIT_UNKNOWN
    except (GcloudError, KeyboardInterrupt) as error:
        if name is None:
            say("Interrupted. Nothing was started.")
            return EXIT_INTERRUPTED
        say(f"{str(error) or 'Interrupted.'} Pick the run up again with:")
        say(f"  {cloud.resume_command(name)}")
        return EXIT_INTERRUPTED if isinstance(error, KeyboardInterrupt) else EXIT_UNKNOWN
    except Exception as error:
        # A fault here, which Python would exit 1 for, as a refusal does, and might quote.
        say(f"This script failed: {type(error).__name__}.")
        if name is None:
            say("A job may still have started, so look for it before you run it again.")
        else:
            say(f"Pick the run up again with:\n  {cloud.resume_command(name)}")
        return EXIT_UNKNOWN


def interrupt(*_: object) -> NoReturn:
    raise KeyboardInterrupt


def main() -> int:
    if None in (sys.stdin, sys.stdout, sys.stderr):
        # An output printed to a closed stdout would be destroyed unseen, with no error.
        say("stdin, stdout and stderr must all be open. Nothing was started.")
        return EXIT_NOT_STARTED
    options, arguments = parse(sys.argv[1:])
    if shutil.which("gcloud") is None:
        say("gcloud is not installed, or not on the PATH. Nothing was started.")
        return EXIT_NOT_STARTED
    # As Ctrl-C does, so that a run cut short still says how to pick it up.
    for number in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(number, interrupt)
    return drive(Cloud(options.project, options.region), options, arguments)


if __name__ == "__main__":
    sys.exit(main())
