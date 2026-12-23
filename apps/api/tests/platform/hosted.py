"""A platform command as its Cloud Run Job runs it, against the worker's database.

It meets stubs of the metadata server and Secret Manager, and its Cloud SQL connection is
answered by the test's own server.
"""

import base64
import json
from collections.abc import Callable, Iterator, MutableMapping, Sequence
from dataclasses import dataclass
from typing import Any, Final

import psycopg
import pytest
from sqlalchemy.engine import make_url

from roadmaps_api import google_metadata
from roadmaps_api.platform import delivery
from roadmaps_api.settings import PLATFORM_DATABASE_URL
from tests import harness
from tests.google_stub import StubServer, serving_stub
from tests.platform.support import EXECUTION, JOB_ENVIRON, LOCAL_ENVIRON, PROJECT
from tests.support import CLOUD_SQL_URL
from tools.bootstrap_database import libpq_url

ACCEPT: Final = "https://roadmaps.example/#/invitations/accept?token="

type Main = Callable[[Sequence[str], MutableMapping[str, str]], int]


@dataclass(frozen=True)
class Hosted:
    secrets: StubServer

    def run(self, main: Main, argv: Sequence[str], *, execution: str = EXECUTION) -> int:
        return main(argv, {**JOB_ENVIRON, "CLOUD_RUN_EXECUTION": execution})

    def delivered(self) -> list[dict[str, Any]]:
        return [
            json.loads(base64.b64decode(json.loads(sent.body)["payload"]["data"]))
            for sent in self.secrets.requests
        ]

    def tokens(self) -> list[str]:
        """The token of each invitation link handed over."""
        links = [
            output["invitation_url"] for output in self.delivered() if "invitation_url" in output
        ]
        assert all(link.startswith(ACCEPT) for link in links)
        return [link.removeprefix(ACCEPT) for link in links]

    def assert_only_an_event_printed(
        self, capfd: pytest.CaptureFixture[str], argv: Sequence[str]
    ) -> None:
        """STY-104 D1's standing check, on the process's own file descriptors.

        One line, holding no link, no token, nothing a lookup found and none of the
        arguments.
        """
        out, err = capfd.readouterr()
        assert err == ""
        assert len(out.splitlines()) == 1
        # The provider's name, which an event may hold, is the one value left out.
        given = {value for value in argv if not value.startswith("--")} - {"google"}
        found = {
            value for output in self.delivered() for value in _strings(output.get("people"))
        } - {"google"}
        assert [kept for kept in (*self.tokens(), ACCEPT, *found, *given) if kept in out] == []


def _strings(value: object) -> Iterator[str]:
    """Every string in some JSON, but for its objects' keys."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict | list):
        for item in value.values() if isinstance(value, dict) else value:
            yield from _strings(item)


@pytest.fixture
def hosted(
    database_url: str,  # noqa: ARG001 - empties the tables
    worker_database: str,
    mount: object,  # noqa: ARG001 - the job's configuration
    isolated: None,  # noqa: ARG001 - as `python -I` starts it
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[Hosted]:
    cloud_sql_host = make_url(CLOUD_SQL_URL).host
    real = psycopg.connect

    def connect(*args: Any, **params: Any) -> Any:  # noqa: ANN401 - libpq's
        # The harness's own connections go where they say.
        if params.get("host") != cloud_sql_host:
            return real(*args, **params)
        return real(libpq_url(harness.platform_url(worker_database)), context=params["context"])

    monkeypatch.setattr(psycopg, "connect", connect)
    token = StubServer(json.dumps({"access_token": "a-token"}).encode())
    project = StubServer(PROJECT.encode())
    secrets = StubServer(
        json.dumps({"name": "projects/1/secrets/platform-operator-output/versions/7"}).encode()
    )
    with (
        serving_stub(token) as token_url,
        serving_stub(project) as project_url,
        serving_stub(secrets) as secrets_url,
    ):
        monkeypatch.setattr(google_metadata, "TOKEN_URL", token_url)
        monkeypatch.setattr(google_metadata, "PROJECT_ID_URL", project_url)
        monkeypatch.setattr(delivery, "SECRET_MANAGER_URL", secrets_url)
        yield Hosted(secrets)


@pytest.fixture
def local_environ(database_url: str, worker_database: str) -> dict[str, str]:  # noqa: ARG001 - empties the tables
    """A developer's environment, with the worker's database for the platform login."""
    return {**LOCAL_ENVIRON, PLATFORM_DATABASE_URL: harness.platform_url(worker_database)}
