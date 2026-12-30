"""infra/scripts/run_platform_job.py: what it starts, believes, shows and destroys (STY-270).

gcloud is never called. The answers given here have the shape its source and the jobs' code
give them: no platform job has run on Cloud Run yet (STY-261)."""

from __future__ import annotations

import contextlib
import io
import json
import os
import re
import signal
import tempfile
import unittest
from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, TextIO

import support  # noqa: F401 # puts the scripts on the path

from run_platform_job import (
    EXIT_INTERRUPTED,
    EXIT_NOT_DESTROYED,
    EXIT_NOT_STARTED,
    EXIT_REFUSED,
    EXIT_UNKNOWN,
    JOBS,
    LOG_BUCKET,
    LOG_LOCATION,
    LOG_VIEW,
    Cloud,
    GcloudError,
    Outcome,
    Run,
    StopError,
    UnverifiedError,
    Version,
    candidates,
    decide,
    described_run,
    drive,
    enabled_versions,
    flags_file,
    leftover_warning,
    log_filter,
    log_read_arguments,
    logged_event,
    main,
    parse,
    prompted_email,
    reported,
    verified_output,
)

PROJECT = "example-project"
REGION = "europe-west2"
INVITE = "roadmaps-invite-admin"
DISABLE = "roadmaps-disable-person"
CREATED = datetime(2026, 1, 1, 12, 0, tzinfo=UTC)


def a_run(job: str = INVITE, *, succeeded: bool | None = True) -> Run:
    return Run(job, f"{job}-abc12", CREATED, CREATED + timedelta(minutes=2), succeeded)


def line(message: str, run: Run, **fields: Any) -> dict[str, Any]:
    return {"message": message, "level": "info", "execution_id": run.name, **fields}


def entries(*events: dict[str, Any]) -> list[dict[str, Any]]:
    return [{"jsonPayload": event} for event in events]


class ParseTest(unittest.TestCase):
    def test_keeps_the_jobs_arguments_apart_from_its_own(self) -> None:
        options, arguments = parse(
            ["--project", PROJECT, INVITE, "--", "--tenant-slug", "a, b", "--project", "x", "--"]
        )
        self.assertEqual((options.project, options.region, options.job), (PROJECT, REGION, INVITE))
        self.assertEqual(arguments, ["--tenant-slug", "a, b", "--project", "x", "--"])

    def test_refuses_what_could_start_or_ask_for_the_wrong_thing(self) -> None:
        job = [INVITE, "--", "--tenant-slug", "demo"]
        for own in (
            [],
            ["--project", 'x" OR "a"="a', *job],
            ["--project", PROJECT, "--region", "europe-west2/x", *job],
            ["--project", PROJECT, "roadmaps-migrate", "--", "--x"],
            ["--project", PROJECT, "a@example.com", "--", "--x"],
            ["--project", PROJECT],
            ["--project", PROJECT, INVITE],
            ["--project", PROJECT, INVITE, "--email", "a@example.com"],
            ["--project", PROJECT, "--prompt-email=a@example.com", *job],
            ["--project", PROJECT, INVITE, "--", "--help"],
            # A job's parser reads both as -h.
            ["--project", PROJECT, INVITE, "--", "-help"],
            ["--project", PROJECT, INVITE, "--", "-hh"],
            ["--project", PROJECT, INVITE, "--", "--reason", "a\nb"],
            ["--project", PROJECT, INVITE, "--", "--reason", "a\x85b"],
            ["--project", PROJECT, INVITE, "--", "--reason", "\ud83d"],
            ["--project", PROJECT, "--prompt-email", INVITE, "--", "--email=a@example.com"],
            ["--project", PROJECT, "--version", "7", *job],
            ["--project", PROJECT, "--resume", "a-run", *job],
            ["--project", PROJECT, "--resume", 'a" OR "b'],
            ["--project", PROJECT, "--resume", "a-run\n"],
            ["--project", PROJECT, "--resume", "a" * 64],
            ["--project", PROJECT, "--resume", "a-run", "--version", "latest"],
            ["--project", PROJECT, "--resume", "a-run", "--version", "07"],
        ):
            with self.subTest(own=own), contextlib.redirect_stderr(io.StringIO()) as shown:
                with self.assertRaises(SystemExit) as stopped:
                    parse(own)
                self.assertEqual(stopped.exception.code, EXIT_NOT_STARTED)
                self.assertNotIn("a@example.com", shown.getvalue())


class GivenToGcloudTest(unittest.TestCase):
    def test_keeps_each_argument_whole(self) -> None:
        arguments = ["--name-en", 'Bwrdd, "Tŷ" {a: b} 😀', "--reason", ""]
        given = flags_file(arguments)
        self.assertEqual(json.loads(given), {"--args": arguments})
        # Escaped, gcloud's YAML would read the emoji as two broken characters.
        self.assertIn("😀".encode(), given)

    def test_searches_the_logs_of_one_run_alone(self) -> None:
        of_this_run = [
            'resource.type="cloud_run_job"',
            'resource.labels.project_id="example-project"',
            'resource.labels.location="europe-west2"',
            'resource.labels.job_name="roadmaps-invite-admin"',
            'labels."run.googleapis.com/execution_name"="roadmaps-invite-admin-abc12"',
            'log_id("run.googleapis.com/stdout")',
            'timestamp>="2026-01-01T12:00:00+00:00"',
        ]
        self.assertEqual(
            log_filter(PROJECT, REGION, a_run()).split(" AND "),
            [
                *of_this_run,
                'jsonPayload.message=("platform.invitation_issued")',
                'jsonPayload.execution_id="roadmaps-invite-admin-abc12"',
            ],
        )
        self.assertEqual(
            log_filter(PROJECT, REGION, a_run(succeeded=False)).split(" AND "),
            [
                *of_this_run,
                'jsonPayload.message=("platform.refused" OR "platform.invalid_arguments"'
                ' OR "settings.invalid" OR "platform.failed")',
            ],
        )

    def test_reads_logs_from_the_scoped_platform_job_stdout_view(self) -> None:
        run = a_run()
        expected = [
            log_filter(PROJECT, REGION, run),
            "--bucket=_Default",
            "--location=global",
            "--view=platform-job-stdout",
            "--limit=20",
        ]
        self.assertEqual(log_read_arguments(PROJECT, REGION, run), expected)

        recorded: list[tuple[str, str, tuple[str, ...]]] = []
        issued = line("platform.invitation_issued", run, secret_version="7")

        class RecordingCloud(Cloud):
            def _gcloud(
                self, doing: str, command: str, *arguments: str, stdin: bytes = b""
            ) -> bytes:
                recorded.append((doing, command, arguments))
                return json.dumps(entries(issued)).encode()

        self.assertEqual(RecordingCloud(PROJECT, REGION).event(run), issued)
        self.assertEqual(
            recorded,
            [("reading the logs", "logging read", ("--format=json", *expected))],
        )

    def test_jobs_and_log_view_stay_in_lockstep_with_terraform(self) -> None:
        infra = Path(__file__).resolve().parents[1]
        jobs_tf = (infra / "modules" / "platform-operator" / "jobs.tf").read_text(encoding="utf-8")
        logs_tf = (infra / "bootstrap-env" / "logs.tf").read_text(encoding="utf-8")

        jobs_block = re.search(r"for_each\s*=\s*toset\(\[(.*?)\]\)", jobs_tf, re.DOTALL)
        self.assertIsNotNone(jobs_block)
        tf_jobs = re.findall(r'"(roadmaps-[a-z-]+)"', jobs_block.group(1))
        self.assertEqual(set(tf_jobs), set(JOBS))
        self.assertEqual(len(tf_jobs), len(JOBS))

        view_jobs_block = re.search(r"platform_jobs\s*=\s*\[(.*?)\]", logs_tf, re.DOTALL)
        self.assertIsNotNone(view_jobs_block)
        view_jobs = re.findall(r'"(roadmaps-[a-z-]+)"', view_jobs_block.group(1))
        self.assertEqual(set(view_jobs), set(JOBS))
        self.assertEqual(len(view_jobs), len(JOBS))

        view_block = re.search(
            r'resource\s+"google_logging_log_view"\s+"platform_job_stdout"\s*\{(.*?)\n\}',
            logs_tf,
            re.DOTALL,
        )
        self.assertIsNotNone(view_block)
        assert view_block is not None
        self.assertRegex(view_block.group(1), rf'\bbucket\s*=\s*"{re.escape(LOG_BUCKET)}"')
        self.assertRegex(view_block.group(1), rf'\blocation\s*=\s*"{re.escape(LOG_LOCATION)}"')
        self.assertRegex(view_block.group(1), rf'\bname\s*=\s*"{re.escape(LOG_VIEW)}"')
        self.assertRegex(view_block.group(1), r"\bfilter\s*=\s*local\.platform_job_stdout_filter\b")
        self.assertIn("for job in local.platform_jobs", logs_tf)


class DescribedRunTest(unittest.TestCase):
    def described(self, completed: str | None = "True", **metadata: Any) -> dict[str, Any]:
        conditions = [{"type": "Started", "status": "True"}]
        if completed is not None:
            conditions.append({"type": "Completed", "status": completed})
        labels = {"run.googleapis.com/job": INVITE, "cloud.googleapis.com/location": REGION}
        return {
            "metadata": {
                "name": "a-run",
                "namespace": "123",
                "creationTimestamp": "2026-01-01T12:00:00.123456Z",
                **metadata,
                "labels": {**labels, **metadata.get("labels", {})},
            },
            "status": {"conditions": conditions},
        }

    def test_reads_whether_it_completed(self) -> None:
        for completed, succeeded in (
            ("True", True),
            ("False", False),
            ("Unknown", None),
            (None, None),
        ):
            with self.subTest(completed=completed):
                run = described_run(self.described(completed), PROJECT, REGION, "a-run")
                self.assertEqual((run.job, run.succeeded), (INVITE, succeeded))

    def test_refuses_another_run_job_region_or_project(self) -> None:
        for metadata in (
            {"name": "another-run"},
            {"namespace": "another-project"},
            {"labels": {"cloud.googleapis.com/location": "us-central1"}},
            # Its name begins as a platform job's would, and it is not one.
            {"labels": {"run.googleapis.com/job": f"{INVITE}-copy"}},
        ):
            with self.subTest(metadata=metadata), self.assertRaises(UnverifiedError):
                described_run(self.described(**metadata), PROJECT, REGION, "a-run")


class LoggedEventTest(unittest.TestCase):
    def test_takes_the_one_event_of_this_run(self) -> None:
        issued = line("platform.invitation_issued", a_run(), secret_version="7")
        self.assertEqual(logged_event(entries(issued, issued), a_run()), issued)
        self.assertIsNone(logged_event([], a_run()))

    def test_allows_no_execution_only_before_a_job_knows_its_own(self) -> None:
        run = a_run(succeeded=False)
        for message in ("settings.invalid", "platform.invalid_arguments"):
            early = {"message": message, "invalid_settings": ["--email"]}
            self.assertEqual(logged_event(entries(early), run), early)
        for event in (
            {"message": "platform.refused", "code": "tenant.not_found"},
            {"message": "settings.invalid", "execution_id": None},
            {"message": "settings.invalid", "execution_id": "another-run"},
        ):
            with self.subTest(event=event), self.assertRaises(UnverifiedError):
                logged_event(entries(event), run)

    def test_refuses_an_event_that_does_not_end_this_run(self) -> None:
        run, lost = a_run(), a_run(succeeded=False)
        for event, ended in (
            (line("platform.failed", run), run),
            (line("platform.person_looked_up", run, secret_version="7"), run),
            (line("platform.invitation_issued", lost, secret_version="7"), lost),
            (line("jo@example.com", lost), lost),
        ):
            with self.subTest(event=event), self.assertRaises(UnverifiedError) as refused:
                logged_event(entries(event), ended)
            self.assertNotIn("jo@example.com", str(refused.exception))

    def test_refuses_lines_that_contradict_each_other(self) -> None:
        run = a_run()
        for first, second in (
            [line("platform.invitation_issued", run, secret_version=n) for n in ("7", "8")],
            [line("platform.refused", run, code="tenant.not_found"), line("platform.failed", run)],
        ):
            with self.subTest(second=second), self.assertRaises(UnverifiedError):
                logged_event(entries(first, second), run)


class DecideTest(unittest.TestCase):
    """The story's D5: how a run ended, and the one version that may be read for it."""

    def test_follows_the_outcome_matrix(self) -> None:
        won, lost = a_run(), a_run(succeeded=False)
        issued = "platform.invitation_issued"
        unknown = (Outcome.UNKNOWN, None)
        for run, event, asked, decided in (
            (won, line(issued, won, secret_version="7"), None, (Outcome.OUTPUT, "7")),
            (won, None, "7", (Outcome.OUTPUT, "7")),
            (won, None, None, unknown),
            (won, line(issued, won), None, unknown),
            (won, line(issued, won, secret_version=7), None, unknown),
            (won, line(issued, won, secret_version="7/../8"), None, unknown),
            (lost, None, None, unknown),
            (lost, line("platform.failed", lost), None, unknown),
            # It may not have committed, so only the operator may have its output opened.
            (lost, line("platform.failed", lost, secret_version="7"), None, unknown),
            (lost, line("platform.failed", lost), "7", (Outcome.OUTPUT, "7")),
            (lost, line("platform.refused", lost, code="tenant.not_found"), "7", None),
            (lost, {"message": "platform.invalid_arguments"}, None, None),
            (lost, {"message": "settings.invalid"}, None, None),
            # An earlier attempt of the same run was applied, so it may have an output.
            (lost, line("platform.refused", lost, code="execution.already_applied"), None, unknown),
        ):
            with self.subTest(succeeded=run.succeeded, event=event, asked=asked):
                self.assertEqual(decide(run, event, asked), decided or (Outcome.REFUSED, None))


class ShownTest(unittest.TestCase):
    def test_shows_a_refusal_in_the_forms_the_jobs_write(self) -> None:
        for event, shown in (
            (
                {"code": "identity.sole_remaining", "instead": DISABLE},
                f"code=identity.sole_remaining instead={DISABLE}",
            ),
            (
                {"exception_type": "psycopg.errors.QueryCanceled"},
                "exception_type=psycopg.errors.QueryCanceled",
            ),
            (
                {"invalid_settings": ["--email", "python -I", "/run/roadmaps/platform.json", "PG"]},
                "invalid_settings=--email, python -I, /run/roadmaps/platform.json, PG",
            ),
        ):
            with self.subTest(event=event):
                self.assertEqual(
                    reported({"message": "platform.refused", **event}), f"platform.refused {shown}"
                )

    def test_withholds_anything_else(self) -> None:
        for event in (
            {"code": "a.b\x1b[2J"},
            {"code": "jo@example.com"},
            {"code": ["a.b"]},
            {"instead": "roadmaps-migrate"},
            {"exception_type": "a.b\n"},
            {"invalid_settings": ["--email=jo@example.com"]},
            {"invalid_settings": ["--unknown"]},
            {"invalid_settings": "PGHOST"},
        ):
            with self.subTest(event=event):
                name = next(iter(event))
                self.assertEqual(
                    reported({"message": "platform.refused", "other": "x", **event}),
                    f"platform.refused {name}=(withheld)",
                )

    def test_accepts_only_this_runs_own_output(self) -> None:
        run = a_run()
        own = {"invitation_url": "link", "execution_id": run.name, "command": "invite-admin"}
        self.assertEqual(verified_output(json.dumps(own).encode(), run), own)
        for payload in (
            json.dumps({**own, "execution_id": "another-run"}),
            json.dumps({**own, "command": INVITE}),
            json.dumps([own]),
            json.dumps(own)[:-1],
            "",
        ):
            with self.subTest(payload=payload), self.assertRaises(UnverifiedError) as refused:
                verified_output(payload.encode(), run)
            self.assertNotIn("link", str(refused.exception))


class VersionsTest(unittest.TestCase):
    def test_lists_only_enabled_versions_of_the_output_secret(self) -> None:
        def listed(secret: str, state: str) -> dict[str, str]:
            name = f"projects/123/secrets/{secret}/versions/7"
            return {"name": name, "state": state, "createTime": "2026-01-01T12:00:00Z"}

        output = "platform-operator-output"
        self.assertEqual(
            enabled_versions([listed(output, "ENABLED"), listed(output, "DESTROYED")]),
            [Version("7", CREATED)],
        )
        with self.assertRaises(UnverifiedError):
            enabled_versions([listed("google-client-secret", "ENABLED")])

    def test_offers_only_versions_added_while_the_run_was_going(self) -> None:
        before, first, last, after, later = (
            Version(number, CREATED + timedelta(seconds=seconds))
            for number, seconds in (("5", -1), ("6", 0), ("7", 120), ("8", 121), ("9", 1800))
        )
        versions = [later, after, last, first, before]
        self.assertEqual(candidates(versions, a_run()), [last, first])
        # Cloud Run may leave out when it completed.
        self.assertEqual(
            candidates(versions, replace(a_run(), completed=None)), [after, last, first]
        )

    def test_warns_of_versions_by_number_alone(self) -> None:
        self.assertIsNone(leftover_warning([]))
        warning = leftover_warning([Version("8", CREATED), Version("6", CREATED)])
        self.assertIn("platform-operator-output: 8, 6.", warning or "")


class WithoutSecrets(Cloud):
    """An operator with no right to the secret: any use of it fails the test."""

    def __init__(self, run: Run, event: dict[str, Any] | None = None) -> None:
        super().__init__(PROJECT, REGION)
        self.run = run
        self.logged = event

    def _gcloud(self, doing: str, *_: Any, **__: Any) -> bytes:
        raise AssertionError(f"called gcloud, {doing}")

    def launch(self, *_: Any) -> str:
        return self.run.name

    def completed_run(self, _: str) -> Run:
        if self.run.succeeded is None:
            raise KeyboardInterrupt
        return self.run

    def event(self, run: Run) -> dict[str, Any]:
        if self.logged is None:
            raise UnverifiedError("No line.")
        return self.logged


class WithSecrets(WithoutSecrets):
    """An operator who may read the secret, which holds one other version, 3."""

    def __init__(self, *given: Any, payload: Any = None, destroys: bool = True) -> None:
        super().__init__(*given)
        self.payload = payload
        self.destroys = destroys
        self.used: list[str] = []

    def enabled_versions(self) -> list[Version]:
        self.used.append("list")
        return [Version("3", CREATED - timedelta(days=1)), Version("7", CREATED)]

    def access(self, version: str) -> bytes:
        self.used.append(f"access {version}")
        if self.payload is None:
            raise GcloudError("Refused.")
        return json.dumps(self.payload).encode()

    def destroy(self, version: str) -> bool:
        self.used.append(f"destroy {version}")
        return self.destroys


def a_broken_pipe() -> TextIO:
    """Closing it writes again what could not be, as Python does when it exits."""
    reader, writer = os.pipe()
    os.close(reader)
    return open(writer, "w")


@contextlib.contextmanager
def a_full_pipe() -> Iterator[TextIO]:
    """One that never waits for its reader, so that Python can lose a line without an error."""
    reader, writer = os.pipe()
    os.set_blocking(writer, False)
    with open(reader, "rb"), open(writer, "wb", 0) as raw:
        while raw.write(bytes(4096)) is not None:
            pass
        yield io.TextIOWrapper(raw, write_through=True)


class DriveTest(unittest.TestCase):
    def setUp(self) -> None:
        # An output shown is destroyed with these ignored.
        for number in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            self.addCleanup(signal.signal, number, signal.getsignal(number))

    def driven(
        self, cloud: WithoutSecrets, *resume: str, unread: TextIO | None = None
    ) -> tuple[int, str, str]:
        own = ["--resume", cloud.run.name, *resume] if resume else [cloud.run.job, "--", "--x"]
        options, arguments = parse(["--project", PROJECT, *own])
        with (
            tempfile.TemporaryFile("w+") as shown,
            contextlib.redirect_stdout(unread or shown),
            contextlib.redirect_stderr(io.StringIO()) as err,
        ):
            code = drive(cloud, options, arguments)
            shown.seek(0)
            return code, shown.read(), err.getvalue()

    def test_a_job_without_output_never_uses_the_secret(self) -> None:
        for job in (job for job, event in JOBS.items() if event is None):
            lost = a_run(job, succeeded=False)
            for run, event, code in (
                (a_run(job), None, 0),
                (lost, line("platform.refused", lost, code="person.not_found"), EXIT_REFUSED),
                (lost, {"message": "settings.invalid"}, EXIT_REFUSED),
                (lost, line("platform.failed", lost), EXIT_UNKNOWN),
                (lost, None, EXIT_UNKNOWN),
                (a_run(job, succeeded=None), None, EXIT_INTERRUPTED),
            ):
                with self.subTest(job=job, event=event, code=code):
                    self.assertEqual(self.driven(WithoutSecrets(run, event))[:2], (code, ""))
        code, _, _ = self.driven(WithoutSecrets(a_run(DISABLE)), "--version", "7")
        self.assertEqual(code, EXIT_NOT_STARTED)

    def test_an_output_is_shown_once_then_destroyed(self) -> None:
        run, lost = a_run(), a_run(succeeded=False)
        issued = line("platform.invitation_issued", run, secret_version="7")
        failed = line("platform.failed", lost)
        # What a terminal would act on, in a display name.
        own = {"execution_id": run.name, "command": "invite-admin", "name": "\x1b[2J\x7f\u202e"}
        handled = ["access 7", "destroy 7", "list"]
        for cloud, resume, code, used in (
            (WithSecrets(run, issued, payload=own), (), 0, ["list", *handled]),
            (WithSecrets(run, payload=own), ("--version", "7"), 0, handled),
            # Its link may open nothing, so it is never a success.
            (WithSecrets(lost, failed, payload=own), ("--version", "7"), EXIT_UNKNOWN, handled),
            (
                WithSecrets(run, issued, payload=own, destroys=False),
                (),
                EXIT_NOT_DESTROYED,
                ["list", *handled],
            ),
        ):
            with self.subTest(resume=resume, code=code):
                ended, out, err = self.driven(cloud, *resume)
                self.assertEqual((ended, json.loads(out), cloud.used), (code, own, used))
                self.assertTrue(out.isascii() and out.replace("\n", "").isprintable())
                self.assertEqual("gcloud secrets versions destroy" in err, not cloud.destroys)

    def test_an_output_nobody_could_read_is_never_a_success(self) -> None:
        with contextlib.redirect_stdout(None), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(main(), EXIT_NOT_STARTED)
        run = a_run()
        own = {"execution_id": run.name, "command": "invite-admin"}
        for pipe, destroys, code in (
            (a_broken_pipe, True, EXIT_UNKNOWN),
            (a_full_pipe, True, EXIT_UNKNOWN),
            (a_broken_pipe, False, EXIT_NOT_DESTROYED),
        ):
            cloud = WithSecrets(run, payload=own, destroys=destroys)
            with self.subTest(pipe=pipe.__name__, code=code), pipe() as unread:
                ended, _, err = self.driven(cloud, "--version", "7", unread=unread)
                self.assertEqual((ended, cloud.used), (code, ["access 7", "destroy 7", "list"]))
                self.assertEqual("its output is lost" in err, destroys)
                self.assertEqual("--version 7" in err, not destroys)

    def test_ends_as_it_should_with_nobody_reading_what_it_says(self) -> None:
        cloud = WithSecrets(a_run(succeeded=False), {"message": "settings.invalid"})
        with a_broken_pipe() as err, contextlib.redirect_stderr(err):
            options, arguments = parse(["--project", PROJECT, INVITE, "--", "--x"])
            self.assertEqual(drive(cloud, options, arguments), EXIT_REFUSED)
        with a_broken_pipe() as err, contextlib.redirect_stderr(err):
            with self.assertRaises(SystemExit) as stopped:
                parse([])
            self.assertEqual(stopped.exception.code, EXIT_NOT_STARTED)

    def test_asks_for_an_email_address_or_starts_nothing(self) -> None:
        with contextlib.redirect_stderr(io.StringIO()), a_broken_pipe() as unreadable:
            self.assertEqual(
                prompted_email(io.StringIO(" a@example.com\n")), ["--email", "a@example.com"]
            )
            undecodable = io.TextIOWrapper(io.BytesIO(b"\xff\n"), "utf-8")
            for typed in (io.StringIO("\n"), io.StringIO(""), undecodable, unreadable):
                with self.subTest(typed=typed), self.assertRaises(StopError) as stopped:
                    prompted_email(typed)
                self.assertEqual(stopped.exception.code, EXIT_NOT_STARTED)

    def test_a_fault_of_its_own_is_neither_a_refusal_nor_quoted(self) -> None:
        class Faulty(WithSecrets):
            def completed_run(self, _: str) -> Run:
                raise RuntimeError("jo@example.com")

        code, out, err = self.driven(Faulty(a_run()))
        self.assertEqual((code, out), (EXIT_UNKNOWN, ""))
        self.assertIn(f"--resume {a_run().name}", err)
        self.assertNotIn("jo@example.com", err)

    def test_nothing_else_is_shown_or_destroyed(self) -> None:
        run, lost = a_run(), a_run(succeeded=False)
        issued = line("platform.invitation_issued", run, secret_version="7")
        failed = line("platform.failed", lost)
        refused = line("platform.refused", lost, code="tenant.not_found")
        theirs = {"execution_id": "another-run", "command": "invite-admin", "link": "secret-link"}
        looked = ["list", "access 7", "list"]
        for cloud, code, used, offers in (
            (WithSecrets(run, issued, payload=theirs), EXIT_UNKNOWN, looked, False),
            (WithSecrets(run, issued), EXIT_UNKNOWN, looked, True),
            (WithSecrets(run), EXIT_UNKNOWN, ["list", "list"], True),
            (WithSecrets(lost, failed), EXIT_UNKNOWN, ["list", "list"], True),
            (WithSecrets(lost, refused), EXIT_REFUSED, ["list", "list"], False),
            (WithSecrets(a_run(succeeded=None)), EXIT_INTERRUPTED, ["list"], False),
        ):
            with self.subTest(event=cloud.logged, payload=cloud.payload):
                ended, out, err = self.driven(cloud)
                self.assertEqual((ended, out, cloud.used), (code, "", used))
                self.assertNotIn("secret-link", err)
                self.assertEqual("--version 7" in err, offers)
                # Added before the run, so never offered as its output.
                self.assertNotIn("--version 3", err)


if __name__ == "__main__":
    unittest.main()
