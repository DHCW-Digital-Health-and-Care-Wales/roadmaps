"""Service for `GET …/roadmaps/{roadmapId}/snapshots` and `…/snapshots/{snapshotId}`.

Pages a roadmap's stored snapshots (save-revision order) or distinct published versions
(latest publish-revision order) and previews any single v2 snapshot with current tenant
lists resolved (active and retired) in one `REPEATABLE READ READ ONLY` transaction
(`begin_one_snapshot`), checking retired-roadmap visibility (`readable_roadmap`) before
looking up any snapshot and deriving `is_published` and `is_latest_draft` from the
roadmap's active publication and latest saved snapshot in that same transaction so markers
stay consistent across list pages and single-snapshot reads (STY-223, STY-184 D4-D10).
`load_resolved_snapshot` is the shared load-and-validate entry reused by preview and
every publish path (`STY-185` D5).
"""

import logging
from dataclasses import dataclass
from datetime import date, datetime
from typing import Annotated, NoReturn
from uuid import UUID

from fastapi import Depends
from sqlalchemy.orm import Session

from roadmaps_api.authz import TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.item_placements import RoadmapItemPlacement
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.repositories.roadmap_snapshots import (
    ReadSnapshot,
    ReadStoredSnapshot,
    RoadmapSnapshotsRepository,
    SnapshotAuthor,
    SnapshotKind,
)
from roadmaps_api.repositories.snapshot_lists import SnapshotListsRepository
from roadmaps_api.roadmap_snapshot import (
    ResolvedRoadmapSnapshot,
    ResolvedSnapshotItem,
    ResolvedSnapshotLists,
    UnreadableSnapshotError,
    parse_roadmap_snapshot,
    resolve_roadmap_snapshot,
)
from roadmaps_api.services.edit_rights import readable_roadmap
from roadmaps_api.services.lists import (
    RoadmapCategory,
    RoadmapFamily,
    RoadmapOrganisation,
    RoadmapTag,
    category_entry,
    family_entry,
    organisation_entry,
    tag_entry,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RoadmapSnapshotMetadata:
    """Metadata for one stored roadmap snapshot with its roadmap-level markers (`STY-184` D8-D9)."""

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


@dataclass(frozen=True)
class SnapshotRoadmapItem:
    """One ordered item from a stored v2 snapshot with current tenant list entries resolved."""

    id: UUID
    placement: RoadmapItemPlacement
    position: int
    title: LocalisedText
    description: LocalisedText | None
    expected_outcome: LocalisedText | None
    phase: LocalisedText | None
    details: LocalisedText | None
    tags: tuple[RoadmapTag, ...]
    organisations: tuple[RoadmapOrganisation, ...]


@dataclass(frozen=True)
class SnapshotRoadmapContent:
    """The saved roadmap fields from a stored v2 snapshot (omitting `retired_at`; STY-184 D8)."""

    short_name: str
    slug: str
    title: LocalisedText
    family: RoadmapFamily | None
    category: RoadmapCategory | None
    status_label: LocalisedText | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedText | None
    service_description: LocalisedText | None


@dataclass(frozen=True)
class RoadmapSnapshotDetail:
    """Metadata, saved roadmap fields and ordered resolved items for one snapshot (STY-184 D8)."""

    metadata: RoadmapSnapshotMetadata
    roadmap: SnapshotRoadmapContent
    items: tuple[SnapshotRoadmapItem, ...]


def _refuse_unreadable(
    tenant_id: UUID,
    roadmap_id: UUID,
    snapshot_id: UUID,
    error: UnreadableSnapshotError,
) -> NoReturn:
    logger.error(
        "roadmap_snapshot.unreadable",
        extra={
            "tenant_id": str(tenant_id),
            "roadmap_id": str(roadmap_id),
            "snapshot_id": str(snapshot_id),
            "reason": error.reason.value,
            "code": ErrorCode.ROADMAP_SNAPSHOT_UNREADABLE.value,
        },
    )
    raise ApiError(ErrorCode.ROADMAP_SNAPSHOT_UNREADABLE) from None


def _resolve_stored_snapshot(
    session: Session,
    *,
    tenant_id: UUID,
    roadmap_id: UUID,
    stored: ReadStoredSnapshot,
) -> ResolvedRoadmapSnapshot:
    """Parses a stored v2 snapshot and resolves its current tenant list entries (STY-184 D6, D7).

    Called via `load_resolved_snapshot` for snapshot preview and publish-time validation
    (`STY-185` D5). Refuses any non-v2, corrupt-JSONB or missing-list-entry snapshot with
    `409 roadmap.snapshot_unreadable`, logging parsed UUIDs (`tenant_id`, `roadmap_id`,
    `stored.snapshot.id`) and the closed `Unreadable` reason alone at `error` level —
    never payload text.
    """
    snapshot_id = stored.snapshot.id
    try:
        parsed = parse_roadmap_snapshot(
            stored.schema_version, stored.content, snapshot_id=snapshot_id
        )
        lists = ResolvedSnapshotLists.read(SnapshotListsRepository(session, tenant_id), (parsed,))
        return resolve_roadmap_snapshot(parsed, lists, snapshot_id=snapshot_id)
    except UnreadableSnapshotError as error:
        _refuse_unreadable(tenant_id, roadmap_id, snapshot_id, error)


def _snapshot_metadata(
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


def _snapshot_roadmap_content(resolved: ResolvedRoadmapSnapshot) -> SnapshotRoadmapContent:
    return SnapshotRoadmapContent(
        short_name=resolved.short_name,
        slug=resolved.slug,
        title=resolved.title,
        family=None if resolved.family is None else family_entry(resolved.family),
        category=None if resolved.category is None else category_entry(resolved.category),
        status_label=resolved.status_label,
        product_lead=resolved.product_lead,
        last_updated=resolved.last_updated,
        vision=resolved.vision,
        service_description=resolved.service_description,
    )


def load_resolved_snapshot(
    session: Session, *, tenant_id: UUID, roadmap_id: UUID, snapshot_id: UUID
) -> tuple[ReadStoredSnapshot, ResolvedRoadmapSnapshot]:
    """Loads one roadmap snapshot by `(tenant_id, roadmap_id, snapshot_id)` and resolves it.

    Unknown, foreign-roadmap, foreign-tenant and `'lists'` snapshots answer `404`; non-v2,
    corrupt-JSONB or missing/foreign list-entry snapshots log `roadmap_snapshot.unreadable`
    and answer `409 roadmap.snapshot_unreadable` (STY-184 D7, STY-185 D5). Shared by
    snapshot preview and every publish path.
    """
    stored = RoadmapSnapshotsRepository(session, tenant_id).get_snapshot(roadmap_id, snapshot_id)
    if stored is None:
        raise ApiError(ErrorCode.NOT_FOUND)
    resolved = _resolve_stored_snapshot(
        session, tenant_id=tenant_id, roadmap_id=roadmap_id, stored=stored
    )
    return stored, resolved


def _snapshot_roadmap_item(item: ResolvedSnapshotItem) -> SnapshotRoadmapItem:
    return SnapshotRoadmapItem(
        id=item.id,
        placement=item.placement,
        position=item.position,
        title=item.title,
        description=item.description,
        expected_outcome=item.expected_outcome,
        phase=item.phase,
        details=item.details,
        tags=tuple(tag_entry(tag) for tag in item.tags),
        organisations=tuple(organisation_entry(org) for org in item.organisations),
    )


class RoadmapSnapshotsService:
    """Lists and previews a roadmap's stored snapshots for tenant members."""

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
                    _snapshot_metadata(
                        snapshot,
                        latest_snapshot_id=latest_id,
                        published_snapshot_id=published_id,
                    )
                    for snapshot in page.snapshots
                ),
                next_before_revision=page.next_before_revision,
            )

    def get_snapshot(
        self,
        tenant: TenantContext,
        roadmap_id: UUID,
        snapshot_id: UUID,
    ) -> RoadmapSnapshotDetail:
        """Previews one stored v2 snapshot and its resolved current list entries (`STY-184` S3).

        Runs in one `REPEATABLE READ READ ONLY` snapshot (`begin_one_snapshot`), checking
        retired-roadmap visibility (`readable_roadmap`) before any snapshot lookup (D4).
        A missing, foreign-roadmap, foreign-tenant or `'lists'` snapshot raises `404`; a
        non-v2, corrupt-JSONB or missing-list-entry snapshot logs `roadmap_snapshot.unreadable`
        and raises `409 roadmap.snapshot_unreadable` (D7).
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            roadmap = readable_roadmap(session, tenant, roadmap_id)
            stored, resolved = load_resolved_snapshot(
                session,
                tenant_id=tenant.tenant_id,
                roadmap_id=roadmap.roadmap.id,
                snapshot_id=snapshot_id,
            )
            latest_id = roadmap.latest_snapshot.id
            published_id = None if roadmap.publication is None else roadmap.publication.snapshot_id
            return RoadmapSnapshotDetail(
                metadata=_snapshot_metadata(
                    stored.snapshot,
                    latest_snapshot_id=latest_id,
                    published_snapshot_id=published_id,
                ),
                roadmap=_snapshot_roadmap_content(resolved),
                items=tuple(_snapshot_roadmap_item(item) for item in resolved.items),
            )


def get_roadmap_snapshots_service() -> RoadmapSnapshotsService:
    return RoadmapSnapshotsService()


RoadmapSnapshotsSvc = Annotated[RoadmapSnapshotsService, Depends(get_roadmap_snapshots_service)]
