"""Five fail-closed safety guards for `tools.seed` (`STY-093` S4, D14; `STY-124` D3).

Every entry point (`python -m tools.seed` and `run_seed`) refuses before truncating or
writing anything unless:
1-2. `ROADMAPS_ENV` and the Cloud Run markers (`K_SERVICE`, `CLOUD_RUN_JOB`,
   `CLOUD_RUN_WORKER_POOL`) admit the mock: `local` or `test` off Cloud Run, or `dev` on
   it (`admits_mock`);
3. `ROADMAPS_ADMIN_DATABASE_URL` is a valid `postgresql+psycopg://` URL with no query params;
4. the URL host is a loopback IP (`127.0.0.1` or `::1`); and
5. the connected login is a superuser (`rolsuper`), checked on the same `hostaddr`-pinned
   SQLAlchemy connection used for `TRUNCATE ... CASCADE` and ORM seeding.
"""

from collections.abc import Mapping

from sqlalchemy import Connection, Engine, create_engine, text
from sqlalchemy.pool import NullPool

from roadmaps_api.database_url import database_loopback_ip
from roadmaps_api.settings import mock_refusals, refuse
from tools.local_db import ADMIN_DATABASE_URL, SUPERUSER_QUERY


def validate_seed_environment(environ: Mapping[str, str]) -> None:
    """Validates guards 1-2 (`admits_mock`), naming only refused keys."""
    invalid = mock_refusals(environ)
    if invalid:
        refuse(invalid)


def pinned_host(url: str) -> str:
    """Returns the validated loopback IP for `url`, or refuses naming `ADMIN_DATABASE_URL`."""
    host = database_loopback_ip(url)
    if host is None:
        refuse([ADMIN_DATABASE_URL])
    return host


def create_pinned_admin_engine(url: str) -> Engine:
    """Creates a `NullPool` SQLAlchemy engine pinned to the URL's loopback IP via `hostaddr`."""
    host = pinned_host(url)
    return create_engine(
        url,
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"hostaddr": host},
    )


def assert_superuser(connection: Connection) -> None:
    """Guard 5: refuses on the active connection unless `current_user` is a superuser."""
    is_super = connection.execute(text(SUPERUSER_QUERY)).scalar()
    if not is_super:
        refuse([ADMIN_DATABASE_URL])
