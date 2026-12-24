"""The `authz.refused` security event: one line for each refusal of a person's access.

`PolicyAPIRoute` passes every `ApiError` a route raises to `log_refusal`. A policy refuses
with `PolicyRefusedError`, which names the reason. Any other `authz.forbidden` is a
service's object check, so a new one there is logged with nothing to remember. Any other
error, a missing resource's `404` among them, is no refusal of access and logs nothing here.

A line holds IDs, the route's template, a code and a closed reason alone, never the slug,
path, header or any other value the caller sent (ADR-018 _Records and retention_).
"""

import logging
from enum import StrEnum

from fastapi import Request

from roadmaps_api.access_log import route_template
from roadmaps_api.errors import ApiError, ErrorCode

logger = logging.getLogger(__name__)


class RefusalReason(StrEnum):
    # No active membership of the tenant named, which may not exist or be malformed.
    NOT_A_MEMBER = "not_a_member"
    MISSING_PERMISSION = "missing_permission"
    PERSON_MISMATCH = "person_mismatch"
    # A service's own check refused the object or the caller's right to it.
    OBJECT_FORBIDDEN = "object_forbidden"


class PolicyRefusedError(ApiError):
    """A route policy's refusal; no `reason` when an event of its own already logged it."""

    def __init__(self, code: ErrorCode, reason: RefusalReason | None) -> None:
        super().__init__(code)
        self.reason = reason


def _reason(error: ApiError) -> RefusalReason | None:
    if isinstance(error, PolicyRefusedError):
        return error.reason
    return RefusalReason.OBJECT_FORBIDDEN if error.code is ErrorCode.FORBIDDEN else None


def log_refusal(request: Request, error: ApiError) -> None:
    """Logs `authz.refused` if the error refuses the person access."""
    reason = _reason(error)
    if reason is None:
        return
    # Kept by the policies as they resolve each, so the tenant is a member's own.
    ids = {name: getattr(request.state, name, None) for name in ("person_id", "tenant_id")}
    logger.warning(
        "authz.refused",
        extra={
            **{name: str(value) for name, value in ids.items() if value is not None},
            "route": route_template(request.scope, request.scope),
            "code": error.code.value,
            "reason": reason.value,
        },
    )
