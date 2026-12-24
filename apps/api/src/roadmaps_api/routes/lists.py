"""The tenant's families, categories, organisations and tags: the choices any member reads.

Families and categories are STY-128 S1's; organisations STY-131 S1's; tags STY-252 S1's. The
categories and organisations can be read with the retired ones, which carry a `retiredAt`
(STY-244 S3). A tag's answer is shared by an item's tags (STY-137) and `POST …/tags`
(STY-144).
"""

from datetime import datetime
from typing import Annotated, Self
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import model_validator
from pydantic_core import PydanticCustomError

from roadmaps_api.authz import CurrentTenant, PolicyAPIRoute, tenant_member
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.repositories.list_usage import ListEntryUsage
from roadmaps_api.services.list_changes import ListFieldChange
from roadmaps_api.services.lists import (
    ListsSvc,
    RoadmapCategory,
    RoadmapFamily,
    RoadmapOrganisation,
    RoadmapTag,
)
from roadmaps_api.wire import (
    ApiRequestModel,
    ApiResponseModel,
    ListNameChange,
    LocalisedTextResponse,
    localised,
    localised_text,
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
    retired_at: datetime | None


class RoadmapTagResponse(ApiResponseModel):
    id: UUID
    name: LocalisedTextResponse


class RoadmapOrganisationResponse(ApiResponseModel):
    id: UUID
    abbreviation: LocalisedTextResponse | None
    short_name: LocalisedTextResponse
    name: LocalisedTextResponse
    national: bool
    retired_at: datetime | None


class ListEntryUsageResponse(ApiResponseModel):
    """The roadmaps not retired that use a list entry, by id; one may be in both.

    `draftRoadmapIds` name it in their shared draft, `publishedRoadmapIds` in the snapshot
    their active publication pins.
    """

    draft_roadmap_ids: list[UUID]
    published_roadmap_ids: list[UUID]


class FamiliesResponse(ApiResponseModel):
    families: list[RoadmapFamilyResponse]


class CategoriesResponse(ApiResponseModel):
    categories: list[RoadmapCategoryResponse]


class OrganisationsResponse(ApiResponseModel):
    organisations: list[RoadmapOrganisationResponse]


class TagsResponse(ApiResponseModel):
    tags: list[RoadmapTagResponse]


class ListEntriesQuery(ApiRequestModel):
    """Which entries to list: the active ones, unless the retired are asked for too."""

    include_retired: bool = False


class ListEntryChangeRequest(ApiRequestModel):
    """A change to a list entry's optional fields, at least one given and not `null`."""

    @model_validator(mode="after")
    def _changes_a_field(self) -> Self:
        if all(getattr(self, name) is None for name in type(self).model_fields):
            error_type = "change_empty"
            raise PydanticCustomError(error_type, "The change names no field.")
        return self


def family_response(family: RoadmapFamily) -> RoadmapFamilyResponse:
    return RoadmapFamilyResponse(id=family.id, name=localised(family.name), colour=family.colour)


def usage_response(usage: ListEntryUsage) -> ListEntryUsageResponse:
    return ListEntryUsageResponse(
        draft_roadmap_ids=list(usage.draft_roadmap_ids),
        published_roadmap_ids=list(usage.published_roadmap_ids),
    )


def name_change(change: ListNameChange) -> ListFieldChange[LocalisedText]:
    """Maps a request's change of a list entry's name to the one its service takes."""
    return ListFieldChange(base=localised_text(change.base), value=localised_text(change.value))


def category_response(category: RoadmapCategory) -> RoadmapCategoryResponse:
    return RoadmapCategoryResponse(
        id=category.id, name=localised(category.name), retired_at=category.retired_at
    )


def tag_response(tag: RoadmapTag) -> RoadmapTagResponse:
    return RoadmapTagResponse(id=tag.id, name=localised(tag.name))


def organisation_response(organisation: RoadmapOrganisation) -> RoadmapOrganisationResponse:
    return RoadmapOrganisationResponse(
        id=organisation.id,
        abbreviation=optional_localised(organisation.abbreviation),
        short_name=localised(organisation.short_name),
        name=localised(organisation.name),
        national=organisation.national,
        retired_at=organisation.retired_at,
    )


@router.get("/families", dependencies=[tenant_member()])
def list_families(tenant: CurrentTenant, lists: ListsSvc) -> FamiliesResponse:
    """Returns the tenant's active families, by English name."""
    return FamiliesResponse(
        families=[family_response(family) for family in lists.list_families(tenant)]
    )


@router.get("/categories", dependencies=[tenant_member()])
def list_categories(
    tenant: CurrentTenant, lists: ListsSvc, query: Annotated[ListEntriesQuery, Query()]
) -> CategoriesResponse:
    """Returns the tenant's active categories, or its retired ones too, by English name."""
    categories = lists.list_categories(tenant, include_retired=query.include_retired)
    return CategoriesResponse(categories=[category_response(category) for category in categories])


@router.get("/organisations", dependencies=[tenant_member()])
def list_organisations(
    tenant: CurrentTenant, lists: ListsSvc, query: Annotated[ListEntriesQuery, Query()]
) -> OrganisationsResponse:
    """Returns the tenant's active organisations, or its retired ones too.

    National first, then by English name.
    """
    organisations = lists.list_organisations(tenant, include_retired=query.include_retired)
    return OrganisationsResponse(
        organisations=[organisation_response(organisation) for organisation in organisations]
    )


@router.get("/tags", dependencies=[tenant_member()])
def list_tags(tenant: CurrentTenant, lists: ListsSvc) -> TagsResponse:
    """Returns the active tags on the shared drafts of the tenant's roadmaps not retired.

    Those on the most roadmaps first, then by English name.
    """
    return TagsResponse(tags=[tag_response(tag) for tag in lists.list_tags(tenant)])
