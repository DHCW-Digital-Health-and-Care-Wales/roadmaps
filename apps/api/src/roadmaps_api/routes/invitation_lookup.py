"""The public invitation lookup: a preview for whoever holds the token (STY-172 S2).

The token travels in the JSON body alone, never the URL, so no request log, proxy or
`Referer` holds it (ADR-018 _Getting in_). The answer never carries the invited email or
an id (STY-110 D11).
"""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter
from pydantic import Field

from roadmaps_api.authz import PolicyAPIRoute, public
from roadmaps_api.repositories.invitations import InvitationProvider, InviterKind
from roadmaps_api.services.invitation_lookup import InvitationLookupSvc
from roadmaps_api.wire import ApiRequestModel, ApiResponseModel, LocalisedTextResponse, localised

router = APIRouter(route_class=PolicyAPIRoute)

# Far above an issued token's 43 characters, bounding what is hashed (STY-110 D11).
TOKEN_MAX_LENGTH = 256


class InvitationLookupRequest(ApiRequestModel):
    token: Annotated[str, Field(min_length=1, max_length=TOKEN_MAX_LENGTH)]


class InvitationTenantResponse(ApiResponseModel):
    slug: str
    name: LocalisedTextResponse


class InvitationRoleResponse(ApiResponseModel):
    name: str
    system_key: str | None


class InvitationLookupResponse(ApiResponseModel):
    """A valid pending invitation as its invitee sees it before signing in.

    `invitedByDisplayName` is `null` for a platform job's invitation.
    """

    tenant: InvitationTenantResponse
    invited_by_kind: InviterKind
    invited_by_display_name: str | None
    role: InvitationRoleResponse
    provider: InvitationProvider
    expires_at: datetime


@router.post("/invitations/lookup", dependencies=[public()])
def lookup_invitation(
    body: InvitationLookupRequest, lookup: InvitationLookupSvc
) -> InvitationLookupResponse:
    """Previews a valid pending invitation; `404 invitation.unavailable` for any other token."""
    preview = lookup.preview(body.token)
    return InvitationLookupResponse(
        tenant=InvitationTenantResponse(
            slug=preview.tenant_slug, name=localised(preview.tenant_name)
        ),
        invited_by_kind=preview.invited_by_kind,
        invited_by_display_name=preview.invited_by_display_name,
        role=InvitationRoleResponse(name=preview.role_name, system_key=preview.role_system_key),
        provider=preview.provider,
        expires_at=preview.expires_at,
    )
