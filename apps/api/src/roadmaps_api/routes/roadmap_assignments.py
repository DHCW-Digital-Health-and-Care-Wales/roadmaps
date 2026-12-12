"""A tenant's current roadmap assignments (STY-177)."""

from uuid import UUID

from fastapi import APIRouter

from roadmaps_api.authz import CurrentTenant, PolicyAPIRoute, tenant_member
from roadmaps_api.services.roadmap_assignments import RoadmapAssignmentsSvc
from roadmaps_api.wire import ApiResponseModel

router = APIRouter(route_class=PolicyAPIRoute)


class AssignableMemberResponse(ApiResponseModel):
    person_id: UUID
    display_name: str


class RoadmapAssignmentResponse(AssignableMemberResponse):
    roadmap_id: UUID


class RoadmapAssignmentsResponse(ApiResponseModel):
    """Assignments by roadmap slug, then both lists by trimmed, folded name and person id.

    `assignableMembers` includes already assigned members. It is null unless the caller
    holds `assignments:manage` or `roadmaps:edit`.
    """

    assignments: list[RoadmapAssignmentResponse]
    assignable_members: list[AssignableMemberResponse] | None


@router.get("/roadmap-assignments", dependencies=[tenant_member()])
def list_roadmap_assignments(
    tenant: CurrentTenant, service: RoadmapAssignmentsSvc
) -> RoadmapAssignmentsResponse:
    """Active assignments on current roadmaps and eligible members from the same snapshot."""
    result = service.list_assignments(tenant)
    return RoadmapAssignmentsResponse(
        assignments=[
            RoadmapAssignmentResponse(
                roadmap_id=row.roadmap_id, person_id=row.person_id, display_name=row.display_name
            )
            for row in result.assignments
        ],
        assignable_members=None
        if result.assignable_members is None
        else [
            AssignableMemberResponse(person_id=row.person_id, display_name=row.display_name)
            for row in result.assignable_members
        ],
    )
