"""Service for `GET /api/v1/public/{tenantSlug}/roadmaps` (STY-161 S1, S2, S5).

Resolves the tenant by its exact slug in a short lookup transaction, then reads its
current publications, the `schema_version = 2` snapshot each pins and the list entries
those name in one `REPEATABLE READ READ ONLY` transaction, as `roadmaps_site_reader`
(ADR-017 _STY-157 amendments_). Parses and resolves snapshots via the shared
`roadmap_snapshot` and `SnapshotListsRepository` modules (STY-184 D6) while projecting
only natural keys so no internal id or `short_name` leaves the public read. A list entry
is named by its live name, retired or not, and only when a published snapshot names it;
a snapshot it cannot read fails the read loudly.
"""

import logging
from dataclasses import dataclass
from datetime import date, datetime
from typing import Annotated, Final, NoReturn
from uuid import UUID

from fastapi import Depends
from sqlalchemy.orm import Session

from roadmaps_api.authz import is_tenant_slug
from roadmaps_api.database import Sessions, begin_one_snapshot, session_info
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.item_placements import RoadmapItemPlacement
from roadmaps_api.localised_text import LocalisedText, optional_text
from roadmaps_api.models import Category, Family, Organisation, Tag
from roadmaps_api.repositories.public_read import (
    PinnedSnapshot,
    PublicReadRepository,
    PublicTenantRepository,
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

logger = logging.getLogger(__name__)

# The tenant's lookup reads, never writes; the read itself is one snapshot
# (`begin_one_snapshot`).
LOOKUP: Final = {"postgresql_readonly": True}


@dataclass(frozen=True)
class PublicFamily:
    name: LocalisedText
    colour: str


@dataclass(frozen=True)
class PublicCategory:
    key: str
    name: LocalisedText
    position: int


@dataclass(frozen=True)
class PublicTag:
    name: LocalisedText


@dataclass(frozen=True)
class PublicOrganisation:
    key: str
    abbreviation: LocalisedText | None
    short_name: LocalisedText
    name: LocalisedText
    national: bool


@dataclass(frozen=True)
class PublishedItem:
    placement: RoadmapItemPlacement
    title: LocalisedText
    description: LocalisedText | None
    expected_outcome: LocalisedText | None
    phase: LocalisedText | None
    details: LocalisedText | None
    tags: tuple[PublicTag, ...]
    organisations: tuple[PublicOrganisation, ...]


@dataclass(frozen=True)
class PublishedRoadmap:
    slug: str
    title: LocalisedText
    family: PublicFamily | None
    category: PublicCategory | None
    status_label: LocalisedText | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedText | None
    service_description: LocalisedText | None
    published_at: datetime
    items: tuple[PublishedItem, ...]


@dataclass(frozen=True)
class PublicTenant:
    slug: str
    name: LocalisedText


@dataclass(frozen=True)
class PublishedRoadmaps:
    """A tenant's current publications, by slug."""

    tenant: PublicTenant
    roadmaps: tuple[PublishedRoadmap, ...]


def _public_family(family: Family | None) -> PublicFamily | None:
    if family is None:
        return None
    return PublicFamily(
        name=LocalisedText(en=family.name_en, cy=family.name_cy), colour=family.colour
    )


def _public_category(category: Category | None) -> PublicCategory | None:
    if category is None:
        return None
    return PublicCategory(
        key=category.key,
        name=LocalisedText(en=category.name_en, cy=category.name_cy),
        position=category.position,
    )


def _public_tag(tag: Tag) -> PublicTag:
    return PublicTag(name=LocalisedText(en=tag.name_en, cy=tag.name_cy))


def _public_organisation(entry: Organisation) -> PublicOrganisation:
    return PublicOrganisation(
        key=entry.key,
        abbreviation=optional_text(entry.abbreviation_en, entry.abbreviation_cy),
        short_name=LocalisedText(en=entry.short_name_en, cy=entry.short_name_cy),
        name=LocalisedText(en=entry.name_en, cy=entry.name_cy),
        national=entry.national,
    )


def _published_item(item: ResolvedSnapshotItem) -> PublishedItem:
    # Intentionally omits `item.id` and `item.position` so no internal ID leaves the public API.
    return PublishedItem(
        placement=item.placement,
        title=item.title,
        description=item.description,
        expected_outcome=item.expected_outcome,
        phase=item.phase,
        details=item.details,
        tags=tuple(_public_tag(tag) for tag in item.tags),
        organisations=tuple(_public_organisation(entry) for entry in item.organisations),
    )


def _published_roadmap(
    pinned: PinnedSnapshot, resolved: ResolvedRoadmapSnapshot
) -> PublishedRoadmap:
    # Intentionally omits `resolved.short_name`: the public contract identifies by `slug` alone.
    return PublishedRoadmap(
        slug=resolved.slug,
        title=resolved.title,
        family=_public_family(resolved.family),
        category=_public_category(resolved.category),
        status_label=resolved.status_label,
        product_lead=resolved.product_lead,
        last_updated=resolved.last_updated,
        vision=resolved.vision,
        service_description=resolved.service_description,
        published_at=pinned.published_at,
        items=tuple(_published_item(item) for item in resolved.items),
    )


class PublicReadService:
    """Reads a tenant's published roadmaps for anyone, as the site reader (ADR-019)."""

    def __init__(self, sessions: Sessions) -> None:
        self._sessions = sessions

    def read(self, tenant_slug: str) -> PublishedRoadmaps:
        """The tenant's current publications, or `request.not_found` for no such tenant.

        A malformed slug is refused before any statement; a snapshot that cannot be read
        answers `server.internal_error`, logged with its tenant and id alone.
        """
        if not is_tenant_slug(tenant_slug):
            raise ApiError(ErrorCode.NOT_FOUND)
        with self._sessions() as session:
            session.connection(execution_options=LOOKUP)
            tenant = PublicTenantRepository(session).find(tenant_slug)
        if tenant is None:
            raise ApiError(ErrorCode.NOT_FOUND)
        with self._sessions(info=session_info(tenant_id=tenant.id)) as session:
            roadmaps = self._read_roadmaps(session, tenant.id)
        return PublishedRoadmaps(
            tenant=PublicTenant(
                slug=tenant.slug, name=LocalisedText(en=tenant.name_en, cy=tenant.name_cy)
            ),
            roadmaps=roadmaps,
        )

    def _read_roadmaps(self, session: Session, tenant_id: UUID) -> tuple[PublishedRoadmap, ...]:
        begin_one_snapshot(session)
        repository = PublicReadRepository(session, tenant_id)
        list_reader = SnapshotListsRepository(session, tenant_id)
        try:
            snapshots = [
                (
                    pinned,
                    parse_roadmap_snapshot(
                        pinned.schema_version, pinned.content, snapshot_id=pinned.snapshot_id
                    ),
                )
                for pinned in repository.pinned_snapshots()
            ]
            lists = ResolvedSnapshotLists.read(list_reader, (snapshot for _, snapshot in snapshots))
            return tuple(
                _published_roadmap(
                    pinned,
                    resolve_roadmap_snapshot(snapshot, lists, snapshot_id=pinned.snapshot_id),
                )
                for pinned, snapshot in snapshots
            )
        except UnreadableSnapshotError as error:
            _refuse(tenant_id, error)


def _refuse(tenant_id: UUID, error: UnreadableSnapshotError) -> NoReturn:
    logger.error(
        "public_read.snapshot_unreadable",
        extra={
            "tenant_id": str(tenant_id),
            "snapshot_id": str(error.snapshot_id),
            "reason": error.reason.value,
            "code": ErrorCode.INTERNAL_ERROR.value,
        },
    )
    raise ApiError(ErrorCode.INTERNAL_ERROR) from None


def get_public_read_service(sessions: Sessions) -> PublicReadService:
    return PublicReadService(sessions)


PublicReadSvc = Annotated[PublicReadService, Depends(get_public_read_service)]
