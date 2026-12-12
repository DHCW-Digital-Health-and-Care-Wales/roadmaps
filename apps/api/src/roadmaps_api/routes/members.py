"""A tenant's members, for every member, and its roles, for member managers (STY-176).

`RoleSummaryResponse` is the one way the contract names a role, shared with `/me`.
"""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter

from roadmaps_api.authz import (
    CurrentTenant,
    Permission,
    PolicyAPIRoute,
    tenant_member,
    tenant_permission,
)
from roadmaps_api.repositories.members import ActiveMember, RoleSummary
from roadmaps_api.services.members import MembersSvc, TenantRole
from roadmaps_api.wire import ApiResponseModel

router = APIRouter(route_class=PolicyAPIRoute)


class RoleSummaryResponse(ApiResponseModel):
    """A role: `systemKey` names a shipped one, and is `null` for a custom role."""

    id: UUID
    name: str
    system_key: str | None


class MemberManagementResponse(ApiResponseModel):
    """What only a holder of `members:manage` sees of a member (STY-111 D5, D8).

    `emails` as each identity stores it, the most recently signed-in first;
    `lastSignInAt` the latest sign-in of any; `disabled` whether the person is disabled.
    """

    emails: list[str]
    last_sign_in_at: datetime | None
    disabled: bool


class MemberResponse(ApiResponseModel):
    """An active member: `management` is `null` unless the caller holds `members:manage`."""

    person_id: UUID
    display_name: str
    role: RoleSummaryResponse
    management: MemberManagementResponse | None


class MembersResponse(ApiResponseModel):
    """Active members by display name, trimmed and case-folded, then person id."""

    members: list[MemberResponse]


class RoleResponse(RoleSummaryResponse):
    """A role and its permissions, so the editor reads what it grants, never its name."""

    permissions: list[Permission]


class RolesResponse(ApiResponseModel):
    """Admin, Product Lead and Viewer, then custom roles by trimmed, case-folded name."""

    roles: list[RoleResponse]


def role_summary(role: RoleSummary) -> RoleSummaryResponse:
    return RoleSummaryResponse(id=role.id, name=role.name, system_key=role.system_key)


def _member(member: ActiveMember) -> MemberResponse:
    management = member.management
    return MemberResponse(
        person_id=member.person_id,
        display_name=member.display_name,
        role=role_summary(member.role),
        management=None
        if management is None
        else MemberManagementResponse(
            emails=list(management.emails),
            last_sign_in_at=management.last_sign_in_at,
            disabled=management.disabled,
        ),
    )


def _role(role: TenantRole) -> RoleResponse:
    summary = role.summary
    return RoleResponse(
        id=summary.id,
        name=summary.name,
        system_key=summary.system_key,
        permissions=list(role.permissions),
    )


@router.get("/members", dependencies=[tenant_member()])
def list_members(tenant: CurrentTenant, members: MembersSvc) -> MembersResponse:
    """The tenant's active members, disabled ones included (STY-111 D5, D8)."""
    return MembersResponse(members=[_member(member) for member in members.list_members(tenant)])


@router.get("/roles", dependencies=[tenant_permission(Permission.MEMBERS_MANAGE)])
def list_roles(tenant: CurrentTenant, members: MembersSvc) -> RolesResponse:
    """The roles a member manager may give, each with its permissions (STY-111 D6)."""
    return RolesResponse(roles=[_role(role) for role in members.list_roles(tenant)])
