"""A tenant's active members and its roles, read under tenant-scoped RLS (STY-176).

Each read is one statement. `list_members` never reads `identities`; only
`list_members_with_management`, for a caller holding `members:manage`, aggregates each
member's identities beside them (STY-111 D5). The repository ends no transaction.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Final
from uuid import UUID

from sqlalchemy import Select, case, func, select, true
from sqlalchemy.dialects.postgresql import aggregate_order_by, array_agg
from sqlalchemy.orm import Session, joinedload

from roadmaps_api.models import Identity, Membership, Person, Role

# The shipped roles' system keys (`ck_roles_system_key`), listed first in this order, before
# every custom role (STY-111 D6).
_SHIPPED_ORDER: Final = {"admin": 0, "product_lead": 1, "viewer": 2}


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
                Role.id,
                Role.name,
                Role.system_key,
            )
            .join(Person, Person.id == Membership.person_id)
            .join(Role, (Role.tenant_id == Membership.tenant_id) & (Role.id == Membership.role_id))
            .where(Membership.tenant_id == self._tenant_id, Membership.ended_at.is_(None))
            .order_by(func.lower(func.btrim(Person.display_name)), Membership.person_id)
        )

    def list_members(self) -> list[ActiveMember]:
        """Each active member's name and role, reading nothing of their identities."""
        return [
            ActiveMember(
                person_id=person_id,
                display_name=display_name,
                role=RoleSummary(id=role_id, name=role_name, system_key=system_key),
                management=None,
            )
            for person_id, display_name, role_id, role_name, system_key in self._session.execute(
                self._active_members()
            )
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
                Person.disabled_at.is_not(None),
                identities.c.emails,
                identities.c.last_sign_in_at,
            )
            # The aggregate answers one row for every member, none of identities included.
            .join(identities, true())
        )
        return [
            ActiveMember(
                person_id=person_id,
                display_name=display_name,
                role=RoleSummary(id=role_id, name=role_name, system_key=system_key),
                management=MemberManagement(
                    emails=tuple(emails or ()),
                    last_sign_in_at=last_sign_in_at,
                    disabled=disabled,
                ),
            )
            for (
                person_id,
                display_name,
                role_id,
                role_name,
                system_key,
                disabled,
                emails,
                last_sign_in_at,
            ) in self._session.execute(statement)
        ]

    def list_roles(self) -> list[StoredRole]:
        """The tenant's roles: shipped first, then custom by trimmed, case-folded name, then id."""
        statement = (
            select(Role)
            .where(Role.tenant_id == self._tenant_id)
            .options(joinedload(Role.permissions))
            .order_by(
                case(_SHIPPED_ORDER, value=Role.system_key, else_=len(_SHIPPED_ORDER)),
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
