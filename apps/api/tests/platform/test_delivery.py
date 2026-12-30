"""STY-104 D9, D16: a job's output reaches its secret alone, or the command fails."""

import base64
import json
import traceback
from collections.abc import Iterator
from datetime import UTC, datetime

import pytest

from roadmaps_api import google_metadata
from roadmaps_api.google_metadata import MetadataError, project_id
from roadmaps_api.platform import delivery
from roadmaps_api.platform.delivery import (
    MAX_OUTPUT_BYTES,
    OUTPUT_SECRET_ID,
    DeliveryError,
    OutputTooLargeError,
    add_output_version,
    destroy_secret_version,
    list_secret_versions,
)
from tests.google_stub import StubServer, serving_stub
from tests.platform.support import OUTPUT_SECRET, PROJECT
from tests.support import PLANTED, free_port

VERSION_NAME = "projects/123/secrets/platform-operator-output/versions/7"


@pytest.fixture
def metadata(monkeypatch: pytest.MonkeyPatch) -> Iterator[StubServer]:
    stub = StubServer(json.dumps({"access_token": "a-token"}).encode())
    with serving_stub(stub) as origin:
        monkeypatch.setattr(google_metadata, "TOKEN_URL", f"{origin}/token")
        monkeypatch.setattr(google_metadata, "PROJECT_ID_URL", f"{origin}/project")
        yield stub


@pytest.fixture
def secrets(monkeypatch: pytest.MonkeyPatch) -> Iterator[StubServer]:
    stub = StubServer(json.dumps({"name": VERSION_NAME}).encode())
    with serving_stub(stub) as origin:
        monkeypatch.setattr(delivery, "SECRET_MANAGER_URL", f"{origin}/v1")
        yield stub


@pytest.mark.usefixtures("metadata")
def test_output_is_added_as_a_version_past_any_proxy(
    secrets: StubServer, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("http_proxy", f"http://127.0.0.1:{free_port()}")
    monkeypatch.delenv("no_proxy", raising=False)

    assert add_output_version(OUTPUT_SECRET, {"invitation_url": PLANTED}) == "7"

    [sent] = secrets.requests
    assert sent.path == f"/v1/{OUTPUT_SECRET}:addVersion"
    assert sent.headers["Authorization"] == "Bearer a-token"
    data = json.loads(sent.body)["payload"]["data"]
    assert json.loads(base64.b64decode(data)) == {"invitation_url": PLANTED}


def test_an_output_past_the_quota_is_refused_whole_before_any_request(
    metadata: StubServer, secrets: StubServer
) -> None:
    """STY-259 S1: Secret Manager's quota counts the data before its base64."""
    padding = "x" * (MAX_OUTPUT_BYTES - len(json.dumps({"people": ""})))
    assert MAX_OUTPUT_BYTES == 65_536

    with pytest.raises(OutputTooLargeError):
        add_output_version(OUTPUT_SECRET, {"people": f"{padding}x"})
    assert metadata.requests == secrets.requests == []

    assert add_output_version(OUTPUT_SECRET, {"people": padding}) == "7"
    [sent] = secrets.requests
    data = base64.b64decode(json.loads(sent.body)["payload"]["data"])
    assert len(data) == MAX_OUTPUT_BYTES
    assert json.loads(data) == {"people": padding}


BAD_ANSWERS = {
    "an error": (403, PLANTED.encode()),
    "no JSON": (200, PLANTED.encode()),
    "not an object": (200, b"[]"),
    "no name": (200, b"{}"),
    "no version's name": (200, json.dumps({"name": f"{VERSION_NAME}/{PLANTED}"}).encode()),
}


@pytest.mark.usefixtures("metadata")
@pytest.mark.parametrize(("status", "body"), BAD_ANSWERS.values(), ids=BAD_ANSWERS)
def test_any_other_answer_fails_and_repeats_nothing(
    secrets: StubServer, status: int, body: bytes
) -> None:
    secrets.status, secrets.body = status, body

    with pytest.raises(DeliveryError) as raised:
        add_output_version(OUTPUT_SECRET, {"invitation_url": PLANTED})

    assert PLANTED not in "".join(traceback.format_exception(raised.value))


@pytest.mark.usefixtures("metadata")
def test_a_redirect_is_never_followed(secrets: StubServer) -> None:
    elsewhere = StubServer(json.dumps({"name": VERSION_NAME}).encode())
    with serving_stub(elsewhere) as origin:
        secrets.status, secrets.headers = 302, {"Location": f"{origin}/v1"}

        with pytest.raises(DeliveryError):
            add_output_version(OUTPUT_SECRET, {"invitation_url": PLANTED})

    assert elsewhere.requests == []


def test_the_project_is_the_metadata_server_s(metadata: StubServer) -> None:
    metadata.body = PROJECT.encode()
    assert project_id() == PROJECT
    assert metadata.requests[0].headers["Metadata-Flavor"] == "Google"

    metadata.body = f"{PLANTED}/x".encode()
    with pytest.raises(MetadataError) as raised:
        project_id()
    assert PLANTED not in str(raised.value)


def _version_entry(
    number: str,
    state: str,
    create_time: str = "2026-12-30T00:00:00Z",
    *,
    target: str = OUTPUT_SECRET_ID,
) -> dict[str, str]:
    return {
        "name": f"projects/123/secrets/{target}/versions/{number}",
        "state": state,
        "createTime": create_time,
    }


BAD_LIST_ANSWERS = {
    "wrong secret id": json.dumps(
        {"versions": [_version_entry("1", "ENABLED", target="other-secret")]}
    ).encode(),
    "unknown state": json.dumps({"versions": [_version_entry("1", "STATE_UNSPECIFIED")]}).encode(),
    "bad createTime": json.dumps(
        {"versions": [_version_entry("1", "ENABLED", create_time=PLANTED)]}
    ).encode(),
    "naive createTime": json.dumps(
        {"versions": [_version_entry("1", "ENABLED", create_time="2026-12-30T00:00:00")]}
    ).encode(),
    "repeated nextPageToken": json.dumps({"versions": [], "nextPageToken": "loop-token"}).encode(),
}


@pytest.mark.usefixtures("metadata")
@pytest.mark.parametrize("body", BAD_LIST_ANSWERS.values(), ids=BAD_LIST_ANSWERS)
def test_list_secret_versions_fails_closed_without_leaking_response(
    secrets: StubServer, body: bytes
) -> None:
    secrets.body = body

    with pytest.raises(DeliveryError) as raised:
        list_secret_versions(OUTPUT_SECRET)

    assert PLANTED not in "".join(traceback.format_exception(raised.value))


@pytest.mark.usefixtures("metadata")
def test_destroy_secret_version_refuses_bad_version_and_unconfirmed_answers(
    secrets: StubServer,
) -> None:
    with pytest.raises(DeliveryError):
        destroy_secret_version(OUTPUT_SECRET, "latest")

    secrets.body = json.dumps(
        _version_entry("7", "ENABLED", datetime.now(UTC).isoformat().replace("+00:00", "Z"))
    ).encode()
    with pytest.raises(DeliveryError):
        destroy_secret_version(OUTPUT_SECRET, "7")
