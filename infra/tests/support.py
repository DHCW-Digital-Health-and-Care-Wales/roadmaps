"""Shared paths, environment and urllib test fakes for the infra unit tests: the scripts
they test live beside the configs that run them, under infra/cloudbuild/scripts/ and
infra/bootstrap/policy-check/, or in infra/scripts/."""

from __future__ import annotations

import email.message
import io
import os
import sys
import urllib.error
from pathlib import Path
from typing import Any

INFRA = Path(__file__).resolve().parents[1]
for directory in (
    INFRA / "cloudbuild" / "scripts",
    INFRA / "bootstrap" / "policy-check",
    INFRA / "scripts",
):
    sys.path.insert(0, str(directory))


def outside_git() -> dict[str, str]:
    """The environment without Git's own variables: a caller's GIT_DIR, GIT_WORK_TREE or
    GIT_INDEX_FILE (a git hook's, say) would point a test's git at the caller's repository."""
    return {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}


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
