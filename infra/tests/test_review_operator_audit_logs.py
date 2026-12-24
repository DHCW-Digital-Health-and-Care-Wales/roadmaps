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
    Scope,
    ScopeReview,
    ancestors,
    audit_filter,
    described,
    every_bucket,
    exit_code,
    expired,
    manifest,
    missing_buckets,
    parse,
    run_status,
    summary,
    truncated,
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
    who: dict[str, Any] | None = None,
    **payload: Any,
) -> dict[str, Any]:
    return {
        "logName": f"projects/example-project/logs/cloudaudit.googleapis.com%2F{log}",
        "timestamp": "2026-01-01T10:00:00.123456789Z",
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
    return described(an_entry(**entry), OPERATOR)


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
        for scope in (["--project", "example-project"], ["--folder", "1"], ["--organization", "2"]):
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
            'timestamp>="2026-01-01T09:00:00Z" AND timestamp<"2026-01-01T12:00:00Z" AND '
            f"((({activity} OR {data_access} OR {system_event} OR {policy}) AND "
            f'({who}.principalEmail="{OPERATOR}" OR {who}.principalSubject={names} OR '
            f'{who}.serviceAccountDelegationInfo.firstPartyPrincipal.principalEmail="{OPERATOR}"'
            f" OR {who}.serviceAccountDelegationInfo.principalSubject={names})) OR "
            f"{activity} OR {policy} OR ({data_access} AND protoPayload.status.code=7))",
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
        buckets = every_bucket(pages.__getitem__)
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
                every_bucket(lambda _, page=page: page)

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
        ):
            with self.subTest(entry=entry):
                self.assertEqual(a_call(**entry).highlights, expected)


class StatusTest(unittest.TestCase):
    def test_a_window_older_than_the_retention_has_expired(self) -> None:
        self.assertIsNone(expired(DEFAULT, START, START + timedelta(days=30)))
        self.assertIsNotNone(expired(DEFAULT, START, START + timedelta(days=30, seconds=1)))

    def test_one_entry_past_the_limit_is_cut_short(self) -> None:
        times = ["2026-01-01T09:30:00Z", "2026-01-01T10:00:00.123456789Z"]
        self.assertIsNone(truncated(times, 2, START, END))
        # Two windows that meet, the first of which holds no more than the limit.
        self.assertIn(
            "--start 2026-01-01T09:00:00Z --end 2026-01-01T10:00:00.123456Z, then"
            " --start 2026-01-01T10:00:00.123456Z --end 2026-01-01T12:00:00Z",
            truncated(times, 1, START, END) or "",
        )
        at_once = ["2026-01-01T09:00:00Z"] * 2
        self.assertIn("raise --limit", truncated(at_once, 1, START, END) or "")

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
        self.assertIn(f"| a.Method | a-resource | ok | {by_runtime}\n", highlights)
        self.assertIn("IAM changes: 0\n", highlights)
        for said in ("Status: INCOMPLETE", "Warning: a warning", "TRUNCATED: too many"):
            self.assertIn(said, own)

    def test_summary_holds_nothing_a_terminal_acts_on(self) -> None:
        call = a_call(method="SetIamPolicy", resource="\x1b[2Ja\nStatus: COMPLETE\x9b\u202e")
        text = summary(COMPLETE, self.options, [a_review(call)], [])
        self.assertIn("[2JaStatus: COMPLETE |", text)
        self.assertTrue(text.replace("\n", "").isprintable())

    def test_manifest_holds_each_buckets_state_and_what_was_asked(self) -> None:
        review = a_review(a_call(), problems={EXPIRED: "why"}, failures=["It lists no x."])
        held = manifest(INCOMPLETE, self.options, [review], ["a warning"], {"a-file.json": "0f"})
        self.assertEqual(json.loads(json.dumps(held)), held)
        self.assertEqual(held["filter"], audit_filter(OPERATOR, START, END))
        self.assertEqual(
            (held["status"], held["principal_entries"], held["warnings"], held["sha256"]),
            (INCOMPLETE, 1, ["a warning"], {"a-file.json": "0f"}),
        )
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
                "status": EXPIRED,
                "problems": {EXPIRED: "why"},
                "entries": 1,
                "principal_entries": 1,
                "file": "a-file.json",
            },
        )

    def test_only_its_owner_can_read_the_bundle_and_nothing_is_overwritten(self) -> None:
        bundle = Bundle(self.out)
        digest = bundle.write("a.json", b"[]")
        self.assertEqual(digest, hashlib.sha256(b"[]").hexdigest())
        self.assertEqual(bundle.digests, {"a.json": digest})
        self.assertEqual(self.out.stat().st_mode & 0o777, 0o700)
        self.assertEqual((self.out / "a.json").stat().st_mode & 0o777, 0o600)
        with self.assertRaises(FileExistsError):
            bundle.write("a.json", b"{}")
        with self.assertRaises(FileExistsError):
            Bundle(self.out)


if __name__ == "__main__":
    unittest.main()
