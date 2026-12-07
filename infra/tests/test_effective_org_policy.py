"""infra/envs/dev/scripts/effective-org-policy.sh's wiring: the URL it reads with the
token it was given, and the policy it returns whole as the external protocol's one
string. Stubs stand in for gcloud and wget; Google's answer itself is STY-126's live
apply to show."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import support

SCRIPT = support.INFRA / "envs" / "dev" / "scripts" / "effective-org-policy.sh"
POLICY = {
    "name": "projects/p/policies/gcp.resourceLocations",
    "spec": {
        "rules": [{"values": {"allowedValues": ["in:europe-west2-locations"]}}],
        "note": 'a "quoted" \\ value',
    },
}


class EffectiveOrgPolicyTest(unittest.TestCase):
    def run_script(self, query: dict[str, str]) -> subprocess.CompletedProcess[str]:
        with tempfile.TemporaryDirectory() as bin_dir:
            log = Path(bin_dir) / "wget.log"
            (Path(bin_dir) / "gcloud").write_text("#!/bin/sh\necho token-from-gcloud\n")
            (Path(bin_dir) / "wget").write_text(
                f"#!/bin/sh\necho \"$*\" >> {log}\ncat <<'JSON'\n{json.dumps(POLICY, indent=2)}\nJSON\n"
            )
            for stub in ("gcloud", "wget"):
                (Path(bin_dir) / stub).chmod(0o755)
            env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}"}
            result = subprocess.run(
                ["sh", str(SCRIPT)],
                input=json.dumps(query),
                capture_output=True,
                text=True,
                env=env,
                check=False,
            )
            self.calls = log.read_text() if log.exists() else ""
            return result

    def test_returns_the_effective_policy_whole(self) -> None:
        result = self.run_script({"project": "p", "constraint": "gcp.resourceLocations"})
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(json.loads(result.stdout)["policy"]), POLICY)
        self.assertIn("Authorization: Bearer token-from-gcloud", self.calls)
        self.assertIn(
            "https://orgpolicy.googleapis.com/v2/projects/p/policies/gcp.resourceLocations:getEffectivePolicy",
            self.calls,
        )

    def test_refuses_a_name_that_is_not_plain(self) -> None:
        for query in ({"project": "p/../x", "constraint": "c"}, {"project": "p", "constraint": ""}):
            with self.subTest(query=query):
                result = self.run_script(query)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(self.calls, "")


if __name__ == "__main__":
    unittest.main()
