"""Where a process runs: its `ROADMAPS_ENV` and what Cloud Run sets beside it.

The standard library alone, since a platform job reads it before it imports anything else
(`platform.launch`, STY-104 D8).
"""

import re
from collections.abc import Mapping
from enum import StrEnum
from typing import Final
from uuid import uuid7

ENV: Final = "ROADMAPS_ENV"
CLOUD_RUN_JOB: Final = "CLOUD_RUN_JOB"
# Set by Cloud Run in a service, a job and a worker pool: a local environment there still
# writes no message to the log and refuses local mock OIDC (ADR-018, STY-106 S4).
CLOUD_RUN_MARKERS: Final = ("K_SERVICE", CLOUD_RUN_JOB, "CLOUD_RUN_WORKER_POOL")
# Cloud Run sets it in a job's task to the execution's name.
CLOUD_RUN_EXECUTION: Final = "CLOUD_RUN_EXECUTION"
# A Cloud Run resource name: lower-case letters, digits and inner hyphens, at most 63.
_EXECUTION_NAME: Final = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", re.ASCII)


class Environment(StrEnum):
    LOCAL = "local"
    TEST = "test"
    DEV = "dev"
    PRODUCTION = "production"


def is_on_cloud_run(environ: Mapping[str, str]) -> bool:
    return any(marker in environ for marker in CLOUD_RUN_MARKERS)


def run_id(environ: Mapping[str, str]) -> str:
    """The Cloud Run execution a job runs as, or a fresh UUIDv7 outside Cloud Run.

    An execution name Cloud Run never gives, or none on Cloud Run, is refused, never
    cleaned or made up: it names the actor of every change set the job writes, and joins
    them to who started it in Cloud Audit Logs (ADR-019 _Platform operators_).
    """
    execution = environ.get(CLOUD_RUN_EXECUTION)
    if execution is None and not is_on_cloud_run(environ):
        return str(uuid7())
    if execution is None or _EXECUTION_NAME.fullmatch(execution) is None:
        msg = f"{CLOUD_RUN_EXECUTION} is not a Cloud Run execution name"
        raise ValueError(msg)
    return execution
