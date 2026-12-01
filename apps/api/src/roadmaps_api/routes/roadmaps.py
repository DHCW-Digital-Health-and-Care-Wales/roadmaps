"""The tenant's roadmaps (STY-116 S4): the list any member reads."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter

from roadmaps_api.authz import CurrentTenant, PolicyAPIRoute, tenant_member
from roadmaps_api.services.roadmaps import (
    RoadmapCategory,
    RoadmapFamily,
    RoadmapsSvc,
    RoadmapSummary,
)
from roadmaps_api.wire import (
    ApiResponseModel,
    LocalisedTextResponse,
    localised,
    optional_localised,
)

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


def _family(family: RoadmapFamily | None) -> RoadmapFamilyResponse | None:
    if family is None:
        return None
    return RoadmapFamilyResponse(id=family.id, name=localised(family.name), colour=family.colour)


def _category(category: RoadmapCategory | None) -> RoadmapCategoryResponse | None:
    if category is None:
        return None
    return RoadmapCategoryResponse(id=category.id, name=localised(category.name))


def _roadmap(roadmap: RoadmapSummary) -> RoadmapResponse:
    return RoadmapResponse(
        id=roadmap.id,
        slug=roadmap.slug,
        short_name=roadmap.short_name,
        title=localised(roadmap.title),
        published=roadmap.published,
        family=_family(roadmap.family),
        category=_category(roadmap.category),
        status_label=optional_localised(roadmap.status_label),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision=optional_localised(roadmap.vision),
        service_description=optional_localised(roadmap.service_description),
        revision=roadmap.revision,
    )


@router.get("/roadmaps", dependencies=[tenant_member()])
def list_roadmaps(tenant: CurrentTenant, roadmaps: RoadmapsSvc) -> RoadmapsResponse:
    """Returns the tenant's active roadmaps, ordered by slug."""
    return RoadmapsResponse(
        roadmaps=[_roadmap(roadmap) for roadmap in roadmaps.list_roadmaps(tenant)]
    )
