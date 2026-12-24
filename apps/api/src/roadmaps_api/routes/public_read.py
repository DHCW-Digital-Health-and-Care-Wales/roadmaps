"""The unauthenticated public read, served in public mode alone (STY-161, ADR-017).

`GET /api/v1/public/{tenantSlug}/roadmaps` answers a tenant's published roadmaps, their
items and the live names of the lists they name, by natural keys alone, under the Open
Government Licence v3.0. `PUBLIC_READ_ROUTES` admits it only in public mode (ADR-019
_STY-157 amendments_), and `RequestContext` sends its public headers by this endpoint's
identity (ADR-020 _STY-157 amendments_). Its models are `Public…`, so the public
contract's names never meet the editor's.
"""

from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Path

from roadmaps_api.authz import PolicyAPIRoute, public
from roadmaps_api.item_placements import RoadmapItemPlacement
from roadmaps_api.licence import LICENCE_NAME, LICENCE_URL
from roadmaps_api.services.public_read import (
    PublicCategory,
    PublicFamily,
    PublicOrganisation,
    PublicReadSvc,
    PublishedItem,
    PublishedRoadmap,
)
from roadmaps_api.wire import (
    ApiResponseModel,
    LocalisedTextResponse,
    localised,
    optional_localised,
)

router = APIRouter(prefix="/api/v1/public", route_class=PolicyAPIRoute)


class PublicTenantResponse(ApiResponseModel):
    slug: str
    name: LocalisedTextResponse


class PublicLicenceResponse(ApiResponseModel):
    name: LocalisedTextResponse
    url: LocalisedTextResponse


class PublicFamilyResponse(ApiResponseModel):
    name: LocalisedTextResponse
    colour: str


class PublicCategoryResponse(ApiResponseModel):
    key: str
    name: LocalisedTextResponse
    position: int


class PublicTagResponse(ApiResponseModel):
    name: LocalisedTextResponse


class PublicOrganisationResponse(ApiResponseModel):
    key: str
    abbreviation: LocalisedTextResponse | None
    short_name: LocalisedTextResponse
    name: LocalisedTextResponse
    national: bool


class PublicRoadmapItemResponse(ApiResponseModel):
    placement: RoadmapItemPlacement
    title: LocalisedTextResponse
    description: LocalisedTextResponse | None
    expected_outcome: LocalisedTextResponse | None
    phase: LocalisedTextResponse | None
    details: LocalisedTextResponse | None
    tags: list[PublicTagResponse]
    organisations: list[PublicOrganisationResponse]


class PublicRoadmapResponse(ApiResponseModel):
    slug: str
    title: LocalisedTextResponse
    family: PublicFamilyResponse | None
    category: PublicCategoryResponse | None
    status_label: LocalisedTextResponse | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedTextResponse | None
    service_description: LocalisedTextResponse | None
    published_at: datetime
    items: list[PublicRoadmapItemResponse]


class PublicRoadmapsResponse(ApiResponseModel):
    tenant: PublicTenantResponse
    licence: PublicLicenceResponse
    roadmaps: list[PublicRoadmapResponse]


def _family(family: PublicFamily | None) -> PublicFamilyResponse | None:
    if family is None:
        return None
    return PublicFamilyResponse(name=localised(family.name), colour=family.colour)


def _category(category: PublicCategory | None) -> PublicCategoryResponse | None:
    if category is None:
        return None
    return PublicCategoryResponse(
        key=category.key, name=localised(category.name), position=category.position
    )


def _organisation(organisation: PublicOrganisation) -> PublicOrganisationResponse:
    return PublicOrganisationResponse(
        key=organisation.key,
        abbreviation=optional_localised(organisation.abbreviation),
        short_name=localised(organisation.short_name),
        name=localised(organisation.name),
        national=organisation.national,
    )


def _item(item: PublishedItem) -> PublicRoadmapItemResponse:
    return PublicRoadmapItemResponse(
        placement=item.placement,
        title=localised(item.title),
        description=optional_localised(item.description),
        expected_outcome=optional_localised(item.expected_outcome),
        phase=optional_localised(item.phase),
        details=optional_localised(item.details),
        tags=[PublicTagResponse(name=localised(tag.name)) for tag in item.tags],
        organisations=[_organisation(organisation) for organisation in item.organisations],
    )


def _roadmap(roadmap: PublishedRoadmap) -> PublicRoadmapResponse:
    return PublicRoadmapResponse(
        slug=roadmap.slug,
        title=localised(roadmap.title),
        family=_family(roadmap.family),
        category=_category(roadmap.category),
        status_label=optional_localised(roadmap.status_label),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision=optional_localised(roadmap.vision),
        service_description=optional_localised(roadmap.service_description),
        published_at=roadmap.published_at,
        items=[_item(item) for item in roadmap.items],
    )


@router.get("/{tenantSlug}/roadmaps", dependencies=[public()])
def read_published_roadmaps(
    tenant_slug: Annotated[str, Path(alias="tenantSlug")], public_read: PublicReadSvc
) -> PublicRoadmapsResponse:
    """Returns the tenant's current publications, by slug, under the licence (STY-161).

    Answers `404` for a slug no tenant holds, and `200` with no roadmap for a tenant that
    has published none.
    """
    published = public_read.read(tenant_slug)
    return PublicRoadmapsResponse(
        tenant=PublicTenantResponse(
            slug=published.tenant.slug, name=localised(published.tenant.name)
        ),
        licence=PublicLicenceResponse(name=localised(LICENCE_NAME), url=localised(LICENCE_URL)),
        roadmaps=[_roadmap(roadmap) for roadmap in published.roadmaps],
    )
