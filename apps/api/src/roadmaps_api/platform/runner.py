"""Runs a platform command's work once `launch` has cleared it (STY-104 D8, D9, D12).

Exits 0 once the work is committed, 2 on an argument it refuses and 1 on anything else.
Neither of those commits anything, but for a lookup, whose audit row is committed before
its output is handed over (STY-259 D5), and for a connection lost while the commit is
answered, when PostgreSQL may have committed. It logs names, IDs and codes alone, in every
environment, so no argument, token or output reaches a log.
"""

import logging
import logging.config
from collections.abc import Callable, Collection, Generator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any

from sqlalchemy import Connection, Row

from roadmaps_api.database import ROUTE_DEADLINES, create_database_engine
from roadmaps_api.logs import log_config
from roadmaps_api.platform.config import PlatformConfig, load_config
from roadmaps_api.platform.delivery import add_output_version
from roadmaps_api.platform.launch import EXIT_REFUSED, EXIT_USAGE, Launch
from roadmaps_api.settings import SettingsError

logger = logging.getLogger(__name__)


class InvalidArgumentsError(Exception):
    """Names each option whose value is refused, never the value."""

    def __init__(self, names: list[str]) -> None:
        super().__init__("Invalid arguments: " + ", ".join(names))
        self.names = names


class PlatformRefusedError(Exception):
    """The database's state refuses the command, for the reason `code` names.

    `instead` is the command to run in its place, where there is one.
    """

    def __init__(self, code: str, *, instead: str | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.instead = instead


def applied(row: Row[Any]) -> Row[Any]:
    """What a routine did, or its refusal, raised so that the transaction rolls back."""
    if row.refusal is not None:
        raise PlatformRefusedError(row.refusal)
    return row


@dataclass(frozen=True)
class Job:
    """What a command's work is given."""

    launch: Launch
    config: PlatformConfig

    @contextmanager
    def transaction(self) -> Generator[Connection]:
        """The command's one transaction, committed as the block ends.

        On Cloud Run its connection is tried again while the network comes up; no
        statement is. A route's deadlines bound each statement and lock wait (D9).
        """
        engine = create_database_engine(
            self.config.database_url,
            ROUTE_DEADLINES,
            mode=self.config.database_mode,
            retry_connect=True,
        )
        try:
            with engine.begin() as connection:
                yield connection
        finally:
            engine.dispose()

    def envelope(self, **output: object) -> dict[str, object]:
        """The output, naming the execution, which the operator checks is the one they ran."""
        return {
            **output,
            "execution_id": self.launch.execution_id,
            "command": self.launch.command,
        }

    def deliver(self, **output: object) -> str | None:
        """Hosted, adds the output to the operator's secret and answers its version.

        Call it inside the transaction, so nothing commits whose output was lost. Only a
        lookup calls it after, so nothing it discloses goes unrecorded (STY-259 D5).
        """
        if not self.launch.hosted:
            return None
        return add_output_version(self.config.operator_output_secret, self.envelope(**output))

    def print_locally(self, line: str) -> None:
        """Prints the output as the last line, on a developer's own machine alone."""
        if self.config.prints_output:
            print(line, flush=True)  # noqa: T201 - the command's output


def run(started: Launch, work: Callable[[Job], None], *, requires: Collection[str]) -> int:
    """Runs `work` with its configuration, and returns the process's exit code."""
    logging.config.dictConfig(log_config())
    ran = {"execution_id": started.execution_id}
    try:
        work(Job(started, load_config(started, requires=requires)))
    except SettingsError:
        # Its names are logged where it is raised.
        return EXIT_REFUSED
    except InvalidArgumentsError as error:
        logger.error("platform.invalid_arguments", extra={**ran, "invalid_settings": error.names})  # noqa: TRY400 - a refusal, not a fault
        return EXIT_USAGE
    except PlatformRefusedError as error:
        instead = {} if error.instead is None else {"instead": error.instead}
        logger.error("platform.refused", extra={**ran, "code": error.code, **instead})  # noqa: TRY400 - a refusal, not a fault
        return EXIT_REFUSED
    except Exception:
        logger.exception("platform.failed", extra=ran)
        return EXIT_REFUSED
    return 0
