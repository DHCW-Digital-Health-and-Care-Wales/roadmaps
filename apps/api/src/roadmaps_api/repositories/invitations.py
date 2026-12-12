"""A tenant's invitations, and the one rule that says which of them are pending (STY-110).

Written inside the tenant's open `'access'` change set, whose triggers guard and summarise
each write, never recording an email or a token's hash (ADR-018). Never ends a
transaction (ADR-017 _Layering_).

**Valid pending** (STY-110 D9) is one test wherever an invitation's availability matters:
not revoked, not redeemed, `expires_at > now()`, and issued by a platform job or by a
person still enabled whose active membership in the tenant holds the permission that
manages members. The lookup definer, `public.lookup_invitation` (STY-172), holds the same
test in SQL, as redemption's will (STY-173). An unexpired person-issued invitation whose
inviter no longer passes is **inviter-invalidated**: hidden, never pending, and revoked by
the next invitation to its email so it cannot revive if its inviter regains the right.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Final, Literal, cast
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    Row,
    Select,
    Update,
    and_,
    exists,
    func,
    insert,
    not_,
    or_,
    select,
    tuple_,
    update,
)
from sqlalchemy.orm import Session, aliased

from roadmaps_api.models import Invitation, Membership, Person, RolePermission

# How long an invitation stays redeemable (ADR-018 _Getting in_), and how long after it
# expires the tenant's list still shows it, so its Admin may reissue it (STY-110 D8).
INVITATION_LIFETIME: Final = timedelta(days=7)
EXPIRED_LISTED_FOR: Final = timedelta(days=30)

_PERSON: Final = "person"
_PLATFORM_JOB: Final = "platform_job"

# What `ck_invitations_provider` and `ck_invitations_invited_by_kind` admit.
type InvitationProvider = Literal["google", "entra", "local_mock"]
type InviterKind = Literal["person", "platform_job"]


@dataclass(frozen=True, kw_only=True)
class StoredInvitation:
    """One invitation as its tenant's Admins see it: never its token's hash."""

    id: UUID
    email: str
    provider: InvitationProvider
    role_id: UUID
    invited_by_kind: InviterKind
    invited_by_person_id: UUID | None
    invited_by_display_name: str | None
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None
    redeemed_at: datetime | None
    valid_pending: bool
    expired: bool

    @property
    def platform_issued(self) -> bool:
        return self.invited_by_kind == _PLATFORM_JOB


class InvitationsRepository:
    """One tenant's invitations; `manages_members` names the inviter's required permission."""

    def __init__(self, session: Session, tenant_id: UUID, *, manages_members: str) -> None:
        self._session = session
        self._tenant_id = tenant_id
        self._manages_members = manages_members

    def _open(self) -> ColumnElement[bool]:
        """Neither revoked, redeemed nor expired."""
        return and_(
            Invitation.revoked_at.is_(None),
            Invitation.redeemed_at.is_(None),
            Invitation.expires_at > func.now(),
        )

    def _inviter_manages_members(self) -> ColumnElement[bool]:
        """Whether the inviting person is enabled and an active member who manages members."""
        # Its own alias, so it never correlates with the inviter a read joins.
        inviter = aliased(Person)
        return exists().where(
            inviter.id == Invitation.invited_by_person_id,
            inviter.disabled_at.is_(None),
            Membership.tenant_id == Invitation.tenant_id,
            Membership.person_id == inviter.id,
            Membership.ended_at.is_(None),
            RolePermission.tenant_id == Membership.tenant_id,
            RolePermission.role_id == Membership.role_id,
            RolePermission.permission == self._manages_members,
        )

    def _valid_pending(self) -> ColumnElement[bool]:
        return and_(
            self._open(),
            or_(Invitation.invited_by_kind == _PLATFORM_JOB, self._inviter_manages_members()),
        )

    def _inviter_invalidated(self) -> ColumnElement[bool]:
        return and_(
            self._open(),
            Invitation.invited_by_kind == _PERSON,
            not_(self._inviter_manages_members()),
        )

    def _select(self) -> Select[Invitation, str, bool, bool]:
        """Each invitation with its inviter's name (`None`, by the outer join, for a job's)."""
        return (
            select(
                Invitation,
                Person.display_name,
                self._valid_pending().label("valid_pending"),
                (Invitation.expires_at <= func.now()).label("expired"),
            )
            .outerjoin(Person, Person.id == Invitation.invited_by_person_id)
            .where(Invitation.tenant_id == self._tenant_id)
        )

    @staticmethod
    def _stored(row: Row[Invitation, str, bool, bool]) -> StoredInvitation:
        invitation, display_name, valid_pending, expired = row
        return StoredInvitation(
            id=invitation.id,
            email=invitation.email,
            # Their columns' checks admit no other value.
            provider=cast("InvitationProvider", invitation.provider),
            role_id=invitation.role_id,
            invited_by_kind=cast("InviterKind", invitation.invited_by_kind),
            invited_by_person_id=invitation.invited_by_person_id,
            invited_by_display_name=display_name,
            created_at=invitation.created_at,
            expires_at=invitation.expires_at,
            revoked_at=invitation.revoked_at,
            redeemed_at=invitation.redeemed_at,
            valid_pending=valid_pending,
            expired=expired,
        )

    def get(self, invitation_id: UUID) -> StoredInvitation | None:
        """The tenant's invitation, read fresh, or `None`."""
        row = self._session.execute(
            self._select()
            .where(Invitation.id == invitation_id)
            .execution_options(populate_existing=True)
        ).one_or_none()
        if row is None:
            return None
        return self._stored(row)

    def listed(self) -> list[StoredInvitation]:
        """Valid pending invitations, newest first, then the recently expired, latest first.

        An expired one is listed for 30 days unless a newer invitation names its email,
        whatever its inviter's right now (STY-110 D8, D9, D11).
        """
        newer = aliased(Invitation)
        superseded = exists().where(
            newer.tenant_id == Invitation.tenant_id,
            func.lower(newer.email) == func.lower(Invitation.email),
            tuple_(newer.created_at, newer.id) > tuple_(Invitation.created_at, Invitation.id),
        )
        pending = self._session.execute(
            self._select()
            .where(self._valid_pending())
            .order_by(Invitation.created_at.desc(), Invitation.id.desc())
        ).all()
        expired = self._session.execute(
            self._select()
            .where(
                Invitation.revoked_at.is_(None),
                Invitation.redeemed_at.is_(None),
                Invitation.expires_at <= func.now(),
                Invitation.expires_at > func.now() - EXPIRED_LISTED_FOR,
                not_(superseded),
            )
            .order_by(Invitation.expires_at.desc(), Invitation.id.desc())
        ).all()
        return [self._stored(row) for row in (*pending, *expired)]

    def has_valid_pending(self, email: str, *, other_than: UUID | None = None) -> bool:
        """Whether another valid pending invitation names the email, in any case."""
        conditions = [
            Invitation.tenant_id == self._tenant_id,
            func.lower(Invitation.email) == email.lower(),
            self._valid_pending(),
        ]
        if other_than is not None:
            conditions.append(Invitation.id != other_than)
        return bool(self._session.scalar(select(exists().where(*conditions))))

    def count_valid_pending(self) -> int:
        """How many valid pending invitations the tenant holds (STY-110 D13)."""
        statement = (
            select(func.count())
            .select_from(Invitation)
            .where(Invitation.tenant_id == self._tenant_id, self._valid_pending())
        )
        return self._session.scalars(statement).one()

    def add(
        self,
        *,
        email: str,
        provider: InvitationProvider,
        role_id: UUID,
        token_hash: bytes,
        invited_by: UUID,
    ) -> UUID:
        """Inserts a person's invitation, expiring 7 days from now; its server-made id.

        Only the columns `roadmaps_app` may insert are sent: the id and both timestamps are
        the database's, so its lifetime runs from the same `now()` as `created_at`.
        """
        statement = (
            insert(Invitation)
            .values(
                tenant_id=self._tenant_id,
                email=email,
                provider=provider,
                role_id=role_id,
                token_hash=token_hash,
                invited_by_kind=_PERSON,
                invited_by_person_id=invited_by,
                expires_at=func.now() + INVITATION_LIFETIME,
            )
            .returning(Invitation.id)
        )
        return self._session.scalars(statement).one()

    def revoke(self, invitation_id: UUID, *, by: UUID) -> datetime:
        """Revokes one unrevoked person-issued invitation, as the person given; when."""
        statement = (
            self._revoking(by)
            .where(Invitation.id == invitation_id)
            .returning(Invitation.revoked_at)
        )
        revoked_at = self._session.scalars(statement).one()
        assert revoked_at is not None  # noqa: S101 - just set
        return revoked_at

    def revoke_inviter_invalidated(self, email: str, *, by: UUID) -> None:
        """Revokes the email's inviter-invalidated invitations, as the person given (D9)."""
        self._session.execute(
            self._revoking(by).where(
                func.lower(Invitation.email) == email.lower(), self._inviter_invalidated()
            )
        )

    def revoke_issued_by(self, person_id: UUID, *, by: UUID) -> None:
        """Revokes the person's unexpired, unrevoked, unredeemed invitations, as `by` (STY-111 D10).

        One already expired stays, so the tenant's Admins still see and reissue it.
        """
        self._session.execute(
            self._revoking(by).where(
                Invitation.invited_by_kind == _PERSON,
                Invitation.invited_by_person_id == person_id,
                self._open(),
            )
        )

    def _revoking(self, by: UUID) -> Update:
        return (
            update(Invitation)
            .where(Invitation.tenant_id == self._tenant_id)
            .values(
                revoked_at=func.now(),
                revoked_by_kind=_PERSON,
                revoked_by_person_id=by,
                updated_at=func.now(),
            )
            .execution_options(synchronize_session=False)
        )
