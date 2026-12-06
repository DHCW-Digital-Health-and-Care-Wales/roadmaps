"""A write's unique violation, answered by the constraint it names.

ADR-017 _STY-128 amendments_: by SQLSTATE and constraint name, never the error's text.
"""

from collections.abc import Generator, Mapping
from contextlib import contextmanager
from typing import Final, cast

import psycopg
from psycopg import errors as pg_errors
from sqlalchemy.exc import IntegrityError

from roadmaps_api.errors import ApiError, ErrorCode

type ConflictCodes = Mapping[str | None, ErrorCode]
"""A write's answer to each unique violation, by constraint name; `None` names none."""

# Every write that opens a change set under the caller's `Idempotency-Key` answers these
# alike: a key reused with another request names no constraint, from the scope's open
# routine, and the change sets' key index is a race on one key. A write's own table adds
# its constraints beside them.
IDEMPOTENCY_CONFLICTS: Final[ConflictCodes] = {
    None: ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_change_sets_tenant_id_idempotency_key": ErrorCode.IDEMPOTENCY_CONFLICT,
}


def unique_violation_code(error: IntegrityError, codes: ConflictCodes) -> ErrorCode | None:
    """The code `codes` gives the violated constraint, or `None` if it is the code's fault.

    `None` is the key of a unique violation naming no constraint, as a change-set routine
    raises for a key reused with another request.
    """
    # psycopg raises every integrity error SQLAlchemy wraps.
    cause = cast("psycopg.Error", error.orig)
    if not isinstance(cause, pg_errors.UniqueViolation):
        return None
    return codes.get(cause.diag.constraint_name)


@contextmanager
def answering_conflicts(codes: ConflictCodes) -> Generator[None]:
    """Refuses a unique violation `codes` names with its code; re-raises any other.

    Enter it before the write's session, so the session has rolled back first.
    """
    try:
        yield
    except IntegrityError as error:
        code = unique_violation_code(error, codes)
        if code is None:
            raise
        raise ApiError(code) from None
