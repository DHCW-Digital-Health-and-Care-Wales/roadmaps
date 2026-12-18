"""Service for `GET …/roadmaps/{roadmapId}/snapshots` (STY-223, STY-184 D4, D5, D7-D10).

Pages a roadmap's stored snapshots (save-revision order) or distinct published versions
(latest publish-revision order) in one read-only snapshot (`begin_one_snapshot`), checking
retired-roadmap visibility (`readable_roadmap`) before looking up any snapshot and
deriving `is_published` and `is_latest_draft` from the roadmap's active publication and
latest saved snapshot in that same transaction so markers stay consistent across pages.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.repositories.roadmap_snapshots import (
    ReadSnapshot,
    RoadmapSnapshotsRepository,
    SnapshotAuthor,
    SnapshotAuthorKind,
    SnapshotKind,
)
from roadmaps_api.services.edit_rights import readable_roadmap

__all__ = [
    "RoadmapSnapshotMetadata",
    "RoadmapSnapshotsPage",
    "RoadmapSnapshotsService",
    "RoadmapSnapshotsSvc",
    "SnapshotAuthor",
    "SnapshotAuthorKind",
    "SnapshotKind",
    "get_roadmap_snapshots_service",
    "snapshot_metadata",
]


@dataclass(frozen=True)
class RoadmapSnapshotMetadata:
    """Shared snapshot metadata returned by list and single-snapshot reads (`STY-184` D8-D9)."""

    id: UUID
    revision: int
    kind: SnapshotKind
    created_at: datetime
    author: SnapshotAuthor
    note: str | None
    last_published_at: datetime | None
    is_published: bool
    is_latest_draft: bool


@dataclass(frozen=True)
class RoadmapSnapshotsPage:
    """One keyset-paginated page of snapshot metadata and the next cursor, if more rows exist."""

    snapshots: tuple[RoadmapSnapshotMetadata, ...]
    next_before_revision: int | None


def snapshot_metadata(
    snapshot: ReadSnapshot,
    *,
    latest_snapshot_id: UUID,
    published_snapshot_id: UUID | None,
) -> RoadmapSnapshotMetadata:
    """Attaches the roadmap's current publication and latest-draft markers to one snapshot."""
    return RoadmapSnapshotMetadata(
        id=snapshot.id,
        revision=snapshot.revision,
        kind=snapshot.kind,
        created_at=snapshot.created_at,
        author=snapshot.author,
        note=snapshot.note,
        last_published_at=snapshot.last_published_at,
        is_published=published_snapshot_id is not None and snapshot.id == published_snapshot_id,
        is_latest_draft=snapshot.id == latest_snapshot_id,
    )


class RoadmapSnapshotsService:
    """Lists a roadmap's stored snapshots or distinct published versions for tenant members."""

    def list_snapshots(
        self,
        tenant: TenantContext,
        roadmap_id: UUID,
        *,
        limit: int,
        before_revision: int | None = None,
        published_only: bool = False,
    ) -> RoadmapSnapshotsPage:
        """Pages snapshots in one `REPEATABLE READ READ ONLY` transaction (`STY-184` D4, D9-D10).

        A missing, foreign-tenant, or retired roadmap the caller may not edit raises `404`
        before any snapshot lookup runs.
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            roadmap = readable_roadmap(session, tenant, roadmap_id)
            page = RoadmapSnapshotsRepository(session, tenant.tenant_id).list_snapshots(
                roadmap_id,
                limit=limit,
                before_revision=before_revision,
                published_only=published_only,
            )
            latest_id = roadmap.latest_snapshot.id
            published_id = None if roadmap.publication is None else roadmap.publication.snapshot_id
            return RoadmapSnapshotsPage(
                snapshots=tuple(
                    snapshot_metadata(
                        snapshot,
                        latest_snapshot_id=latest_id,
                        published_snapshot_id=published_id,
                    )
                    for snapshot in page.snapshots
                ),
                next_before_revision=page.next_before_revision,
            )


def get_roadmap_snapshots_service() -> RoadmapSnapshotsService:
    return RoadmapSnapshotsService()


RoadmapSnapshotsSvc = Annotated[RoadmapSnapshotsService, Depends(get_roadmap_snapshots_service)]
