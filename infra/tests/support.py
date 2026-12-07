"""Shared paths and urllib test fakes for the infra unit tests: the scripts they test live
beside the configs that run them, under infra/cloudbuild/scripts/ and
infra/bootstrap/policy-check/."""

from __future__ import annotations

import email.message
import io
import sys
import urllib.error
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Protocol

INFRA = Path(__file__).resolve().parents[1]
for directory in (INFRA / "cloudbuild" / "scripts", INFRA / "bootstrap" / "policy-check"):
    sys.path.insert(0, str(directory))


class FakeResponse:
    def __init__(
        self, body: bytes | Exception, status: int = 200, headers: Mapping[str, str] | None = None
    ) -> None:
        self._body = body
        self.status = status
        self.headers = dict(headers or {})

    def __enter__(self) -> FakeResponse:
        return self

    def __exit__(self, *_: Any) -> None:
        return None

    def read(self, _: int = -1) -> bytes:
        if isinstance(self._body, Exception):
            raise self._body
        return self._body


class _BodyStream(Protocol):
    def read(self, size: int = -1) -> bytes: ...
    def close(self) -> None: ...


def make_http_error(
    url: str,
    code: int,
    reason: str,
    body: bytes | _BodyStream | None = None,
    headers: Mapping[str, str] | None = None,
) -> urllib.error.HTTPError:
    msg = email.message.Message()
    for key, value in (headers or {}).items():
        msg[key] = value
    fp: Any = io.BytesIO(body) if isinstance(body, bytes) else body
    return urllib.error.HTTPError(url, code, reason, msg, fp)
