"""Service for `GET /api/v1/public/{tenantSlug}/roadmaps` (STY-161 S1, S2, S5).

Resolves the tenant by its exact slug in a short lookup transaction, then reads its
current publications, the `schema_version = 2` snapshot each pins and the list entries
those name in one `REPEATABLE READ READ ONLY` transaction, as `roadmaps_site_reader`
(ADR-017 _STY-157 amendments_). What it answers is identified by natural keys alone: no
internal id leaves it. A list entry is named by its live name, retired or not, and only
when a published snapshot names it; a snapshot it cannot read fails the read loudly.
"""

import logging
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Final, NoReturn
from uuid import UUID

from fastapi import Depends
from pydantic import BaseModel, ConfigDict, ValidationError
from sqlalchemy.orm import Session

from roadmaps_api.authz import is_tenant_slug
from roadmaps_api.database import Sessions, session_info
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS, RoadmapItemPlacement
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import Category, Family, Organisation, Tag
from roadmaps_api.repositories.public_read import (
    PinnedSnapshot,
    PublicReadRepository,
    PublicTenantRepository,
)

logger = logging.getLogger(__name__)

# The roadmap snapshot's shape this read maps (`sign_off_roadmap_change_set_internal`).
ROADMAP_SNAPSHOT_VERSION: Final = 2
# Each transaction reads, never writes; the read sees one snapshot of the database.
LOOKUP: Final = {"postgresql_readonly": True}
CONSISTENT_READ: Final = {"isolation_level": "REPEATABLE READ", "postgresql_readonly": True}


class _SnapshotModel(BaseModel):
    """A part of a stored snapshot: what it holds beyond the fields read is left alone."""

    model_config = ConfigDict(extra="ignore", frozen=True)


class _SnapshotItem(_SnapshotModel):
    placement: RoadmapItemPlacement
    position: int
    title_en: str
    title_cy: str | None
    description_en: str | None
    description_cy: str | None
    expected_outcome_en: str | None
    expected_outcome_cy: str | None
    phase_en: str | None
    phase_cy: str | None
    details_en: str | None
    details_cy: str | None
    tag_ids: list[UUID]
    organisation_ids: list[UUID]


class _RoadmapSnapshot(_SnapshotModel):
    slug: str
    title_en: str
    title_cy: str | None
    family_id: UUID | None
    category_id: UUID | None
    status_label_en: str | None
    status_label_cy: str | None
    product_lead: str | None
    last_updated: date | None
    vision_en: str | None
    vision_cy: str | None
    service_description_en: str | None
    service_description_cy: str | None
    items: list[_SnapshotItem]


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
    code: str
    short_name: str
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


class Unreadable(StrEnum):
    """Why a pinned snapshot cannot be mapped, in the refusal's log line."""

    SCHEMA_VERSION = "schema_version"
    CONTENT = "content"
    # A list entry it names that the tenant does not hold.
    LIST_ENTRY = "list_entry"


class UnreadableSnapshotError(Exception):
    """A pinned snapshot this read cannot map: refused rather than passed through."""

    def __init__(self, reason: Unreadable, snapshot_id: UUID | None = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.snapshot_id = snapshot_id


def _optional_text(en: str | None, cy: str | None) -> LocalisedText | None:
    # Welsh without English is never stored (each table's `_cy` checks); none is sent.
    return None if en is None else LocalisedText(en=en, cy=cy)


@dataclass(frozen=True)
class _Lists:
    """The list entries the published snapshots name, by id; tags and organisations ranked."""

    families: Mapping[UUID, Family]
    categories: Mapping[UUID, Category]
    tags: Mapping[UUID, tuple[int, Tag]]
    organisations: Mapping[UUID, tuple[int, Organisation]]

    @classmethod
    def read(
        cls, repository: PublicReadRepository, snapshots: Iterable[_RoadmapSnapshot]
    ) -> _Lists:
        family_ids: set[UUID] = set()
        category_ids: set[UUID] = set()
        tag_ids: set[UUID] = set()
        organisation_ids: set[UUID] = set()
        for snapshot in snapshots:
            if snapshot.family_id is not None:
                family_ids.add(snapshot.family_id)
            if snapshot.category_id is not None:
                category_ids.add(snapshot.category_id)
            for item in snapshot.items:
                tag_ids.update(item.tag_ids)
                organisation_ids.update(item.organisation_ids)
        return cls(
            families={family.id: family for family in repository.families(family_ids)},
            categories={entry.id: entry for entry in repository.categories(category_ids)},
            tags={tag.id: (rank, tag) for rank, tag in enumerate(repository.tags(tag_ids))},
            organisations={
                entry.id: (rank, entry)
                for rank, entry in enumerate(repository.organisations(organisation_ids))
            },
        )

    def family(self, family_id: UUID | None) -> PublicFamily | None:
        if family_id is None:
            return None
        family = _named(self.families, family_id)
        return PublicFamily(
            name=LocalisedText(en=family.name_en, cy=family.name_cy), colour=family.colour
        )

    def category(self, category_id: UUID | None) -> PublicCategory | None:
        if category_id is None:
            return None
        category = _named(self.categories, category_id)
        return PublicCategory(
            key=category.key,
            name=LocalisedText(en=category.name_en, cy=category.name_cy),
            position=category.position,
        )

    def item_tags(self, tag_ids: Iterable[UUID]) -> tuple[PublicTag, ...]:
        ranked = sorted(_named(self.tags, tag_id) for tag_id in set(tag_ids))
        return tuple(
            PublicTag(name=LocalisedText(en=tag.name_en, cy=tag.name_cy)) for _, tag in ranked
        )

    def item_organisations(
        self, organisation_ids: Iterable[UUID]
    ) -> tuple[PublicOrganisation, ...]:
        ranked = sorted(_named(self.organisations, entry_id) for entry_id in set(organisation_ids))
        return tuple(
            PublicOrganisation(
                code=entry.code,
                short_name=entry.short_name,
                name=LocalisedText(en=entry.name_en, cy=entry.name_cy),
                national=entry.national,
            )
            for _, entry in ranked
        )


def _named[Entry](entries: Mapping[UUID, Entry], entry_id: UUID) -> Entry:
    """The entry a snapshot names: list entries are retired, never deleted."""
    entry = entries.get(entry_id)
    if entry is None:
        raise UnreadableSnapshotError(Unreadable.LIST_ENTRY)
    return entry


def _item_order(item: _SnapshotItem) -> tuple[int, int]:
    """Its page's order: by placement as the page shows them, then by position."""
    return ROADMAP_ITEM_PLACEMENTS.index(item.placement), item.position


def _published_item(item: _SnapshotItem, lists: _Lists) -> PublishedItem:
    return PublishedItem(
        placement=item.placement,
        title=LocalisedText(en=item.title_en, cy=item.title_cy),
        description=_optional_text(item.description_en, item.description_cy),
        expected_outcome=_optional_text(item.expected_outcome_en, item.expected_outcome_cy),
        phase=_optional_text(item.phase_en, item.phase_cy),
        details=_optional_text(item.details_en, item.details_cy),
        tags=lists.item_tags(item.tag_ids),
        organisations=lists.item_organisations(item.organisation_ids),
    )


def _published_roadmap(
    pinned: PinnedSnapshot, snapshot: _RoadmapSnapshot, lists: _Lists
) -> PublishedRoadmap:
    try:
        return PublishedRoadmap(
            slug=snapshot.slug,
            title=LocalisedText(en=snapshot.title_en, cy=snapshot.title_cy),
            family=lists.family(snapshot.family_id),
            category=lists.category(snapshot.category_id),
            status_label=_optional_text(snapshot.status_label_en, snapshot.status_label_cy),
            product_lead=snapshot.product_lead,
            last_updated=snapshot.last_updated,
            vision=_optional_text(snapshot.vision_en, snapshot.vision_cy),
            service_description=_optional_text(
                snapshot.service_description_en, snapshot.service_description_cy
            ),
            published_at=pinned.published_at,
            items=tuple(
                _published_item(item, lists) for item in sorted(snapshot.items, key=_item_order)
            ),
        )
    except UnreadableSnapshotError as error:
        raise UnreadableSnapshotError(error.reason, pinned.snapshot_id) from None


def _parsed(pinned: PinnedSnapshot) -> _RoadmapSnapshot:
    if pinned.schema_version != ROADMAP_SNAPSHOT_VERSION:
        raise UnreadableSnapshotError(Unreadable.SCHEMA_VERSION, pinned.snapshot_id)
    try:
        return _RoadmapSnapshot.model_validate(pinned.content)
    except ValidationError:
        raise UnreadableSnapshotError(Unreadable.CONTENT, pinned.snapshot_id) from None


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
        session.connection(execution_options=CONSISTENT_READ)
        repository = PublicReadRepository(session, tenant_id)
        try:
            snapshots = [(pinned, _parsed(pinned)) for pinned in repository.pinned_snapshots()]
            lists = _Lists.read(repository, (snapshot for _, snapshot in snapshots))
            return tuple(
                _published_roadmap(pinned, snapshot, lists) for pinned, snapshot in snapshots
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
