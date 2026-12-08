"""infra-apply's commit-order guard (STY-119 D21): infra/envs/dev/scripts/commit-guard.sh
against a local repository with main and a side branch. Stubs stand in for gcloud and
for wget's reads of the state bucket; the bucket's real answers are STY-126's live apply
to show."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import support

GUARD = support.INFRA / "envs" / "dev" / "scripts" / "commit-guard.sh"
GIT_ENV = {
    **support.outside_git(),
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.com",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.com",
}
OBJECT = "dev/default.tfstate"
NO_STATE = object()


def state_with(applied_commit: str | None) -> str:
    """A state file as Terraform writes it, pretty-printed, with or without the output."""
    outputs = (
        {"applied_commit": {"value": applied_commit, "type": "string"}}
        if applied_commit is not None
        else {}
    )
    return json.dumps({"version": 4, "outputs": outputs, "resources": []}, indent=2)


class CommitGuardTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        cls.repo = cls.tmp.name

        def git(*args: str) -> str:
            return subprocess.run(
                ["git", "-C", cls.repo, *args],
                check=True,
                capture_output=True,
                text=True,
                env=GIT_ENV,
            ).stdout.strip()

        git("init", "-q", "-b", "main")
        git("commit", "-q", "--allow-empty", "-m", "first")
        cls.first = git("rev-parse", "HEAD")
        git("commit", "-q", "--allow-empty", "-m", "second")
        cls.second = git("rev-parse", "HEAD")
        git("checkout", "-q", "-b", "side", cls.first)
        git("commit", "-q", "--allow-empty", "-m", "side")
        cls.side = git("rev-parse", "HEAD")
        git("checkout", "-q", "main")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.tmp.cleanup()

    def guard(
        self,
        state: object,
        commit: str,
        failing_read: bool = False,
        *,
        repository: str | None = None,
        failing_rm: bool = False,
        git_log: Path | None = None,
    ) -> subprocess.CompletedProcess[str]:
        """Runs the guard with the bucket holding `state` (a state file's text, or NO_STATE)."""
        with tempfile.TemporaryDirectory() as stubs:
            bin_dir = Path(stubs)
            (bin_dir / "state").write_text("" if state is NO_STATE else str(state))
            listing = {} if state is NO_STATE else {"items": [{"name": OBJECT}]}
            (bin_dir / "listing").write_text(json.dumps(listing))
            (bin_dir / "gcloud").write_text("#!/bin/sh\necho token\n")
            (bin_dir / "wget").write_text(
                "#!/bin/sh\n"
                + ("exit 1\n" if failing_read else "")
                + 'case "$*" in *"Authorization: Bearer token"*) ;; *) exit 1 ;; esac\n'
                + f'case "$*" in *"?prefix=dev%2Fdefault.tfstate"*) cat {bin_dir}/listing ;; '
                + f'*"/o/dev%2Fdefault.tfstate?alt=media"*) cat {bin_dir}/state ;; *) exit 1 ;; esac\n'
            )
            stub_names = ["gcloud", "wget"]
            if failing_rm:
                (bin_dir / "rm").write_text(
                    "#!/bin/sh\n"
                    "echo \"rm: can't remove '/tmp/tmp.example/.git/objects': Directory not empty\" >&2\n"
                    "exit 1\n"
                )
                stub_names.append("rm")
            if git_log is not None:
                real_git = shutil.which("git")
                if real_git is None:
                    self.fail("git not found on PATH")
                (bin_dir / "git").write_text(
                    "#!/bin/sh\n"
                    'if [ "${1:-}" = "-C" ] && [ "${3:-}" = "fetch" ]; then\n'
                    f'  printf "gc.auto=%s\\n" "$("{real_git}" -C "$2" config --get gc.auto || true)" >> "{git_log}"\n'
                    f'  printf "maintenance.auto=%s\\n" "$("{real_git}" -C "$2" config --get maintenance.auto || true)" >> "{git_log}"\n'
                    "fi\n"
                    f'exec "{real_git}" "$@"\n'
                )
                stub_names.append("git")
            for stub in stub_names:
                (bin_dir / stub).chmod(0o755)
            query = json.dumps(
                {
                    "repository": self.repo if repository is None else repository,
                    "state_bucket": "b",
                    "state_object": OBJECT,
                    "commit": commit,
                }
            )
            env = {**GIT_ENV, "PATH": f"{bin_dir}:{os.environ['PATH']}", "TMPDIR": stubs}
            return subprocess.run(
                ["sh", str(GUARD)],
                input=query,
                capture_output=True,
                text=True,
                env=env,
                check=False,
            )

    def verdict(self, state: object, commit: str) -> dict[str, str]:
        result = self.guard(state, commit)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_a_commit_on_main_that_descends_from_the_last_applied_passes(self) -> None:
        for case, state in (
            ("no state yet: the first apply", NO_STATE),
            ("a state with no applied commit", state_with(None)),
            ("the same commit", state_with(self.second)),
            ("a descendant", state_with(self.first)),
        ):
            with self.subTest(case=case):
                self.assertEqual(self.verdict(state, self.second)["ok"], "true")

    def test_an_older_commit_a_side_commit_or_a_malformed_one_is_refused(self) -> None:
        cases = {
            "older than the last applied": (
                state_with(self.second),
                self.first,
                "does not descend",
            ),
            "off main": (NO_STATE, self.side, "not on main"),
            "off main after an apply": (state_with(self.first), self.side, "not on main"),
            "a short SHA": (NO_STATE, self.second[:12], "not a full SHA"),
            "a malformed last applied": (
                state_with("HEAD"),
                self.second,
                "last applied is not a full SHA",
            ),
        }
        for case, (state, commit, reason) in cases.items():
            with self.subTest(case=case):
                verdict = self.verdict(state, commit)
                self.assertEqual(verdict["ok"], "false")
                self.assertIn(reason, verdict["reason"])

    def test_a_failed_read_of_the_state_bucket_fails_the_plan(self) -> None:
        result = self.guard(state_with(self.first), self.second, failing_read=True)
        self.assertNotEqual(result.returncode, 0)

    def test_a_cleanup_failure_neither_fails_a_verdict_nor_masks_an_error(self) -> None:
        with self.subTest(case="verdict survives temp-dir rm failure"):
            result = self.guard(state_with(self.first), self.second, failing_rm=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(result.stdout)["ok"], "true")
            self.assertNotIn("Directory not empty", result.stderr)

        with self.subTest(
            case="git fetch failure after trap setup still exits non-zero when rm fails"
        ):
            with tempfile.TemporaryDirectory() as missing_parent:
                missing_repo = str(Path(missing_parent) / "nonexistent.git")
                result = self.guard(
                    state_with(self.first), self.second, repository=missing_repo, failing_rm=True
                )
            self.assertNotEqual(result.returncode, 0)
            self.assertNotIn("Directory not empty", result.stderr)

    def test_disables_background_git_gc_and_maintenance_before_fetch(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            log = Path(td) / "git.log"
            result = self.guard(state_with(self.first), self.second, git_log=log)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(log.read_text().splitlines(), ["gc.auto=0", "maintenance.auto=false"])


if __name__ == "__main__":
    unittest.main()
