"""infra/envs/dev/scripts/fetch-config.sh's wiring: reads one object from a GCS bucket via
the JSON API (`storage.objects.get` alone, avoiding `gcloud storage cp`'s bucket-level
`getStorageLayout` probe), validates its inputs, and fails closed without writing the
destination on any error (DEF-054). Stubs stand in for gcloud and wget."""

from __future__ import annotations

import json
import os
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


class FetchConfigTest(unittest.TestCase):
    def run_script(
        self,
        args: list[str],
        *,
        token: str = "token-from-gcloud",
        wget_body: str | None = None,
        wget_exit: int = 0,
        wget_stderr: str = "",
        failing_rm: bool = False,
    ) -> tuple[subprocess.CompletedProcess[str], str]:
        with tempfile.TemporaryDirectory() as bin_dir:
            log = Path(bin_dir) / "wget.log"
            body_file = Path(bin_dir) / "body"
            body_file.write_text(json.dumps(CONFIG) if wget_body is None else wget_body)
            (Path(bin_dir) / "gcloud").write_text(f"#!/bin/sh\nprintf '%s\\n' '{token}'\n")
            (Path(bin_dir) / "wget").write_text(
                "#!/bin/sh\n"
                f'echo "$*" >> "{log}"\n'
                'out=""\n'
                'while [ "$#" -gt 0 ]; do\n'
                '  case "$1" in\n'
                '    -O) out="$2"; shift 2 ;;\n'
                "    *) shift ;;\n"
                "  esac\n"
                "done\n"
                f'if [ -n "$out" ]; then cat "{body_file}" > "$out"; fi\n'
                + (f'printf "%s\\n" "{wget_stderr}" >&2\n' if wget_stderr else "")
                + f"exit {wget_exit}\n"
            )
            stub_names = ["gcloud", "wget"]
            if failing_rm:
                (Path(bin_dir) / "rm").write_text("#!/bin/sh\necho 'rm: failed' >&2\nexit 1\n")
                stub_names.append("rm")
            for stub in stub_names:
                (Path(bin_dir) / stub).chmod(0o755)
            env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}"}
            result = subprocess.run(
                ["sh", str(SCRIPT), *args], capture_output=True, text=True, env=env, check=False
            )
            calls = log.read_text() if log.exists() else ""
            return result, calls

    def test_downloads_object_via_gcs_json_api_with_bearer_token(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            dest = Path(td) / "private.auto.tfvars.json"
            result, calls = self.run_script(["example-config-bucket", "dev.tfvars.json", str(dest)])
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(dest.read_text()), CONFIG)
            self.assertIn("Authorization: Bearer token-from-gcloud", calls)
            self.assertIn(
                "https://storage.googleapis.com/storage/v1/b/example-config-bucket/o/dev.tfvars.json?alt=media",
                calls,
            )
            self.assertEqual(list(Path(td).iterdir()), [dest])

    def test_percent_encodes_nested_object_paths(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            dest = Path(td) / "out.json"
            result, calls = self.run_script(
                ["example-config-bucket", "envs/dev.tfvars.json", str(dest)]
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn(
                "https://storage.googleapis.com/storage/v1/b/example-config-bucket/o/envs%2Fdev.tfvars.json?alt=media",
                calls,
            )

    def test_uses_metadata_server_when_gcloud_is_absent(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            bin_dir = root / "bin"
            bin_dir.mkdir()
            log = root / "wget.log"
            dest = root / "private.auto.tfvars.json"
            body = root / "body"
            body.write_text(json.dumps(CONFIG))
            # Symlink only the POSIX tools the script and stub use so gcloud is absent on PATH.
            for tool in ("cat", "dirname", "mktemp", "mv", "rm", "sed"):
                real = shutil.which(tool)
                if real is None:
                    self.fail(f"{tool} not found on PATH")
                (bin_dir / tool).symlink_to(real)
            (bin_dir / "wget").write_text(
                "#!/bin/sh\n"
                f'echo "$*" >> "{log}"\n'
                'case "$*" in\n'
                '  *"Metadata-Flavor: Google"*"metadata.google.internal"*"/token"*)\n'
                '    printf \'{"access_token":"meta-token"}\\n\'\n'
                "    exit 0\n"
                "    ;;\n"
                "esac\n"
                'out=""\n'
                'while [ "$#" -gt 0 ]; do\n'
                '  case "$1" in\n'
                '    -O) out="$2"; shift 2 ;;\n'
                "    *) shift ;;\n"
                "  esac\n"
                "done\n"
                f'if [ -n "$out" ]; then cat "{body}" > "$out"; fi\n'
            )
            (bin_dir / "wget").chmod(0o755)
            env = {**os.environ, "PATH": str(bin_dir)}
            result = subprocess.run(
                ["/bin/sh", str(SCRIPT), "example-config-bucket", "dev.tfvars.json", str(dest)],
                capture_output=True,
                text=True,
                env=env,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(dest.read_text()), CONFIG)
            calls = log.read_text()
            self.assertIn(
                "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
                calls,
            )
            self.assertIn("Authorization: Bearer meta-token", calls)

    def test_refuses_invalid_arguments_without_calling_network(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            dest = Path(td) / "out.json"
            cases = [
                ("too few args", ["example-config-bucket", "dev.tfvars.json"]),
                ("empty bucket", ["", "dev.tfvars.json", str(dest)]),
                ("uppercase bucket", ["BadBucket", "dev.tfvars.json", str(dest)]),
                ("dot bucket", [".", "dev.tfvars.json", str(dest)]),
                ("leading dash bucket", ["-bucket", "dev.tfvars.json", str(dest)]),
                ("bucket traversal", ["b/../other", "dev.tfvars.json", str(dest)]),
                ("bucket query", ["b?x=1", "dev.tfvars.json", str(dest)]),
                ("empty object", ["example-config-bucket", "", str(dest)]),
                ("dot object", ["example-config-bucket", ".", str(dest)]),
                ("dot segment object", ["example-config-bucket", "a/./b", str(dest)]),
                ("leading slash object", ["example-config-bucket", "/dev.tfvars.json", str(dest)]),
                ("object traversal", ["example-config-bucket", "../other.json", str(dest)]),
                ("object query", ["example-config-bucket", "dev.tfvars.json?alt=json", str(dest)]),
                ("empty destination", ["example-config-bucket", "dev.tfvars.json", ""]),
            ]
            for case, args in cases:
                with self.subTest(case=case):
                    result, calls = self.run_script(args)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(calls, "")
                    self.assertFalse(dest.exists())

    def test_fails_closed_without_writing_destination_on_token_http_or_empty_errors(self) -> None:
        cases = [
            ("empty token", {"token": ""}),
            ("whitespace token", {"token": "bad token"}),
            (
                "http 403 error",
                {
                    "wget_exit": 1,
                    "wget_body": "partial",
                    "wget_stderr": "wget: server returned error: HTTP/1.1 403 Forbidden",
                },
            ),
            (
                "http 404 error",
                {
                    "wget_exit": 1,
                    "wget_body": "",
                    "wget_stderr": "wget: server returned error: HTTP/1.1 404 Not Found",
                },
            ),
            ("empty body", {"wget_exit": 0, "wget_body": ""}),
            (
                "http error with rm failure",
                {"wget_exit": 1, "wget_body": "partial", "failing_rm": True},
            ),
        ]
        for case, kwargs in cases:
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
                    self.assertIn(kwargs["wget_stderr"], result.stderr)
                if kwargs.get("token"):
                    self.assertNotIn(kwargs["token"], result.stderr)


if __name__ == "__main__":
    unittest.main()
