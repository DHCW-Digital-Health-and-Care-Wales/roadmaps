"""infra/scripts/effective-org-policy.sh's wiring: what it asks, with gcloud and
without, and the policy it returns whole as the external protocol's one string.
Stubs stand in for gcloud and wget; Google's answer itself is STY-126's live apply to
show."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import support

SCRIPT = support.INFRA / "scripts" / "effective-org-policy.sh"
POLICY = {
    "name": "projects/p/policies/gcp.resourceLocations",
    "spec": {
        "rules": [{"values": {"allowedValues": ["in:europe-west2-locations"]}}],
        "note": 'a "quoted" \\ value',
    },
}


class EffectiveOrgPolicyTest(unittest.TestCase):
    def run_script(
        self, query: dict[str, str], *, gcloud: bool = False
    ) -> subprocess.CompletedProcess[str]:
        """Runs it with only the tools its image has, and gcloud's stub if asked. Wget's
        stub answers the metadata server's token as well as the policy."""
        with tempfile.TemporaryDirectory() as directory:
            bin_dir = Path(directory)
            log = bin_dir / "calls.log"
            for tool in ("sh", "cat", "sed", "tr", "dirname"):
                (bin_dir / tool).symlink_to(shutil.which(tool) or tool)
            answer = f"cat <<'JSON'\n{json.dumps(POLICY, indent=2)}\nJSON\n"
            token = """case "$*" in *metadata*) echo '{"access_token":"token"}'; exit;; esac\n"""
            stubs = {"wget": token + answer}
            if gcloud:
                stubs["gcloud"] = answer
            for name, body in stubs.items():
                (bin_dir / name).write_text(f'#!/bin/sh\necho "{name} $*" >> {log}\n{body}')
                (bin_dir / name).chmod(0o755)
            result = subprocess.run(
                [str(bin_dir / "sh"), str(SCRIPT)],
                input=json.dumps(query),
                capture_output=True,
                text=True,
                env={**os.environ, "PATH": directory},
                check=False,
            )
            self.calls = log.read_text() if log.exists() else ""
            return result

    def test_returns_the_effective_policy_whole(self) -> None:
        query = {"project": "p", "constraint": "gcp.resourceLocations"}
        for gcloud, call in (
            (
                False,
                "Authorization: Bearer token https://orgpolicy.googleapis.com"
                "/v2/projects/p/policies/gcp.resourceLocations:getEffectivePolicy",
            ),
            (True, "gcloud org-policies describe gcp.resourceLocations --project=p --effective"),
        ):
            with self.subTest(gcloud=gcloud):
                result = self.run_script(query, gcloud=gcloud)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(json.loads(json.loads(result.stdout)["policy"]), POLICY)
                self.assertIn(call, self.calls)

    def test_an_operators_token_never_reaches_a_command_line(self) -> None:
        self.run_script({"project": "p", "constraint": "gcp.resourceLocations"}, gcloud=True)
        self.assertNotIn("print-access-token", self.calls)
        self.assertNotIn("wget", self.calls)

    def test_refuses_a_name_that_is_not_plain(self) -> None:
        for query in ({"project": "p/../x", "constraint": "c"}, {"project": "p", "constraint": ""}):
            with self.subTest(query=query):
                result = self.run_script(query)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(self.calls, "")


if __name__ == "__main__":
    unittest.main()
