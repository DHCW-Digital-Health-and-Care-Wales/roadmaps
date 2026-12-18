"""A roadmap's saved snapshots and distinct published versions (STY-223, STY-184)."""

from datetime import datetime
from typing import Annotated, Final
from uuid import UUID

from fastapi import APIRouter, Path, Query
from pydantic import Field

from roadmaps_api.authz import CurrentTenant, PolicyAPIRoute, tenant_member
from roadmaps_api.repositories.roadmap_snapshots import SnapshotAuthorKind, SnapshotKind
from roadmaps_api.services.roadmap_snapshots import (
    RoadmapSnapshotMetadata,
    RoadmapSnapshotsSvc,
)
from roadmaps_api.wire import MAX_REVISION, ApiRequestModel, ApiResponseModel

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


def _snapshot_response(snapshot: RoadmapSnapshotMetadata) -> RoadmapSnapshotResponse:
    """Maps one snapshot's metadata to its wire shape."""
    return RoadmapSnapshotResponse(
        id=snapshot.id,
        revision=snapshot.revision,
        kind=snapshot.kind,
        created_at=snapshot.created_at,
        author=SnapshotAuthorResponse(
            kind=snapshot.author.kind,
            display_name=snapshot.author.display_name,
        ),
        note=snapshot.note,
        last_published_at=snapshot.last_published_at,
        is_published=snapshot.is_published,
        is_latest_draft=snapshot.is_latest_draft,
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
