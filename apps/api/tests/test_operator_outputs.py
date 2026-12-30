"""Scheduled unread `platform-operator-output` clean-up CLI (STY-267 S2, S4, D6).

Proves pure 12-hour strict cutoff logic, fail-closed argument/environment/isolation
checks, paginated Secret Manager list/destroy HTTP boundaries with zero `versions.access`,
allow-listed JSON log output, and failure handling.
"""

import json
import subprocess
import sys
import traceback
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from roadmaps_api import google_metadata
from roadmaps_api.logs import ALLOWED_EXTRA_FIELDS
from roadmaps_api.platform import delivery
from roadmaps_api.platform.delivery import (
    OUTPUT_SECRET_ID,
    DeliveryError,
    SecretVersion,
    destroy_secret_version,
    list_secret_versions,
)
from roadmaps_api.purge import operator_outputs
from roadmaps_api.purge.operator_outputs import MAX_VERSION_AGE, TABLE, stale_version_numbers
from roadmaps_api.settings import DATABASE_URL, ENV, PURGE_DATABASE_URL
from tests.google_stub import Received, StubServer, serving_stub
from tests.platform.support import OUTPUT_SECRET, PROJECT
from tests.support import PLANTED, Lines, free_port

_BASE_LOG_FIELDS = frozenset(
    {
        "time",
        "level",
        "logger",
        "message",
        "exception_type",
        "exception_causes",
        "stack",
    }
)


def _version_entry(
    number: str,
    state: str,
    create_time: datetime,
    *,
    target: str = OUTPUT_SECRET_ID,
) -> dict[str, Any]:
    return {
        "name": f"projects/123/secrets/{target}/versions/{number}",
        "state": state,
        "createTime": create_time.isoformat().replace("+00:00", "Z"),
    }


@pytest.fixture
def metadata(monkeypatch: pytest.MonkeyPatch) -> Iterator[StubServer]:
    def respond(received: Received) -> tuple[int, dict[str, str], bytes]:
        if received.path.startswith("/token"):
            return 200, {}, json.dumps({"access_token": "cleanup-token"}).encode()
        if received.path == "/project":
            return 200, {}, PROJECT.encode()
        return 404, {}, b""

    stub = StubServer(responder=respond)
    with serving_stub(stub) as origin:
        monkeypatch.setattr(google_metadata, "TOKEN_URL", f"{origin}/token")
        monkeypatch.setattr(google_metadata, "PROJECT_ID_URL", f"{origin}/project")
        yield stub


def test_stale_version_numbers_enforces_strict_twelve_hour_cutoff_and_states() -> None:
    now = datetime(2026, 12, 30, 12, 0, 0, tzinfo=UTC)
    cutoff = now - MAX_VERSION_AGE
    versions = [
        SecretVersion("10", "ENABLED", cutoff - timedelta(microseconds=1)),
        SecretVersion("2", "DISABLED", cutoff - timedelta(hours=3)),
        SecretVersion("3", "ENABLED", cutoff),
        SecretVersion("4", "DISABLED", cutoff),
        SecretVersion("5", "ENABLED", now - timedelta(hours=11, minutes=59)),
        SecretVersion("6", "DESTROYED", cutoff - timedelta(days=5)),
    ]

    assert stale_version_numbers(versions, now=now) == ["2", "10"]


def test_cli_refuses_arguments_roadmaps_vars_and_non_isolated_cloud_run(
    lines: Lines,
) -> None:
    assert operator_outputs.main([PLANTED], environ={}) == 2
    [arg_line] = lines.read()
    assert arg_line["message"] == "purge.invalid_args"
    assert arg_line["table"] == TABLE

    unexpected_env = {
        ENV: PLANTED,
        DATABASE_URL: f"postgresql+psycopg://u:{PLANTED}@127.0.0.1/roadmaps",
        PURGE_DATABASE_URL: f"postgresql+psycopg://p:{PLANTED}@127.0.0.1/roadmaps",
        "ROADMAPS_UNEXPECTED": PLANTED,
        f"ROADMAPS_{PLANTED}@bad": PLANTED,
    }
    assert operator_outputs.main([], environ=unexpected_env) == 1
    [env_line] = lines.read()
    assert env_line["message"] == "settings.invalid"
    assert env_line["invalid_settings"] == [
        DATABASE_URL,
        ENV,
        PURGE_DATABASE_URL,
        "ROADMAPS_UNEXPECTED",
        "environment",
    ]

    assert (
        operator_outputs.main([], environ={"CLOUD_RUN_JOB": "roadmaps-purge-operator-outputs"}) == 1
    )
    [iso_line] = lines.read()
    assert iso_line["message"] == "settings.invalid"
    assert iso_line["invalid_settings"] == ["python -I"]


@pytest.mark.usefixtures("metadata")
def test_cleanup_lists_paginated_versions_and_destroys_only_stale_enabled_and_disabled(
    monkeypatch: pytest.MonkeyPatch, lines: Lines
) -> None:
    now = datetime.now(UTC)
    monkeypatch.setenv("http_proxy", f"http://127.0.0.1:{free_port()}")
    monkeypatch.delenv("no_proxy", raising=False)

    page_1 = {
        "versions": [
            _version_entry("1", "DESTROYED", now - timedelta(days=2)),
            _version_entry("2", "ENABLED", now - timedelta(hours=13)),
        ],
        "nextPageToken": "page-2-token",
    }
    page_2 = {
        "versions": [
            _version_entry("3", "DISABLED", now - timedelta(hours=12, minutes=1)),
            _version_entry("4", "ENABLED", now - timedelta(hours=11)),
            _version_entry("5", "DISABLED", now - timedelta(minutes=5)),
        ],
    }

    def respond(received: Received) -> tuple[int, dict[str, str], bytes]:
        if received.method == "GET" and received.path == f"/v1/{OUTPUT_SECRET}/versions":
            return 200, {}, json.dumps(page_1).encode()
        if (
            received.method == "GET"
            and received.path == f"/v1/{OUTPUT_SECRET}/versions?pageToken=page-2-token"
        ):
            return 200, {}, json.dumps(page_2).encode()
        if received.method == "POST" and received.path.endswith(":destroy"):
            version = received.path.rsplit("/", 1)[-1].removesuffix(":destroy")
            body = _version_entry(version, "DESTROYED", now - timedelta(hours=13))
            body["secretPayloadShouldNeverLog"] = PLANTED
            return 200, {}, json.dumps(body).encode()
        return 404, {}, PLANTED.encode()

    secrets = StubServer(responder=respond)
    with serving_stub(secrets) as origin:
        monkeypatch.setattr(delivery, "SECRET_MANAGER_URL", f"{origin}/v1")
        monkeypatch.setattr(operator_outputs, "is_isolated", lambda: True)
        rc = operator_outputs.main([], environ={"CLOUD_RUN_JOB": "roadmaps-purge-operator-outputs"})

    assert rc == 0
    assert [f"{r.method} {r.path}" for r in secrets.requests] == [
        f"GET /v1/{OUTPUT_SECRET}/versions",
        f"GET /v1/{OUTPUT_SECRET}/versions?pageToken=page-2-token",
        f"POST /v1/{OUTPUT_SECRET}/versions/2:destroy",
        f"POST /v1/{OUTPUT_SECRET}/versions/3:destroy",
    ]
    assert all(":access" not in r.path for r in secrets.requests)
    assert all(r.headers["Authorization"] == "Bearer cleanup-token" for r in secrets.requests)

    emitted = lines.read()
    assert [
        (line["message"], line.get("secret_version"), line.get("deleted_count")) for line in emitted
    ] == [
        ("purge.operator_output_destroyed", "2", None),
        ("purge.operator_output_destroyed", "3", None),
        ("purge.done", None, 2),
    ]
    for line in emitted:
        assert line["table"] == TABLE
        assert set(line) <= (_BASE_LOG_FIELDS | ALLOWED_EXTRA_FIELDS)


@pytest.mark.usefixtures("metadata")
def test_cleanup_handles_secret_with_no_versions(
    monkeypatch: pytest.MonkeyPatch, lines: Lines
) -> None:
    secrets = StubServer(b"{}")
    with serving_stub(secrets) as origin:
        monkeypatch.setattr(delivery, "SECRET_MANAGER_URL", f"{origin}/v1")
        assert operator_outputs.main([], environ={}) == 0

    [done] = lines.read()
    assert done["message"] == "purge.done"
    assert done["table"] == TABLE
    assert done["deleted_count"] == 0


@pytest.mark.usefixtures("metadata")
def test_cleanup_continues_destroying_remaining_versions_and_fails_closed_on_error(
    monkeypatch: pytest.MonkeyPatch, lines: Lines
) -> None:
    now = datetime.now(UTC)
    listing = {
        "versions": [
            _version_entry("1", "ENABLED", now - timedelta(hours=15)),
            _version_entry("2", "DISABLED", now - timedelta(hours=14)),
            _version_entry("3", "ENABLED", now - timedelta(hours=13)),
        ]
    }

    def respond(received: Received) -> tuple[int, dict[str, str], bytes]:
        if received.method == "GET":
            return 200, {}, json.dumps(listing).encode()
        if received.path.endswith("/versions/2:destroy"):
            return 500, {}, PLANTED.encode()
        version = received.path.rsplit("/", 1)[-1].removesuffix(":destroy")
        return 200, {}, json.dumps(_version_entry(version, "DESTROYED", now)).encode()

    secrets = StubServer(responder=respond)
    with serving_stub(secrets) as origin:
        monkeypatch.setattr(delivery, "SECRET_MANAGER_URL", f"{origin}/v1")
        assert operator_outputs.main([], environ={}) == 1

    emitted = lines.read()
    assert [(line["message"], line.get("secret_version")) for line in emitted] == [
        ("purge.operator_output_destroyed", "1"),
        ("purge.failed", "2"),
        ("purge.operator_output_destroyed", "3"),
    ]
    assert emitted[1]["exception_type"] == "roadmaps_api.platform.delivery.DeliveryError"
    assert "exception_message" not in emitted[1]


def test_cleanup_logs_purge_failed_when_metadata_server_errors(
    metadata: StubServer, lines: Lines
) -> None:
    metadata.responder = lambda _r: (500, {}, PLANTED.encode())

    assert operator_outputs.main([], environ={}) == 1

    [failed] = lines.read()
    assert failed["message"] == "purge.failed"
    assert failed["table"] == TABLE
    assert failed["exception_type"] == "roadmaps_api.google_metadata.MetadataError"
    assert "exception_message" not in failed


BAD_LIST_ANSWERS = {
    "http error": (403, PLANTED.encode()),
    "invalid json": (200, PLANTED.encode()),
    "not an object": (200, b"[]"),
    "versions not a list": (200, json.dumps({"versions": PLANTED}).encode()),
    "entry not an object": (200, json.dumps({"versions": [PLANTED]}).encode()),
    "wrong secret id": (
        200,
        json.dumps(
            {"versions": [_version_entry("1", "ENABLED", datetime.now(UTC), target="other-secret")]}
        ).encode(),
    ),
    "unknown state": (
        200,
        json.dumps(
            {"versions": [_version_entry("1", "STATE_UNSPECIFIED", datetime.now(UTC))]}
        ).encode(),
    ),
    "missing createTime": (
        200,
        json.dumps(
            {
                "versions": [
                    {
                        "name": "projects/123/secrets/platform-operator-output/versions/1",
                        "state": "ENABLED",
                    }
                ]
            }
        ).encode(),
    ),
    "bad createTime": (
        200,
        json.dumps(
            {
                "versions": [
                    {
                        "name": "projects/123/secrets/platform-operator-output/versions/1",
                        "state": "ENABLED",
                        "createTime": PLANTED,
                    }
                ]
            }
        ).encode(),
    ),
    "naive createTime": (
        200,
        json.dumps(
            {
                "versions": [
                    {
                        "name": "projects/123/secrets/platform-operator-output/versions/1",
                        "state": "ENABLED",
                        "createTime": "2026-12-30T00:00:00",
                    }
                ]
            }
        ).encode(),
    ),
    "non-string nextPageToken": (200, json.dumps({"versions": [], "nextPageToken": 123}).encode()),
    "repeated nextPageToken": (
        200,
        json.dumps({"versions": [], "nextPageToken": "loop-token"}).encode(),
    ),
}


@pytest.mark.usefixtures("metadata")
@pytest.mark.parametrize(("status", "body"), BAD_LIST_ANSWERS.values(), ids=BAD_LIST_ANSWERS)
def test_list_secret_versions_fails_closed_without_leaking_response(
    monkeypatch: pytest.MonkeyPatch, status: int, body: bytes
) -> None:
    secrets = StubServer(body)
    secrets.status = status
    with serving_stub(secrets) as origin:
        monkeypatch.setattr(delivery, "SECRET_MANAGER_URL", f"{origin}/v1")
        with pytest.raises(DeliveryError) as raised:
            list_secret_versions(OUTPUT_SECRET)

    assert PLANTED not in "".join(traceback.format_exception(raised.value))


@pytest.mark.usefixtures("metadata")
def test_destroy_secret_version_refuses_bad_version_and_unconfirmed_answers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(DeliveryError):
        destroy_secret_version(OUTPUT_SECRET, "latest")

    secrets = StubServer(json.dumps(_version_entry("7", "ENABLED", datetime.now(UTC))).encode())
    with serving_stub(secrets) as origin:
        monkeypatch.setattr(delivery, "SECRET_MANAGER_URL", f"{origin}/v1")
        with pytest.raises(DeliveryError):
            destroy_secret_version(OUTPUT_SECRET, "7")


def test_console_script_runs_isolated_and_refuses_args_and_roadmaps_env() -> None:
    binary = Path(sys.executable).parent / "roadmaps-purge-operator-outputs"
    bad_args = subprocess.run(  # noqa: S603 - repo venv console script
        [sys.executable, "-I", str(binary), "--unexpected"],
        env={},
        capture_output=True,
        text=True,
        check=False,
        timeout=30,
    )
    assert bad_args.returncode == 2
    assert json.loads(bad_args.stdout)["message"] == "purge.invalid_args"

    bad_env = subprocess.run(  # noqa: S603 - repo venv console script
        [sys.executable, "-I", str(binary)],
        env={"ROADMAPS_ENV": "production"},
        capture_output=True,
        text=True,
        check=False,
        timeout=30,
    )
    assert bad_env.returncode == 1
    assert json.loads(bad_env.stdout)["invalid_settings"] == ["ROADMAPS_ENV"]
