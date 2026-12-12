"""Service previewing an invitation for whoever holds its token, signed out (STY-172 S2).

The raw token is hashed as issuing hashed it and never kept, logged or answered. One
answer, `404 invitation.unavailable`, refuses every token but a valid pending
invitation's: unknown, revoked, redeemed, expired or inviter-invalidated alike, and a
token that is not ASCII, which no invitation holds, before it is hashed. The lookup
writes nothing (STY-110 D11, D13).
"""

from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session, sessionmaker

from roadmaps_api.database import Sessions
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.repositories.invitation_lookup import (
    InvitationLookupRepository,
    InvitationPreview,
)
from roadmaps_api.services.invitations import submitted_invitation_hash


class InvitationLookupService:
    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self._sessions = sessions

    def preview(self, token: str) -> InvitationPreview:
        """The valid pending invitation holding the token; unavailable for any other."""
        token_hash = submitted_invitation_hash(token)
        with self._sessions() as session:
            preview = InvitationLookupRepository(session).find(token_hash)
        if preview is None:
            raise ApiError(ErrorCode.INVITATION_UNAVAILABLE)
        return preview


def get_invitation_lookup_service(sessions: Sessions) -> InvitationLookupService:
    return InvitationLookupService(sessions)


InvitationLookupSvc = Annotated[InvitationLookupService, Depends(get_invitation_lookup_service)]
