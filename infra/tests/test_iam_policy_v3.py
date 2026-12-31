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
from typing import Any

import support  # noqa: F401 # puts the scripts on the path

from iam_policy_v3 import (
    PolicyError,
    has_unconditional_binding,
    main,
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


def _cond(title: str, expiry: str, *members: str, role: str = VIEW_ROLE) -> dict[str, Any]:
    return {
        "role": role,
        "members": list(members),
        "condition": {
            "title": title,
            "expression": f'request.time < timestamp("{expiry}")',
        },
    }


def _run_cli(*argv: str) -> tuple[int, str, str]:
    stdout, stderr = io.StringIO(), io.StringIO()
    with redirect_stdout(stdout), redirect_stderr(stderr):
        code = main(argv)
    return code, stdout.getvalue(), stderr.getvalue()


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
        for expiry in ("2026-12-30T11:59:59Z", "2026-12-30T12:00:00Z", "2026-12-30T14:00:01Z"):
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
                _cond("platform-job-stdout", "2026-12-30T12:30:00Z", OTHER),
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
            [*existing["bindings"], _cond("platform-job-stdout", ONE_HOUR, OPERATOR)],
        )

    def test_replaces_existing_conditional_binding_for_same_member_and_title_without_dropping_peers(
        self,
    ) -> None:
        existing = {
            "version": 3,
            "etag": "etag-1",
            "bindings": [_cond("request-logs", "2026-12-30T12:15:00Z", OPERATOR, OTHER)],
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
                _cond("request-logs", "2026-12-30T12:15:00Z", OTHER),
                _cond("request-logs", TWO_HOURS, OPERATOR),
            ],
        )

    def test_removes_matching_conditional_binding_and_ignores_stale_expiry(self) -> None:
        other_role = _cond("invite-admin", ONE_HOUR, OPERATOR, role=VIEW_ROLE)
        other_title = _cond("other-ticket", ONE_HOUR, OPERATOR, role=JOB_ROLE)
        unconditional = {"role": JOB_ROLE, "members": [OPERATOR]}
        existing = {
            "version": 3,
            "etag": "etag-2",
            "bindings": [
                other_role,
                _cond("invite-admin", "2026-12-30T11:00:00Z", OPERATOR, role=JOB_ROLE),
                other_title,
                unconditional,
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

        self.assertEqual(updated["bindings"], [other_role, other_title, unconditional])

    def test_fails_when_remove_matches_no_binding(self) -> None:
        policy = {
            "version": 3,
            "etag": "etag-3",
            "bindings": [
                {"role": VIEW_ROLE, "members": [OPERATOR]},
                _cond("different-title", ONE_HOUR, OPERATOR),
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
        unrelated = {"role": VIEW_ROLE, "members": [OTHER]}
        conditional = _cond("session", ONE_HOUR, OPERATOR, role=JOB_ROLE)
        policy = {"etag": "etag-4", "bindings": [unrelated, conditional]}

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
            added["bindings"], [unrelated, conditional, {"role": JOB_ROLE, "members": [OPERATOR]}]
        )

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
            [unrelated, conditional, {"role": JOB_ROLE, "members": [OPERATOR, OTHER]}],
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
            revoked["bindings"], [unrelated, conditional, {"role": JOB_ROLE, "members": [OTHER]}]
        )

    def test_rejects_missing_etag_and_invalid_arguments(self) -> None:
        base: dict[str, Any] = {"version": 3, "etag": "etag-5", "bindings": []}
        valid: dict[str, Any] = {
            "action": "add",
            "role": VIEW_ROLE,
            "member": OPERATOR,
            "title": "t",
            "expiry": ONE_HOUR,
        }
        cases: list[tuple[dict[str, Any], dict[str, Any]]] = [
            ({"version": 3, "bindings": []}, {}),
            ({"version": 3, "etag": "", "bindings": []}, {}),
            ({"etag": "etag-5", "bindings": [{"role": VIEW_ROLE, "members": [123]}]}, {}),
            (base, {"action": "grant"}),
            (base, {"mode": "other"}),
            (base, {"role": ""}),
            (base, {"member": "allUsers"}),
            (base, {"title": "  "}),
        ]
        for policy, overrides in cases:
            with self.subTest(policy=policy, overrides=overrides):
                with self.assertRaises(PolicyError):
                    update_policy(policy, now=NOW, **{**valid, **overrides})


class HasUnconditionalBindingTest(unittest.TestCase):
    def test_distinguishes_unconditional_from_conditional_and_other_roles(self) -> None:
        self.assertFalse(has_unconditional_binding({"etag": "ACAB"}, role=VIEW_ROLE))
        cond = _cond("audit-logs", ONE_HOUR, OPERATOR)
        self.assertFalse(
            has_unconditional_binding(
                {
                    "version": 3,
                    "etag": "etag-6",
                    "bindings": [cond, {"role": "roles/logging.viewer", "members": [OPERATOR]}],
                },
                role=VIEW_ROLE,
            )
        )
        self.assertTrue(
            has_unconditional_binding(
                {
                    "version": 3,
                    "etag": "etag-6",
                    "bindings": [cond, {"role": VIEW_ROLE, "members": [OTHER]}],
                },
                role=VIEW_ROLE,
            )
        )

    def test_rejects_malformed_policy_shapes(self) -> None:
        for bad_policy in (
            [],
            {},
            {"error": {"code": 403}},
            {"etag": "etag-6", "bindings": None},
            {"etag": "etag-6", "bindings": ["not-an-object"]},
            {"etag": "etag-6", "bindings": [{"role": VIEW_ROLE, "condition": "not-an-object"}]},
        ):
            with self.subTest(bad_policy=bad_policy):
                with self.assertRaises(PolicyError):
                    has_unconditional_binding(bad_policy, role=VIEW_ROLE)  # type: ignore[arg-type]


class CliContractTest(unittest.TestCase):
    def test_cli_update_writes_policy_envelope_for_conditional_and_guarded_unconditional(
        self,
    ) -> None:
        expiry = (datetime.now(UTC) + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
        with tempfile.TemporaryDirectory() as tmp:
            policy_path = Path(tmp) / "current.json"
            request_path = Path(tmp) / "request.json"
            policy_path.write_text(json.dumps({"etag": "etag-cli"}), encoding="utf-8")

            code, _, stderr = _run_cli(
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
            )
            self.assertEqual(code, 0, stderr)
            envelope = json.loads(request_path.read_text(encoding="utf-8"))
            self.assertEqual(envelope["policy"]["version"], 3)
            self.assertEqual(envelope["policy"]["etag"], "etag-cli")
            self.assertEqual(len(envelope["policy"]["bindings"]), 1)

            code, _, stderr = _run_cli(
                "update",
                "--input",
                str(policy_path),
                "--output",
                str(request_path),
                "--action",
                "add",
                "--mode",
                "unconditional",
                "--allow-unconditional=yes",
                "--role",
                JOB_ROLE,
                "--member",
                OPERATOR,
            )
            self.assertEqual(code, 0, stderr)
            uncond = json.loads(request_path.read_text(encoding="utf-8"))
            self.assertEqual(
                uncond["policy"]["bindings"], [{"role": JOB_ROLE, "members": [OPERATOR]}]
            )

    def test_cli_has_unconditional_prints_yes_or_no_and_fails_on_bad_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cond_path = Path(tmp) / "cond.json"
            cond_path.write_text(
                json.dumps(
                    {
                        "version": 3,
                        "etag": "etag-c",
                        "bindings": [_cond("request-logs", ONE_HOUR, OPERATOR)],
                    }
                ),
                encoding="utf-8",
            )
            code, stdout, stderr = _run_cli(
                "has-unconditional", "--input", str(cond_path), "--role", VIEW_ROLE
            )
            self.assertEqual(code, 0, stderr)
            self.assertEqual(stdout.strip(), "no")

            uncond_path = Path(tmp) / "uncond.json"
            uncond_path.write_text(
                json.dumps(
                    {"etag": "etag-u", "bindings": [{"role": VIEW_ROLE, "members": [OPERATOR]}]}
                ),
                encoding="utf-8",
            )
            code, stdout, stderr = _run_cli(
                "has-unconditional", "--input", str(uncond_path), "--role", VIEW_ROLE
            )
            self.assertEqual(code, 0, stderr)
            self.assertEqual(stdout.strip(), "yes")

            bad_path = Path(tmp) / "bad.json"
            bad_path.write_text("{not-json", encoding="utf-8")
            code, stdout, stderr = _run_cli(
                "has-unconditional", "--input", str(bad_path), "--role", VIEW_ROLE
            )
            self.assertEqual(code, 1)
            self.assertEqual(stdout, "")
            self.assertIn("invalid policy JSON", stderr)

    def test_cli_rejects_invalid_and_abbreviated_guard_options(self) -> None:
        cases = [
            (
                [
                    "update",
                    "--input",
                    "current.json",
                    "--output",
                    "request.json",
                    "--action",
                    "add",
                    "--mode",
                    "unconditional",
                    "--allow-unconditional=no",
                    "--role",
                    JOB_ROLE,
                    "--member",
                    OPERATOR,
                ],
                "--allow-unconditional",
            ),
            (
                [
                    "update",
                    "--input",
                    "current.json",
                    "--output",
                    "request.json",
                    "--action",
                    "add",
                    "--mode",
                    "unconditional",
                    "--allow=yes",
                    "--role",
                    JOB_ROLE,
                    "--member",
                    OPERATOR,
                ],
                "--allow=yes",
            ),
            (["has-unconditional", "--inp", "current.json", "--role", VIEW_ROLE], "--inp"),
        ]
        for argv, expected in cases:
            with self.subTest(argv=argv):
                stdout, stderr = io.StringIO(), io.StringIO()
                with (
                    redirect_stdout(stdout),
                    redirect_stderr(stderr),
                    self.assertRaises(SystemExit) as cm,
                ):
                    main(argv)
                self.assertNotEqual(cm.exception.code, 0)
                self.assertIn(expected, stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
