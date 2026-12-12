"""Service for `GET …/members` and `GET …/roles` (STY-176, STY-111 D5, D6, D8).

Every member reads each active member's name and role. A caller holding
`members:manage` also reads each member's emails, last sign-in and whether they are
disabled, aggregated in the same statement; any other caller's read never touches
`identities`. The roles list, for member managers only, parses every role's stored
permissions strictly, refusing the whole list on any unknown one (ADR-019 _STY-105
amendments_).
"""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends

from roadmaps_api.authz import Permission, ShippedRoleKey, TenantContext, parse_role_permissions
from roadmaps_api.repositories.members import ActiveMember, MembersRepository, RoleSummary


@dataclass(frozen=True, slots=True)
class TenantRole:
    """A role the tenant's member managers may give, with its permissions by name."""

    summary: RoleSummary
    permissions: tuple[Permission, ...]


class MembersService:
    """A tenant's active members, for its members, and its roles, for member managers."""

    def list_members(self, tenant: TenantContext) -> list[ActiveMember]:
        """Each active member, with management details only for a `members:manage` caller."""
        with tenant.open_session() as session:
            members = MembersRepository(session, tenant.tenant_id)
            if Permission.MEMBERS_MANAGE in tenant.permissions:
                return members.list_members_with_management()
            return members.list_members()

    def list_roles(self, tenant: TenantContext) -> list[TenantRole]:
        """The tenant's roles in their listed order; `403` on any unknown permission."""
        with tenant.open_session() as session:
            stored = MembersRepository(session, tenant.tenant_id).list_roles(
                shipped_keys=tuple(key.value for key in ShippedRoleKey)
            )
        return [
            TenantRole(
                summary=role.summary,
                permissions=tuple(
                    sorted(
                        parse_role_permissions(
                            role.permissions, tenant_id=tenant.tenant_id, role_id=role.summary.id
                        )
                    )
                ),
            )
            for role in stored
        ]


def get_members_service() -> MembersService:
    return MembersService()


MembersSvc = Annotated[MembersService, Depends(get_members_service)]
