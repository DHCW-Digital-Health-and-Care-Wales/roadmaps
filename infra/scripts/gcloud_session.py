"""What the operators' scripts share: a `gcloud` call in the operator's own session, with no
prompt, no log file and an error that quotes nothing it was sent or answered, and stderr.

Standard library only, for Python 3.11 or later; its unit tests are
infra/tests/test_gcloud_session.py.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime

CALL_SECONDS = 120

PROJECT = re.compile(r"[a-z][a-z0-9-]{4,28}[a-z0-9]")
# The only parts of gcloud's own errors that are shown: the rest can quote a value.
CAUSE = re.compile(
    r"PERMISSION_DENIED|does not have permission|UNAUTHENTICATED|gcloud auth login|NOT_FOUND"
    r"|Cannot find (?:job|execution)|FAILED_PRECONDITION|INVALID_ARGUMENT|RESOURCE_EXHAUSTED"
    r"|UNAVAILABLE"
)


class GcloudError(Exception):
    """A `gcloud` call failed; its text holds nothing of what was sent or answered."""


def child_environment(environ: Mapping[str, str]) -> dict[str, str]:
    """The operator's environment, with every way gcloud could write a value down turned off.

    A variable outranks what `gcloud config set` left in the operator's configuration.
    """
    return {
        **environ,
        "CLOUDSDK_CORE_DISABLE_FILE_LOGGING": "1",
        "CLOUDSDK_CORE_LOG_HTTP": "false",
        "CLOUDSDK_CORE_VERBOSITY": "error",
        "CLOUDSDK_CORE_DISABLE_PROMPTS": "1",
        # With prompts off, gcloud would answer its own offer to enable an API.
        "CLOUDSDK_CORE_SHOULD_PROMPT_TO_ENABLE_API": "false",
        # Its answers are read here, and what it is sent is UTF-8 whatever the locale.
        "CLOUDSDK_CORE_USER_OUTPUT_ENABLED": "true",
        "CLOUDSDK_ENCODING": "UTF-8",
    }


def run_gcloud(
    doing: str, arguments: Sequence[str], *, stdin: bytes = b"", seconds: int = CALL_SECONDS
) -> bytes:
    try:
        answered = subprocess.run(
            ["gcloud", *arguments],
            input=stdin,
            capture_output=True,
            check=False,
            env=child_environment(os.environ),
            timeout=seconds,
            # Ctrl-C reaches the script alone, which decides what may be cut short.
            start_new_session=True,
        )
    except subprocess.TimeoutExpired:
        raise GcloudError(f"gcloud did not finish {doing} in time.") from None
    except OSError:
        raise GcloudError("gcloud could not be run.") from None
    if answered.returncode != 0:
        cause = CAUSE.search(answered.stderr.decode(errors="replace"))
        shown = cause[0] if cause else "it gave no cause that is safe to show"
        raise GcloudError(f"gcloud failed {doing}: {shown}.")
    return answered.stdout


def timestamp(value: str) -> datetime:
    return datetime.fromisoformat(value).astimezone(UTC)


def say(text: str, end: str = "\n") -> None:
    """To stderr, if anyone is there to read it."""
    if sys.stderr is None:
        return
    try:
        print(text, end=end, file=sys.stderr, flush=True)
    except OSError:
        # Or Python tries it again as it exits, and fails with a code of its own.
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stderr.fileno())
