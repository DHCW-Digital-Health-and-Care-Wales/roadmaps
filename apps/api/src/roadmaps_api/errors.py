"""Every refusal is `{detail, code, params}`, with a stable code (ADR-017 _Errors_).

Routes and services raise an `ApiError`; FastAPI's own 404, 405 and 422 are wrapped in
the same envelope here. A refusal never carries a submitted value, an exception's text or
a traceback; on a 422, `extra_forbidden` trims the trailing unknown key from `loc`,
remaining string `loc` segments longer than 128 characters are truncated to 127 characters
plus `"…"`, and `params.errors` is capped at 25 entries with `"truncated": true` only when
more exist (ADR-020 _CHO-053 amendments_, _DEF-040 amendments_). The two exceptions are
Starlette's middleware's plain-text refusals, a 400 for a `Host` not allowed and a 413 for
a body over the limit (`create_app`). A route whose wait on the database meets a deadline
or a lost connection answers `service.unavailable`, not `server.internal_error`, which
stays for the code's own faults (ADR-017 _CHO-049 amendments_).
"""

import logging
from collections.abc import Mapping, Sequence
from enum import StrEnum
from http import HTTPStatus
from typing import Any, Final

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError

# The one reference to it: FastAPI raises it for an unknown path or method and an
# unreadable body, so its handler is registered here. Routes raise `ApiError`.
from starlette.exceptions import HTTPException  # noqa: TID251

from roadmaps_api.wire import MAX_VALIDATION_ERRORS, ApiResponseModel

logger = logging.getLogger(__name__)


class ErrorCode(StrEnum):
    UNAUTHENTICATED = "auth.unauthenticated"
    PERSON_MISMATCH = "auth.person_mismatch"
    PROVIDER_NOT_ENABLED = "auth.provider_not_enabled"
    PROVIDER_UNAVAILABLE = "auth.provider_unavailable"
    FORBIDDEN = "authz.forbidden"
    ORIGIN_NOT_ALLOWED = "request.origin_not_allowed"
    UNSUPPORTED_MEDIA_TYPE = "request.unsupported_media_type"
    NOT_FOUND = "request.not_found"
    METHOD_NOT_ALLOWED = "request.method_not_allowed"
    INVALID = "request.invalid"
    IDEMPOTENCY_CONFLICT = "request.idempotency_conflict"
    ROADMAP_SHORT_NAME_TAKEN = "roadmap.short_name_taken"
    ROADMAP_CHOICE_NOT_LISTED = "roadmap.choice_not_listed"
    ROADMAP_CONFLICT = "roadmap.conflict"
    ROADMAP_PUBLICATION_CONFLICT = "roadmap.publication_conflict"
    ROADMAP_SNAPSHOT_UNREADABLE = "roadmap.snapshot_unreadable"
    SCRATCH_VERSION_CONFLICT = "scratch.version_conflict"
    SCRATCH_UNREADABLE = "scratch.unreadable"
    FAMILY_NAME_TAKEN = "family.name_taken"
    FAMILY_CONFLICT = "family.conflict"
    FAMILY_LIMIT_REACHED = "family.limit_reached"
    CATEGORY_NAME_TAKEN = "category.name_taken"
    CATEGORY_CONFLICT = "category.conflict"
    CATEGORY_LIMIT_REACHED = "category.limit_reached"
    ORGANISATION_NAME_TAKEN = "organisation.name_taken"
    ORGANISATION_ABBREVIATION_TAKEN = "organisation.abbreviation_taken"
    ORGANISATION_CONFLICT = "organisation.conflict"
    ORGANISATION_LIMIT_REACHED = "organisation.limit_reached"
    TAG_RETIRED = "tag.retired"
    TAG_LIMIT_REACHED = "tag.limit_reached"
    INVITATION_ALREADY_PENDING = "invitation.already_pending"
    INVITATION_NOT_PENDING = "invitation.not_pending"
    INVITATION_ROLE_NOT_FOUND = "invitation.role_not_found"
    INVITATION_EMAIL_DOMAIN_NOT_ALLOWED = "invitation.email_domain_not_allowed"
    INVITATION_PENDING_LIMIT_REACHED = "invitation.pending_limit_reached"
    INVITATION_UNAVAILABLE = "invitation.unavailable"
    MEMBER_LAST_ADMIN = "member.last_admin"
    MEMBER_ROLE_NOT_FOUND = "member.role_not_found"
    ASSIGNMENT_NOT_ELIGIBLE = "assignment.not_eligible"
    SERVICE_NOT_READY = "service.not_ready"
    SERVICE_UNAVAILABLE = "service.unavailable"
    INTERNAL_ERROR = "server.internal_error"


# Each code's status and the English sentence its `detail` carries.
_ERRORS: Final[dict[ErrorCode, tuple[HTTPStatus, str]]] = {
    ErrorCode.UNAUTHENTICATED: (
        HTTPStatus.UNAUTHORIZED,
        "You need to sign in to continue.",
    ),
    ErrorCode.PERSON_MISMATCH: (
        HTTPStatus.CONFLICT,
        "The signed-in person does not match this request.",
    ),
    ErrorCode.PROVIDER_NOT_ENABLED: (
        HTTPStatus.BAD_REQUEST,
        "This sign-in provider is not available.",
    ),
    ErrorCode.PROVIDER_UNAVAILABLE: (
        HTTPStatus.SERVICE_UNAVAILABLE,
        "The sign-in provider is temporarily unavailable.",
    ),
    ErrorCode.FORBIDDEN: (
        HTTPStatus.FORBIDDEN,
        "You do not have permission to do this.",
    ),
    ErrorCode.ORIGIN_NOT_ALLOWED: (
        HTTPStatus.FORBIDDEN,
        "This request's origin is not allowed.",
    ),
    ErrorCode.UNSUPPORTED_MEDIA_TYPE: (
        HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
        "The request body must be JSON.",
    ),
    ErrorCode.NOT_FOUND: (HTTPStatus.NOT_FOUND, "Nothing is found at this path."),
    ErrorCode.METHOD_NOT_ALLOWED: (
        HTTPStatus.METHOD_NOT_ALLOWED,
        "This path does not accept this method.",
    ),
    ErrorCode.INVALID: (HTTPStatus.UNPROCESSABLE_CONTENT, "The request is not valid."),
    ErrorCode.IDEMPOTENCY_CONFLICT: (
        HTTPStatus.CONFLICT,
        "This request's key or id was already used for another request.",
    ),
    ErrorCode.ROADMAP_SHORT_NAME_TAKEN: (
        HTTPStatus.CONFLICT,
        "This short name is already in use.",
    ),
    ErrorCode.ROADMAP_CHOICE_NOT_LISTED: (
        HTTPStatus.CONFLICT,
        "A chosen family, category, tag or organisation is no longer listed.",
    ),
    ErrorCode.ROADMAP_CONFLICT: (
        HTTPStatus.CONFLICT,
        "This roadmap was changed by someone else.",
    ),
    ErrorCode.ROADMAP_PUBLICATION_CONFLICT: (
        HTTPStatus.CONFLICT,
        "This roadmap's published version was changed by someone else.",
    ),
    ErrorCode.ROADMAP_SNAPSHOT_UNREADABLE: (
        HTTPStatus.CONFLICT,
        "This saved snapshot could not be read.",
    ),
    ErrorCode.SCRATCH_VERSION_CONFLICT: (
        HTTPStatus.CONFLICT,
        "The pending edits are not at the expected version.",
    ),
    ErrorCode.SCRATCH_UNREADABLE: (
        HTTPStatus.CONFLICT,
        "The pending edits could not be read.",
    ),
    ErrorCode.FAMILY_NAME_TAKEN: (
        HTTPStatus.CONFLICT,
        "This family name is already in use.",
    ),
    ErrorCode.FAMILY_CONFLICT: (
        HTTPStatus.CONFLICT,
        "This family was changed by someone else.",
    ),
    ErrorCode.FAMILY_LIMIT_REACHED: (
        HTTPStatus.CONFLICT,
        "This tenant has too many families to add another.",
    ),
    ErrorCode.CATEGORY_NAME_TAKEN: (
        HTTPStatus.CONFLICT,
        "This category name is already in use.",
    ),
    ErrorCode.CATEGORY_CONFLICT: (
        HTTPStatus.CONFLICT,
        "This category was changed by someone else.",
    ),
    ErrorCode.CATEGORY_LIMIT_REACHED: (
        HTTPStatus.CONFLICT,
        "This tenant has too many categories to add another.",
    ),
    ErrorCode.ORGANISATION_NAME_TAKEN: (
        HTTPStatus.CONFLICT,
        "This organisation name is already in use.",
    ),
    ErrorCode.ORGANISATION_ABBREVIATION_TAKEN: (
        HTTPStatus.CONFLICT,
        "This organisation abbreviation is already in use.",
    ),
    ErrorCode.ORGANISATION_CONFLICT: (
        HTTPStatus.CONFLICT,
        "This organisation was changed by someone else.",
    ),
    ErrorCode.ORGANISATION_LIMIT_REACHED: (
        HTTPStatus.CONFLICT,
        "This tenant has too many organisations to add another.",
    ),
    ErrorCode.TAG_RETIRED: (
        HTTPStatus.CONFLICT,
        "This tag has been retired.",
    ),
    ErrorCode.TAG_LIMIT_REACHED: (
        HTTPStatus.CONFLICT,
        "This tenant has too many tags to add another.",
    ),
    ErrorCode.INVITATION_ALREADY_PENDING: (
        HTTPStatus.CONFLICT,
        "This email address already has a pending invitation.",
    ),
    ErrorCode.INVITATION_NOT_PENDING: (
        HTTPStatus.CONFLICT,
        "This invitation is no longer pending.",
    ),
    ErrorCode.INVITATION_ROLE_NOT_FOUND: (
        HTTPStatus.CONFLICT,
        "This role is not one of this tenant's roles.",
    ),
    ErrorCode.INVITATION_EMAIL_DOMAIN_NOT_ALLOWED: (
        HTTPStatus.BAD_REQUEST,
        "This sign-in provider does not accept this email address's domain.",
    ),
    ErrorCode.INVITATION_PENDING_LIMIT_REACHED: (
        HTTPStatus.CONFLICT,
        "This tenant has too many pending invitations.",
    ),
    ErrorCode.INVITATION_UNAVAILABLE: (
        HTTPStatus.NOT_FOUND,
        "This invitation is not available.",
    ),
    ErrorCode.MEMBER_LAST_ADMIN: (
        HTTPStatus.CONFLICT,
        "This would leave the tenant without an enabled Admin.",
    ),
    ErrorCode.MEMBER_ROLE_NOT_FOUND: (
        HTTPStatus.CONFLICT,
        "This role is not one of this tenant's roles.",
    ),
    ErrorCode.ASSIGNMENT_NOT_ELIGIBLE: (
        HTTPStatus.CONFLICT,
        "This member's role does not allow them to be assigned to a roadmap.",
    ),
    ErrorCode.SERVICE_NOT_READY: (
        HTTPStatus.SERVICE_UNAVAILABLE,
        "The service is not ready.",
    ),
    ErrorCode.SERVICE_UNAVAILABLE: (
        HTTPStatus.SERVICE_UNAVAILABLE,
        "The service is temporarily unavailable.",
    ),
    ErrorCode.INTERNAL_ERROR: (
        HTTPStatus.INTERNAL_SERVER_ERROR,
        "Something went wrong on the server.",
    ),
}

# The statuses FastAPI raises itself, as Starlette's HTTPException, and their codes and
# params: a 400 is a body it could not read (not UTF-8, say), before any validation.
_FASTAPI_REFUSALS: Final[dict[HTTPStatus, tuple[ErrorCode, dict[str, Any]]]] = {
    HTTPStatus.BAD_REQUEST: (
        ErrorCode.INVALID,
        {"errors": [{"loc": ["body"], "type": "body_unreadable"}]},
    ),
    HTTPStatus.NOT_FOUND: (ErrorCode.NOT_FOUND, {}),
    HTTPStatus.METHOD_NOT_ALLOWED: (ErrorCode.METHOD_NOT_ALLOWED, {}),
}


class ErrorResponse(ApiResponseModel):
    """The envelope of every refusal, as the OpenAPI document describes it."""

    detail: str
    code: ErrorCode
    params: dict[str, Any]


class ApiError(Exception):
    """A refusal with a stable code; `params` hold only what the editor's copy needs."""

    def __init__(self, code: ErrorCode, params: dict[str, Any] | None = None) -> None:
        super().__init__(code.value)
        self.code = code
        self.params = params or {}


def error_response(
    code: ErrorCode,
    params: dict[str, Any] | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    status, detail = _ERRORS[code]
    return JSONResponse(
        {"detail": detail, "code": code.value, "params": params or {}},
        status_code=status,
        headers=headers,
    )


# The bound on a 422's `loc` segments, beside `MAX_VALIDATION_ERRORS` on its errors
# (ADR-020 _DEF-040 amendments_).
_MAX_LOC_SEGMENT_LENGTH: Final[int] = 128


def _truncate_segment(segment: str | int) -> str | int:
    if isinstance(segment, str) and len(segment) > _MAX_LOC_SEGMENT_LENGTH:
        return f"{segment[: _MAX_LOC_SEGMENT_LENGTH - 1]}…"
    return segment


def _error_location(loc: Sequence[str | int], error_type: str) -> list[str | int]:
    # An `extra_forbidden` error ends with the unknown key the caller sent (ADR-020).
    segments = loc[:-1] if error_type == "extra_forbidden" else loc
    return [_truncate_segment(segment) for segment in segments]


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    def api_error(_request: Request, exc: ApiError) -> JSONResponse:
        return error_response(exc.code, exc.params)

    # The driver's operational errors (a deadline met, a connection refused or lost, and
    # the other conditions psycopg classes as operational, a deadlock among them) and the
    # pool's timeout, as CHO-049 D2 settled. Any other database error, such as a refused
    # value, is the code's fault and answers a 500.
    @app.exception_handler(OperationalError)
    @app.exception_handler(PoolTimeoutError)
    def database_unavailable(_request: Request, exc: SQLAlchemyError) -> JSONResponse:
        # Logged by its codes and names; its message, which names the host and login, only
        # where the settings allow it (`logs`). `hide_parameters` on the engine keeps the
        # statement's parameters out of that message (`database`).
        logger.error(
            "database.unavailable",
            exc_info=exc,
            extra={"code": ErrorCode.SERVICE_UNAVAILABLE.value},
        )
        return error_response(ErrorCode.SERVICE_UNAVAILABLE)

    @app.exception_handler(RequestValidationError)
    def validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        # Only `loc` and `type`: never `input` or `msg`, which can quote submitted values.
        raw_errors = exc.errors()
        errors = [
            {"loc": _error_location(error["loc"], error["type"]), "type": error["type"]}
            for error in raw_errors[:MAX_VALIDATION_ERRORS]
        ]
        params: dict[str, Any] = {"errors": errors}
        if len(raw_errors) > MAX_VALIDATION_ERRORS:
            params["truncated"] = True
        return error_response(ErrorCode.INVALID, params)

    @app.exception_handler(HTTPException)
    def fastapi_refusal(_request: Request, exc: HTTPException) -> JSONResponse:
        refusal = _FASTAPI_REFUSALS.get(HTTPStatus(exc.status_code))
        if refusal is None:
            # FastAPI raises no other status itself: any other is an unexpected error,
            # except the body limit's 413, raised as a route reads the body, which
            # Starlette's middleware answers in its own plain text.
            raise exc
        code, params = refusal
        # A 405's Allow header among them (RFC 9110).
        return error_response(code, params, exc.headers)
