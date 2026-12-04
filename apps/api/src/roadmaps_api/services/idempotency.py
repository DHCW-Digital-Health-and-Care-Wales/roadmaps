"""What a write route's `Idempotency-Key` replays against (ADR-017 _STY-128 amendments_).

A change set keeps the hash of the request that opened it; a retry with the same key
replays only with the same hash.
"""

import hashlib
import json
from collections.abc import Mapping


def request_hash(body: Mapping[str, object]) -> bytes:
    """SHA-256 of the normalised request body as canonical JSON: keys sorted, no spaces."""
    canonical = json.dumps(body, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(canonical.encode()).digest()
