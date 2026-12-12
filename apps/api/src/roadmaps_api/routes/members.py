"""A tenant's members, for every member, and its roles, for member managers (STY-176).

Member managers change a member's role and end a membership (STY-111), each write under
an `Idempotency-Key`. `RoleSummaryResponse` is the one way the contract names a role,
shared with `/me`.
"""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Header, Path

from roadmaps_api.authz import (
    CurrentTenant,
    Permission,
    PolicyAPIRoute,
    tenant_member,
    tenant_permission,
)
from roadmaps_api.repositories.members import ActiveMember, RoleSummary
from roadmaps_api.services.members import MembersSvc, TenantRole
from roadmaps_api.wire import ApiRequestModel, ApiResponseModel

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


class ChangeRoleRequest(ApiRequestModel):
    """The tenant's role to move the member to."""

    role_id: UUID


class MemberRemovedResponse(ApiResponseModel):
    """A membership ended, or one an exact retry ended already."""

    status: Literal["ok"]


IdempotencyKey = Annotated[UUID, Header(alias="Idempotency-Key")]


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


@router.patch("/members/{personId}", dependencies=[tenant_permission(Permission.MEMBERS_MANAGE)])
def change_member_role(
    tenant: CurrentTenant,
    members: MembersSvc,
    person_id: Annotated[UUID, Path(alias="personId")],
    body: ChangeRoleRequest,
    idempotency_key: IdempotencyKey,
) -> MemberResponse:
    """Moves an active member to another of the tenant's roles (STY-111 S2, D6).

    Answers the member after the change; a change to the role held already, or a replay,
    answers the member as they are. `management` follows the caller's permissions after
    the change. `member.last_admin` refuses demoting the last enabled Admin.
    """
    member = members.change_role(
        tenant, idempotency_key=idempotency_key, person_id=person_id, role_id=body.role_id
    )
    return _member(member)


@router.delete("/members/{personId}", dependencies=[tenant_permission(Permission.MEMBERS_MANAGE)])
def remove_member(
    tenant: CurrentTenant,
    members: MembersSvc,
    person_id: Annotated[UUID, Path(alias="personId")],
    idempotency_key: IdempotencyKey,
) -> MemberRemovedResponse:
    """Ends an active membership, never the last enabled Admin's (STY-111 S3, D6, D7).

    The person's next request to the tenant answers not found; their sessions stay.
    """
    members.remove(tenant, idempotency_key=idempotency_key, person_id=person_id)
    return MemberRemovedResponse(status="ok")
