"""The invitation lookup definer, which previews a valid pending invitation (STY-172).

`public.lookup_invitation` finds an invitation by its token's hash and answers it only
when it is valid pending, as `InvitationsRepository` tests it (STY-110 D9). It reads
neither the email nor an id for its caller, and writes nothing (ADR-018).
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Final, cast

from sqlalchemy import text
from sqlalchemy.orm import Session

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.repositories.invitations import InvitationProvider, InviterKind

LOOKUP_INVITATION: Final = text(
    "SELECT tenant_slug, tenant_name_en, tenant_name_cy, invited_by_kind,"
    " invited_by_display_name, role_name, role_system_key, provider, expires_at"
    " FROM public.lookup_invitation(:token_hash)"
)


@dataclass(frozen=True, kw_only=True)
class InvitationPreview:
    """What a valid pending invitation shows whoever holds its token."""

    tenant_slug: str
    tenant_name: LocalisedText
    invited_by_kind: InviterKind
    invited_by_display_name: str | None
    role_name: str
    role_system_key: str | None
    provider: InvitationProvider
    expires_at: datetime


class InvitationLookupRepository:
    """Thin wrapper over the `roadmaps_auth_definer` lookup routine."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def find(self, token_hash: bytes) -> InvitationPreview | None:
        """The valid pending invitation holding the token's hash, or `None`."""
        row = self._session.execute(LOOKUP_INVITATION, {"token_hash": token_hash}).one_or_none()
        if row is None:
            return None
        return InvitationPreview(
            tenant_slug=row.tenant_slug,
            tenant_name=LocalisedText(en=row.tenant_name_en, cy=row.tenant_name_cy),
            # Their columns' checks admit no other value.
            invited_by_kind=cast("InviterKind", row.invited_by_kind),
            invited_by_display_name=row.invited_by_display_name,
            role_name=row.role_name,
            role_system_key=row.role_system_key,
            provider=cast("InvitationProvider", row.provider),
            expires_at=row.expires_at,
        )
