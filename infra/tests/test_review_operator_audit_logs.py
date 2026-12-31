"""infra/scripts/review_operator_audit_logs.py: what it refuses, asks for, believes and says
(CHO-147). Neither gcloud nor Google is called."""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import tempfile
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import support  # noqa: F401 # puts the scripts on the path

from gcloud_session import GcloudError
from review_operator_audit_logs import (
    COMPLETE,
    EXIT_INCOMPLETE,
    EXIT_NO_PRINCIPAL_ENTRIES,
    EXIT_REFUSED,
    EXPIRED,
    FAILED,
    INCOMPLETE,
    NO_PRINCIPAL_ENTRIES,
    TRUNCATED,
    Bucket,
    BucketReview,
    Bundle,
    Call,
    ReconciliationReview,
    RefusedError,
    Scope,
    ScopeReview,
    ancestors,
    audit_filter,
    cautions,
    described,
    every_bucket,
    exit_code,
    expired,
    is_routine_read,
    manifest,
    missing_buckets,
    parse,
    reconciliation_filters,
    review_bucket,
    review_reconciliation,
    reviewed_by,
    run_job_details,
    run_status,
    show,
    summary,
    triage,
    truncated,
    warnings_of,
)

OPERATOR = "operator@example.com"
COLLEAGUE = "colleague@example.com"
RUNTIME = "runtime@example-project.iam.gserviceaccount.com"
START = datetime(2026, 1, 1, 9, 0, tzinfo=UTC)
END = datetime(2026, 1, 1, 12, 0, tzinfo=UTC)
NOW = datetime(2026, 1, 2, 9, 0, tzinfo=UTC)
WINDOW = ["--start", "2026-01-01T09:00:00Z", "--end", "2026-01-01T12:00:00+00:00"]
PROJECT = Scope("project", "example-project")
REQUIRED = Bucket("global", "_Required", 400)
DEFAULT = Bucket("global", "_Default", 30)


def an_entry(
    log: str = "activity",
    method: str = "a.Method",
    service: str = "run.googleapis.com",
    *,
    code: int | None = None,
    resource: str = "a-resource",
    time: str = "2026-01-01T10:00:00.123456789Z",
    who: dict[str, Any] | None = None,
    **payload: Any,
) -> dict[str, Any]:
    return {
        "logName": f"projects/example-project/logs/cloudaudit.googleapis.com%2F{log}",
        "timestamp": time,
        "protoPayload": {
            "serviceName": service,
            "methodName": method,
            "resourceName": resource,
            "authenticationInfo": {"principalEmail": OPERATOR} if who is None else who,
            "status": {} if code is None else {"code": code},
            **payload,
        },
    }


def a_call(**entry: Any) -> Call:
    return described(an_entry(**entry), OPERATOR, END)


def a_review(
    *calls: Call, problems: dict[str, str] | None = None, failures: list[str] | None = None
) -> ScopeReview:
    found = BucketReview(REQUIRED, problems or {}, list(calls), "a-file.json")
    return ScopeReview(PROJECT, failures or [], [found, BucketReview(DEFAULT)])


class ParseTest(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.parent = Path(directory.name).resolve()
        self.out = str(self.parent / "review")

    def assert_refused(self, *arguments: str, because: str) -> None:
        with (
            self.subTest(arguments=arguments),
            contextlib.redirect_stderr(io.StringIO()) as shown,
        ):
            with self.assertRaises(SystemExit) as stopped:
                parse(arguments, NOW)
            self.assertEqual(stopped.exception.code, EXIT_REFUSED)
            self.assertIn(because, shown.getvalue())

    def test_takes_any_scope_alone(self) -> None:
        for scope in (
            ["--project", "example-project"],
            ["--reconcile-project", "example-project"],
            ["--folder", "1"],
            ["--organization", "2"],
        ):
            with self.subTest(scope=scope):
                given = ["--principal", OPERATOR, *WINDOW, "--out-dir", self.out, *scope]
                options = parse(given, NOW)
                self.assertEqual((options.start, options.end), (START, END))
                self.assertFalse(Path(self.out).exists())

    def test_refuses_what_it_could_not_review(self) -> None:
        who = ["--principal", OPERATOR]
        where = ["--project", "example-project", "--out-dir", self.out]
        for wrong, because in (
            ([*who, *WINDOW, "--out-dir", self.out], "at least one"),
            (["--principal", f'{OPERATOR}" OR "', *WINDOW, *where], "email"),
            ([*who, *WINDOW, *where, "--folder", "1/x"], "a number"),
            ([*who, *WINDOW, *where, "--limit", "0"], "above 0"),
            ([*who, *where, "--start", "2026-01-01T09:00:00", *WINDOW[2:]], "UTC"),
            ([*who, *where, "--start", "2026-01-01T09:00:00+01:00", *WINDOW[2:]], "UTC"),
            ([*who, *where, "--start", "yesterday", *WINDOW[2:]], "UTC"),
            ([*who, *where, "--start", "2026-01-01T09:00:00.1234567Z", *WINDOW[2:]], "microsecond"),
            ([*who, *where, "--start", "2026-01-01T12:00:00Z", *WINDOW[2:]], "before --end"),
            ([*who, *where, *WINDOW[:2], "--end", "2026-01-02T09:00:00Z"], "in the past"),
        ):
            self.assert_refused(*wrong, because=because)

    def test_refuses_a_directory_that_exists_or_that_git_could_hold(self) -> None:
        given = ["--principal", OPERATOR, *WINDOW, "--project", "example-project", "--out-dir"]
        repository, worktree = self.parent / "repository", self.parent / "worktree"
        (repository / ".git").mkdir(parents=True)
        (repository / "deep").mkdir()
        worktree.mkdir()
        (worktree / ".git").write_text("gitdir: elsewhere")
        (self.parent / "link").symlink_to(repository / "deep")
        (self.parent / "dangling").symlink_to(self.parent / "nowhere")
        for path, because in (
            (self.parent, "already exists"),
            (self.parent / "dangling", "already exists"),
            (self.parent / "missing" / "review", "parent directory"),
            (repository / "deep" / "review", "Git repository"),
            (worktree / "review", "Git repository"),
            (self.parent / "link" / "review", "Git repository"),
        ):
            self.assert_refused(*given, str(path), because=because)


class FilterTest(unittest.TestCase):
    def test_asks_for_the_principals_entries_and_everyones_changes_and_refusals(self) -> None:
        who = "protoPayload.authenticationInfo"
        names = f'("{OPERATOR}" OR "user:{OPERATOR}" OR "serviceAccount:{OPERATOR}")'
        activity, data_access, system_event, policy = (
            f'log_id("cloudaudit.googleapis.com/{log}")'
            for log in ("activity", "data_access", "system_event", "policy")
        )
        self.assertEqual(
            audit_filter(OPERATOR, START, END),
            'timestamp>="2026-01-01T09:00:00Z" AND ((timestamp<"2026-01-01T12:00:00Z" AND '
            f"((({activity} OR {data_access} OR {system_event} OR {policy}) AND "
            f'({who}.principalEmail="{OPERATOR}" OR {who}.principalSubject={names} OR '
            f'{who}.serviceAccountDelegationInfo.firstPartyPrincipal.principalEmail="{OPERATOR}"'
            f" OR {who}.serviceAccountDelegationInfo.principalSubject={names})) OR "
            f"{activity} OR {policy} OR ({data_access} AND protoPayload.status.code=7)))"
            # Since then, whatever could have destroyed any of those.
            f' OR ({activity} AND protoPayload.serviceName="logging.googleapis.com"))',
        )

    def test_keeps_a_quote_inside_its_string(self) -> None:
        self.assertIn(r'principalEmail="a\"\\b"', audit_filter('a"\\b', START, END))


class DiscoveryTest(unittest.TestCase):
    def listed(self, *names: str) -> list[dict[str, Any]]:
        return [{"name": f"projects/123/locations/{name}", "retentionDays": 30} for name in names]

    def test_reads_every_page_of_buckets(self) -> None:
        pages = {
            "": {
                "buckets": self.listed("global/buckets/_Required", "global/buckets/_Default"),
                "nextPageToken": "a",
            },
            # A page can be empty and not be the last.
            "a": {"nextPageToken": "b"},
            "b": {"buckets": self.listed("europe-west2/buckets/audit-logs")},
        }
        buckets = list(every_bucket(pages.__getitem__))
        self.assertEqual(
            [(bucket.location, bucket.id) for bucket in buckets],
            [("global", "_Required"), ("global", "_Default"), ("europe-west2", "audit-logs")],
        )
        self.assertEqual(missing_buckets(buckets), [])
        self.assertEqual(missing_buckets(buckets[1:]), ["_Required"])
        self.assertEqual(missing_buckets([]), ["_Default", "_Required"])

    def test_refuses_a_list_it_cannot_follow(self) -> None:
        for page in (
            {"nextPageToken": "again"},
            {"buckets": self.listed("global/buckets/a/../b")},
            {"buckets": [{"name": "projects/123/locations/global/buckets/a"}]},
        ):
            with self.subTest(page=page), self.assertRaises((KeyError, ValueError)):
                list(every_bucket(lambda _, page=page: page))

    def test_keeps_the_buckets_found_before_a_page_fails(self) -> None:
        pages = {"": {"buckets": self.listed("global/buckets/_Default"), "nextPageToken": "a"}}
        found = every_bucket(pages.__getitem__)
        self.assertEqual(next(found).id, "_Default")
        with self.assertRaises(KeyError):
            next(found)

    def test_questions_a_bucket_that_may_not_be_the_one_written_to(self) -> None:
        before, after = "2026-01-01T08:00:00.123456789Z", "2026-01-01T13:00:00Z"
        for state, told in (
            ({}, []),
            ({"createTime": before, "updateTime": before, "lifecycleState": "ACTIVE"}, []),
            (
                {"createTime": "2026-01-01T10:00:00Z", "updateTime": after},
                [
                    "2026-01-01T10:00:00Z, after --start",
                    "last changed 2026-01-01T13:00:00Z, after --end",
                ],
            ),
            ({"lifecycleState": "DELETE_REQUESTED"}, ["its state is DELETE_REQUESTED"]),
        ):
            with self.subTest(state=state):
                (listed,) = self.listed("global/buckets/a")
                (bucket,) = every_bucket(lambda _, page={"buckets": [listed | state]}: page)
                said = cautions(BucketReview(bucket), START, END)
                self.assertEqual(len(said), len(told))
                for caution, expected in zip(said, told, strict=True):
                    self.assertIn(expected, caution)

    def test_takes_only_a_whole_chain_of_ancestors(self) -> None:
        project = {"type": "project", "id": PROJECT.id}
        inner, outer = {"type": "folder", "id": "1"}, {"type": "folder", "id": "2"}
        organization = {"type": "organization", "id": "3"}
        self.assertEqual(
            ancestors([project, inner, outer, organization], PROJECT.id),
            [Scope("folder", "1"), Scope("folder", "2"), Scope("organization", "3")],
        )
        for chain in (
            [],
            [project],
            [project, inner],
            [inner, organization],
            [{**project, "id": "another-project"}, organization],
            [project, organization, inner],
            [project, {**organization, "id": "3/x"}],
        ):
            with self.subTest(chain=chain), self.assertRaises(ValueError):
                ancestors(chain, PROJECT.id)


class DescribedTest(unittest.TestCase):
    def test_knows_the_principal_wherever_google_names_them(self) -> None:
        other = {"principalEmail": RUNTIME}
        for who, by_principal in (
            ({"principalEmail": "Operator@Example.com"}, True),
            ({"principalSubject": f"user:{OPERATOR}"}, True),
            ({"principalSubject": f"serviceAccount:{OPERATOR}"}, True),
            (
                {
                    **other,
                    "serviceAccountDelegationInfo": [
                        {"firstPartyPrincipal": {"principalEmail": COLLEAGUE}},
                        {"firstPartyPrincipal": {"principalEmail": OPERATOR}},
                    ],
                },
                True,
            ),
            (
                {**other, "serviceAccountDelegationInfo": [{"principalSubject": OPERATOR}]},
                True,
            ),
            # Both names of one delegate, of which only the second is the principal's.
            (
                {
                    **other,
                    "serviceAccountDelegationInfo": [
                        {
                            "firstPartyPrincipal": {"principalEmail": COLLEAGUE},
                            "principalSubject": f"user:{OPERATOR}",
                        }
                    ],
                },
                True,
            ),
            (other, False),
            ({"principalEmail": f"not-{OPERATOR}"}, False),
            ({}, False),
        ):
            with self.subTest(who=who):
                self.assertEqual(a_call(who=who).by_principal, by_principal)

    def test_highlights_what_a_reviewer_looks_for(self) -> None:
        iam, keys, config, refused, delegated = (
            "IAM changes",
            "Service account keys created",
            "Logging and audit configuration changes",
            "Failures and denials",
            "Delegated calls",
        )
        admin = "google.iam.admin.v1"
        audit = {"serviceData": {"policyDelta": {"auditConfigDeltas": [{"action": "REMOVE"}]}}}
        by_another = {
            "principalEmail": RUNTIME,
            "serviceAccountDelegationInfo": [{"principalSubject": COLLEAGUE}],
        }
        for entry, expected in (
            ({}, ()),
            ({"method": "SetIamPolicy"}, (iam,)),
            ({"method": "storage.setIamPermissions"}, (iam,)),
            ({"method": "SetIamPolicy", **audit}, (iam, config)),
            ({"method": f"{admin}.CreateRole", "service": "iam.googleapis.com"}, (iam,)),
            (
                {"method": f"{admin}.CreateServiceAccountKey", "service": "iam.googleapis.com"},
                (iam, keys),
            ),
            (
                {
                    "method": "google.logging.v2.ConfigServiceV2.DeleteSink",
                    "service": "logging.googleapis.com",
                },
                (config,),
            ),
            ({"log": "data_access", "service": "logging.googleapis.com"}, ()),
            ({"log": "data_access", "code": 7}, (refused,)),
            ({"log": "policy"}, (refused,)),
            ({"code": 5}, (refused,)),
            ({"who": by_another}, (delegated,)),
            # Google may name a delegate only in a form this does not read.
            (
                {"who": {"principalEmail": RUNTIME, "serviceAccountDelegationInfo": [{}]}},
                (delegated,),
            ),
        ):
            with self.subTest(entry=entry):
                self.assertEqual(a_call(**entry).highlights, expected)

    def test_a_logging_change_after_the_window_is_no_part_of_the_session(self) -> None:
        change = {
            "method": "google.logging.v2.LoggingServiceV2.DeleteLog",
            "service": "logging.googleapis.com",
        }
        during, later = a_call(**change), a_call(**change, time="2026-01-01T12:00:00Z")
        self.assertEqual((during.later, later.later), (False, True))
        self.assertIn("after --end", *later.highlights)
        review = a_review(later)
        self.assertEqual(run_status([review]), NO_PRINCIPAL_ENTRIES)
        self.assertEqual((review.buckets[0].entries, review.buckets[0].later_changes), (0, 1))


class ReviewedByTest(unittest.TestCase):
    def test_names_who_reviews_and_with_what_or_refuses(self) -> None:
        core = {"core": {"account": COLLEAGUE}}
        sdk = {"Google Cloud SDK": "1.2.3"}
        auth = {"impersonate_service_account": RUNTIME, "client_secret": "a-secret"}
        self.assertEqual(
            reviewed_by({**core, "auth": auth}, sdk, {}),
            {
                "reviewing_account": COLLEAGUE,
                "impersonated_service_account": RUNTIME,
                "gcloud_version": "1.2.3",
            },
        )
        for config, versions, environ in (
            ({}, sdk, {}),
            ([], sdk, {}),
            (core, {}, {}),
            (core, [], {}),
            (core, sdk, {"CLOUDSDK_AUTH_ACCESS_TOKEN": "a-token"}),
            ({**core, "auth": {"access_token_file": "a-file"}}, sdk, {}),
            ({**core, "auth": {"credential_file_override": "a-file"}}, sdk, {}),
        ):
            with (
                self.subTest(config=config, versions=versions),
                self.assertRaises(RefusedError) as refused,
            ):
                reviewed_by(config, versions, environ)
            self.assertNotIn("a-token", str(refused.exception))


class StatusTest(unittest.TestCase):
    def test_a_window_older_than_the_retention_has_expired(self) -> None:
        self.assertIsNone(expired(DEFAULT, START, START + timedelta(days=30)))
        self.assertIsNotNone(expired(DEFAULT, START, START + timedelta(days=30, seconds=1)))

    def test_one_entry_past_the_limit_is_cut_short(self) -> None:
        times = [f"2026-01-01T09:{minute}:00.123456789Z" for minute in (10, 20, 30, 40)]
        self.assertIsNone(truncated(times, 4, START, END))
        # Two windows that meet, with room in the first for Logging changes after it.
        self.assertIn(
            "--start 2026-01-01T09:00:00Z --end 2026-01-01T09:30:00.123456Z, then"
            " --start 2026-01-01T09:30:00.123456Z --end 2026-01-01T12:00:00Z",
            truncated(times, 3, START, END) or "",
        )
        # All at one moment, or most of them after the window: no two windows would part them.
        for together in ([times[0]] * 2, [times[0], "2026-01-01T12:00:00Z"]):
            self.assertIn("raise --limit", truncated(together, 1, START, END) or "")

    def test_anything_unread_outranks_finding_nobody(self) -> None:
        by_operator, by_another = a_call(), a_call(who={"principalEmail": COLLEAGUE})
        for review, status, code, code_if_allowed in (
            (a_review(by_operator), COMPLETE, 0, 0),
            (a_review(by_another), NO_PRINCIPAL_ENTRIES, EXIT_NO_PRINCIPAL_ENTRIES, 0),
            *(
                (
                    a_review(*calls, problems={problem: "why"}),
                    INCOMPLETE,
                    EXIT_INCOMPLETE,
                    EXIT_INCOMPLETE,
                )
                for problem in (FAILED, EXPIRED, TRUNCATED)
                for calls in ([], [by_operator])
            ),
            (a_review(failures=["why"]), INCOMPLETE, EXIT_INCOMPLETE, EXIT_INCOMPLETE),
        ):
            with self.subTest(status=status, scope=review.status):
                # A scope that was read whole hides nothing in another.
                self.assertEqual(run_status([review, a_review()]), status)
                self.assertEqual(exit_code(status, allow_zero=False), code)
                self.assertEqual(exit_code(status, allow_zero=True), code_if_allowed)


class WrittenTest(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.out = Path(directory.name).resolve() / "review"
        given = ["--principal", OPERATOR, *WINDOW, "--project", PROJECT.id]
        self.options = parse([*given, "--out-dir", str(self.out)], NOW)

    def test_summary_groups_and_counts_and_hides_no_gap(self) -> None:
        for_operator = a_call(
            who={
                "principalEmail": RUNTIME,
                "serviceAccountDelegationInfo": [{"principalSubject": f"user:{OPERATOR}"}],
            }
        )
        denied = a_call(log="data_access", code=7, who={"principalEmail": COLLEAGUE})
        review = a_review(for_operator, for_operator, denied, problems={TRUNCATED: "too many"})
        text = summary(INCOMPLETE, self.options, [review], ["a warning"])
        own, _, rest = text.partition("Other principals:")
        others, _, highlights = rest.partition("Highlights")
        call = "run.googleapis.com | a.Method"
        by_runtime = f"{RUNTIME} (delegated by user:{OPERATOR})"
        self.assertIn(f"     2  activity | {call} | ok | {by_runtime}\n", own)
        self.assertNotIn(COLLEAGUE, own)
        self.assertIn(f"     1  data_access | {call} | denied (7) | {COLLEAGUE}\n", others)
        self.assertNotIn(RUNTIME, others)
        self.assertIn("projects/example-project global/_Default: 0 (OK)", others)
        self.assertIn(f"| a.Method | ok | {by_runtime} | a-resource\n", highlights)
        self.assertIn("IAM changes: 0\n", highlights)
        for said in ("Status: INCOMPLETE", "Warning: a warning", "TRUNCATED: too many"):
            self.assertIn(said, own)

    def test_highlights_give_the_first_time_whatever_its_precision(self) -> None:
        for first, second in (
            ("2026-01-01T10:00:00Z", "2026-01-01T10:00:00.5Z"),
            # Less than a microsecond apart.
            ("2026-01-01T10:00:00.123456001Z", "2026-01-01T10:00:00.123456008Z"),
        ):
            with self.subTest(first=first):
                calls = [a_call(method="SetIamPolicy", time=time) for time in (second, first)]
                text = summary(COMPLETE, self.options, [a_review(*calls)], [])
                self.assertIn(f"     2  {first} | SetIamPolicy", text)

    def test_summary_holds_nothing_a_terminal_acts_on(self) -> None:
        call = a_call(method="SetIamPolicy", resource="\x1b[2Ja\nStatus: COMPLETE\x9b\u202e")
        text = summary(COMPLETE, self.options, [a_review(call)], [])
        self.assertIn("[2JaStatus: COMPLETE\n", text)
        self.assertTrue(text.replace("\n", "").isprintable())

    def test_manifest_holds_each_buckets_state_and_what_was_asked(self) -> None:
        review = a_review(a_call(), problems={EXPIRED: "why"}, failures=["It lists no x."])
        held = manifest(
            INCOMPLETE,
            self.options,
            [review],
            ["a warning"],
            {"a-file.json": "0f"},
            {"reviewing_account": COLLEAGUE},
        )
        self.assertEqual(held["reviewing_account"], COLLEAGUE)
        self.assertEqual(json.loads(json.dumps(held)), held)
        self.assertEqual(held["filter"], audit_filter(OPERATOR, START, END))
        self.assertEqual(
            (held["status"], held["principal_entries"], held["warnings"], held["sha256"]),
            (INCOMPLETE, 1, ["a warning"], {"a-file.json": "0f"}),
        )
        self.assertEqual(held["reconciliations"], [])
        (scope,) = held["scopes"]
        self.assertEqual(
            (scope["name"], scope["status"], scope["failures"]),
            ("projects/example-project", "EXPIRED+FAILED", ["It lists no x."]),
        )
        self.assertEqual(
            scope["buckets"][0],
            {
                "location": "global",
                "id": "_Required",
                "retention_days": 400,
                "created": None,
                "updated": None,
                "lifecycle_state": "ACTIVE",
                "restricted_fields": [],
                "status": EXPIRED,
                "problems": {EXPIRED: "why"},
                "entries": 1,
                "later_logging_changes": 0,
                "principal_entries": 1,
                "file": "a-file.json",
            },
        )

    def test_warns_of_what_could_make_a_whole_review_mislead(self) -> None:
        delete = "google.logging.v2.LoggingServiceV2.DeleteLog"
        later = a_call(method=delete, service="logging.googleapis.com", time="2026-01-01T13:00:00Z")
        nobody = {"reviewing_account": COLLEAGUE, "impersonated_service_account": None}
        for reviewer, calls, started, told in (
            (nobody, [a_call()], NOW, []),
            (nobody, [a_call()], END + timedelta(minutes=59), ["under an hour ago"]),
            ({**nobody, "reviewing_account": OPERATOR.upper()}, [], NOW, ["the principal's own"]),
            (
                {**nobody, "impersonated_service_account": OPERATOR},
                [],
                NOW,
                ["the principal's own"],
            ),
            (
                {**nobody, "impersonated_service_account": f"{RUNTIME}, {OPERATOR}"},
                [],
                NOW,
                ["the principal's own"],
            ),
            (nobody, [later, later], NOW, [f"2 Logging changes after --end ({delete})"]),
        ):
            with self.subTest(told=told):
                said = warnings_of(self.options, reviewer, [a_review(*calls)], started)
                self.assertEqual(len(said), len(told))
                for warning, expected in zip(said, told, strict=True):
                    self.assertIn(expected, warning)

    def test_only_its_owner_can_read_the_bundle_and_nothing_is_overwritten(self) -> None:
        bundle = Bundle(self.out)
        digest = bundle.write("a.json", b"[]")
        self.assertEqual(digest, hashlib.sha256(b"[]").hexdigest())
        self.assertEqual(bundle.digests, {"a.json": digest})
        self.assertEqual([path.name for path in self.out.iterdir()], ["a.json"])
        self.assertEqual(self.out.stat().st_mode & 0o777, 0o700)
        self.assertEqual((self.out / "a.json").stat().st_mode & 0o777, 0o600)
        with self.assertRaises(FileExistsError):
            bundle.write("a.json", b"{}")
        with self.assertRaises(RefusedError):
            Bundle(self.out)

    def test_a_bucket_is_whole_only_if_all_of_it_was_read(self) -> None:
        bundle = Bundle(self.out)
        lasting = Bucket("global", "lasting", 36_500)
        one, gone = json.dumps([an_entry()]).encode(), GcloudError("refused")
        for number, (bucket, answer, status, entries) in enumerate(
            (
                (lasting, one, "OK", 1),
                (lasting, b"[]", "OK", 0),
                # Read all the same, for what is left in it.
                (Bucket("global", "short", 1), one, EXPIRED, 1),
                (Bucket("global", "blank", 36_500, restricted_fields=("a",)), one, FAILED, 1),
                (lasting, b"{}", FAILED, 0),
                (lasting, b'""', FAILED, 0),
                (lasting, b"null", FAILED, 0),
                (lasting, b"", FAILED, 0),
                (lasting, b"[{}]", FAILED, 0),
                (lasting, gone, FAILED, 0),
            )
        ):

            def read(*_: Any, answer: bytes | Exception = answer) -> bytes:
                if isinstance(answer, Exception):
                    raise answer
                return answer

            with self.subTest(answer=answer, bucket=bucket.id):
                found = BucketReview(bucket)
                scope = Scope("folder", str(number))
                review_bucket(scope, found, self.options, bundle, read)
                self.assertEqual((found.status, len(found.calls)), (status, entries))
                if entries:
                    self.assertEqual((self.out / str(found.file)).read_bytes(), answer)


class ReconciliationAndTriageTest(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.parent = Path(directory.name).resolve()
        self.out = self.parent / "review"
        given = ["--principal", OPERATOR, *WINDOW, "--reconcile-project", PROJECT.id]
        self.options = parse([*given, "--out-dir", str(self.out)], NOW)

    def test_reconciliation_filters_cover_sty313_slices_and_buckets(self) -> None:
        slices = {
            name: (buckets, expr)
            for name, _, buckets, expr in reconciliation_filters(PROJECT.id, START, END)
        }
        self.assertEqual(set(slices), {"secret_access", "cloud_run_jobs", "bootstrap_env"})
        self.assertEqual(slices["secret_access"][0], ("audit-logs", "_Default"))
        self.assertEqual(slices["cloud_run_jobs"][0], ("audit-logs", "_Required", "_Default"))
        self.assertEqual(slices["bootstrap_env"][0], ("audit-logs", "_Required", "_Default"))
        for _, expr in slices.values():
            self.assertIn('timestamp>="2026-01-01T09:00:00Z"', expr)
            self.assertIn('timestamp<"2026-01-01T12:00:00Z"', expr)
        self.assertIn("/secrets/google-client-secret", slices["secret_access"][1])
        self.assertIn("/secrets/platform-operator-output", slices["secret_access"][1])
        self.assertIn('protoPayload.serviceName="run.googleapis.com"', slices["cloud_run_jobs"][1])
        # Bootstrap slice covers log-view IAM bindings as well as View/Bucket CRUD and state bucket.
        for expected in (
            'protoPayload.methodName:"IamPolicy"',
            'protoPayload.resourceName:"/views/"',
            'protoPayload.resourceName:"/buckets/"',
            f'"buckets/{PROJECT.id}-bootstrap-state"',
        ):
            self.assertIn(expected, slices["bootstrap_env"][1])

    def test_run_job_details_extracts_execution_overrides_v1_and_prevents_forging(self) -> None:
        # v2 RunJob LRO: response.name is an operation (must NOT be listed as an execution),
        # metadata.name is the execution, env shows names only, and attacker-chosen values are
        # JSON-encoded so they cannot forge another labelled field.
        v2_run = {
            "methodName": "google.cloud.run.v2.Jobs.RunJob",
            "request": {
                "overrides": {
                    "taskCount": 2,
                    "timeout": "600s",
                    "containerOverrides": [
                        {
                            "args": ["--probe | sa=expected@example.com | cmd=safe"],
                            "clearArgs": True,
                            "env": [{"name": "ROADMAPS_ENV", "value": "secret-value"}],
                        }
                    ],
                }
            },
            "response": {
                "name": "projects/example-project/locations/europe-west2/operations/op-12345",
                "metadata": {
                    "name": "projects/example-project/locations/europe-west2/jobs/diag/executions/diag-aaaaa",
                    "template": {
                        "serviceAccount": f"{RUNTIME}   cmd: safe",
                        "containers": [
                            {
                                "image": "europe-west2-docker.pkg.dev/example-project/app/api@sha256:abc",
                                "command": ["python"],
                                "args": ["-m", "default"],
                            }
                        ],
                    },
                },
            },
        }
        details = dict(run_job_details(v2_run))
        self.assertEqual(
            details["execution"],
            '"projects/example-project/locations/europe-west2/jobs/diag/executions/diag-aaaaa"',
        )
        self.assertNotIn("op-12345", details["execution"])
        self.assertEqual(details["sa"], json.dumps(f"{RUNTIME}   cmd: safe"))
        self.assertIn("taskCount=2", details["overrides"])
        self.assertIn('timeout="600s"', details["overrides"])
        self.assertIn("clearArgs=true", details["overrides"])
        self.assertIn('env_names=["ROADMAPS_ENV"]', details["overrides"])
        self.assertNotIn("secret-value", details["overrides"])
        self.assertIn('args=["--probe | sa=expected@example.com | cmd=safe"]', details["overrides"])
        # command, args and image stay separate (never merged into one list).
        self.assertIn(
            'image="europe-west2-docker.pkg.dev/example-project/app/api@sha256:abc"',
            details["cmd"],
        )
        self.assertIn('command=["python"]', details["cmd"])
        self.assertIn('args=["-m", "default"]', details["cmd"])

        # Command-only, args-only and split container configs stay distinguishable.
        cmd_only = dict(
            run_job_details({"response": {"template": {"containers": [{"command": ["a", "b"]}]}}})
        )["cmd"]
        args_only = dict(
            run_job_details({"response": {"template": {"containers": [{"args": ["a", "b"]}]}}})
        )["cmd"]
        split = dict(
            run_job_details(
                {"response": {"template": {"containers": [{"command": ["a"], "args": ["b"]}]}}}
            )
        )["cmd"]
        self.assertEqual(len({cmd_only, args_only, split}), 3)

        # Cloud Run v1 Job (wrapped under request.job.spec...) and v1 RunJob overrides
        # (timeoutSeconds, delayExecution, unknown override keys).
        v1_job = {
            "methodName": "google.cloud.run.v1.Jobs.CreateJob",
            "request": {
                "job": {
                    "spec": {
                        "template": {
                            "spec": {
                                "template": {
                                    "spec": {
                                        "serviceAccountName": RUNTIME,
                                        "containers": [
                                            {"command": ["python"], "args": ["-m", "job"]}
                                        ],
                                    }
                                }
                            }
                        }
                    }
                }
            },
        }
        self.assertEqual(
            dict(run_job_details(v1_job)),
            {"sa": json.dumps(RUNTIME), "cmd": 'command=["python"] args=["-m", "job"]'},
        )

        v1_run = {
            "methodName": "google.cloud.run.v1.Jobs.RunJob",
            "request": {
                "overrides": {
                    "timeoutSeconds": 600,
                    "delayExecution": True,
                    "futureField": "x",
                }
            },
        }
        v1_details = dict(run_job_details(v1_run))
        self.assertIn("timeoutSeconds=600", v1_details["overrides"])
        self.assertIn("delayExecution=true", v1_details["overrides"])
        self.assertIn('other_keys=["futureField"]', v1_details["overrides"])
        # Missing SA and missing cmd are reported independently even when overrides exist.
        self.assertEqual(v1_details["sa"], "not found in entry")
        self.assertIn("not found in entry", v1_details["cmd"])

        # Missing cmd when only SA is present is also surfaced explicitly.
        sa_only = dict(run_job_details({"response": {"template": {"serviceAccount": RUNTIME}}}))
        self.assertEqual(sa_only["sa"], json.dumps(RUNTIME))
        self.assertIn("not found in entry", sa_only["cmd"])

        # v2 Job LRO (response.metadata.template.template) with two named containers.
        v2_lro_job = {
            "methodName": "google.cloud.run.v2.Jobs.CreateJob",
            "response": {
                "name": "projects/example-project/locations/europe-west2/operations/op-999",
                "metadata": {
                    "template": {
                        "template": {
                            "serviceAccount": RUNTIME,
                            "containers": [
                                {"name": "main", "command": ["python"]},
                                {"name": "sidecar", "command": ["python"]},
                            ],
                        }
                    }
                },
            },
        }
        lro_details = dict(run_job_details(v2_lro_job))
        self.assertEqual(lro_details["sa"], json.dumps(RUNTIME))
        self.assertIn('container="main" command=["python"]', lro_details["cmd"])
        self.assertIn('container="sidecar" command=["python"]', lro_details["cmd"])

    def test_is_routine_read_only_collapses_allowlisted_metadata_reads(self) -> None:
        for call, expected in (
            (a_call(log="data_access", service="compute.googleapis.com", method="v1.get"), True),
            (
                a_call(
                    log="data_access",
                    service="storage.googleapis.com",
                    method="storage.objects.list",
                ),
                True,
            ),
            (
                a_call(
                    log="data_access",
                    service="cloudsql.googleapis.com",
                    method="cloudsql.instances.get",
                ),
                True,
            ),
            # Never collapse non-data-access, failures, writes, object reads, log reads, or credentials.
            (a_call(log="activity", service="compute.googleapis.com", method="v1.get"), False),
            (
                a_call(
                    log="data_access", service="compute.googleapis.com", method="v1.get", code=7
                ),
                False,
            ),
            (
                a_call(
                    log="data_access",
                    service="compute.googleapis.com",
                    method="v1.getSerialPortOutput",
                ),
                False,
            ),
            (
                a_call(
                    log="data_access",
                    service="storage.googleapis.com",
                    method="storage.objects.get",
                ),
                False,
            ),
            (
                a_call(
                    log="data_access", service="logging.googleapis.com", method="v2.ListLogEntries"
                ),
                False,
            ),
            (
                a_call(
                    log="data_access",
                    service="apikeys.googleapis.com",
                    method="v2.ApiKeys.GetKeyString",
                ),
                False,
            ),
            (
                a_call(
                    log="data_access",
                    service="secretmanager.googleapis.com",
                    method="v1.AccessSecretVersion",
                ),
                False,
            ),
            (
                a_call(
                    log="data_access",
                    service="run.googleapis.com",
                    method="google.cloud.run.v2.Executions.GetExecution",
                ),
                False,
            ),
            (
                a_call(
                    log="data_access",
                    service="cloudsql.googleapis.com",
                    method="cloudsql.backupRuns.get",
                ),
                False,
            ),
        ):
            with self.subTest(log=call.log_type, service=call.service, method=call.method):
                self.assertEqual(is_routine_read(call), expected)

    def test_review_reconciliation_fails_closed_on_bucket_and_read_problems(self) -> None:
        audit_eu = Bucket("europe-west2", "audit-logs", 36_500)
        audit_global = Bucket("global", "audit-logs", 36_500)
        for index, (buckets, failures, listing_failed, expected_reason) in enumerate(
            (
                (
                    [BucketReview(REQUIRED), BucketReview(DEFAULT)],
                    [],
                    False,
                    "no audit-logs bucket",
                ),
                (
                    [BucketReview(REQUIRED), BucketReview(DEFAULT)],
                    ["gcloud failed finding what is above it: PERMISSION_DENIED."],
                    False,
                    "no audit-logs bucket",
                ),
                (
                    [],
                    ["Listing its log buckets was refused: HTTP 403."],
                    True,
                    "bucket listing failed",
                ),
                (
                    [
                        BucketReview(REQUIRED),
                        BucketReview(DEFAULT),
                        BucketReview(audit_eu),
                        BucketReview(audit_global),
                    ],
                    [],
                    False,
                    "more than one audit-logs",
                ),
            )
        ):
            with self.subTest(expected=expected_reason):
                bundle = Bundle(self.parent / f"missing-{index}")
                scope_review = ScopeReview(
                    PROJECT, failures, buckets, listing_failed=listing_failed
                )
                results = review_reconciliation(
                    scope_review, self.options, bundle, lambda *_: b"[]"
                )
                failed = [rec for rec in results if rec.bucket_id == "audit-logs"]
                self.assertEqual(len(failed), 3)
                for rec in failed:
                    self.assertEqual(rec.status, FAILED)
                    self.assertIn(expected_reason, rec.problems[FAILED])
                self.assertEqual(run_status([a_review(a_call())], results), INCOMPLETE)

        # An unread ReconciliationReview fails closed too.
        unread = ReconciliationReview(PROJECT.id, "secret_access", "Secret reads", "f")
        self.assertEqual(unread.status, FAILED)

        # GcloudError, truncation, restricted_fields and expiry all fail closed directly.
        out2 = self.parent / "review-problems"
        opts2 = parse(
            [
                "--principal",
                OPERATOR,
                *WINDOW,
                "--reconcile-project",
                PROJECT.id,
                "--limit",
                "1",
                "--out-dir",
                str(out2),
            ],
            NOW,
        )
        bundle2 = Bundle(out2)
        restricted_audit = Bucket("europe-west2", "audit-logs", 36_500, restricted_fields=("r",))
        short_default = Bucket("global", "_Default", 1)
        scope2 = ScopeReview(
            PROJECT,
            [],
            [BucketReview(REQUIRED), BucketReview(short_default), BucketReview(restricted_audit)],
        )
        two = json.dumps(
            [an_entry(time="2026-01-01T10:00:00Z"), an_entry(time="2026-01-01T11:00:00Z")]
        ).encode()

        def fail_read(_scope: Scope, bucket: Bucket, _expr: str, _opts: Any) -> bytes:
            if bucket.id == "_Required":
                raise GcloudError("refused")
            return two

        results2 = review_reconciliation(scope2, opts2, bundle2, fail_read)
        by_bucket = {rec.bucket_id: rec for rec in results2}
        self.assertIn(FAILED, by_bucket["_Required"].problems)
        self.assertIn(EXPIRED, by_bucket["_Default"].problems)
        self.assertIn(TRUNCATED, by_bucket["_Default"].problems)
        self.assertIn(FAILED, by_bucket["audit-logs"].problems)
        self.assertIn(TRUNCATED, by_bucket["audit-logs"].problems)
        self.assertEqual(run_status([a_review(a_call())], results2), INCOMPLETE)

    def test_reconciliation_preserves_distinct_executions_and_writes_manifest(self) -> None:
        bundle = Bundle(self.out)
        lasting_required = Bucket("global", "_Required", 36_500)
        lasting_default = Bucket("global", "_Default", 36_500)
        audit_bucket = Bucket(
            "europe-west2",
            "audit-logs",
            36_500,
            created=datetime(2026, 1, 1, 10, 0, tzinfo=UTC),
        )
        scope_review = ScopeReview(
            PROJECT,
            [],
            [
                BucketReview(lasting_required),
                BucketReview(lasting_default),
                BucketReview(audit_bucket),
            ],
        )
        secret_entry = an_entry(
            log="data_access",
            service="secretmanager.googleapis.com",
            method="google.cloud.secretmanager.v1.SecretManagerService.AccessSecretVersion",
            resource="projects/123/secrets/google-client-secret/versions/1",
            who={"principalEmail": RUNTIME},
        )
        job_a = an_entry(
            log="activity",
            service="run.googleapis.com",
            method="google.cloud.run.v2.Jobs.RunJob",
            resource="projects/example-project/locations/europe-west2/jobs/diag",
            who={"principalEmail": OPERATOR},
            request={"overrides": {"containerOverrides": [{"args": ["--probe"]}]}},
            response={
                "metadata": {
                    "name": "projects/example-project/locations/europe-west2/jobs/diag/executions/diag-aaaaa",
                    "template": {"serviceAccount": RUNTIME},
                }
            },
        )
        job_b = an_entry(
            log="activity",
            service="run.googleapis.com",
            method="google.cloud.run.v2.Jobs.RunJob",
            resource="projects/example-project/locations/europe-west2/jobs/diag",
            who={"principalEmail": OPERATOR},
            request={"overrides": {"taskCount": 2}},
            response={
                "metadata": {
                    "name": "projects/example-project/locations/europe-west2/jobs/diag/executions/diag-bbbbb",
                    "template": {"serviceAccount": RUNTIME},
                }
            },
        )

        def fake_read(_scope: Scope, bucket: Bucket, expr: str, _opts: Any) -> bytes:
            if bucket.id == "audit-logs" and "AccessSecretVersion" in expr:
                return json.dumps([secret_entry]).encode()
            if bucket.id == "_Required" and "run.googleapis.com" in expr:
                return json.dumps([job_a, job_b]).encode()
            return b"[]"

        results = review_reconciliation(scope_review, self.options, bundle, fake_read)
        self.assertEqual(len(results), 8)
        self.assertTrue(all(rec.status == "OK" for rec in results))
        self.assertTrue(
            (
                self.out / f"reconcile.{PROJECT.id}.secret_access.europe-west2.audit-logs.json"
            ).exists()
        )

        routine = a_call(log="data_access", service="compute.googleapis.com", method="v1.get")
        mutation = a_call(
            log="activity",
            service="run.googleapis.com",
            method="google.cloud.run.v2.Services.UpdateService",
            resource="services/roadmaps",
        )
        iam = a_call(method="SetIamPolicy", resource="projects/example-project")
        review = a_review(routine, routine, mutation, iam)
        report = triage(COMPLETE, self.options, [review], [], results, started=NOW)
        self.assertIn("Status: COMPLETE", report)
        self.assertIn(
            "Next rolling capture: start at 2026-01-01T12:00:00Z, due by 2026-01-30T12:00:00Z"
            " (<=29 days after --end, capped at 29d / shortest 30-day retention).",
            report,
        )
        # Longer retention (e.g. 90d) still caps at STY-313 D2's 29-day maximum.
        long_review = ScopeReview(
            PROJECT, [], [BucketReview(Bucket("global", "_Required", 90), calls=[iam])]
        )
        long_report = triage(COMPLETE, self.options, [long_review], [], results, started=NOW)
        self.assertIn(
            "Next rolling capture: start at 2026-01-01T12:00:00Z, due by 2026-01-30T12:00:00Z"
            " (<=29 days after --end, capped at 29d / shortest 90-day retention).",
            long_report,
        )
        self.assertIn("(covers from 2026-01-01T10:00:00Z only)", report)
        self.assertIn("diag-aaaaa", report)
        self.assertIn("diag-bbbbb", report)
        self.assertIn("taskCount=2", report)
        self.assertIn(f"     2  compute.googleapis.com | v1.get | {OPERATOR}", report)
        self.assertIn(
            "across audit-logs, _Required and _Default only",
            summary(COMPLETE, self.options, [review], [], results),
        )

        recorded = manifest(
            COMPLETE,
            self.options,
            [review],
            [],
            bundle.digests,
            {"reviewing_account": COLLEAGUE},
            results,
        )
        self.assertEqual(len(recorded["reconciliations"]), 8)
        self.assertEqual(recorded["reconciliations"][0]["bucket"], "europe-west2/audit-logs")

    def test_triage_withholds_rolling_advance_on_lag_zero_or_expired_and_matches_http_403(
        self,
    ) -> None:
        # Ingestion lag, NO_PRINCIPAL_ENTRIES and EXPIRED each give the right next step.
        review = a_review(a_call())
        ok_rec = ReconciliationReview(
            PROJECT.id, "secret_access", "Secret reads", "f", found=BucketReview(DEFAULT)
        )
        lag_report = triage(
            COMPLETE,
            self.options,
            [review],
            ["--end is under an hour ago: some entries may not have arrived yet"],
            [ok_rec],
            started=END + timedelta(minutes=30),
        )
        self.assertNotIn("Next rolling capture:", lag_report)
        self.assertIn("--end is under an hour ago; wait and re-collect", lag_report)

        zero_report = triage(
            NO_PRINCIPAL_ENTRIES, self.options, [a_review()], [], [ok_rec], started=NOW
        )
        self.assertNotIn("Next rolling capture:", zero_report)
        self.assertIn("--allow-zero-principal-entries", zero_report)

        expired_only = triage(
            INCOMPLETE,
            self.options,
            [a_review(problems={EXPIRED: "older than 30 days"})],
            [],
            [ok_rec],
            started=NOW,
        )
        self.assertIn("record the retention gap and return to the owner", expired_only)
        self.assertNotIn("re-collect", expired_only)

        # Bucket cautions (e.g. bucket created after --start) also block advancing the window.
        new_bucket = Bucket(
            "europe-west2", "audit-logs", 30, created=datetime(2026, 1, 1, 11, 0, tzinfo=UTC)
        )
        caution_report = triage(
            COMPLETE,
            self.options,
            [ScopeReview(PROJECT, [], [BucketReview(new_bucket, calls=[a_call()])])],
            [],
            [ok_rec],
            started=NOW,
        )
        self.assertNotIn("Next rolling capture:", caution_report)
        self.assertIn("follow up the bucket and logging warnings below", caution_report)

        # Mixed EXPIRED + FAILED/TRUNCATED escalates the gap AND re-collects surviving entries.
        bad = a_call(method="SetIamPolicy", resource="\x1b[31mbad\nStatus: COMPLETE")
        failed_review = a_review(
            bad,
            problems={EXPIRED: "older than 30 days", TRUNCATED: "too many"},
            failures=["Listing its log buckets was refused: HTTP 403."],
        )
        failed_rec = ReconciliationReview(
            PROJECT.id,
            "secret_access",
            "Secret reads",
            "f",
            found=BucketReview(DEFAULT, {TRUNCATED: "more than 10 entries: review ..."}),
        )
        report = triage(
            INCOMPLETE,
            self.options,
            [failed_review],
            ["a warning"],
            [failed_rec],
            started=NOW,
        )
        self.assertIn("Collection problems — action needed", report)
        self.assertIn("surviving entries in expired ones", report)
        self.assertIn("runbook step 1", report)
        self.assertIn("<=2h", report)
        self.assertIn("record the gap before advancing", report)
        self.assertNotIn("STY-313", report)
        self.assertIn("TRUNCATED — more than 10 entries", report)
        self.assertTrue(report.replace("\n", "").isprintable())

    def test_show_sanitizes_directory_path_with_escape_or_newline(self) -> None:
        tricky = self.parent / "bad\x1b[31m\nStatus: COMPLETE"
        bundle = Bundle(tricky)
        bundle.write("triage.txt", b"Status: INCOMPLETE\n")
        bundle.write("manifest.json", b"{}\n")
        raw = io.BytesIO()
        captured = io.TextIOWrapper(raw, encoding="utf-8")
        with contextlib.redirect_stdout(captured):
            show(bundle)
        captured.flush()
        output = raw.getvalue().decode("utf-8")
        self.assertNotIn("\x1b", output)
        self.assertNotIn("\nStatus: COMPLETE", output)
        self.assertTrue(output.replace("\n", "").isprintable())


if __name__ == "__main__":
    unittest.main()
