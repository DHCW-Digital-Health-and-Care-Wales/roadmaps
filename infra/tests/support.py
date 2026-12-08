"""Shared paths and urllib test fakes for the infra unit tests: the scripts they test live
beside the configs that run them, under infra/cloudbuild/scripts/ and
infra/bootstrap/policy-check/."""

from __future__ import annotations

import email.message
import io
import sys
import urllib.error
from pathlib import Path
from typing import Any

INFRA = Path(__file__).resolve().parents[1]
for directory in (INFRA / "cloudbuild" / "scripts", INFRA / "bootstrap" / "policy-check"):
    sys.path.insert(0, str(directory))


class FakeResponse:
    def __init__(self, body: bytes) -> None:
        self._body = body

    def __enter__(self) -> FakeResponse:
        return self

    def __exit__(self, *_: Any) -> None:
        return None

    def read(self, _: int = -1) -> bytes:
        return self._body


def make_http_error(
    url: str, code: int, reason: str, body: bytes | None = None
) -> urllib.error.HTTPError:
    fp = io.BytesIO(body) if body is not None else None
    return urllib.error.HTTPError(url, code, reason, email.message.Message(), fp)
