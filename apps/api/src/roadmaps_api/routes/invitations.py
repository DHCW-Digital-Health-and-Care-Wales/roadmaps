"""A tenant's invitations, for `members:manage`: create, list, revoke and reissue (STY-110).

Each write takes an `Idempotency-Key`. Creating and reissuing answer the raw token once;
their replays, and every other answer, never carry it (ADR-018, STY-110 D1, D11).
"""

from datetime import datetime
from typing import Annotated, Literal, TypedDict
from uuid import UUID

from fastapi import APIRouter, Header, Path
from pydantic import AfterValidator, Field
from pydantic_core import PydanticCustomError

from roadmaps_api.authz import CurrentTenant, Permission, PolicyAPIRoute, tenant_permission
from roadmaps_api.email_address import EmailAddress, parse_ascii_address
from roadmaps_api.models import EMAIL_MAX_LENGTH
from roadmaps_api.repositories.invitations import InvitationProvider, InviterKind
from roadmaps_api.services.invitations import (
    InvitationEntry,
    InvitationsSvc,
    IssuedInvitation,
    NewInvitation,
)
from roadmaps_api.text import trim
from roadmaps_api.wire import ApiRequestModel, ApiResponseModel

router = APIRouter(route_class=PolicyAPIRoute)


def _ascii_address(value: str) -> str:
    """Trimmed, then an ASCII address lower-cased, or refused (STY-110 D9)."""
    address = parse_ascii_address(trim(value))
    if address is None:
        error_type = "email_invalid"
        raise PydanticCustomError(error_type, "The email is not an ASCII address.")
    return str(address)


# Bounded before it is parsed: a padded address may run past the column's own bound.
InvitationEmail = Annotated[str, Field(max_length=EMAIL_MAX_LENGTH), AfterValidator(_ascii_address)]


class CreateInvitationRequest(ApiRequestModel):
    """Whom to invite, through which provider, to which of the tenant's roles."""

    email: InvitationEmail
    provider: InvitationProvider
    role_id: UUID

    @property
    def address(self) -> EmailAddress:
        """The email as validated: one `@`, lower-case ASCII."""
        address = parse_ascii_address(self.email)
        assert address is not None  # noqa: S101 - `_ascii_address` admitted it
        return address


class _InvitationBase(ApiResponseModel):
    """An invitation as its tenant's Admins see it: never its token or the token's hash.

    `invitedByPersonId` and `invitedByDisplayName` are `null` for a platform job's
    invitation, which `canRevoke` is never.
    """

    id: UUID
    email: str
    provider: InvitationProvider
    role_id: UUID
    invited_by_kind: InviterKind
    invited_by_person_id: UUID | None
    invited_by_display_name: str | None
    can_revoke: bool
    created_at: datetime
    expires_at: datetime


class InvitationResponse(_InvitationBase):
    """An invitation issued, as it is now: a replay may find it revoked or redeemed."""

    status: Literal["pending", "expired", "revoked", "redeemed"]


class ListedInvitationResponse(_InvitationBase):
    """A listed invitation: only pending or recently expired."""

    status: Literal["pending", "expired"]


class InvitationsResponse(ApiResponseModel):
    """Pending invitations, newest first, then those expired in the last 30 days."""

    invitations: list[ListedInvitationResponse]


class IssuedInvitationResponse(ApiResponseModel):
    """The invitation issued and its raw token, once: `null` on a replay."""

    invitation: InvitationResponse
    token: str | None


class RevokedInvitationResponse(ApiResponseModel):
    id: UUID
    revoked_at: datetime


class _InvitationFields(TypedDict):
    """An invitation's fields but its status, which each response types apart."""

    id: UUID
    email: str
    provider: InvitationProvider
    role_id: UUID
    invited_by_kind: InviterKind
    invited_by_person_id: UUID | None
    invited_by_display_name: str | None
    can_revoke: bool
    created_at: datetime
    expires_at: datetime


def _fields(entry: InvitationEntry) -> _InvitationFields:
    return _InvitationFields(
        id=entry.id,
        email=entry.email,
        provider=entry.provider,
        role_id=entry.role_id,
        invited_by_kind=entry.invited_by_kind,
        invited_by_person_id=entry.invited_by_person_id,
        invited_by_display_name=entry.invited_by_display_name,
        can_revoke=entry.can_revoke,
        created_at=entry.created_at,
        expires_at=entry.expires_at,
    )


def _listed(entry: InvitationEntry) -> ListedInvitationResponse:
    status = entry.status
    if status not in {"pending", "expired"}:  # pragma: no cover - the list holds no other
        raise AssertionError(status)
    return ListedInvitationResponse(**_fields(entry), status=status)


def _issued(issued: IssuedInvitation) -> IssuedInvitationResponse:
    entry = issued.invitation
    return IssuedInvitationResponse(
        invitation=InvitationResponse(**_fields(entry), status=entry.status), token=issued.token
    )


IdempotencyKey = Annotated[UUID, Header(alias="Idempotency-Key")]


@router.post(
    "/invitations",
    dependencies=[tenant_permission(Permission.MEMBERS_MANAGE)],
    status_code=201,
)
def create_invitation(
    tenant: CurrentTenant,
    invitations: InvitationsSvc,
    body: CreateInvitationRequest,
    idempotency_key: IdempotencyKey,
) -> IssuedInvitationResponse:
    """Invites an email address to one of the tenant's roles for 7 days (STY-110 S1).

    A replay answers the invitation as it is now, with `201` again and `token: null`.
    """
    issued = invitations.create(
        tenant,
        idempotency_key=idempotency_key,
        invitation=NewInvitation(
            address=body.address, provider=body.provider, role_id=body.role_id
        ),
    )
    return _issued(issued)


@router.get("/invitations", dependencies=[tenant_permission(Permission.MEMBERS_MANAGE)])
def list_invitations(tenant: CurrentTenant, invitations: InvitationsSvc) -> InvitationsResponse:
    """Pending invitations, then those expired in the last 30 days (STY-110 D8, D11)."""
    return InvitationsResponse(
        invitations=[_listed(entry) for entry in invitations.list_invitations(tenant)]
    )


@router.post(
    "/invitations/{invitationId}/revoke",
    dependencies=[tenant_permission(Permission.MEMBERS_MANAGE)],
)
def revoke_invitation(
    tenant: CurrentTenant,
    invitations: InvitationsSvc,
    invitation_id: Annotated[UUID, Path(alias="invitationId")],
    idempotency_key: IdempotencyKey,
) -> RevokedInvitationResponse:
    """Revokes a person's pending or expired invitation; one revoked already answers alike."""
    revoked = invitations.revoke(
        tenant, idempotency_key=idempotency_key, invitation_id=invitation_id
    )
    return RevokedInvitationResponse(id=revoked.id, revoked_at=revoked.revoked_at)


@router.post(
    "/invitations/{invitationId}/reissue",
    dependencies=[tenant_permission(Permission.MEMBERS_MANAGE)],
    status_code=201,
)
def reissue_invitation(
    tenant: CurrentTenant,
    invitations: InvitationsSvc,
    invitation_id: Annotated[UUID, Path(alias="invitationId")],
    idempotency_key: IdempotencyKey,
) -> IssuedInvitationResponse:
    """Replaces a person's pending or expired invitation with a fresh one (STY-110 D8).

    A replay answers the new invitation as it is now, with `201` again and `token: null`.
    """
    issued = invitations.reissue(
        tenant, idempotency_key=idempotency_key, invitation_id=invitation_id
    )
    return _issued(issued)
