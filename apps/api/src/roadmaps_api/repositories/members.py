"""A tenant's active members and its roles, read under tenant-scoped RLS (STY-176).

Each read is one statement. `list_members` never reads `identities`; only
`list_members_with_management`, for a caller holding `members:manage`, aggregates each
member's identities beside them (STY-111 D5). The repository ends no transaction.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import Row, Select, case, func, select, true
from sqlalchemy.dialects.postgresql import aggregate_order_by, array_agg
from sqlalchemy.orm import Session, joinedload

from roadmaps_api.models import Identity, Membership, Person, Role


@dataclass(frozen=True, slots=True)
class RoleSummary:
    """A role as `/me` and the member list name it."""

    id: UUID
    name: str
    system_key: str | None


@dataclass(frozen=True, slots=True)
class MemberManagement:
    """What only a member manager sees of a member (STY-111 D5, D8).

    `emails` as stored, the most recently signed-in identity's first; `last_sign_in_at`
    the latest of them; `disabled` whether the person is, never when or why.
    """

    emails: tuple[str, ...]
    last_sign_in_at: datetime | None
    disabled: bool


@dataclass(frozen=True, slots=True)
class ActiveMember:
    person_id: UUID
    display_name: str
    role: RoleSummary
    management: MemberManagement | None


@dataclass(frozen=True, slots=True)
class StoredRole:
    """A role and its stored permission names, unparsed."""

    summary: RoleSummary
    permissions: tuple[str, ...]


def _active_member(row: Row, management: MemberManagement | None) -> ActiveMember:
    """A member from a row of `_active_members()`, with what only a manager sees, if read."""
    return ActiveMember(
        person_id=row.person_id,
        display_name=row.display_name,
        role=RoleSummary(id=row.role_id, name=row.role_name, system_key=row.role_system_key),
        management=management,
    )


class MembersRepository:
    """Reads one tenant's active members and roles."""

    def __init__(self, session: Session, tenant_id: UUID) -> None:
        self._session = session
        self._tenant_id = tenant_id

    def _active_members(self) -> Select:
        """Active memberships, by trimmed, case-folded display name, then person id."""
        return (
            select(
                Membership.person_id,
                Person.display_name,
                Role.id.label("role_id"),
                Role.name.label("role_name"),
                Role.system_key.label("role_system_key"),
            )
            .join(Person, Person.id == Membership.person_id)
            .join(Role, (Role.tenant_id == Membership.tenant_id) & (Role.id == Membership.role_id))
            .where(Membership.tenant_id == self._tenant_id, Membership.ended_at.is_(None))
            .order_by(func.lower(func.btrim(Person.display_name)), Membership.person_id)
        )

    def list_members(self) -> list[ActiveMember]:
        """Each active member's name and role, reading nothing of their identities."""
        return [
            _active_member(row, management=None)
            for row in self._session.execute(self._active_members())
        ]

    def list_members_with_management(self) -> list[ActiveMember]:
        """As `list_members`, each with their identities aggregated in the same statement.

        Emails run latest sign-in first, never-signed-in last, ties by identity id; a
        member with no identity has none and no last sign-in.
        """
        identities = (
            select(
                array_agg(
                    aggregate_order_by(
                        Identity.email, Identity.last_sign_in_at.desc().nulls_last(), Identity.id
                    )
                ).label("emails"),
                func.max(Identity.last_sign_in_at).label("last_sign_in_at"),
            )
            .where(Identity.person_id == Membership.person_id)
            .lateral("member_identities")
        )
        statement = (
            self._active_members()
            .add_columns(
                Person.disabled_at.is_not(None).label("disabled"),
                identities.c.emails,
                identities.c.last_sign_in_at,
            )
            # An aggregate always returns one row, so this join keeps a member with no identity.
            .join(identities, true())
        )
        return [
            _active_member(
                row,
                management=MemberManagement(
                    emails=tuple(row.emails or ()),
                    last_sign_in_at=row.last_sign_in_at,
                    disabled=row.disabled,
                ),
            )
            for row in self._session.execute(statement)
        ]

    def list_roles(self, shipped_keys: Sequence[str]) -> list[StoredRole]:
        """The tenant's roles: those with `shipped_keys`, in that order, then custom roles.

        Custom roles run by trimmed, case-folded name, then id.
        """
        shipped_order = {key: rank for rank, key in enumerate(shipped_keys)}
        statement = (
            select(Role)
            .where(Role.tenant_id == self._tenant_id)
            .options(joinedload(Role.permissions))
            .order_by(
                case(shipped_order, value=Role.system_key, else_=len(shipped_order)),
                func.lower(func.btrim(Role.name)),
                Role.id,
            )
        )
        return [
            StoredRole(
                summary=RoleSummary(id=role.id, name=role.name, system_key=role.system_key),
                permissions=tuple(grant.permission for grant in role.permissions),
            )
            for role in self._session.scalars(statement).unique()
        ]
