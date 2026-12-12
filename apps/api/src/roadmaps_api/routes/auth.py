"""OIDC providers, sign-in, callback, `/me`, extend, sign-out and sign-out-all routes.

STY-106 S1-S3, D9-D13; the providers route, STY-123 and STY-171.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import ConfigDict, Field, field_validator, model_validator
from pydantic.json_schema import SkipJsonSchema

from roadmaps_api.authz import CurrentPrincipal, Permission, PolicyAPIRoute, public, signed_in
from roadmaps_api.identity import OidcProviderId
from roadmaps_api.services.auth import (
    TRANSACTION_TTL_SECONDS,
    AuthSvc,
    validate_return_path,
)
from roadmaps_api.services.me import IdentityProvider, MeSvc
from roadmaps_api.services.sessions import SessionSvc
from roadmaps_api.wire import (
    ApiRequestModel,
    ApiResponseModel,
    InvitationToken,
    LocalisedTextResponse,
    localised,
)

router = APIRouter(route_class=PolicyAPIRoute)


class AuthProviderResponse(ApiResponseModel):
    id: OidcProviderId
    allowed_email_domains: list[str]


class AuthProvidersResponse(ApiResponseModel):
    providers: list[AuthProviderResponse]


class SignInStartRequest(ApiRequestModel):
    provider: OidcProviderId
    purpose: Literal["sign-in", "redeem"] = "sign-in"
    return_path: str = "/"
    # None represents an omitted field internally. Explicit null is never valid on the wire.
    invitation_token: InvitationToken | SkipJsonSchema[None] = Field(
        default_factory=lambda: None,
        repr=False,
        description="Required for redeem. Omit for sign-in.",
    )

    @model_validator(mode="after")
    def _check_invitation_token(self) -> Self:
        if self.purpose == "redeem":
            if self.invitation_token is None:
                msg = "redeem requires an invitation token"
                raise ValueError(msg)
        elif "invitation_token" in self.model_fields_set:
            msg = "only redeem takes an invitation token"
            raise ValueError(msg)
        return self

    @field_validator("return_path")
    @classmethod
    def _validate_return_path(cls, value: str) -> str:
        return validate_return_path(value)


class SignInStartResponse(ApiResponseModel):
    authorization_url: str


class MeIdentityResponse(ApiResponseModel):
    id: UUID
    provider: IdentityProvider
    email: str
    last_sign_in_at: datetime | None
    linked_at: datetime


class MeRoleResponse(ApiResponseModel):
    id: UUID
    name: str
    system_key: str | None


class MeMembershipResponse(ApiResponseModel):
    tenant_id: UUID
    tenant_slug: str
    name: LocalisedTextResponse
    role: MeRoleResponse
    permissions: list[Permission]


class MeSessionResponse(ApiResponseModel):
    idle_expires_at: datetime
    absolute_expires_at: datetime
    signed_in_at: datetime
    provider: IdentityProvider


class MeResponse(ApiResponseModel):
    person_id: UUID
    display_name: str
    identities: list[MeIdentityResponse]
    memberships: list[MeMembershipResponse]
    session: MeSessionResponse


class ExtendSessionResponse(ApiResponseModel):
    idle_expires_at: datetime
    absolute_expires_at: datetime


class SignOutResponse(ApiResponseModel):
    status: Literal["ok"] = "ok"


class CallbackQuery(ApiRequestModel):
    """OIDC callback query parameters; extra provider parameters (e.g. `hd`, `authuser`) ignored."""

    model_config = ConfigDict(extra="ignore")

    code: str | None = None
    state: str | None = None
    error: str | None = None


@dataclass(frozen=True, slots=True)
class _AuthCookie:
    name: str
    secure: bool
    samesite: Literal["lax", "strict"]


def _set_auth_cookie(
    response: Response,
    cookie: _AuthCookie,
    value: str,
    *,
    max_age: int | None = None,
) -> None:
    """Writes an auth cookie with explicit `SameSite` and `Settings.cookie_secure` (ADR-018)."""
    response.set_cookie(
        key=cookie.name,
        value=value,
        max_age=max_age,
        path="/",
        # Decided with the name's `__Host-` prefix, by one rule in `Settings` (CHO-067).
        secure=cookie.secure,
        httponly=True,
        samesite=cookie.samesite,
    )


def _write_session_cookie(
    request: Request, response: Response, value: str, *, max_age: int | None = None
) -> None:
    state = request.app.state
    _set_auth_cookie(
        response,
        _AuthCookie(name=state.session_cookie_name, secure=state.cookie_secure, samesite="strict"),
        value,
        max_age=max_age,
    )


def _write_transaction_cookie(
    request: Request,
    response: Response,
    transaction_id: UUID,
    value: str,
    *,
    max_age: int,
) -> None:
    state = request.app.state
    _set_auth_cookie(
        response,
        _AuthCookie(
            name=state.format_transaction_cookie_name(transaction_id),
            secure=state.cookie_secure,
            samesite="lax",
        ),
        value,
        max_age=max_age,
    )


def _clear_session_cookie(request: Request, response: Response) -> None:
    _write_session_cookie(request, response, "", max_age=0)


@router.get("/auth/providers", dependencies=[public()])
def list_auth_providers(auth: AuthSvc) -> AuthProvidersResponse:
    """Enabled sign-in providers and their allowed email domains (STY-171)."""
    return AuthProvidersResponse(
        providers=[
            AuthProviderResponse(id=provider, allowed_email_domains=domains)
            for provider, domains in auth.enabled_providers().items()
        ]
    )


@router.post("/auth/sign-in", dependencies=[public()])
def sign_in_start(
    body: SignInStartRequest,
    request: Request,
    response: Response,
    auth: AuthSvc,
) -> SignInStartResponse:
    """Starts an OIDC sign-in transaction, sets its cookie and returns the provider URL."""
    started = auth.start_sign_in(
        provider=body.provider, return_path=body.return_path, invitation_token=body.invitation_token
    )
    _write_transaction_cookie(
        request,
        response,
        started.transaction_id,
        started.cookie_token,
        max_age=TRANSACTION_TTL_SECONDS,
    )
    return SignInStartResponse(authorization_url=started.authorization_url)


@router.get(
    "/auth/callback/{provider}",
    dependencies=[public()],
    status_code=302,
    response_class=RedirectResponse,
)
def sign_in_callback(
    provider: str,
    request: Request,
    auth: AuthSvc,
    query: Annotated[CallbackQuery, Query()],
) -> RedirectResponse:
    """Completes an OIDC sign-in callback, establishes the session cookie and redirects."""
    tx_prefix: str = request.app.state.transaction_cookie_prefix
    # Sort by UUIDv7-bearing cookie name so newest cookies stay at the tail regardless of order.
    tx_cookie_values = [
        value
        for _name, value in sorted(
            (name, value)
            for name, value in request.cookies.items()
            if name.startswith(tx_prefix) and value
        )
    ]
    outcome = auth.complete_callback(
        raw_provider=provider,
        code=query.code,
        state=query.state,
        error=query.error,
        tx_cookie_values=tx_cookie_values,
    )
    redirect = RedirectResponse(url=outcome.redirect_url, status_code=302)
    if outcome.consumed_transaction_id is not None:
        _write_transaction_cookie(request, redirect, outcome.consumed_transaction_id, "", max_age=0)
    if outcome.session_token is not None:
        # No Expires / Max-Age attribute (ADR-018 _Sessions_).
        _write_session_cookie(request, redirect, outcome.session_token)
    return redirect


@router.get("/me", dependencies=[signed_in()])
def get_me(principal: CurrentPrincipal, me_service: MeSvc) -> MeResponse:
    """Returns the signed-in person, identities, active memberships and session limits (D13)."""
    profile = me_service.get_me(principal)
    return MeResponse(
        person_id=profile.person_id,
        display_name=profile.display_name,
        identities=[
            MeIdentityResponse(
                id=ident.id,
                provider=ident.provider,
                email=ident.email,
                last_sign_in_at=ident.last_sign_in_at,
                linked_at=ident.linked_at,
            )
            for ident in profile.identities
        ],
        memberships=[
            MeMembershipResponse(
                tenant_id=m.tenant_id,
                tenant_slug=m.tenant_slug,
                name=localised(m.name),
                role=MeRoleResponse(
                    id=m.role.id,
                    name=m.role.name,
                    system_key=m.role.system_key,
                ),
                permissions=list(m.permissions),
            )
            for m in profile.memberships
        ],
        session=MeSessionResponse(
            idle_expires_at=profile.session.idle_expires_at,
            absolute_expires_at=profile.session.absolute_expires_at,
            signed_in_at=profile.session.signed_in_at,
            provider=profile.session.provider,
        ),
    )


@router.post("/auth/extend", dependencies=[signed_in()])
def extend_session(
    principal: CurrentPrincipal, session_service: SessionSvc
) -> ExtendSessionResponse:
    """Extends the current session's idle expiry immediately, capped at absolute expiry (D12)."""
    extended = session_service.extend_session(principal)
    return ExtendSessionResponse(
        idle_expires_at=extended.idle_expires_at,
        absolute_expires_at=extended.absolute_expires_at,
    )


@router.post("/auth/sign-out", dependencies=[signed_in()])
def sign_out(
    request: Request,
    response: Response,
    principal: CurrentPrincipal,
    session_service: SessionSvc,
) -> SignOutResponse:
    """Revokes the current session and expires the session cookie (S3)."""
    session_service.sign_out(principal)
    _clear_session_cookie(request, response)
    return SignOutResponse()


@router.post("/auth/sign-out-all", dependencies=[signed_in()])
def sign_out_all(
    request: Request,
    response: Response,
    principal: CurrentPrincipal,
    session_service: SessionSvc,
) -> SignOutResponse:
    """Revokes every active session for the current person and expires the session cookie (S3)."""
    session_service.sign_out_all(principal)
    _clear_session_cookie(request, response)
    return SignOutResponse()
