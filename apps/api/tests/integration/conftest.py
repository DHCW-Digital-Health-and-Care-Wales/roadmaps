from collections.abc import Iterator

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker
from starlette.datastructures import State
from starlette.routing import BaseRoute

from roadmaps_api.app import create_app
from roadmaps_api.database import create_sessions, get_sessions
from roadmaps_api.migrations import latest_revision
from tests import harness
from tests.harness import MOVED_VERSION_TABLE
from tests.platform.conftest import isolated, mount
from tests.platform.hosted import hosted, local_environ
from tests.support import make_settings, serving_mock_oidc

# The platform commands' fixtures, shared with the tests of their own package.
__all__ = ["hosted", "isolated", "local_environ", "mount"]


@pytest.fixture(scope="module")
def mock_oidc_base_url() -> Iterator[str]:
    """Starts the real local mock OIDC FastAPI app on an ephemeral loopback port (D5)."""
    with serving_mock_oidc() as base_url:
        yield base_url


@pytest.fixture
def engine(database_url: str) -> Iterator[Engine]:
    """Single-connection pool so pooled transactions meet any leaked session state."""
    engine = create_engine(database_url, pool_size=1, max_overflow=0)
    yield engine
    engine.dispose()


@pytest.fixture
def sessions(engine: Engine) -> sessionmaker[Session]:
    return create_sessions(engine)


@pytest.fixture(scope="session")
def worker_app(worker_database: str) -> FastAPI:
    return create_app(make_settings(harness.app_url(worker_database)))


@pytest.fixture
def app(database_url: str, worker_app: FastAPI) -> Iterator[FastAPI]:  # noqa: ARG001 - empties the tables
    """The editor API over the worker's database, as `create_app` builds it.

    FastAPI works out every route again for each app it builds, so the worker builds this
    one once. Each test starts with no dependency override and no pooled connection. One
    that changes the app itself, its state or its routes, fails here, once both are put
    back for the next: it, and one that signs in, whose OIDC client keeps what it
    fetched, builds an app of its own.
    """
    state, routes = _parts(worker_app)
    yield worker_app
    left = _parts(worker_app)
    worker_app.state = State(state.copy())
    worker_app.router.routes[:] = routes
    worker_app.dependency_overrides.clear()
    worker_app.state.engine.dispose()
    assert left == (state, routes), "Build an app of the test's own with create_app"


def _parts(app: FastAPI) -> tuple[dict[str, object], list[BaseRoute]]:
    return {name: app.state[name] for name in app.state}, list(app.routes)


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    """A client of the test's `app`: the one above, or the one its module builds."""
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def app_engine(app: FastAPI, engine: Engine, sessions: sessionmaker[Session]) -> Engine:
    """`engine`, now serving the app's requests: each takes the connection the last one used."""
    app.dependency_overrides[get_sessions] = lambda: sessions
    return engine


@pytest.fixture
def versions(worker_admin: psycopg.Connection) -> Iterator[psycopg.Connection]:
    """The worker's `alembic_version`, its name and its row put back after the test.

    A test changes it through the connection, with `harness.holding` or
    `harness.without_the_version_table`.
    """
    yield worker_admin
    with worker_admin.transaction():
        moved = worker_admin.execute("SELECT to_regclass(%s)", (MOVED_VERSION_TABLE,)).fetchone()
        if moved != (None,):
            worker_admin.execute(
                f"ALTER TABLE {MOVED_VERSION_TABLE} RENAME TO alembic_version".encode()
            )
        worker_admin.execute("DELETE FROM alembic_version")
        worker_admin.execute("INSERT INTO alembic_version VALUES (%s)", (latest_revision().name,))
