"""CLI entrypoint `roadmaps-purge-operator-outputs` (> 12 hours unread, STY-267 D6).

Lists every version of the project's `platform-operator-output` secret via Secret Manager
REST API (deriving the project from the metadata server) and destroys every `ENABLED` or
`DISABLED` version strictly older than 12 hours, without ever calling `versions.access`.
Refuses CLI arguments, any `ROADMAPS_*` environment variable, and non-isolated execution
on Cloud Run. Logs only allow-listed JSON fields on stdout.
"""

import logging
import logging.config
import os
import sys
from collections.abc import Iterable, Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Final

from roadmaps_api.environment import is_on_cloud_run
from roadmaps_api.google_metadata import project_id
from roadmaps_api.logs import log_config
from roadmaps_api.platform.delivery import (
    OUTPUT_SECRET_ID,
    SecretVersion,
    destroy_secret_version,
    list_secret_versions,
)
from roadmaps_api.platform.launch import is_isolated, reported_names
from roadmaps_api.settings import SettingsError, refuse

logger = logging.getLogger("roadmaps_api.purge")

TABLE: Final = "platform_operator_output"
MAX_VERSION_AGE: Final = timedelta(hours=12)
_DESTROYABLE_STATES: Final = frozenset({"ENABLED", "DISABLED"})


def stale_version_numbers(versions: Iterable[SecretVersion], *, now: datetime) -> list[str]:
    """Version numbers of non-destroyed outputs strictly older than 12 hours."""
    cutoff = now - MAX_VERSION_AGE
    stale = [
        version.number
        for version in versions
        if version.state in _DESTROYABLE_STATES and version.create_time < cutoff
    ]
    return sorted(stale, key=int)


def _validate_environment(environ: Mapping[str, str]) -> None:
    invalid = reported_names(key for key in environ if key.startswith("ROADMAPS_"))
    if is_on_cloud_run(environ) and not is_isolated():
        invalid.append("python -I")
    if invalid:
        refuse(invalid)


def main(
    argv: Sequence[str] | None = None,
    environ: Mapping[str, str] | None = None,
) -> int:
    """Destroys unread `platform-operator-output` versions older than 12 hours."""
    logging.config.dictConfig(log_config(None))
    args = sys.argv[1:] if argv is None else list(argv)
    if args:
        logger.error("purge.invalid_args", extra={"table": TABLE})
        return 2
    env = os.environ if environ is None else environ
    try:
        _validate_environment(env)
    except SettingsError:
        return 1

    try:
        secret = f"projects/{project_id()}/secrets/{OUTPUT_SECRET_ID}"
        versions = list_secret_versions(secret)
    except Exception:
        logger.exception("purge.failed", extra={"table": TABLE})
        return 1

    stale = stale_version_numbers(versions, now=datetime.now(UTC))
    deleted_count = 0
    failed = False
    for version in stale:
        try:
            destroy_secret_version(secret, version)
        except Exception:
            logger.exception("purge.failed", extra={"table": TABLE, "secret_version": version})
            failed = True
            continue
        deleted_count += 1
        logger.warning(
            "purge.operator_output_destroyed",
            extra={"table": TABLE, "secret_version": version},
        )

    if failed:
        return 1
    logger.info("purge.done", extra={"table": TABLE, "deleted_count": deleted_count})
    return 0


if __name__ == "__main__":  # pragma: no cover - console script entrypoint
    sys.exit(main())
