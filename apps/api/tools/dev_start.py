"""Hosted `dev`'s sidecar beside the app: readies its database, then becomes what serves 8001.

`python -m tools.dev_start`, the `dev-oidc` container's command in the `dev` tools image
(STY-124 D1), and `python -m tools.dev_start --seed-only`, the public service's `dev-seed`
container's (STY-163 D2). Beside it, reached on loopback, a PostgreSQL sidecar starts
empty, in memory, on every start. This bootstraps its roles and the fixed local logins,
`roadmaps_site_reader_login` among them (`tools.bootstrap_database`), migrates it as the
migration login (`roadmaps_api.migrate`) and seeds it (`tools.seed`), then replaces its
own process with what serves port 8001, reached at `127.0.0.1:8001`, whose `/health` the
container's startup probe reads, so the app, which starts after it, finds a seeded
database: the hosted mock provider (`tools.mock_oidc`) or, seed-only, `tools.dev_health`,
which serves `/health` alone. Seed-only, nothing here or in what it execs imports the mock.

It runs only where the mock may (`admits_mock`), with `ROADMAPS_ADMIN_DATABASE_URL`, the
sidecar's superuser on a literal loopback IP, and, in `dev` unless seed-only, the mock's
`ROADMAPS_EDITOR_ORIGIN`; it refuses before touching the database, naming each refused
setting, never its value. On a developer's machine it readies their database the same way
and execs the local mock. The admin URL is not passed on to what it execs. No line holds a
message, and the seed's summary, with its invitation tokens, is never written.
"""

import argparse
import logging
import logging.config
import os
import sys
from collections.abc import Callable, Mapping, Sequence
from typing import Final

from sqlalchemy.engine import make_url

from roadmaps_api.database_url import DatabaseMode
from roadmaps_api.logs import log_config
from roadmaps_api.migrate import upgrade
from roadmaps_api.settings import SettingsError
from tools.bootstrap_database import LOCAL_PASSWORD, MIGRATION_LOGIN, bootstrap
from tools.hosted_dev import SIDECAR_PORT, hosted_editor_origin
from tools.local_db import ADMIN_DATABASE_URL, validated_admin_url
from tools.seed.seeder import run_seed

logger = logging.getLogger("roadmaps_api.dev_start")

type Execute = Callable[[str, list[str], dict[str, str]], object]
PORT_ARGS: Final = ("--port", str(SIDECAR_PORT))
MOCK_COMMAND: Final = ("-m", "tools.mock_oidc", *PORT_ARGS)
HEALTH_COMMAND: Final = ("-m", "tools.dev_health", *PORT_ARGS)


def migration_url(admin_url: str) -> str:
    """The migration login's URL on the admin URL's database, with its fixed password."""
    url = make_url(admin_url).set(username=MIGRATION_LOGIN, password=LOCAL_PASSWORD)
    return url.render_as_string(hide_password=False)


def main(
    argv: Sequence[str] | None = None,
    environ: Mapping[str, str] | None = None,
    *,
    execute: Execute = os.execve,
) -> int:
    """Readies the database and execs what serves 8001; 1 only if a step refuses or fails."""
    logging.config.dictConfig(log_config())
    parser = argparse.ArgumentParser(prog="dev_start")
    parser.add_argument("--seed-only", action="store_true")
    seed_only: bool = parser.parse_args(argv).seed_only
    env = os.environ if environ is None else environ
    try:
        # Before the database is touched; the editor's origin only for the mock it will exec.
        admin_url = validated_admin_url(env)
        if not seed_only:
            hosted_editor_origin(env)
    except SettingsError:
        # The settings' names are logged.
        return 1
    try:
        bootstrap(admin_url)
        upgrade(migration_url(admin_url), mode=DatabaseMode.LOOPBACK)
        run_seed(admin_url, environ=env)
    except Exception:
        logger.exception("dev_start.failed")
        return 1
    logger.info("dev_start.ready")
    next_env = {key: value for key, value in env.items() if key != ADMIN_DATABASE_URL}
    command = HEALTH_COMMAND if seed_only else MOCK_COMMAND
    execute(sys.executable, [sys.executable, *command], next_env)
    return 0


if __name__ == "__main__":
    sys.exit(main())
