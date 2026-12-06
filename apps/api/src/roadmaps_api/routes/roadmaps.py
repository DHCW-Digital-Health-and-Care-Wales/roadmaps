"""The tenant's roadmaps: listing, adding, reading items of, publishing and editing one.

The list (STY-116 S4), adding one (STY-128), their items (STY-137), publishing or
unpublishing one (STY-141), and keeping the caller's scratch of one (STY-153).
"""

from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Header, Path
from pydantic import UUID7, AfterValidator, Field
from pydantic_core import PydanticCustomError

from roadmaps_api.authz import (
    CurrentTenant,
    Permission,
    PolicyAPIRoute,
    tenant_member,
    tenant_permission,
)
from roadmaps_api.models import ROADMAP_PRODUCT_LEAD_MAX_LENGTH, ROADMAP_SHORT_NAME_MAX_LENGTH
from roadmaps_api.routes.lists import (
    RoadmapCategoryResponse,
    RoadmapFamilyResponse,
    category_response,
    family_response,
)
from roadmaps_api.scratch_payload import PutRoadmapScratchRequest
from roadmaps_api.services.roadmap_scratches import RoadmapScratchesSvc
from roadmaps_api.services.roadmaps import (
    NewRoadmap,
    RoadmapItemEntry,
    RoadmapsSvc,
    RoadmapSummary,
    RoadmapTag,
)
from roadmaps_api.short_name import check_short_name
from roadmaps_api.wire import (
    REQUEST_TEXT,
    ApiRequestModel,
    ApiResponseModel,
    LocalisedTextRequest,
    LocalisedTextResponse,
    localised,
    localised_text,
    optional_localised,
)

router = APIRouter(route_class=PolicyAPIRoute)


class RoadmapResponse(ApiResponseModel):
    """A roadmap in a list; it has no colour of its own, its family's is used (D3).

    `canEdit` and `canPublish` say what the caller may do to it, for the editor's
    controls; every write route checks for itself (ADR-019, STY-137 S1).
    """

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
    can_edit: bool
    can_publish: bool


class RoadmapsResponse(ApiResponseModel):
    roadmaps: list[RoadmapResponse]


class RoadmapItemTagResponse(ApiResponseModel):
    id: UUID
    name: LocalisedTextResponse


class RoadmapItemResponse(ApiResponseModel):
    """An item on a roadmap, with every tag and organisation linked to it, retired or not.

    Its details are canonical hyphen-per-level text, an outline per language (ADR-015
    _STY-135 to STY-138 amendments_); its tags are by English name, its organisations by id.
    """

    id: UUID
    placement: str
    position: int
    title: LocalisedTextResponse
    description: LocalisedTextResponse | None
    expected_outcome: LocalisedTextResponse | None
    phase: LocalisedTextResponse | None
    details: LocalisedTextResponse | None
    tags: list[RoadmapItemTagResponse]
    organisation_ids: list[UUID]


class RoadmapItemsResponse(ApiResponseModel):
    """A roadmap's items in page order, at the revision they were read at (STY-137 S2)."""

    revision: int
    items: list[RoadmapItemResponse]


class RoadmapScratchResponse(ApiResponseModel):
    """The scratch as written: its new version, which a save names (STY-153 S1, D4)."""

    version: UUID
    updated_at: datetime


def _short_name(typed: str) -> str:
    """The short name trimmed and joined, refused by its first problem (STY-128 S4)."""
    checked = check_short_name(typed)
    if checked.problem is not None:
        error_type = f"short_name_{checked.problem.replace('-', '_')}"
        raise PydanticCustomError(error_type, "The short name is not valid.")
    return checked.short_name


class CreateRoadmapRequest(ApiRequestModel):
    """A new roadmap: its slug is derived from its short name here, never sent (D3)."""

    # The editor makes the id, so a retry whose answer was lost names the same roadmap.
    id: UUID7
    # The bound repeats the check's for the OpenAPI document, in code points.
    short_name: Annotated[
        str, AfterValidator(_short_name), Field(max_length=ROADMAP_SHORT_NAME_MAX_LENGTH)
    ]
    title: LocalisedTextRequest
    family_id: UUID | None = None
    category_id: UUID | None = None
    product_lead: (
        Annotated[
            str, REQUEST_TEXT, Field(min_length=1, max_length=ROADMAP_PRODUCT_LEAD_MAX_LENGTH)
        ]
        | None
    ) = None


def _roadmap(roadmap: RoadmapSummary) -> RoadmapResponse:
    return RoadmapResponse(
        id=roadmap.id,
        slug=roadmap.slug,
        short_name=roadmap.short_name,
        title=localised(roadmap.title),
        published=roadmap.published,
        family=None if roadmap.family is None else family_response(roadmap.family),
        category=None if roadmap.category is None else category_response(roadmap.category),
        status_label=optional_localised(roadmap.status_label),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision=optional_localised(roadmap.vision),
        service_description=optional_localised(roadmap.service_description),
        revision=roadmap.revision,
        can_edit=roadmap.can_edit,
        can_publish=roadmap.can_publish,
    )


def _item_tag(tag: RoadmapTag) -> RoadmapItemTagResponse:
    return RoadmapItemTagResponse(id=tag.id, name=localised(tag.name))


def _item(item: RoadmapItemEntry) -> RoadmapItemResponse:
    return RoadmapItemResponse(
        id=item.id,
        placement=item.placement,
        position=item.position,
        title=localised(item.title),
        description=optional_localised(item.description),
        expected_outcome=optional_localised(item.expected_outcome),
        phase=optional_localised(item.phase),
        details=optional_localised(item.details),
        tags=[_item_tag(tag) for tag in item.tags],
        organisation_ids=list(item.organisation_ids),
    )


@router.get("/roadmaps", dependencies=[tenant_member()])
def list_roadmaps(tenant: CurrentTenant, roadmaps: RoadmapsSvc) -> RoadmapsResponse:
    """Returns the tenant's active roadmaps, ordered by slug."""
    return RoadmapsResponse(
        roadmaps=[_roadmap(roadmap) for roadmap in roadmaps.list_roadmaps(tenant)]
    )


@router.post(
    "/roadmaps",
    dependencies=[tenant_permission(Permission.ROADMAPS_CREATE)],
    status_code=201,
)
def create_roadmap(
    tenant: CurrentTenant,
    roadmaps: RoadmapsSvc,
    body: CreateRoadmapRequest,
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
) -> RoadmapResponse:
    """Adds an unpublished roadmap, or answers the one an exact retry added (STY-128 S2, S3).

    A replay answers the roadmap as it is now, with `201` again and no `Location`.
    """
    created = roadmaps.create_roadmap(
        tenant,
        idempotency_key=idempotency_key,
        roadmap=NewRoadmap(
            id=body.id,
            short_name=body.short_name,
            title=localised_text(body.title),
            family_id=body.family_id,
            category_id=body.category_id,
            product_lead=body.product_lead,
        ),
    )
    return _roadmap(created)


@router.get("/roadmaps/{roadmapId}/items", dependencies=[tenant_member()])
def list_roadmap_items(
    tenant: CurrentTenant,
    roadmaps: RoadmapsSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
) -> RoadmapItemsResponse:
    """Returns the roadmap's revision and its items, by placement in page order, then position.

    A retired roadmap answers `404`, as an unknown one does, to all but who may edit it.
    """
    read = roadmaps.list_roadmap_items(tenant, roadmap_id)
    return RoadmapItemsResponse(revision=read.revision, items=[_item(item) for item in read.items])


@router.post(
    "/roadmaps/{roadmapId}/publish",
    dependencies=[tenant_permission(Permission.ROADMAPS_PUBLISH)],
)
def publish_roadmap(
    tenant: CurrentTenant,
    roadmaps: RoadmapsSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
) -> RoadmapResponse:
    """Publishes the roadmap's latest snapshot, ending an older publication (STY-141 S1).

    Bodyless. A roadmap already published at its latest snapshot is answered as it is,
    with nothing written; an exact retry answers the roadmap as it is now. A retired or
    unknown roadmap answers `404`, and one the caller may not edit `403`.
    """
    return _roadmap(
        roadmaps.publish_roadmap(tenant, idempotency_key=idempotency_key, roadmap_id=roadmap_id)
    )


@router.post(
    "/roadmaps/{roadmapId}/unpublish",
    dependencies=[tenant_permission(Permission.ROADMAPS_PUBLISH)],
)
def unpublish_roadmap(
    tenant: CurrentTenant,
    roadmaps: RoadmapsSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
) -> RoadmapResponse:
    """Ends the roadmap's active publication (STY-141 S2).

    Bodyless. A roadmap already unpublished is answered as it is, with nothing written; an
    exact retry answers the roadmap as it is now. A retired or unknown roadmap answers
    `404`, and one the caller may not edit `403`.
    """
    return _roadmap(
        roadmaps.unpublish_roadmap(tenant, idempotency_key=idempotency_key, roadmap_id=roadmap_id)
    )


@router.put("/roadmaps/{roadmapId}/scratch", dependencies=[tenant_member()])
def put_roadmap_scratch(
    tenant: CurrentTenant,
    scratches: RoadmapScratchesSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    body: PutRoadmapScratchRequest,
) -> RoadmapScratchResponse:
    """Keeps the caller's pending edits to the roadmap, replacing any they kept (STY-153 S1).

    An unconditional upsert with no `Idempotency-Key` or `expectedVersion` (D3), opening no
    change set; each write answers a fresh `version`. A retired or unknown roadmap answers
    `404`, and one the caller may not edit `403`.
    """
    written = scratches.put_scratch(
        tenant, roadmap_id, base_revision=body.base_revision, scratch=body
    )
    return RoadmapScratchResponse(version=written.version, updated_at=written.updated_at)
