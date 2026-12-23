"""Hands a hosted command's output to its operator through Secret Manager (STY-104 D9).

The job may add a version to one secret and read none; the operator reads the version the
job's log line names, then destroys it. Nothing here reaches stdout, stderr or a log.
"""

import base64
import json
import re
import urllib.error
import urllib.request
from collections.abc import Mapping
from http.client import HTTPException
from typing import Final, override

from roadmaps_api.google_metadata import access_token

SECRET_MANAGER_URL: Final = "https://secretmanager.googleapis.com/v1"  # noqa: S105 - an address
# Secret Manager takes no narrower scope: the account's one grant bounds what it may do.
_SCOPE: Final = "https://www.googleapis.com/auth/cloud-platform"
TIMEOUT_SECONDS: Final = 10
# Secret Manager's quota for one version's data, before its base64.
MAX_OUTPUT_BYTES: Final = 64 * 1024
_VERSION: Final = re.compile(r"projects/[^/]+/secrets/[^/]+/versions/([1-9][0-9]*)", re.ASCII)


class DeliveryError(Exception):
    """The output was not delivered; its text holds nothing of what was sent or answered."""


class OutputTooLargeError(DeliveryError):
    """The output is past the quota: refused whole, never cut short, and not sent."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Fails on a redirect, which would send the token and the output elsewhere."""

    @override
    def redirect_request(self, *_args: object, **_kwargs: object) -> None:
        return None


def add_output_version(secret: str, output: Mapping[str, object]) -> str:
    """Adds `output`, as JSON, as the secret's next version, and answers its number."""
    payload = json.dumps(output).encode()
    if len(payload) > MAX_OUTPUT_BYTES:
        msg = "The output is larger than Secret Manager takes."
        raise OutputTooLargeError(msg)
    data = base64.b64encode(payload).decode()
    request = urllib.request.Request(  # noqa: S310 - the fixed address above
        f"{SECRET_MANAGER_URL}/{secret}:addVersion",
        data=json.dumps({"payload": {"data": data}}).encode(),
        headers={
            "Authorization": f"Bearer {access_token(_SCOPE)}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect)
    try:
        with opener.open(request, timeout=TIMEOUT_SECONDS) as response:
            answer = json.load(response)
    except (OSError, HTTPException) as error:
        if isinstance(error, urllib.error.HTTPError):
            error.close()
        msg = "Secret Manager did not take the output."
        raise DeliveryError(msg) from error
    except ValueError:
        answer = None
    name = answer.get("name") if isinstance(answer, dict) else None
    version = _VERSION.fullmatch(name) if isinstance(name, str) else None
    if version is None:
        msg = "Secret Manager's answer names no version."
        raise DeliveryError(msg)
    return version[1]
