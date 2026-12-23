"""Verifies an image's SLSA v1.0 provenance before deploy-dev deploys it (STY-119 D18), and
before an operator copies it into another project (verify_production_image.py).

Cloud Build signs each VERIFIED image's provenance as a DSSE envelope. This checks the
envelope's signature against the verifying public key pinned in this repository
(infra/cloudbuild/provenance-key.json: the `verified-builder` KMS key's resource name,
the public key and its SHA-256), never against a key the envelope names: its `keyid` is
ignored. The pinned key is the one Cloud KMS serves for Cloud Build's SLSA v1.0
envelopes (STY-126); with any field empty, every verification fails. Then, from the
payload it verified, never another copy, it asserts the statement names the image's
digest, this repository, main, the repo-tracked build config, the trigger, no
substitution beyond the allow-list and the commit.

Standard library and the openssl binary only, as the gcloud image carries them; its unit
tests are infra/tests/test_provenance.py.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
import os
import subprocess
import tempfile
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any

PAYLOAD_TYPE = "application/vnd.in-toto+json"
STATEMENT_TYPE = "https://in-toto.io/Statement/v1"
PREDICATE_TYPE = "https://slsa.dev/provenance/v1"
MAIN = "refs/heads/main"

# (public key PEM, message, signature) -> whether the signature verifies.
Verifier = Callable[[bytes, bytes, bytes], bool]


class ProvenanceError(Exception):
    """The image's provenance does not prove what is expected of it."""


@dataclass(frozen=True)
class PinnedKey:
    kms_key: str
    public_key_sha256: str
    public_key_pem: str

    @classmethod
    def load(cls, path: str) -> PinnedKey:
        with open(path, encoding="utf-8") as file:
            pinned = json.load(file)
        return cls(pinned["kms_key"], pinned["public_key_sha256"], pinned["public_key_pem"])


@dataclass(frozen=True)
class Expectation:
    """What the verified statement must say of one image."""

    digest: str
    repository: str
    config_path: str
    trigger_uri: str
    commit: str
    substitutions: Mapping[str, str] = field(default_factory=dict)


def pae(payload_type: str, payload: bytes) -> bytes:
    """DSSE's pre-authentication encoding, the bytes the signature covers."""
    kind = payload_type.encode()
    return b"DSSEv1 %d %s %d %s" % (len(kind), kind, len(payload), payload)


def _b64decode(value: str) -> bytes:
    # DSSE allows standard or URL-safe base64, padded or not.
    padded = value + "=" * (-len(value) % 4)
    try:
        return base64.b64decode(padded.replace("-", "+").replace("_", "/"), validate=True)
    except (binascii.Error, ValueError) as error:
        raise ProvenanceError(f"malformed base64 in the envelope: {error}") from None


def openssl_verify(public_key_pem: bytes, message: bytes, signature: bytes) -> bool:
    """ECDSA or RSA over SHA-256, as Cloud KMS signs, by the openssl binary."""
    with tempfile.TemporaryDirectory() as work:
        paths = {}
        for name, content in (
            ("key.pem", public_key_pem),
            ("message", message),
            ("signature", signature),
        ):
            paths[name] = os.path.join(work, name)
            with open(paths[name], "wb") as file:
                file.write(content)
        result = subprocess.run(
            [
                "openssl",
                "dgst",
                "-sha256",
                "-verify",
                paths["key.pem"],
                "-signature",
                paths["signature"],
                paths["message"],
            ],
            capture_output=True,
            check=False,
        )
        return result.returncode == 0


def verify_envelope(
    envelope: Mapping[str, Any], key: PinnedKey, verifier: Verifier = openssl_verify
) -> bytes:
    """The envelope's payload, once a signature on it verifies against the pinned key."""
    if not key.kms_key or not key.public_key_sha256 or not key.public_key_pem:
        raise ProvenanceError(
            "the verifying key is not pinned in infra/cloudbuild/provenance-key.json; "
            "pin the key Cloud KMS serves for Cloud Build's SLSA v1.0 provenance (STY-126)"
        )
    pem = key.public_key_pem.encode()
    if hashlib.sha256(pem).hexdigest() != key.public_key_sha256.lower():
        raise ProvenanceError("the pinned public key does not match its pinned SHA-256")
    if envelope.get("payloadType") != PAYLOAD_TYPE:
        raise ProvenanceError(f"the envelope's payload type is {envelope.get('payloadType')!r}")
    payload = _b64decode(str(envelope.get("payload", "")))
    message = pae(PAYLOAD_TYPE, payload)
    for signature in envelope.get("signatures") or []:
        # The signature's keyid is never consulted: only the pinned key counts.
        if verifier(pem, message, _b64decode(str(signature.get("sig", "")))):
            return payload
    raise ProvenanceError(f"no signature verifies against the pinned key {key.kms_key}")


def check_statement(payload: bytes, expected: Expectation) -> Mapping[str, Any]:
    """The verified statement, once it says everything `expected` requires."""
    try:
        statement = json.loads(payload)
    except json.JSONDecodeError as error:
        raise ProvenanceError(f"the payload is not JSON: {error}") from None
    problems = []
    if statement.get("_type") != STATEMENT_TYPE:
        problems.append(f"statement type {statement.get('_type')!r}")
    if statement.get("predicateType") != PREDICATE_TYPE:
        problems.append(f"predicate type {statement.get('predicateType')!r}")
    if not any(
        s.get("digest", {}).get("sha256") == expected.digest for s in statement.get("subject") or []
    ):
        problems.append(f"no subject with digest sha256:{expected.digest}")

    definition = (statement.get("predicate") or {}).get("buildDefinition") or {}
    external = definition.get("externalParameters") or {}
    source = external.get("buildConfigSource") or {}
    for what, got, want in (
        ("repository", source.get("repository"), expected.repository),
        ("ref", source.get("ref"), MAIN),
        ("build config path", source.get("path"), expected.config_path),
        (
            "trigger",
            (definition.get("internalParameters") or {}).get("triggerUri"),
            expected.trigger_uri,
        ),
    ):
        if got != want:
            problems.append(f"{what} {got!r}, not {want!r}")

    # Cloud Build's user substitutions are the ones named with a leading underscore.
    user = {k: v for k, v in (external.get("substitutions") or {}).items() if k.startswith("_")}
    for name, value in sorted(user.items()):
        if expected.substitutions.get(name) != value:
            problems.append(f"substitution {name}={value!r} is not allowed")

    commits = [
        d.get("digest", {}).get("gitCommit")
        for d in definition.get("resolvedDependencies") or []
        if "gitCommit" in d.get("digest", {})
    ]
    if not commits or any(c != expected.commit for c in commits):
        problems.append(f"source commit {commits!r}, not {expected.commit!r}")

    if problems:
        raise ProvenanceError("the verified provenance names " + "; ".join(problems))
    return statement


def verify(
    envelope: Mapping[str, Any],
    key: PinnedKey,
    expected: Expectation,
    verifier: Verifier = openssl_verify,
) -> Mapping[str, Any]:
    """Verifies the envelope's signature, then asserts from that same payload."""
    return check_statement(verify_envelope(envelope, key, verifier), expected)


def verify_described(described: Any, key: PinnedKey, expected: Expectation) -> None:
    """Returns once one provenance in `gcloud artifacts docker images describe
    --show-provenance`'s JSON verifies. ProvenanceError when none does; ValueError when it is
    not that command's answer."""
    if not isinstance(described, Mapping):
        raise ValueError("expected a JSON object")
    summary = described.get("provenance_summary")
    if summary is None:
        summary = {}
    if not isinstance(summary, Mapping):
        raise ValueError("expected a provenance_summary object")
    provenances = summary.get("provenance", [])
    if not isinstance(provenances, list):
        raise ValueError("expected a provenance list")
    failures = []
    for provenance in provenances:
        envelope = provenance.get("envelope") if isinstance(provenance, Mapping) else None
        try:
            verify(envelope if isinstance(envelope, Mapping) else {}, key, expected)
            return
        except ProvenanceError as error:
            failures.append(str(error))
    raise ProvenanceError("; ".join(failures) or "none found")
