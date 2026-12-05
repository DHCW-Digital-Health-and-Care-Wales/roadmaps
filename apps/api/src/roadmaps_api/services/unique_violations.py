"""A write's unique violation, answered by the constraint it names.

ADR-017 _STY-128 amendments_: by SQLSTATE and constraint name, never the error's text.
"""

from collections.abc import Mapping
from typing import cast

import psycopg
from psycopg import errors as pg_errors
from sqlalchemy.exc import IntegrityError

from roadmaps_api.errors import ErrorCode


def unique_violation_code(
    error: IntegrityError, codes: Mapping[str | None, ErrorCode]
) -> ErrorCode | None:
    """The code `codes` gives the violated constraint, or `None` if it is the code's fault.

    Classified by SQLSTATE and constraint name, never by the error's text: `None` is the
    key of a unique violation naming no constraint, as a change-set routine raises for a
    key reused with another request.
    """
    # psycopg raises every integrity error SQLAlchemy wraps.
    cause = cast("psycopg.Error", error.orig)
    if not isinstance(cause, pg_errors.UniqueViolation):
        return None
    return codes.get(cause.diag.constraint_name)
