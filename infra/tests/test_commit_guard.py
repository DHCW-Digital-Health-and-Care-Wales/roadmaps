"""infra-apply's commit-order guard (STY-119 D21): infra/envs/dev/scripts/commit-guard.sh
against a local repository with main and a side branch."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import unittest

import support

GUARD = support.INFRA / "envs" / "dev" / "scripts" / "commit-guard.sh"
GIT_ENV = {
    **os.environ,
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.com",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.com",
}


class CommitGuardTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        cls.repo = cls.tmp.name

        def git(*args: str) -> str:
            return subprocess.run(["git", "-C", cls.repo, *args], check=True, capture_output=True, text=True, env=GIT_ENV).stdout.strip()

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

    def guard(self, previous: str, commit: str) -> dict[str, str]:
        query = json.dumps({"repository": self.repo, "previous": previous, "commit": commit})
        result = subprocess.run(["sh", str(GUARD)], input=query, capture_output=True, text=True, check=True)
        return json.loads(result.stdout)

    def test_a_commit_on_main_that_descends_from_the_last_applied_passes(self) -> None:
        for case, previous in (("the first apply", ""), ("the same commit", self.second), ("a descendant", self.first)):
            with self.subTest(case=case):
                self.assertEqual(self.guard(previous, self.second)["ok"], "true")

    def test_an_older_commit_a_side_commit_or_a_malformed_one_is_refused(self) -> None:
        cases = {
            "older than the last applied": (self.second, self.first, "does not descend"),
            "off main": ("", self.side, "not on main"),
            "off main after an apply": (self.first, self.side, "not on main"),
            "a short SHA": ("", self.second[:12], "not a full SHA"),
            "a malformed last applied": ("HEAD", self.second, "last applied is not a full SHA"),
        }
        for case, (previous, commit, reason) in cases.items():
            with self.subTest(case=case):
                verdict = self.guard(previous, commit)
                self.assertEqual(verdict["ok"], "false")
                self.assertIn(reason, verdict["reason"])


if __name__ == "__main__":
    unittest.main()
