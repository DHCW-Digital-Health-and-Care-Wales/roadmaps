"""A write's unique violation, answered by the constraint it names.

ADR-017 _STY-128 amendments_: by SQLSTATE and constraint name, never the error's text.
"""

from collections.abc import Generator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Final, cast

import psycopg
from psycopg import errors as pg_errors
from sqlalchemy.exc import IntegrityError

from roadmaps_api.errors import ApiError, ErrorCode


@dataclass(frozen=True)
class Refusal:
    """A code whose `params` say more of the refusal, such as which language's text is in use."""

    code: ErrorCode
    params: Mapping[str, str] = field(default_factory=dict)


type ConflictCodes = Mapping[str | None, ErrorCode | Refusal]
"""A write's answer to each unique violation, by constraint name; `None` names none."""

# Every write that opens a change set under the caller's `Idempotency-Key` answers these
# alike: a key reused with another request names no constraint, from the scope's open
# routine, and the change sets' key index is a race on one key. A write's own table adds
# its constraints beside them.
IDEMPOTENCY_CONFLICTS: Final[ConflictCodes] = {
    None: ErrorCode.IDEMPOTENCY_CONFLICT,
    "uq_change_sets_tenant_id_idempotency_key": ErrorCode.IDEMPOTENCY_CONFLICT,
}


def unique_violation_refusal(error: IntegrityError, codes: ConflictCodes) -> Refusal | None:
    """The refusal `codes` gives the violated constraint, or `None` if it is the code's fault.

    `None` is the key of a unique violation naming no constraint, as a change-set routine
    raises for a key reused with another request.
    """
    # psycopg raises every integrity error SQLAlchemy wraps.
    cause = cast("psycopg.Error", error.orig)
    if not isinstance(cause, pg_errors.UniqueViolation):
        return None
    answer = codes.get(cause.diag.constraint_name)
    return Refusal(answer) if isinstance(answer, ErrorCode) else answer


@contextmanager
def answering_conflicts(codes: ConflictCodes) -> Generator[None]:
    """Refuses a unique violation `codes` names as it says; re-raises any other.

    Enter it before the write's session, so the session has rolled back first.
    """
    try:
        yield
    except IntegrityError as error:
        refusal = unique_violation_refusal(error, codes)
        if refusal is None:
            raise
        raise ApiError(refusal.code, dict(refusal.params)) from None
