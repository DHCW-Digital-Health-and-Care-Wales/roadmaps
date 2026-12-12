"""Service for a tenant's members and roles: reads (STY-176), role changes and removals (STY-111).

Every member reads each active member's name and role. A caller holding
`members:manage` also reads each member's emails, last sign-in and whether they are
disabled, aggregated in the same statement; any other caller's read never touches
`identities`. The roles list, for member managers only, parses every role's stored
permissions strictly, refusing the whole list on any unknown one (ADR-019 _STY-105
amendments_).

A role change or removal is one `'access'` change set, in the order STY-111 D11 sets:
the open, holding the tenant's access lock, and the caller's re-check; a replay; the
target and the last-enabled-Admin guard; the membership; the member's assignments; their
unexpired invitations; their scratches they can no longer edit, as a statement of its own
(D4); the sign-off. Every membership writer queues on that lock, so the guard's count
stays true until commit, and two Admins going at once leave one (D1, D7, D8).
"""

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import Depends
from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, ShippedRoleKey, TenantContext, parse_role_permissions
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.repositories.authorisation import TenantAuthorisationRepository
from roadmaps_api.repositories.invitations import InvitationsRepository
from roadmaps_api.repositories.members import ActiveMember, MembersRepository, RoleSummary
from roadmaps_api.repositories.roadmap_assignments import RoadmapAssignmentRepository
from roadmaps_api.repositories.roadmap_scratches import ScratchDeletionRepository
from roadmaps_api.services.access_changes import open_access_change
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.unique_violations import IDEMPOTENCY_CONFLICTS, answering_conflicts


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

    def change_role(
        self, tenant: TenantContext, *, idempotency_key: UUID, person_id: UUID, role_id: UUID
    ) -> ActiveMember:
        """Moves an active member to one of the tenant's roles; answers the member after it.

        In order, after the caller's re-check: a replay, answering the member as they are
        now; no active member, not found; a role not the tenant's; an unknown permission
        on either role, forbidden; the role held already, answered keeping nothing; the
        last enabled Admin, refused. Whenever the new role lacks `roadmaps:edit` the
        member's assignments end, and whenever it lacks `members:manage` their unexpired
        invitations are revoked (D3, D10). `management` follows the caller's permissions
        after the change, so an Admin demoting themselves off `members:manage` gets none.
        """
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_access_change(
                session,
                tenant,
                idempotency_key=idempotency_key,
                request_hash=request_hash(
                    {"op": "member.change_role", "personId": str(person_id), "roleId": str(role_id)}
                ),
            )
            members = MembersRepository(session, tenant.tenant_id)
            if opened.is_replay:
                return _member(members, person_id, seen_with=tenant.permissions)
            target = _member(members, person_id)
            if not TenantAuthorisationRepository(session, tenant.tenant_id).has_role(role_id):
                raise ApiError(ErrorCode.MEMBER_ROLE_NOT_FOUND)
            # Both roles parse strictly before anything is chosen by them (ADR-019).
            _permissions(session, tenant, target.role.id)
            granted = _permissions(session, tenant, role_id)
            if target.role.id == role_id:
                # Converged: closing the session rolls the open change set back.
                return _member(members, person_id, seen_with=tenant.permissions)
            # A tenant holds one role keyed `admin`, so any change of an Admin leaves it.
            if _is_admin(target.role):
                _refuse_unless_an_enabled_admin_stays(members, person_id)
            members.change_role(person_id, role_id)
            _end_access(
                session,
                tenant,
                person_id,
                assignments=Permission.ROADMAPS_EDIT not in granted,
                invitations=Permission.MEMBERS_MANAGE not in granted,
            )
            change_sets.sign_off(opened.change_set_id)
            # The caller's permissions after the change: the new role's, if theirs (D5).
            caller_permissions = granted if person_id == tenant.person_id else tenant.permissions
            member = _member(members, person_id, seen_with=caller_permissions)
            session.commit()
            return member

    def remove(self, tenant: TenantContext, *, idempotency_key: UUID, person_id: UUID) -> None:
        """Ends an active membership, with the member's assignments and invitations.

        In order, after the caller's re-check: a replay, answered as it is whatever has
        happened since; no active member, not found; the last enabled Admin, refused. The
        person's sessions stay, as they serve every tenant of theirs (D7).
        """
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            change_sets, opened = open_access_change(
                session,
                tenant,
                idempotency_key=idempotency_key,
                request_hash=request_hash({"op": "member.remove", "personId": str(person_id)}),
            )
            if opened.is_replay:
                return
            members = MembersRepository(session, tenant.tenant_id)
            if _is_admin(_member(members, person_id).role):
                _refuse_unless_an_enabled_admin_stays(members, person_id)
            members.end(person_id)
            _end_access(session, tenant, person_id, assignments=True, invitations=True)
            change_sets.sign_off(opened.change_set_id)
            session.commit()


def _is_admin(role: RoleSummary) -> bool:
    return role.system_key == ShippedRoleKey.ADMIN.value


def _member(
    members: MembersRepository, person_id: UUID, *, seen_with: frozenset[Permission] = frozenset()
) -> ActiveMember:
    """The person's active membership, as a caller holding `seen_with` sees it.

    Not found for anyone else, of this tenant or not.
    """
    member = members.member(person_id, with_management=Permission.MEMBERS_MANAGE in seen_with)
    if member is None:
        raise ApiError(ErrorCode.NOT_FOUND)
    return member


def _permissions(session: Session, tenant: TenantContext, role_id: UUID) -> frozenset[Permission]:
    """The role's stored permissions, parsed strictly: forbidden on any unknown one."""
    stored = TenantAuthorisationRepository(session, tenant.tenant_id)
    return parse_role_permissions(
        stored.list_role_permissions(role_id=role_id), tenant_id=tenant.tenant_id, role_id=role_id
    )


def _refuse_unless_an_enabled_admin_stays(members: MembersRepository, person_id: UUID) -> None:
    """Refuses removing or demoting an Admin when no other enabled Admin would stay (D8)."""
    if members.count_enabled_admins(ShippedRoleKey.ADMIN.value, other_than=person_id) == 0:
        raise ApiError(ErrorCode.MEMBER_LAST_ADMIN)


def _end_access(
    session: Session,
    tenant: TenantContext,
    person_id: UUID,
    *,
    assignments: bool,
    invitations: bool,
) -> None:
    """After the membership's update: what it no longer grants, in D4's order.

    The assignments, then the invitations the person issued, then, as a statement of its
    own, the scratches they can no longer edit, which deletes none they still can.
    """
    if assignments:
        RoadmapAssignmentRepository(session, tenant.tenant_id).end_all(person_id=person_id)
    if invitations:
        InvitationsRepository(
            session, tenant.tenant_id, manages_members=Permission.MEMBERS_MANAGE
        ).revoke_issued_by(person_id, by=tenant.person_id)
    ScratchDeletionRepository(session).delete_uneditable(person_id)


def get_members_service() -> MembersService:
    return MembersService()


MembersSvc = Annotated[MembersService, Depends(get_members_service)]
