"""The tenant's roadmaps (STY-116 S4): the list any member reads."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter

from roadmaps_api.authz import CurrentTenant, PolicyAPIRoute, tenant_member
from roadmaps_api.services.roadmaps import RoadmapsSvc
from roadmaps_api.wire import ApiResponseModel, LocalisedTextResponse

router = APIRouter(route_class=PolicyAPIRoute)


class RoadmapFamilyResponse(ApiResponseModel):
    id: UUID
    name: LocalisedTextResponse
    colour: str


class RoadmapCategoryResponse(ApiResponseModel):
    id: UUID
    name: LocalisedTextResponse


class RoadmapResponse(ApiResponseModel):
    """A roadmap in a list; it has no colour of its own, its family's is used (D3)."""

    id: UUID
    slug: str
    short_name: str
    title: LocalisedTextResponse
    published: bool
    family: RoadmapFamilyResponse | None
    category: RoadmapCategoryResponse | None
    status_label: LocalisedTextResponse | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedTextResponse | None
    service_description: LocalisedTextResponse | None
    revision: int


class RoadmapsResponse(ApiResponseModel):
    roadmaps: list[RoadmapResponse]


@router.get("/roadmaps", dependencies=[tenant_member()])
def list_roadmaps(tenant: CurrentTenant, roadmaps: RoadmapsSvc) -> RoadmapsResponse:
    """Returns the tenant's active roadmaps, ordered by slug."""
    return RoadmapsResponse.model_validate(
        {"roadmaps": roadmaps.list_roadmaps(tenant)}, from_attributes=True
    )
