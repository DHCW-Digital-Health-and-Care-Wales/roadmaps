"""A roadmap's saved snapshots, distinct published versions and single-snapshot preview."""

from datetime import date, datetime
from typing import Annotated, Final, TypedDict
from uuid import UUID

from fastapi import APIRouter, Path, Query
from pydantic import Field

from roadmaps_api.authz import CurrentTenant, PolicyAPIRoute, tenant_member
from roadmaps_api.item_placements import RoadmapItemPlacement
from roadmaps_api.repositories.roadmap_snapshots import SnapshotAuthorKind, SnapshotKind
from roadmaps_api.routes.lists import (
    RoadmapCategoryResponse,
    RoadmapFamilyResponse,
    RoadmapOrganisationResponse,
    RoadmapTagResponse,
    category_response,
    family_response,
    organisation_response,
    tag_response,
)
from roadmaps_api.services.roadmap_snapshots import (
    RoadmapSnapshotDetail,
    RoadmapSnapshotMetadata,
    RoadmapSnapshotsSvc,
    SnapshotRoadmapContent,
    SnapshotRoadmapItem,
)
from roadmaps_api.wire import (
    MAX_REVISION,
    ApiRequestModel,
    ApiResponseModel,
    LocalisedTextResponse,
    localised,
    optional_localised,
)

router = APIRouter(route_class=PolicyAPIRoute)

DEFAULT_SNAPSHOT_LIST_LIMIT: Final = 50
MAX_SNAPSHOT_LIST_LIMIT: Final = 100


class ListRoadmapSnapshotsQuery(ApiRequestModel):
    """Query contract for `GET …/roadmaps/{roadmapId}/snapshots` (`STY-184` D4, D9, D10)."""

    limit: int = Field(default=DEFAULT_SNAPSHOT_LIST_LIMIT, ge=1, le=MAX_SNAPSHOT_LIST_LIMIT)
    before_revision: int | None = Field(default=None, ge=1, le=MAX_REVISION)
    published_only: bool = False


class SnapshotAuthorResponse(ApiResponseModel):
    """Who authored a snapshot: kind and nullable display name, never email or raw `actor_ref`."""

    kind: SnapshotAuthorKind
    display_name: str | None


class RoadmapSnapshotResponse(ApiResponseModel):
    """Shared metadata for one stored roadmap snapshot (`STY-184` D5, D8, D9)."""

    id: UUID
    revision: int
    kind: SnapshotKind
    created_at: datetime
    author: SnapshotAuthorResponse
    note: str | None
    last_published_at: datetime | None
    is_published: bool
    is_latest_draft: bool


class RoadmapSnapshotsResponse(ApiResponseModel):
    """Keyset-paginated snapshot list (`STY-184` D4, D9, D10)."""

    snapshots: list[RoadmapSnapshotResponse]
    next_before_revision: int | None


class SnapshotRoadmapResponse(ApiResponseModel):
    """Saved roadmap fields in a single-snapshot preview (omitting `retired_at`; STY-184 D8)."""

    short_name: str
    slug: str
    title: LocalisedTextResponse
    family: RoadmapFamilyResponse | None
    category: RoadmapCategoryResponse | None
    status_label: LocalisedTextResponse | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedTextResponse | None
    service_description: LocalisedTextResponse | None


class SnapshotRoadmapItemResponse(ApiResponseModel):
    """One ordered item in a single-snapshot preview with current tenant lists resolved."""

    id: UUID
    placement: RoadmapItemPlacement
    position: int
    title: LocalisedTextResponse
    description: LocalisedTextResponse | None
    expected_outcome: LocalisedTextResponse | None
    phase: LocalisedTextResponse | None
    details: LocalisedTextResponse | None
    tags: list[RoadmapTagResponse]
    organisations: list[RoadmapOrganisationResponse]


class RoadmapSnapshotDetailResponse(RoadmapSnapshotResponse):
    """Single saved roadmap snapshot with shared metadata, roadmap fields and ordered items."""

    roadmap: SnapshotRoadmapResponse
    items: list[SnapshotRoadmapItemResponse]


class _SnapshotMetadataFields(TypedDict):
    id: UUID
    revision: int
    kind: SnapshotKind
    created_at: datetime
    author: SnapshotAuthorResponse
    note: str | None
    last_published_at: datetime | None
    is_published: bool
    is_latest_draft: bool


def _snapshot_metadata_fields(snapshot: RoadmapSnapshotMetadata) -> _SnapshotMetadataFields:
    return {
        "id": snapshot.id,
        "revision": snapshot.revision,
        "kind": snapshot.kind,
        "created_at": snapshot.created_at,
        "author": SnapshotAuthorResponse(
            kind=snapshot.author.kind,
            display_name=snapshot.author.display_name,
        ),
        "note": snapshot.note,
        "last_published_at": snapshot.last_published_at,
        "is_published": snapshot.is_published,
        "is_latest_draft": snapshot.is_latest_draft,
    }


def _snapshot_response(snapshot: RoadmapSnapshotMetadata) -> RoadmapSnapshotResponse:
    """Maps one snapshot's metadata to its wire shape."""
    return RoadmapSnapshotResponse(**_snapshot_metadata_fields(snapshot))


def _snapshot_roadmap_response(roadmap: SnapshotRoadmapContent) -> SnapshotRoadmapResponse:
    return SnapshotRoadmapResponse(
        short_name=roadmap.short_name,
        slug=roadmap.slug,
        title=localised(roadmap.title),
        family=None if roadmap.family is None else family_response(roadmap.family),
        category=None if roadmap.category is None else category_response(roadmap.category),
        status_label=optional_localised(roadmap.status_label),
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        vision=optional_localised(roadmap.vision),
        service_description=optional_localised(roadmap.service_description),
    )


def _snapshot_item_response(item: SnapshotRoadmapItem) -> SnapshotRoadmapItemResponse:
    return SnapshotRoadmapItemResponse(
        id=item.id,
        placement=item.placement,
        position=item.position,
        title=localised(item.title),
        description=optional_localised(item.description),
        expected_outcome=optional_localised(item.expected_outcome),
        phase=optional_localised(item.phase),
        details=optional_localised(item.details),
        tags=[tag_response(tag) for tag in item.tags],
        organisations=[organisation_response(org) for org in item.organisations],
    )


def _snapshot_detail_response(detail: RoadmapSnapshotDetail) -> RoadmapSnapshotDetailResponse:
    """Maps one snapshot's shared metadata, roadmap fields and ordered items to its wire shape."""
    return RoadmapSnapshotDetailResponse(
        **_snapshot_metadata_fields(detail.metadata),
        roadmap=_snapshot_roadmap_response(detail.roadmap),
        items=[_snapshot_item_response(item) for item in detail.items],
    )


@router.get("/roadmaps/{roadmapId}/snapshots", dependencies=[tenant_member()])
def list_roadmap_snapshots(
    tenant: CurrentTenant,
    snapshots: RoadmapSnapshotsSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    query: Annotated[ListRoadmapSnapshotsQuery, Query()],
) -> RoadmapSnapshotsResponse:
    """Pages a roadmap's stored snapshots or distinct published versions (STY-223, STY-184 D4).

    Default (`publishedOnly=false`) orders newest snapshot revision first and cursors on
    the snapshot's revision. `publishedOnly=true` returns each published snapshot once,
    most recently published first (active and ended publications), cursoring on the
    publish change set's revision while keeping each snapshot's own `revision` unchanged
    (`STY-184` D9, D10). A retired roadmap answers `404` to all but who may edit it.
    """
    page = snapshots.list_snapshots(
        tenant,
        roadmap_id,
        limit=query.limit,
        before_revision=query.before_revision,
        published_only=query.published_only,
    )
    return RoadmapSnapshotsResponse(
        snapshots=[_snapshot_response(snapshot) for snapshot in page.snapshots],
        next_before_revision=page.next_before_revision,
    )


@router.get("/roadmaps/{roadmapId}/snapshots/{snapshotId}", dependencies=[tenant_member()])
def get_roadmap_snapshot(
    tenant: CurrentTenant,
    snapshots: RoadmapSnapshotsSvc,
    roadmap_id: Annotated[UUID, Path(alias="roadmapId")],
    snapshot_id: Annotated[UUID, Path(alias="snapshotId")],
) -> RoadmapSnapshotDetailResponse:
    """Previews one saved v2 roadmap snapshot with current tenant lists resolved (STY-184 S3).

    Runs in one `REPEATABLE READ READ ONLY` transaction and resolves the tenant's current
    list names (active and retired) through the parser and resolver shared with the public
    read (`STY-184` D6). A retired roadmap answers `404` to all but who may edit it before
    any snapshot lookup (D4); a snapshot belonging to another roadmap, another tenant or
    scope `'lists'` answers `404`; and a non-v2, corrupt-JSONB or missing-list-entry
    snapshot answers `409 roadmap.snapshot_unreadable` (D7).
    """
    return _snapshot_detail_response(snapshots.get_snapshot(tenant, roadmap_id, snapshot_id))
