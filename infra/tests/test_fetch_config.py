"""infra/envs/dev/scripts/fetch-config.sh's wiring: reads one object from a GCS bucket via
the JSON API (`storage.objects.get` alone, avoiding `gcloud storage cp`'s bucket-level
`getStorageLayout` probe), validates its inputs, and fails closed without writing the
destination on any error (DEF-054). Stubs stand in for gcloud and wget."""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import support

SCRIPT = support.INFRA / "envs" / "dev" / "scripts" / "fetch-config.sh"
CONFIG = {
    "project_id": "example-project",
    "project_number": "123456",
    "iap_members": ["user:developer@example.com"],
}
OBJECT_URL = "https://storage.googleapis.com/storage/v1/b/example-config-bucket/o/{}?alt=media"
METADATA_TOKEN = (
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
)
# wget answers the metadata server's token when asked as Google requires, and otherwise
# writes the object to the file after -O.
WGET = """#!/bin/sh
echo "$*" >> "{log}"
case "$*" in *"Metadata-Flavor: Google {metadata}"*) printf '{{"access_token":"meta-token"}}\\n'; exit 0 ;; esac
out=""
while [ "$#" -gt 0 ]; do
  case "$1" in -O) out="$2"; shift 2 ;; *) shift ;; esac
done
if [ -n "$out" ]; then cat "{body}" > "$out"; fi
printf '%s' "{stderr}" >&2
exit {exit}
"""


class FetchConfigTest(unittest.TestCase):
    def run_script(
        self,
        args: list[str],
        *,
        token: str | None = "token-from-gcloud",
        wget_body: str = json.dumps(CONFIG),
        wget_exit: int = 0,
        wget_stderr: str = "",
        failing_rm: bool = False,
    ) -> tuple[subprocess.CompletedProcess[str], str]:
        """The script's run, and each wget call, with only the tools it needs on PATH:
        gcloud printing `token`, or absent when it is None."""
        with tempfile.TemporaryDirectory() as td:
            bin_dir, log, body = Path(td) / "bin", Path(td) / "wget.log", Path(td) / "body"
            bin_dir.mkdir()
            body.write_text(wget_body)
            for tool in ("cat", "dirname", "mktemp", "mv", "rm", "sed"):
                (bin_dir / tool).symlink_to(shutil.which(tool) or f"/bin/{tool}")
            stubs = {
                "wget": WGET.format(
                    log=log, metadata=METADATA_TOKEN, body=body, stderr=wget_stderr, exit=wget_exit
                )
            }
            if token is not None:
                stubs["gcloud"] = f"#!/bin/sh\nprintf '%s\\n' '{token}'\n"
            if failing_rm:
                (bin_dir / "rm").unlink()
                stubs["rm"] = "#!/bin/sh\necho 'rm: failed' >&2\nexit 1\n"
            for name, text in stubs.items():
                (bin_dir / name).write_text(text)
                (bin_dir / name).chmod(0o755)
            result = subprocess.run(
                ["/bin/sh", str(SCRIPT), *args],
                capture_output=True,
                text=True,
                env={"PATH": str(bin_dir)},
                check=False,
            )
            return result, log.read_text() if log.exists() else ""

    def test_downloads_the_object_via_the_gcs_json_api_with_a_bearer_token(self) -> None:
        cases = {
            "gcloud's token": ("token-from-gcloud", "dev.tfvars.json", "dev.tfvars.json"),
            "a nested object": (
                "token-from-gcloud",
                "envs/dev.tfvars.json",
                "envs%2Fdev.tfvars.json",
            ),
            "no gcloud: the metadata server's token": (None, "dev.tfvars.json", "dev.tfvars.json"),
        }
        for case, (token, object_name, encoded) in cases.items():
            with self.subTest(case=case), tempfile.TemporaryDirectory() as td:
                dest = Path(td) / "private.auto.tfvars.json"
                result, calls = self.run_script(
                    ["example-config-bucket", object_name, str(dest)], token=token
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(json.loads(dest.read_text()), CONFIG)
                bearer = token or "meta-token"
                self.assertIn(f"Authorization: Bearer {bearer} {OBJECT_URL.format(encoded)}", calls)
                self.assertEqual(METADATA_TOKEN in calls, token is None)
                self.assertEqual(list(Path(td).iterdir()), [dest])

    def test_refuses_invalid_arguments_without_calling_the_network(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            dest = str(Path(td) / "out.json")
            cases = {
                "too few arguments": ["example-config-bucket", "dev.tfvars.json"],
                "an empty bucket": ["", "dev.tfvars.json", dest],
                "a bucket outside the character set": ["BadBucket", "dev.tfvars.json", dest],
                "a bucket starting with a dot": [".", "dev.tfvars.json", dest],
                "a bucket starting with a dash": ["-bucket", "dev.tfvars.json", dest],
                "a bucket with a traversal": ["b/../other", "dev.tfvars.json", dest],
                "an empty object": ["example-config-bucket", "", dest],
                "a dot object": ["example-config-bucket", ".", dest],
                "an object with a dot segment": ["example-config-bucket", "a/./b", dest],
                "an object with a leading slash": [
                    "example-config-bucket",
                    "/dev.tfvars.json",
                    dest,
                ],
                "an object with a traversal": ["example-config-bucket", "../other.json", dest],
                "an object with a query": [
                    "example-config-bucket",
                    "dev.tfvars.json?alt=json",
                    dest,
                ],
                "an empty destination": ["example-config-bucket", "dev.tfvars.json", ""],
            }
            for case, args in cases.items():
                with self.subTest(case=case):
                    result, calls = self.run_script(args)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(calls, "")
                    self.assertEqual(list(Path(td).iterdir()), [])

    def test_fails_closed_without_writing_the_destination(self) -> None:
        refused = "wget: server returned error: HTTP/1.1 403 Forbidden"
        cases = {
            "an empty token": {"token": ""},
            "a token with whitespace": {"token": "bad token"},
            "an HTTP error": {"wget_exit": 1, "wget_body": "partial", "wget_stderr": refused},
            "an empty body": {"wget_body": ""},
            "an HTTP error whose cleanup fails": {
                "wget_exit": 1,
                "wget_body": "partial",
                "failing_rm": True,
            },
        }
        for case, kwargs in cases.items():
            with self.subTest(case=case), tempfile.TemporaryDirectory() as td:
                dest = Path(td) / "private.auto.tfvars.json"
                result, _ = self.run_script(
                    ["example-config-bucket", "dev.tfvars.json", str(dest)], **kwargs
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(dest.exists())
                if not kwargs.get("failing_rm"):
                    self.assertEqual(list(Path(td).iterdir()), [])
                if "wget_stderr" in kwargs:
                    self.assertIn(refused, result.stderr)
                self.assertNotIn(kwargs.get("token") or "token-from-gcloud", result.stderr)


if __name__ == "__main__":
    unittest.main()
