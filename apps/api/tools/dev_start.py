"""Hosted `dev`'s sign-in container: readies its database, then becomes the mock provider.

`python -m tools.dev_start`, the `dev-oidc` container's command in the `dev` tools image
(STY-124 D1). Beside it, reached on loopback, a PostgreSQL sidecar starts empty, in
memory, on every start. This bootstraps its roles and the fixed local logins
(`tools.bootstrap_database`), migrates it as the migration login (`roadmaps_api.migrate`)
and seeds it (`tools.seed`), then replaces its own process with the hosted mock provider
on port 8001 (`tools.mock_oidc`), reached at `127.0.0.1:8001`, whose `/health` the
container's startup probe reads, so the app, which starts after it, finds a seeded
database and a running mock.

It runs only where the mock may (`admits_mock`), with `ROADMAPS_ADMIN_DATABASE_URL`, the
sidecar's superuser on a literal loopback IP, and, in `dev`, `ROADMAPS_EDITOR_ORIGIN`; it
refuses before touching the database, naming each refused setting, never its value. On a
developer's machine it readies their database the same way and execs the local mock. The admin
URL is not passed on to the mock. No line holds a message, and the seed's summary, with
its invitation tokens, is never written.
"""

import logging
import logging.config
import os
import sys
from collections.abc import Callable, Mapping
from typing import Final

from sqlalchemy.engine import make_url

from roadmaps_api.logs import log_config
from roadmaps_api.migrate import upgrade
from roadmaps_api.settings import SettingsError
from tools.bootstrap_database import LOCAL_PASSWORD, MIGRATION_LOGIN, bootstrap
from tools.local_db import ADMIN_DATABASE_URL, validated_admin_url
from tools.mock_oidc.server import DEFAULT_OIDC_PORT, hosted_editor_origin
from tools.seed.seeder import run_seed

logger = logging.getLogger("roadmaps_api.dev_start")

type Execute = Callable[[str, list[str], dict[str, str]], object]
MOCK_COMMAND: Final = ("-m", "tools.mock_oidc", "--port", str(DEFAULT_OIDC_PORT))


def migration_url(admin_url: str) -> str:
    """The migration login's URL on the admin URL's database, with its fixed password."""
    url = make_url(admin_url).set(username=MIGRATION_LOGIN, password=LOCAL_PASSWORD)
    return url.render_as_string(hide_password=False)


def main(environ: Mapping[str, str] | None = None, *, execute: Execute = os.execve) -> int:
    """Readies the database and execs the mock; returns 1 only if a step refuses or fails."""
    logging.config.dictConfig(log_config())
    env = os.environ if environ is None else environ
    try:
        # Both before the database is touched: the mock it execs needs the editor's origin.
        admin_url = validated_admin_url(env)
        hosted_editor_origin(env)
    except SettingsError:
        # The settings' names are logged.
        return 1
    try:
        bootstrap(admin_url)
        upgrade(migration_url(admin_url))
        run_seed(admin_url, environ=env)
    except Exception:
        logger.exception("dev_start.failed")
        return 1
    logger.info("dev_start.ready")
    mock_env = {key: value for key, value in env.items() if key != ADMIN_DATABASE_URL}
    execute(sys.executable, [sys.executable, *MOCK_COMMAND], mock_env)
    return 0


if __name__ == "__main__":
    sys.exit(main())
