"""The DSSE SLSA v1.0 verifier (STY-125 S3; STY-119 D18), with synthetic keypairs."""

from __future__ import annotations

import base64
import contextlib
import copy
import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from dataclasses import replace
from unittest import mock

import support  # puts the scripts on the path

import verify_production_image
from provenance import Expectation, PinnedKey, ProvenanceError, pae, verify, verify_described

REPOSITORY = "git+https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps"
COMMIT = "a" * 40
DIGEST = "b" * 64
TRIGGER = "projects/123/locations/europe-west2/triggers/build-prod-id"
EXPECTED = Expectation(
    digest=DIGEST,
    repository=REPOSITORY,
    config_path="infra/cloudbuild/build-prod.yaml",
    trigger_uri=TRIGGER,
    commit=COMMIT,
)
STATEMENT = {
    "_type": "https://in-toto.io/Statement/v1",
    "subject": [
        {"name": "europe-west2-docker.pkg.dev/p/roadmaps/roadmaps", "digest": {"sha256": DIGEST}}
    ],
    "predicateType": "https://slsa.dev/provenance/v1",
    "predicate": {
        "buildDefinition": {
            "buildType": "https://cloud.google.com/build/gcb-buildtypes/google-worker/v1",
            "externalParameters": {
                "buildConfigSource": {
                    "repository": REPOSITORY,
                    "ref": "refs/heads/main",
                    "path": "infra/cloudbuild/build-prod.yaml",
                },
                "substitutions": {},
            },
            "internalParameters": {"triggerUri": TRIGGER},
            "resolvedDependencies": [
                {"uri": f"{REPOSITORY}@refs/heads/main", "digest": {"gitCommit": COMMIT}}
            ],
        },
        "runDetails": {"builder": {"id": "https://cloudbuild.googleapis.com/GoogleHostedWorker"}},
    },
}


def _openssl(*args: str) -> None:
    subprocess.run(["openssl", *args], check=True, capture_output=True)


class Keys:
    """Two P-256 keypairs: the pinned one, and another."""

    def __init__(self, work: str) -> None:
        self.work = work
        for name in ("pinned", "other"):
            _openssl(
                "ecparam",
                "-name",
                "prime256v1",
                "-genkey",
                "-noout",
                "-out",
                self.path(f"{name}.key"),
            )
            _openssl(
                "ec", "-in", self.path(f"{name}.key"), "-pubout", "-out", self.path(f"{name}.pem")
            )

    def path(self, name: str) -> str:
        return os.path.join(self.work, name)

    def pem(self, name: str) -> str:
        with open(self.path(f"{name}.pem"), encoding="utf-8") as file:
            return file.read()

    def pinned(self) -> PinnedKey:
        pem = self.pem("pinned")
        return PinnedKey(
            "projects/verified-builder/locations/global/keyRings/attestor/cryptoKeys/google-hosted-worker/cryptoKeyVersions/1",
            hashlib.sha256(pem.encode()).hexdigest(),
            pem,
        )

    def sign(self, name: str, payload: bytes) -> str:
        message = self.path("message")
        with open(message, "wb") as file:
            file.write(pae("application/vnd.in-toto+json", payload))
        _openssl(
            "dgst", "-sha256", "-sign", self.path(f"{name}.key"), "-out", self.path("sig"), message
        )
        with open(self.path("sig"), "rb") as file:
            return base64.b64encode(file.read()).decode()


def envelope(keys: Keys, statement: dict, signer: str = "pinned", keyid: str = "pinned") -> dict:
    payload = json.dumps(statement).encode()
    return {
        "payloadType": "application/vnd.in-toto+json",
        "payload": base64.b64encode(payload).decode(),
        "signatures": [{"keyid": keyid, "sig": keys.sign(signer, payload)}],
    }


class VerifyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        cls.keys = Keys(cls.tmp.name)

    @classmethod
    def tearDownClass(cls) -> None:
        cls.tmp.cleanup()

    def test_a_validly_signed_main_payload_passes(self) -> None:
        statement = verify(envelope(self.keys, STATEMENT), self.keys.pinned(), EXPECTED)
        self.assertEqual(statement["subject"][0]["digest"]["sha256"], DIGEST)

    def test_url_safe_unpadded_base64_is_read(self) -> None:
        signed = envelope(self.keys, STATEMENT)
        signed["payload"] = signed["payload"].replace("+", "-").replace("/", "_").rstrip("=")
        verify(signed, self.keys.pinned(), EXPECTED)

    def test_an_unpinned_or_missing_key_fails_closed(self) -> None:
        pinned = self.keys.pinned()
        for key in (
            PinnedKey("", "", ""),
            replace(pinned, kms_key=""),
            replace(pinned, public_key_sha256=""),
            replace(pinned, public_key_pem=""),
        ):
            with self.subTest(key=key), self.assertRaisesRegex(ProvenanceError, "not pinned"):
                verify(envelope(self.keys, STATEMENT), key, EXPECTED)

    def test_a_pinned_key_that_does_not_match_its_checksum_fails(self) -> None:
        key = replace(self.keys.pinned(), public_key_pem=self.keys.pem("other"))
        with self.assertRaisesRegex(ProvenanceError, "does not match its pinned SHA-256"):
            verify(envelope(self.keys, STATEMENT, signer="other"), key, EXPECTED)

    def test_a_tampered_payload_fails(self) -> None:
        signed = envelope(self.keys, STATEMENT)
        tampered = copy.deepcopy(STATEMENT)
        tampered["subject"][0]["digest"]["sha256"] = "c" * 64
        signed["payload"] = base64.b64encode(json.dumps(tampered).encode()).decode()
        with self.assertRaisesRegex(ProvenanceError, "no signature verifies"):
            verify(signed, self.keys.pinned(), replace(EXPECTED, digest="c" * 64))

    def test_a_tampered_signature_fails(self) -> None:
        signed = envelope(self.keys, STATEMENT)
        raw = bytearray(base64.b64decode(signed["signatures"][0]["sig"]))
        raw[-1] ^= 0x01
        signed["signatures"][0]["sig"] = base64.b64encode(bytes(raw)).decode()
        with self.assertRaisesRegex(ProvenanceError, "no signature verifies"):
            verify(signed, self.keys.pinned(), EXPECTED)

    def test_another_key_fails_whatever_keyid_the_envelope_names(self) -> None:
        # The envelope names the pinned key's ID but is signed by another: the keyid is
        # never trusted, only the pinned key.
        signed = envelope(self.keys, STATEMENT, signer="other", keyid=self.keys.pinned().kms_key)
        with self.assertRaisesRegex(ProvenanceError, "no signature verifies"):
            verify(signed, self.keys.pinned(), EXPECTED)

    def test_the_pinned_key_passes_whatever_keyid_the_envelope_names(self) -> None:
        verify(
            envelope(self.keys, STATEMENT, keyid="projects/attacker/keys/1"),
            self.keys.pinned(),
            EXPECTED,
        )

    def test_no_signature_or_another_payload_type_fails(self) -> None:
        signed = envelope(self.keys, STATEMENT)
        for change, pattern in (
            ({"signatures": []}, "no signature verifies"),
            ({"payloadType": "text/plain"}, "payload type"),
            ({"payload": "!!!"}, "malformed base64"),
        ):
            with self.subTest(change=change), self.assertRaisesRegex(ProvenanceError, pattern):
                verify({**signed, **change}, self.keys.pinned(), EXPECTED)

    def test_each_mismatched_field_fails_from_the_verified_payload(self) -> None:
        def changed(path: list[str | int], value: object) -> dict:
            statement = copy.deepcopy(STATEMENT)
            node = statement
            for step in path[:-1]:
                node = node[step]
            node[path[-1]] = value
            return statement

        source = ["predicate", "buildDefinition", "externalParameters", "buildConfigSource"]
        dependency = [
            "predicate",
            "buildDefinition",
            "resolvedDependencies",
            0,
            "digest",
            "gitCommit",
        ]
        cases = {
            "repository": (
                changed([*source, "repository"], "git+https://github.com/someone/fork"),
                "repository",
            ),
            "ref": (changed([*source, "ref"], "refs/heads/feature"), "ref"),
            "manual run by SHA": (changed([*source, "ref"], ""), "ref"),
            "config path": (changed([*source, "path"], "cloudbuild.yaml"), "build config path"),
            "inline config": (
                changed(source, {"repository": REPOSITORY, "ref": "refs/heads/main"}),
                "build config path",
            ),
            "trigger": (
                changed(
                    ["predicate", "buildDefinition", "internalParameters", "triggerUri"],
                    "projects/123/locations/europe-west2/triggers/other",
                ),
                "trigger",
            ),
            "substitution": (
                changed(
                    ["predicate", "buildDefinition", "externalParameters", "substitutions"],
                    {"_IMAGE": "elsewhere"},
                ),
                "substitution _IMAGE",
            ),
            "commit": (changed(dependency, "c" * 40), "source commit"),
            "no commit": (
                changed(["predicate", "buildDefinition", "resolvedDependencies"], []),
                "source commit",
            ),
            "digest": (changed(["subject", 0, "digest", "sha256"], "c" * 64), "no subject"),
            "predicate type": (
                changed(["predicateType"], "https://slsa.dev/provenance/v0.2"),
                "predicate type",
            ),
            "statement type": (
                changed(["_type"], "https://in-toto.io/Statement/v0.1"),
                "statement type",
            ),
        }
        for case, (statement, pattern) in cases.items():
            with self.subTest(case=case), self.assertRaisesRegex(ProvenanceError, pattern):
                verify(envelope(self.keys, statement), self.keys.pinned(), EXPECTED)

    def test_an_allowed_substitution_with_its_value_passes(self) -> None:
        statement = copy.deepcopy(STATEMENT)
        statement["predicate"]["buildDefinition"]["externalParameters"]["substitutions"] = {
            "_TARGET": "dev",
            "COMMIT_SHA": COMMIT,
        }
        verify(
            envelope(self.keys, statement),
            self.keys.pinned(),
            replace(EXPECTED, substitutions={"_TARGET": "dev"}),
        )
        with self.assertRaisesRegex(ProvenanceError, "substitution _TARGET"):
            verify(
                envelope(self.keys, statement),
                self.keys.pinned(),
                replace(EXPECTED, substitutions={"_TARGET": "prod"}),
            )


class VerifyDescribedTest(unittest.TestCase):
    """What gcloud answers of an image, as deploy-dev and the operator's check read it."""

    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.keys = Keys(tmp.name)

    def verify(self, *provenances: object) -> None:
        described = {"provenance_summary": {"provenance": list(provenances)}}
        verify_described(described, self.keys.pinned(), EXPECTED)

    def test_one_provenance_that_verifies_is_enough(self) -> None:
        self.verify(
            None,
            {"envelope": None},
            {"envelope": envelope(self.keys, STATEMENT, signer="other")},
            {"envelope": envelope(self.keys, STATEMENT)},
        )

    def test_none_that_verifies_is_refused_with_every_reason(self) -> None:
        branch = copy.deepcopy(STATEMENT)
        source = branch["predicate"]["buildDefinition"]["externalParameters"]["buildConfigSource"]
        source["ref"] = "refs/heads/other"
        with self.assertRaisesRegex(ProvenanceError, "no signature.*; .*refs/heads/other"):
            self.verify(
                {"envelope": envelope(self.keys, STATEMENT, signer="other")},
                {"envelope": envelope(self.keys, branch)},
            )
        for described in ({}, {"provenance_summary": None}):
            with (
                self.subTest(described=described),
                self.assertRaisesRegex(ProvenanceError, "none found"),
            ):
                verify_described(described, self.keys.pinned(), EXPECTED)

    def test_another_answer_is_an_error(self) -> None:
        for described in (
            [],
            {"provenance_summary": []},
            {"provenance_summary": {"provenance": {}}},
        ):
            with self.subTest(described=described), self.assertRaises(ValueError):
                verify_described(described, self.keys.pinned(), EXPECTED)


class VerifyProductionImageTest(unittest.TestCase):
    """The operator's check before a copy into `pre-prod` or `prod` (STY-255 S3): its exit
    code is what stops the copy."""

    def test_it_accepts_build_prod_s_build_of_that_commit_alone(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            keys = Keys(tmp)
            answer = json.dumps(
                {"provenance_summary": {"provenance": [{"envelope": envelope(keys, STATEMENT)}]}}
            )
            for commit, code in ((COMMIT, 0), ("c" * 40, 1)):
                args = ["--digest", f"sha256:{DIGEST}", "--commit", commit]
                with (
                    self.subTest(commit=commit),
                    mock.patch.object(
                        verify_production_image, "load_pinned_key", return_value=keys.pinned()
                    ),
                    mock.patch("sys.stdin", io.StringIO(answer)),
                    contextlib.redirect_stdout(io.StringIO()),
                    contextlib.redirect_stderr(io.StringIO()),
                ):
                    self.assertEqual(
                        verify_production_image.main([*args, "--trigger-uri", TRIGGER]), code
                    )

    def test_a_refusal_exits_non_zero_which_stops_the_copy(self) -> None:
        script = support.INFRA / "cloudbuild" / "scripts" / "verify_production_image.py"
        args = ["--digest", f"sha256:{DIGEST}", "--commit", COMMIT, "--trigger-uri", TRIGGER]
        for answer in ("{}", "not JSON"):
            with self.subTest(answer=answer):
                result = subprocess.run(
                    [sys.executable, str(script), *args],
                    input=answer,
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual((result.returncode, result.stdout), (1, ""))
                self.assertRegex(result.stderr, "^REFUSED: ")


class CommittedKeyTest(unittest.TestCase):
    """infra/cloudbuild/provenance-key.json, as deploy-dev loads it: a key version in
    Google's verified-builder project, with a public key that parses and matches its
    checksum, so an edit that breaks or empties the pin fails here rather than as
    deploy-dev's refusal. Where the key comes from is the re-pin PR's review (runbook,
    step 8)."""

    def test_the_committed_key_is_pinned_and_consistent(self) -> None:
        key = PinnedKey.load(str(support.INFRA / "cloudbuild" / "provenance-key.json"))
        self.assertTrue(
            all((key.kms_key, key.public_key_sha256, key.public_key_pem)), "every field is pinned"
        )
        self.assertRegex(
            key.kms_key,
            r"^projects/verified-builder/locations/[^/]+/keyRings/[^/]+/cryptoKeys/[^/]+/cryptoKeyVersions/\d+\Z",
        )
        self.assertEqual(
            hashlib.sha256(key.public_key_pem.encode()).hexdigest(), key.public_key_sha256
        )
        parsed = subprocess.run(
            ["openssl", "pkey", "-pubin", "-noout"],
            input=key.public_key_pem.encode(),
            capture_output=True,
            check=False,
        )
        self.assertEqual(parsed.returncode, 0, parsed.stderr.decode())


if __name__ == "__main__":
    unittest.main()
