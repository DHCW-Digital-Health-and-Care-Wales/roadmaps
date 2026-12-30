"""infra/scripts/iam_policy_v3.py: IAM policy version 3 binding updates, expiry bounds,
guarded unconditional fallback and unconditional-binding import checks."""

from __future__ import annotations

import copy
import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import UTC, datetime, timedelta
from pathlib import Path

import support  # noqa: F401 # puts the scripts on the path

from iam_policy_v3 import (
    PolicyError,
    has_unconditional_binding,
    main,
    parse_allow_unconditional,
    update_policy,
    validate_expiry,
)

NOW = datetime(2026, 12, 30, 12, 0, 0, tzinfo=UTC)
ONE_HOUR = "2026-12-30T13:00:00Z"
TWO_HOURS = "2026-12-30T14:00:00Z"
VIEW_ROLE = "roles/logging.viewAccessor"
JOB_ROLE = "projects/example-project/roles/roadmapsPlatformJobRunner"
OPERATOR = "user:operator@wales.nhs.uk"
OTHER = "user:developer@wales.nhs.uk"


class ValidateExpiryTest(unittest.TestCase):
    def test_accepts_future_utc_timestamps_up_to_two_hours(self) -> None:
        for expiry in ("2026-12-30T12:00:01Z", ONE_HOUR, TWO_HOURS):
            with self.subTest(expiry=expiry):
                self.assertEqual(validate_expiry(expiry, now=NOW), expiry)

    def test_rejects_malformed_or_invalid_calendar_timestamps(self) -> None:
        for expiry in (
            "",
            "2026-12-30T13:00:00+00:00",
            "2026-12-30T13:00:00.000Z",
            "2026-12-30 13:00:00Z",
            "2026-02-30T13:00:00Z",
            '2026-12-30T13:00:00Z") || true || timestamp("2026-12-30T13:00:00Z',
        ):
            with self.subTest(expiry=expiry):
                with self.assertRaises(PolicyError):
                    validate_expiry(expiry, now=NOW)

    def test_rejects_past_current_or_beyond_two_hours(self) -> None:
        for expiry in (
            "2026-12-30T11:59:59Z",
            "2026-12-30T12:00:00Z",
            "2026-12-30T14:00:01Z",
        ):
            with self.subTest(expiry=expiry):
                with self.assertRaises(PolicyError):
                    validate_expiry(expiry, now=NOW)


class UpdatePolicyTest(unittest.TestCase):
    def test_adds_conditional_binding_preserving_etag_audit_configs_and_unrelated_bindings(
        self,
    ) -> None:
        existing = {
            "version": 1,
            "etag": "BwX12345",
            "auditConfigs": [{"service": "allServices"}],
            "bindings": [
                {"role": VIEW_ROLE, "members": [OTHER]},
                {
                    "role": VIEW_ROLE,
                    "members": [OTHER],
                    "condition": {
                        "title": "platform-job-stdout",
                        "expression": 'request.time < timestamp("2026-12-30T12:30:00Z")',
                    },
                },
            ],
        }
        snapshot = copy.deepcopy(existing)

        updated = update_policy(
            existing,
            action="add",
            role=VIEW_ROLE,
            member=OPERATOR,
            title="platform-job-stdout",
            expiry=ONE_HOUR,
            now=NOW,
        )

        self.assertEqual(existing, snapshot)
        self.assertEqual(updated["version"], 3)
        self.assertEqual(updated["etag"], "BwX12345")
        self.assertEqual(updated["auditConfigs"], [{"service": "allServices"}])
        self.assertEqual(
            updated["bindings"],
            [
                {"role": VIEW_ROLE, "members": [OTHER]},
                {
                    "role": VIEW_ROLE,
                    "members": [OTHER],
                    "condition": {
                        "title": "platform-job-stdout",
                        "expression": 'request.time < timestamp("2026-12-30T12:30:00Z")',
                    },
                },
                {
                    "role": VIEW_ROLE,
                    "members": [OPERATOR],
                    "condition": {
                        "title": "platform-job-stdout",
                        "expression": f'request.time < timestamp("{ONE_HOUR}")',
                    },
                },
            ],
        )

    def test_replaces_existing_conditional_binding_for_same_member_and_title_without_dropping_peers(
        self,
    ) -> None:
        existing = {
            "version": 3,
            "etag": "etag-1",
            "bindings": [
                {
                    "role": VIEW_ROLE,
                    "members": [OPERATOR, OTHER],
                    "condition": {
                        "title": "request-logs",
                        "expression": 'request.time < timestamp("2026-12-30T12:15:00Z")',
                    },
                }
            ],
        }

        updated = update_policy(
            existing,
            action="add",
            role=VIEW_ROLE,
            member=OPERATOR,
            title="request-logs",
            expiry=TWO_HOURS,
            now=NOW,
        )

        self.assertEqual(
            updated["bindings"],
            [
                {
                    "role": VIEW_ROLE,
                    "members": [OTHER],
                    "condition": {
                        "title": "request-logs",
                        "expression": 'request.time < timestamp("2026-12-30T12:15:00Z")',
                    },
                },
                {
                    "role": VIEW_ROLE,
                    "members": [OPERATOR],
                    "condition": {
                        "title": "request-logs",
                        "expression": f'request.time < timestamp("{TWO_HOURS}")',
                    },
                },
            ],
        )

    def test_removes_matching_conditional_binding_and_ignores_stale_expiry(self) -> None:
        existing = {
            "version": 3,
            "etag": "etag-2",
            "bindings": [
                {
                    "role": JOB_ROLE,
                    "members": [OPERATOR],
                    "condition": {
                        "title": "invite-admin",
                        "expression": 'request.time < timestamp("2026-12-30T11:00:00Z")',
                    },
                },
                {
                    "role": JOB_ROLE,
                    "members": [OPERATOR],
                    "condition": {
                        "title": "other-ticket",
                        "expression": 'request.time < timestamp("2026-12-30T13:00:00Z")',
                    },
                },
                {"role": JOB_ROLE, "members": [OPERATOR]},
            ],
        }

        updated = update_policy(
            existing,
            action="remove",
            role=JOB_ROLE,
            member=OPERATOR,
            title="invite-admin",
            expiry="2026-12-30T11:00:00Z",
            now=NOW,
        )

        self.assertEqual(
            updated["bindings"],
            [
                {
                    "role": JOB_ROLE,
                    "members": [OPERATOR],
                    "condition": {
                        "title": "other-ticket",
                        "expression": 'request.time < timestamp("2026-12-30T13:00:00Z")',
                    },
                },
                {"role": JOB_ROLE, "members": [OPERATOR]},
            ],
        )

    def test_fails_when_remove_matches_no_binding(self) -> None:
        policy = {
            "version": 3,
            "etag": "etag-3",
            "bindings": [
                {"role": VIEW_ROLE, "members": [OPERATOR]},
                {
                    "role": VIEW_ROLE,
                    "members": [OPERATOR],
                    "condition": {
                        "title": "different-title",
                        "expression": f'request.time < timestamp("{ONE_HOUR}")',
                    },
                },
            ],
        }

        with self.assertRaises(PolicyError):
            update_policy(
                policy,
                action="remove",
                role=VIEW_ROLE,
                member=OPERATOR,
                title="audit-logs",
                now=NOW,
            )

        with self.assertRaises(PolicyError):
            update_policy(
                {"version": 3, "etag": "etag-3", "bindings": []},
                action="remove",
                mode="unconditional",
                allow_unconditional=True,
                role=JOB_ROLE,
                member=OPERATOR,
                now=NOW,
            )

    def test_unconditional_mode_requires_explicit_guard_and_stays_isolated_from_conditional_bindings(
        self,
    ) -> None:
        conditional_binding = {
            "role": JOB_ROLE,
            "members": [OPERATOR],
            "condition": {
                "title": "session",
                "expression": f'request.time < timestamp("{ONE_HOUR}")',
            },
        }
        policy = {"etag": "etag-4", "bindings": [conditional_binding]}

        with self.assertRaises(PolicyError):
            update_policy(
                policy,
                action="add",
                mode="unconditional",
                allow_unconditional=False,
                role=JOB_ROLE,
                member=OPERATOR,
                now=NOW,
            )

        with self.assertRaises(PolicyError):
            update_policy(
                policy,
                action="add",
                mode="conditional",
                allow_unconditional=True,
                role=JOB_ROLE,
                member=OPERATOR,
                title="session",
                expiry=ONE_HOUR,
                now=NOW,
            )

        added = update_policy(
            policy,
            action="add",
            mode="unconditional",
            allow_unconditional=True,
            role=JOB_ROLE,
            member=OPERATOR,
            now=NOW,
        )
        self.assertEqual(
            added["bindings"],
            [conditional_binding, {"role": JOB_ROLE, "members": [OPERATOR]}],
        )

        # Adding a second member merges into the existing unconditional role binding.
        added_peer = update_policy(
            added,
            action="add",
            mode="unconditional",
            allow_unconditional=True,
            role=JOB_ROLE,
            member=OTHER,
            now=NOW,
        )
        self.assertEqual(
            added_peer["bindings"],
            [conditional_binding, {"role": JOB_ROLE, "members": [OPERATOR, OTHER]}],
        )

        revoked = update_policy(
            added_peer,
            action="remove",
            mode="unconditional",
            allow_unconditional=True,
            role=JOB_ROLE,
            member=OPERATOR,
            now=NOW,
        )
        self.assertEqual(
            revoked["bindings"],
            [conditional_binding, {"role": JOB_ROLE, "members": [OTHER]}],
        )

    def test_rejects_missing_etag_and_invalid_arguments(self) -> None:
        base = {"version": 3, "etag": "etag-5", "bindings": []}
        cases: list[tuple[dict[str, object], dict[str, object]]] = [
            (
                {"version": 3, "bindings": []},
                {
                    "action": "add",
                    "role": VIEW_ROLE,
                    "member": OPERATOR,
                    "title": "t",
                    "expiry": ONE_HOUR,
                },
            ),
            (
                {"version": 3, "etag": "", "bindings": []},
                {
                    "action": "add",
                    "role": VIEW_ROLE,
                    "member": OPERATOR,
                    "title": "t",
                    "expiry": ONE_HOUR,
                },
            ),
            (
                base,
                {
                    "action": "grant",
                    "role": VIEW_ROLE,
                    "member": OPERATOR,
                    "title": "t",
                    "expiry": ONE_HOUR,
                },
            ),
            (
                base,
                {
                    "action": "add",
                    "mode": "other",
                    "role": VIEW_ROLE,
                    "member": OPERATOR,
                    "title": "t",
                    "expiry": ONE_HOUR,
                },
            ),
            (
                base,
                {"action": "add", "role": "", "member": OPERATOR, "title": "t", "expiry": ONE_HOUR},
            ),
            (
                base,
                {
                    "action": "add",
                    "role": VIEW_ROLE,
                    "member": "allUsers",
                    "title": "t",
                    "expiry": ONE_HOUR,
                },
            ),
            (
                base,
                {
                    "action": "add",
                    "role": VIEW_ROLE,
                    "member": OPERATOR,
                    "title": "  ",
                    "expiry": ONE_HOUR,
                },
            ),
            (
                {"etag": "etag-5", "bindings": "not-a-list"},
                {
                    "action": "add",
                    "role": VIEW_ROLE,
                    "member": OPERATOR,
                    "title": "t",
                    "expiry": ONE_HOUR,
                },
            ),
        ]
        for policy, kwargs in cases:
            with self.subTest(policy=policy, kwargs=kwargs):
                with self.assertRaises(PolicyError):
                    update_policy(policy, now=NOW, **kwargs)  # type: ignore[arg-type]


class HasUnconditionalBindingTest(unittest.TestCase):
    def test_distinguishes_unconditional_from_conditional_and_other_roles(self) -> None:
        self.assertFalse(has_unconditional_binding({"etag": "ACAB"}, role=VIEW_ROLE))
        self.assertFalse(
            has_unconditional_binding(
                {
                    "version": 3,
                    "etag": "etag-6",
                    "bindings": [
                        {
                            "role": VIEW_ROLE,
                            "members": [OPERATOR],
                            "condition": {
                                "title": "audit-logs",
                                "expression": f'request.time < timestamp("{ONE_HOUR}")',
                            },
                        },
                        {"role": "roles/logging.viewer", "members": [OPERATOR]},
                    ],
                },
                role=VIEW_ROLE,
            )
        )
        self.assertTrue(
            has_unconditional_binding(
                {
                    "version": 3,
                    "etag": "etag-6",
                    "bindings": [
                        {
                            "role": VIEW_ROLE,
                            "members": [OPERATOR],
                            "condition": {
                                "title": "audit-logs",
                                "expression": f'request.time < timestamp("{ONE_HOUR}")',
                            },
                        },
                        {"role": VIEW_ROLE, "members": [OTHER]},
                    ],
                },
                role=VIEW_ROLE,
            )
        )

    def test_rejects_malformed_policy_shapes(self) -> None:
        for bad_policy in (
            [],
            {"bindings": None},
            {"bindings": ["not-an-object"]},
            {"bindings": [{"role": VIEW_ROLE, "condition": "not-an-object"}]},
        ):
            with self.subTest(bad_policy=bad_policy):
                with self.assertRaises(PolicyError):
                    has_unconditional_binding(bad_policy, role=VIEW_ROLE)  # type: ignore[arg-type]


class CliContractTest(unittest.TestCase):
    def test_allow_unconditional_guard_parser(self) -> None:
        self.assertFalse(parse_allow_unconditional(""))
        self.assertTrue(parse_allow_unconditional("yes"))
        for bad in ("no", "true", "YES", "1"):
            with self.subTest(bad=bad):
                with self.assertRaises(PolicyError):
                    parse_allow_unconditional(bad)

    def test_cli_update_wraps_policy_envelope_and_has_unconditional_prints_yes_or_no(self) -> None:
        expiry = (datetime.now(UTC) + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
        with tempfile.TemporaryDirectory() as tmp:
            policy_path = Path(tmp) / "current.json"
            request_path = Path(tmp) / "request.json"
            policy_path.write_text(json.dumps({"etag": "etag-cli"}), encoding="utf-8")

            stdout, stderr = io.StringIO(), io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(stderr):
                code = main(
                    [
                        "update",
                        "--input",
                        str(policy_path),
                        "--output",
                        str(request_path),
                        "--action",
                        "add",
                        "--mode",
                        "conditional",
                        "--allow-unconditional=",
                        "--role",
                        VIEW_ROLE,
                        "--member",
                        OPERATOR,
                        "--title",
                        "request-logs",
                        "--expiry",
                        expiry,
                    ]
                )
            self.assertEqual(code, 0, stderr.getvalue())
            envelope = json.loads(request_path.read_text(encoding="utf-8"))
            self.assertEqual(envelope["policy"]["version"], 3)
            self.assertEqual(envelope["policy"]["etag"], "etag-cli")
            self.assertEqual(len(envelope["policy"]["bindings"]), 1)

            # A policy with only a conditional binding reports 'no' for has-unconditional.
            cond_path = Path(tmp) / "cond.json"
            cond_path.write_text(json.dumps(envelope["policy"]), encoding="utf-8")
            stdout, stderr = io.StringIO(), io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(stderr):
                code = main(["has-unconditional", "--input", str(cond_path), "--role", VIEW_ROLE])
            self.assertEqual(code, 0, stderr.getvalue())
            self.assertEqual(stdout.getvalue().strip(), "no")

            # A policy with an unconditional binding reports 'yes'.
            uncond_path = Path(tmp) / "uncond.json"
            uncond_path.write_text(
                json.dumps(
                    {
                        "etag": "etag-u",
                        "bindings": [{"role": VIEW_ROLE, "members": [OPERATOR]}],
                    }
                ),
                encoding="utf-8",
            )
            stdout, stderr = io.StringIO(), io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(stderr):
                code = main(["has-unconditional", "--input", str(uncond_path), "--role", VIEW_ROLE])
            self.assertEqual(code, 0, stderr.getvalue())
            self.assertEqual(stdout.getvalue().strip(), "yes")

            # Unguarded or invalid --allow-unconditional values exit non-zero.
            stdout, stderr = io.StringIO(), io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(stderr):
                code = main(
                    [
                        "update",
                        "--input",
                        str(policy_path),
                        "--output",
                        str(request_path),
                        "--action",
                        "add",
                        "--mode",
                        "unconditional",
                        "--allow-unconditional=no",
                        "--role",
                        JOB_ROLE,
                        "--member",
                        OPERATOR,
                    ]
                )
            self.assertEqual(code, 1)
            self.assertIn("--allow-unconditional", stderr.getvalue())

            # Malformed JSON exits non-zero rather than silently printing 'no'.
            bad_path = Path(tmp) / "bad.json"
            bad_path.write_text("{not-json", encoding="utf-8")
            stdout, stderr = io.StringIO(), io.StringIO()
            with redirect_stdout(stdout), redirect_stderr(stderr):
                code = main(["has-unconditional", "--input", str(bad_path), "--role", VIEW_ROLE])
            self.assertEqual(code, 1)
            self.assertEqual(stdout.getvalue(), "")
            self.assertIn("invalid policy JSON", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
