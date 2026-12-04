"""The tenant's families and categories (STY-128 S1): the choices any member reads."""

from uuid import UUID

from fastapi import APIRouter

from roadmaps_api.authz import CurrentTenant, PolicyAPIRoute, tenant_member
from roadmaps_api.services.lists import ListsSvc, RoadmapCategory, RoadmapFamily
from roadmaps_api.wire import ApiResponseModel, LocalisedTextResponse, localised

router = APIRouter(route_class=PolicyAPIRoute)


class RoadmapFamilyResponse(ApiResponseModel):
    id: UUID
    name: LocalisedTextResponse
    colour: str


class RoadmapCategoryResponse(ApiResponseModel):
    id: UUID
    name: LocalisedTextResponse


class FamiliesResponse(ApiResponseModel):
    families: list[RoadmapFamilyResponse]


class CategoriesResponse(ApiResponseModel):
    categories: list[RoadmapCategoryResponse]


def family_response(family: RoadmapFamily) -> RoadmapFamilyResponse:
    return RoadmapFamilyResponse(id=family.id, name=localised(family.name), colour=family.colour)


def category_response(category: RoadmapCategory) -> RoadmapCategoryResponse:
    return RoadmapCategoryResponse(id=category.id, name=localised(category.name))


@router.get("/families", dependencies=[tenant_member()])
def list_families(tenant: CurrentTenant, lists: ListsSvc) -> FamiliesResponse:
    """Returns the tenant's active families, by English name."""
    return FamiliesResponse(
        families=[family_response(family) for family in lists.list_families(tenant)]
    )


@router.get("/categories", dependencies=[tenant_member()])
def list_categories(tenant: CurrentTenant, lists: ListsSvc) -> CategoriesResponse:
    """Returns the tenant's active categories, by English name."""
    return CategoriesResponse(
        categories=[category_response(category) for category in lists.list_categories(tenant)]
    )
