"""Tenant assignment reads (STY-177) and single-assignment access changes (STY-167)."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Depends
from sqlalchemy.orm import Session

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.repositories.authorisation import TenantAuthorisationRepository
from roadmaps_api.repositories.change_set import AccessChangeSetRepository, ChangeSetOpenResult
from roadmaps_api.repositories.roadmap_assignments import (
    AssignableMember,
    ReadAssignment,
    RoadmapAssignmentRepository,
)
from roadmaps_api.repositories.roadmap_scratches import ScratchDeletionRepository
from roadmaps_api.repositories.roadmaps import RoadmapsRepository
from roadmaps_api.services.access_changes import open_access_change
from roadmaps_api.services.idempotency import request_hash
from roadmaps_api.services.unique_violations import IDEMPOTENCY_CONFLICTS, answering_conflicts


@dataclass(frozen=True, slots=True)
class RoadmapAssignments:
    assignments: list[ReadAssignment]
    assignable_members: list[AssignableMember] | None


class RoadmapAssignmentsService:
    def list_assignments(self, tenant: TenantContext) -> RoadmapAssignments:
        """Read both lists from one snapshot, even if a membership changes between reads."""
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            repository = RoadmapAssignmentRepository(session, tenant.tenant_id)
            edit_permission = Permission.ROADMAPS_EDIT.value
            assignments = repository.list_assignments(edit_permission=edit_permission)
            candidates = None
            if (
                Permission.ASSIGNMENTS_MANAGE in tenant.permissions
                or Permission.ROADMAPS_EDIT in tenant.permissions
            ):
                candidates = repository.assignable_members(edit_permission=edit_permission)
            return RoadmapAssignments(assignments=assignments, assignable_members=candidates)

    def assign(
        self, tenant: TenantContext, *, roadmap_id: UUID, person_id: UUID, idempotency_key: UUID
    ) -> None:
        """Assigns an eligible member, advancing only the tenant's access revision.

        A member already assigned is a convergent no-op: no change set, no key kept (D10).
        """
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            assignments = RoadmapAssignmentRepository(session, tenant.tenant_id)
            change_sets, opened = _open_assignment_change(
                session,
                tenant,
                "assign",
                roadmap_id=roadmap_id,
                person_id=person_id,
                idempotency_key=idempotency_key,
                refuse_unless_authorised=lambda: _refuse_unless_may_assign(
                    tenant, assignments, roadmap_id
                ),
            )
            if opened.is_replay:
                return
            _refuse_unless_eligible(session, tenant, assignments, person_id)
            if assignments.is_assigned(roadmap_id=roadmap_id, person_id=person_id):
                return
            assignments.assign(roadmap_id=roadmap_id, person_id=person_id)
            change_sets.sign_off(opened.change_set_id)
            session.commit()

    def unassign(
        self, tenant: TenantContext, *, roadmap_id: UUID, person_id: UUID, idempotency_key: UUID
    ) -> None:
        """Ends a member's assignment and the scratch it let them keep on that roadmap.

        No active assignment to end is a convergent no-op, so a retried self-removal whose
        response was lost answers as the first did (D9).
        """
        with answering_conflicts(IDEMPOTENCY_CONFLICTS), tenant.open_session() as session:
            assignments = RoadmapAssignmentRepository(session, tenant.tenant_id)
            change_sets, opened = _open_assignment_change(
                session,
                tenant,
                "unassign",
                roadmap_id=roadmap_id,
                person_id=person_id,
                idempotency_key=idempotency_key,
                refuse_unless_authorised=lambda: _refuse_unless_may_unassign(tenant, person_id),
            )
            if opened.is_replay:
                return
            if not assignments.end(roadmap_id=roadmap_id, person_id=person_id):
                return
            # A fresh statement after the UPDATE sees any scratch committed by a
            # writer we waited for on the assignment (READ COMMITTED, D3).
            if not assignments.has_permission(
                person_id=person_id, permission=Permission.ROADMAPS_EDIT_ANY.value
            ):
                ScratchDeletionRepository(session).delete_person_roadmap_scratch(
                    roadmap_id=roadmap_id, person_id=person_id
                )
            change_sets.sign_off(opened.change_set_id)
            session.commit()


def _open_assignment_change(  # noqa: PLR0913 - the write's identity and its authority check
    session: Session,
    tenant: TenantContext,
    operation: Literal["assign", "unassign"],
    *,
    roadmap_id: UUID,
    person_id: UUID,
    idempotency_key: UUID,
    refuse_unless_authorised: Callable[[], None],
) -> tuple[AccessChangeSetRepository, ChangeSetOpenResult]:
    """Opens the access change once the roadmap and the caller qualify (STY-167 D4, D10).

    Refuses before probing the key, then checks both again under the access lock and the
    roadmap's FOR SHARE before answering even a replay. Assign's authority reads the
    caller's assignment afresh; unassign's reads only the resolved request. Closing
    without a commit rolls back a convergent change, leaving its key free.
    """
    roadmaps = RoadmapsRepository(session, tenant.tenant_id)
    if not roadmaps.is_active(roadmap_id):
        raise ApiError(ErrorCode.NOT_FOUND)
    refuse_unless_authorised()
    access_change = open_access_change(
        session,
        tenant,
        idempotency_key=idempotency_key,
        request_hash=request_hash(
            {
                "op": f"roadmap_assignment.{operation}",
                "roadmapId": str(roadmap_id),
                "personId": str(person_id),
            }
        ),
    )
    if not roadmaps.lock_active(roadmap_id):
        raise ApiError(ErrorCode.NOT_FOUND)
    refuse_unless_authorised()
    return access_change


def _refuse_unless_may_assign(
    tenant: TenantContext, assignments: RoadmapAssignmentRepository, roadmap_id: UUID
) -> None:
    """An assignment manager may assign anyone; a Product Lead only where assigned."""
    if Permission.ASSIGNMENTS_MANAGE in tenant.permissions:
        return
    if Permission.ROADMAPS_EDIT not in tenant.permissions or not assignments.is_assigned(
        roadmap_id=roadmap_id, person_id=tenant.person_id
    ):
        raise ApiError(ErrorCode.FORBIDDEN)


def _refuse_unless_may_unassign(tenant: TenantContext, person_id: UUID) -> None:
    """An assignment manager may unassign anyone; a Product Lead only themselves (D9)."""
    if Permission.ASSIGNMENTS_MANAGE in tenant.permissions:
        return
    if Permission.ROADMAPS_EDIT not in tenant.permissions or person_id != tenant.person_id:
        raise ApiError(ErrorCode.FORBIDDEN)


def _refuse_unless_eligible(
    session: Session,
    tenant: TenantContext,
    assignments: RoadmapAssignmentRepository,
    person_id: UUID,
) -> None:
    """Only an active member can be refused as ineligible. Other ids are indistinguishable."""
    if assignments.has_permission(person_id=person_id, permission=Permission.ROADMAPS_EDIT.value):
        return
    members = TenantAuthorisationRepository(session, tenant.tenant_id)
    if members.active_role_id(person_id=person_id) is None:
        raise ApiError(ErrorCode.NOT_FOUND)
    raise ApiError(ErrorCode.ASSIGNMENT_NOT_ELIGIBLE)


def get_roadmap_assignments_service() -> RoadmapAssignmentsService:
    return RoadmapAssignmentsService()


RoadmapAssignmentsSvc = Annotated[
    RoadmapAssignmentsService, Depends(get_roadmap_assignments_service)
]
