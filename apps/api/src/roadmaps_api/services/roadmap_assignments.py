"""The tenant's assignments and, for callers who can assign, eligible members (STY-177)."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends

from roadmaps_api.authz import Permission, TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.repositories.roadmap_assignments import (
    AssignableMember,
    ReadAssignment,
    RoadmapAssignmentRepository,
)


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


def get_roadmap_assignments_service() -> RoadmapAssignmentsService:
    return RoadmapAssignmentsService()


RoadmapAssignmentsSvc = Annotated[
    RoadmapAssignmentsService, Depends(get_roadmap_assignments_service)
]
