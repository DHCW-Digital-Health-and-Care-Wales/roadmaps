"""Hands a hosted command's output to its operator through Secret Manager (STY-104 D9).

The platform jobs add a version to one secret and read none; the operator reads the
version the job's log line names, then destroys it. The scheduled unread-output clean-up
job (`purge.operator_outputs`, STY-267) shares this stdlib HTTPS boundary to list and
destroy stale versions without ever calling `versions.access`. Nothing here reaches
stdout, stderr or a log.
"""

import base64
import json
import re
import urllib.error
import urllib.request
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from http.client import HTTPException
from typing import Final, override
from urllib.parse import urlencode

from roadmaps_api.google_metadata import access_token

SECRET_MANAGER_URL: Final = "https://secretmanager.googleapis.com/v1"  # noqa: S105 - an address
OUTPUT_SECRET_ID: Final = "platform-operator-output"  # noqa: S105 - a secret's name
# Secret Manager takes no narrower scope: the account's one grant bounds what it may do.
_SCOPE: Final = "https://www.googleapis.com/auth/cloud-platform"
TIMEOUT_SECONDS: Final = 10
# Secret Manager's quota for one version's data, before its base64.
MAX_OUTPUT_BYTES: Final = 64 * 1024
_VERSION: Final = re.compile(r"projects/[^/]+/secrets/([^/]+)/versions/([1-9][0-9]*)", re.ASCII)
_VERSION_NUMBER: Final = re.compile(r"[1-9][0-9]*", re.ASCII)
_VERSION_STATES: Final = frozenset({"ENABLED", "DISABLED", "DESTROYED"})


class DeliveryError(Exception):
    """Secret Manager failed or gave an unusable answer; its text holds no payload or body."""


class OutputTooLargeError(DeliveryError):
    """The output is past the quota: refused whole, never cut short, and not sent."""


@dataclass(frozen=True)
class SecretVersion:
    """Metadata of one Secret Manager version, never its payload."""

    number: str
    state: str
    create_time: datetime


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Fails on a redirect, which would send the token and the output elsewhere."""

    @override
    def redirect_request(self, *_args: object, **_kwargs: object) -> None:
        return None


def _request_json(
    path: str,
    *,
    method: str,
    body: Mapping[str, object] | None = None,
    query: Mapping[str, str] | None = None,
) -> dict[str, object]:
    url = f"{SECRET_MANAGER_URL}/{path}"
    if query:
        url = f"{url}?{urlencode(query)}"
    headers = {"Authorization": f"Bearer {access_token(_SCOPE)}"}
    data: bytes | None = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(  # noqa: S310 - the fixed address above
        url, data=data, headers=headers, method=method
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect)
    try:
        with opener.open(request, timeout=TIMEOUT_SECONDS) as response:
            answer = json.load(response)
    except (OSError, HTTPException) as error:
        if isinstance(error, urllib.error.HTTPError):
            error.close()
        msg = "Secret Manager request failed."
        raise DeliveryError(msg) from error
    except ValueError:
        msg = "Secret Manager returned invalid JSON."
        raise DeliveryError(msg) from None
    if not isinstance(answer, dict):
        msg = "Secret Manager's answer is not a JSON object."
        raise DeliveryError(msg)
    return answer


def _parse_version_number(secret: str, name: object) -> str:
    expected_secret_id = secret.rsplit("/", 1)[-1]
    matched = _VERSION.fullmatch(name) if isinstance(name, str) else None
    if matched is None or matched[1] != expected_secret_id:
        msg = "Secret Manager's answer names no matching version."
        raise DeliveryError(msg)
    return matched[2]


def _parse_create_time(raw: object) -> datetime:
    if not isinstance(raw, str):
        msg = "Secret Manager's version has no createTime."
        raise DeliveryError(msg)
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        msg = "Secret Manager's version has an invalid createTime."
        raise DeliveryError(msg) from None
    if parsed.tzinfo is None:
        msg = "Secret Manager's version createTime has no timezone."
        raise DeliveryError(msg)
    return parsed.astimezone(UTC)


def add_output_version(secret: str, output: Mapping[str, object]) -> str:
    """Adds `output`, as JSON, as the secret's next version, and answers its number."""
    payload = json.dumps(output).encode()
    if len(payload) > MAX_OUTPUT_BYTES:
        msg = "The output is larger than Secret Manager takes."
        raise OutputTooLargeError(msg)
    data = base64.b64encode(payload).decode()
    answer = _request_json(
        f"{secret}:addVersion",
        method="POST",
        body={"payload": {"data": data}},
    )
    return _parse_version_number(secret, answer.get("name"))


def list_secret_versions(secret: str) -> list[SecretVersion]:
    """Lists every version's metadata across all pages without accessing any payload."""
    versions: list[SecretVersion] = []
    seen_tokens: set[str] = set()
    page_token: str | None = None
    while True:
        query = {"pageToken": page_token} if page_token else None
        answer = _request_json(f"{secret}/versions", method="GET", query=query)
        raw_versions = answer.get("versions", [])
        if not isinstance(raw_versions, list):
            msg = "Secret Manager's version list is malformed."
            raise DeliveryError(msg)
        for entry in raw_versions:
            if not isinstance(entry, dict):
                msg = "Secret Manager's version entry is malformed."
                raise DeliveryError(msg)
            number = _parse_version_number(secret, entry.get("name"))
            state = entry.get("state")
            if not isinstance(state, str) or state not in _VERSION_STATES:
                msg = "Secret Manager's version has an unknown state."
                raise DeliveryError(msg)
            create_time = _parse_create_time(entry.get("createTime"))
            versions.append(SecretVersion(number=number, state=state, create_time=create_time))
        next_token = answer.get("nextPageToken")
        if next_token is None or next_token == "":
            return versions
        if not isinstance(next_token, str) or next_token in seen_tokens:
            msg = "Secret Manager returned an invalid nextPageToken."
            raise DeliveryError(msg)
        seen_tokens.add(next_token)
        page_token = next_token


def destroy_secret_version(secret: str, version: str) -> None:
    """Permanently destroys one secret version and verifies its destroyed state."""
    if _VERSION_NUMBER.fullmatch(version) is None:
        msg = "Secret version number is invalid."
        raise DeliveryError(msg)
    answer = _request_json(
        f"{secret}/versions/{version}:destroy",
        method="POST",
        body={},
    )
    if (
        _parse_version_number(secret, answer.get("name")) != version
        or answer.get("state") != "DESTROYED"
    ):
        msg = "Secret Manager did not confirm version destruction."
        raise DeliveryError(msg)
