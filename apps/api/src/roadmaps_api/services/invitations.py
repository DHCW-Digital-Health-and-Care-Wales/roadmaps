"""Service for a tenant's invitations: create, list, revoke and reissue (STY-110).

Each write opens the tenant's `'access'` change set through `open_access_change`, which
re-checks the caller once the lock is held (D15). A create or reissue then answers a
replay before any other check; a revoke answers from the invitation's stored state, which
its replay finds revoked. Under that lock every invitation writer is serialised, so what
is checked here (one valid pending invitation per email, a tenant under its pending limit)
stays true until commit.

A token is 256 random bits, sent once in the answer that issued it and stored only as its
SHA-256 hash (ADR-018). A replay answers `token: None`: the raw token is kept nowhere, so
an Admin whose answer was lost revokes and reissues (D1). A create's request hash omits
the email, so no hash of an address outlives the 90-day invitation purge (D11); its replay
finds the invitation it added through the change set's summaries and compares the email.
"""

import hashlib
import secrets
from dataclasses import dataclass, field
from datetime import datetime
from typing import Annotated, Final, Literal
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.email_address import EmailAddress, parse_ascii_address
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.identity import OidcClient, OidcProviderId
from roadmaps_api.repositories.authorisation import TenantAuthorisationRepository
from roadmaps_api.repositories.change_set import AccessChangeSetRepository, ChangeSetOpenResult
from roadmaps_api.repositories.invitations import (
    InvitationProvider,
    InvitationsRepository,
    InviterKind,
    StoredInvitation,
)
from roadmaps_api.services.access_changes import open_access_change
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.unique_violations import IDEMPOTENCY_CONFLICTS, answering_conflicts

# A create, or an expired invitation's reissue, takes a tenant to this many valid pending
# invitations and no further (ADR-020 _STY-110 amendments_). A platform job may (STY-104 D13).
PENDING_LIMIT: Final = 100
_TOKEN_BYTES: Final = 32

type InvitationStatus = Literal["pending", "expired", "revoked", "redeemed"]


def submitted_invitation_hash(token: str) -> bytes:
    """Reject impossible tokens uniformly before hashing at lookup or redeem start."""
    if not token.isascii():
        raise ApiError(ErrorCode.INVITATION_UNAVAILABLE)
    return hash_invitation_token(token)


def new_invitation_token() -> str:
    """A raw token: 256 random bits, for whoever is sent the invitation's link alone."""
    return secrets.token_urlsafe(_TOKEN_BYTES)


def hash_invitation_token(raw_token: str) -> bytes:
    """The 32-byte SHA-256 digest `invitations.token_hash` holds for a raw token."""
    return hashlib.sha256(raw_token.encode("ascii")).digest()


@dataclass(frozen=True)
class NewInvitation:
    """An invitation to create, its address as the request normalised it."""

    address: EmailAddress
    provider: InvitationProvider
    role_id: UUID

    @property
    def email(self) -> str:
        return str(self.address)

    def request_hash(self) -> bytes:
        """Tagged with its operation, and never the email (D11)."""
        return request_hash(
            {"op": "invitation.create", "provider": self.provider, "roleId": str(self.role_id)}
        )


@dataclass(frozen=True, kw_only=True)
class InvitationEntry:
    """An invitation as its tenant's Admins see it."""

    id: UUID
    email: str
    provider: InvitationProvider
    role_id: UUID
    status: InvitationStatus
    invited_by_kind: InviterKind
    invited_by_person_id: UUID | None
    invited_by_display_name: str | None
    can_revoke: bool
    created_at: datetime
    expires_at: datetime


@dataclass(frozen=True)
class IssuedInvitation:
    """An invitation issued, with its raw token, or `None` on a replay."""

    invitation: InvitationEntry
    token: str | None = field(repr=False)


@dataclass(frozen=True)
class RevokedInvitation:
    id: UUID
    revoked_at: datetime


def _status(stored: StoredInvitation) -> InvitationStatus:
    if stored.revoked_at is not None:
        return "revoked"
    if stored.redeemed_at is not None:
        return "redeemed"
    return "expired" if stored.expired else "pending"


def _entry(stored: StoredInvitation) -> InvitationEntry:
    status = _status(stored)
    return InvitationEntry(
        id=stored.id,
        email=stored.email,
        provider=stored.provider,
        role_id=stored.role_id,
        status=status,
        invited_by_kind=stored.invited_by_kind,
        invited_by_person_id=stored.invited_by_person_id,
        invited_by_display_name=stored.invited_by_display_name,
        # A platform job's invitation is never a tenant Admin's to revoke (RLS, D8).
        can_revoke=not stored.platform_issued and status in {"pending", "expired"},
        created_at=stored.created_at,
        expires_at=stored.expires_at,
    )


def _invitations(session: Session, tenant: TenantContext) -> InvitationsRepository:
    return InvitationsRepository(
        session, tenant.tenant_id, manages_members=Permission.MEMBERS_MANAGE
    )


def _found(invitations: InvitationsRepository, invitation_id: UUID) -> StoredInvitation:
    """The tenant's invitation; not found for an unknown one or another tenant's."""
    stored = invitations.get(invitation_id)
    if stored is None:
        raise ApiError(ErrorCode.NOT_FOUND)
    return stored


def _added_invitation(
    change_sets: AccessChangeSetRepository,
    invitations: InvitationsRepository,
    opened: ChangeSetOpenResult,
) -> StoredInvitation:
    """The invitation the replayed change set added; not found once it has been purged."""
    added = [
        summary.entity_id
        for summary in change_sets.summaries_for(opened.change_set_id)
        if summary.entity_type == "invitation" and summary.action == "added"
    ]
    if not added:  # pragma: no cover - every invitation change set kept adds one
        raise ApiError(ErrorCode.NOT_FOUND)
    return _found(invitations, added[0])


class InvitationsService:
    """A tenant's invitations, for holders of `members:manage` (ADR-019)."""

    def __init__(self, oidc: OidcClient) -> None:
        self._oidc = oidc

    def _refuse_unless_admitted(self, provider: InvitationProvider, address: EmailAddress) -> None:
        """Refuses a provider not enabled here, then an email outside its domains (D8, D11)."""
        config = (
            self._oidc.get_provider(OidcProviderId(provider))
            if provider in OidcProviderId
            else None
        )
        if config is None:
            raise ApiError(ErrorCode.PROVIDER_NOT_ENABLED)
        if not config.admits_email(address):
            raise ApiError(ErrorCode.INVITATION_EMAIL_DOMAIN_NOT_ALLOWED)

    @staticmethod
    def _refuse_at_cap(invitations: InvitationsRepository) -> None:
        if invitations.count_valid_pending() >= PENDING_LIMIT:
            raise ApiError(ErrorCode.INVITATION_PENDING_LIMIT_REACHED)

    @staticmethod
    def _issue(
        invitations: InvitationsRepository,
        tenant: TenantContext,
        *,
        email: str,
        provider: InvitationProvider,
        role_id: UUID,
    ) -> IssuedInvitation:
        """Revokes the email's inviter-invalidated invitations, then issues one.

        Called once every refusal has passed, under the lock.
        """
        invitations.revoke_inviter_invalidated(email, by=tenant.person_id)
        token = new_invitation_token()
        invitation_id = invitations.add(
            email=email,
            provider=provider,
            role_id=role_id,
            token_hash=hash_invitation_token(token),
            invited_by=tenant.person_id,
        )
        return IssuedInvitation(invitation=_entry(_found(invitations, invitation_id)), token=token)

    def create(
        self, tenant: TenantContext, *, idempotency_key: UUID, invitation: NewInvitation
    ) -> IssuedInvitation:
        """Issues an invitation, or answers the one an exact retry issued, without its token.

        In order, after the caller's re-check: a replay (the same email, or a conflict);
        a provider not enabled; an email outside its domains; a role not the tenant's; an
        email with a valid pending invitation; the tenant at its cap.
        """
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_access_change(
                session,
                tenant,
                idempotency_key=idempotency_key,
                request_hash=invitation.request_hash(),
            )
            invitations = _invitations(session, tenant)
            if opened.is_replay:
                replayed = _added_invitation(change_sets, invitations, opened)
                if replayed.email != invitation.email:
                    raise ApiError(ErrorCode.IDEMPOTENCY_CONFLICT)
                return IssuedInvitation(invitation=_entry(replayed), token=None)
            self._refuse_unless_admitted(invitation.provider, invitation.address)
            roles = TenantAuthorisationRepository(session, tenant.tenant_id)
            if not roles.has_role(invitation.role_id):
                raise ApiError(ErrorCode.INVITATION_ROLE_NOT_FOUND)
            if invitations.has_valid_pending(invitation.email):
                raise ApiError(ErrorCode.INVITATION_ALREADY_PENDING)
            self._refuse_at_cap(invitations)
            issued = self._issue(
                invitations,
                tenant,
                email=invitation.email,
                provider=invitation.provider,
                role_id=invitation.role_id,
            )
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return issued

    def list_invitations(self, tenant: TenantContext) -> list[InvitationEntry]:
        """Valid pending invitations, then those expired in the last 30 days (D8, D11)."""
        with tenant.open_session() as session:
            return [_entry(stored) for stored in _invitations(session, tenant).listed()]

    def revoke(
        self, tenant: TenantContext, *, idempotency_key: UUID, invitation_id: UUID
    ) -> RevokedInvitation:
        """Revokes a person's invitation, pending or expired, so it is never redeemed.

        One already revoked answers as it stands, keeping no change set; a platform job's is
        forbidden, a redeemed one no longer pending (D11).
        """
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_access_change(
                session,
                tenant,
                idempotency_key=idempotency_key,
                request_hash=request_hash(
                    {"op": "invitation.revoke", "invitationId": str(invitation_id)}
                ),
            )
            invitations = _invitations(session, tenant)
            stored = _found(invitations, invitation_id)
            if stored.platform_issued:
                raise ApiError(ErrorCode.FORBIDDEN)
            if stored.redeemed_at is not None:
                raise ApiError(ErrorCode.INVITATION_NOT_PENDING)
            if stored.revoked_at is not None:
                # Revoked already, by this request's replay or another: nothing to keep.
                return RevokedInvitation(id=stored.id, revoked_at=stored.revoked_at)
            if opened.is_replay:  # pragma: no cover - the change set replayed revoked it
                raise ApiError(ErrorCode.INVITATION_NOT_PENDING)
            revoked_at = invitations.revoke(invitation_id, by=tenant.person_id)
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return RevokedInvitation(id=invitation_id, revoked_at=revoked_at)

    def reissue(
        self, tenant: TenantContext, *, idempotency_key: UUID, invitation_id: UUID
    ) -> IssuedInvitation:
        """Revokes a person's pending or expired invitation and issues its successor at once.

        The successor names the same email, role and provider, for 7 days, in the same
        change set. In order, after the caller's re-check: a replay; a platform job's
        invitation; one redeemed, revoked or inviter-invalidated; a provider not enabled or
        an email outside its domains; for an expired one, another valid pending invitation
        to the email, then the tenant at its cap. A pending one's 1-for-1 swap adds none,
        so it meets no cap, even past it, where a platform job may take the tenant (D8, D11,
        D13; STY-104 D13).
        """
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_access_change(
                session,
                tenant,
                idempotency_key=idempotency_key,
                request_hash=request_hash(
                    {"op": "invitation.reissue", "sourceId": str(invitation_id)}
                ),
            )
            invitations = _invitations(session, tenant)
            if opened.is_replay:
                replayed = _added_invitation(change_sets, invitations, opened)
                return IssuedInvitation(invitation=_entry(replayed), token=None)
            source = _found(invitations, invitation_id)
            if source.platform_issued:
                raise ApiError(ErrorCode.FORBIDDEN)
            if (
                source.revoked_at is not None
                or source.redeemed_at is not None
                or not (source.valid_pending or source.expired)
            ):
                raise ApiError(ErrorCode.INVITATION_NOT_PENDING)
            address = parse_ascii_address(source.email)
            if address is None:  # pragma: no cover - every writer stores an ASCII address
                raise ApiError(ErrorCode.INVITATION_EMAIL_DOMAIN_NOT_ALLOWED)
            self._refuse_unless_admitted(source.provider, address)
            if invitations.has_valid_pending(source.email, other_than=source.id):
                raise ApiError(ErrorCode.INVITATION_ALREADY_PENDING)
            if source.expired:
                self._refuse_at_cap(invitations)
            invitations.revoke(source.id, by=tenant.person_id)
            issued = self._issue(
                invitations,
                tenant,
                email=source.email,
                provider=source.provider,
                role_id=source.role_id,
            )
            change_sets.sign_off(opened.change_set_id)
            session.commit()
            return issued


def get_invitations_service(request: Request) -> InvitationsService:
    return InvitationsService(request.app.state.oidc_client)


InvitationsSvc = Annotated[InvitationsService, Depends(get_invitations_service)]
