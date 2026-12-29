"""Shared v2 roadmap snapshot parser and current-list resolver (STY-184 D6, D7; STY-185 D5).

Extracted from `services/public_read.py` so `PublicReadService`, `GET …/snapshots/{snapshotId}`
and publish-time validation (`STY-185`) apply the exact same v2 schema checks, item page order,
list-entry resolution and closed `Unreadable` refusal reasons. `short_name` and `items[].id`
are required here (both migrations `0010` and `0011` write them), while `PublicReadService`'s
mapper continues omitting internal IDs and `short_name` from the public wire contract.
"""

from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from operator import itemgetter
from typing import Final, Protocol
from uuid import UUID

from pydantic import BaseModel, ConfigDict, ValidationError

from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS, RoadmapItemPlacement
from roadmaps_api.localised_text import LocalisedText, optional_text
from roadmaps_api.models import Category, Family, Organisation, Tag

# The roadmap snapshot schema version parsed and validated here
# (`sign_off_roadmap_change_set_internal` in migrations `0010` and `0011`).
ROADMAP_SNAPSHOT_VERSION: Final = 2


class Unreadable(StrEnum):
    """Why a stored roadmap snapshot cannot be mapped, in the refusal's log line."""

    SCHEMA_VERSION = "schema_version"
    CONTENT = "content"
    # A list entry it names that the tenant does not hold.
    LIST_ENTRY = "list_entry"


class UnreadableSnapshotError(Exception):
    """A stored snapshot the shared v2 parser or list resolver cannot map."""

    def __init__(self, reason: Unreadable, snapshot_id: UUID | None = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.snapshot_id = snapshot_id


class _SnapshotModel(BaseModel):
    """A part of a stored snapshot: fields beyond those read (e.g. `retired_at`) are ignored."""

    model_config = ConfigDict(extra="ignore", frozen=True)


class SnapshotItem(_SnapshotModel):
    """One item inside a v2 roadmap snapshot (`0010`/`0011`).

    An item's history reads its `change_summaries` rows as one too (STY-281), and those have
    no schema version: give a field added here a default, or older histories cannot be read.
    """

    id: UUID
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


class SnapshotProductDetails(_SnapshotModel):
    """What a comparison counts as product details, inside a v2 roadmap snapshot (EPC-032).

    Their history lists the saves that changed one of these fields, and reads the
    `change_summaries` row of the save that created the roadmap as one of these (STY-288):
    give a field added here a default, as for `SnapshotItem`.
    """

    title_en: str
    title_cy: str | None
    family_id: UUID | None
    category_id: UUID | None
    status_label_en: str | None
    status_label_cy: str | None
    product_lead: str | None
    vision_en: str | None
    vision_cy: str | None
    service_description_en: str | None
    service_description_cy: str | None


class RoadmapSnapshot(SnapshotProductDetails):
    """The v2 roadmap snapshot JSONB shape written by `sign_off_roadmap_change_set_internal`."""

    short_name: str
    slug: str
    last_updated: date | None
    items: list[SnapshotItem]


class SnapshotListReader(Protocol):
    """Loads a tenant's current list entries by ID (active or retired) in deterministic order."""

    def families(self, ids: Collection[UUID]) -> Sequence[Family]: ...
    def categories(self, ids: Collection[UUID]) -> Sequence[Category]: ...
    def tags(self, ids: Collection[UUID]) -> Sequence[Tag]: ...
    def organisations(self, ids: Collection[UUID]) -> Sequence[Organisation]: ...


@dataclass(frozen=True)
class ResolvedSnapshotItem:
    """One parsed snapshot item with current tenant tags and organisations in rank order."""

    id: UUID
    placement: RoadmapItemPlacement
    position: int
    title: LocalisedText
    description: LocalisedText | None
    expected_outcome: LocalisedText | None
    phase: LocalisedText | None
    details: LocalisedText | None
    tags: tuple[Tag, ...]
    organisations: tuple[Organisation, ...]


@dataclass(frozen=True)
class ResolvedRoadmapSnapshot:
    """One parsed v2 roadmap snapshot with current tenant list entries and page-ordered items."""

    short_name: str
    slug: str
    title: LocalisedText
    family: Family | None
    category: Category | None
    status_label: LocalisedText | None
    product_lead: str | None
    last_updated: date | None
    vision: LocalisedText | None
    service_description: LocalisedText | None
    items: tuple[ResolvedSnapshotItem, ...]


@dataclass(frozen=True)
class ResolvedSnapshotLists:
    """The current tenant list entries named by one or more snapshots; tags and orgs ranked."""

    families: Mapping[UUID, Family]
    categories: Mapping[UUID, Category]
    tags: Mapping[UUID, tuple[int, Tag]]
    organisations: Mapping[UUID, tuple[int, Organisation]]

    @classmethod
    def read(
        cls,
        reader: SnapshotListReader,
        snapshots: Iterable[RoadmapSnapshot],
    ) -> ResolvedSnapshotLists:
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
        return cls.read_entries(
            reader,
            family_ids=family_ids,
            category_ids=category_ids,
            tag_ids=tag_ids,
            organisation_ids=organisation_ids,
        )

    @classmethod
    def read_entries(
        cls,
        reader: SnapshotListReader,
        *,
        family_ids: Collection[UUID] = (),
        category_ids: Collection[UUID] = (),
        tag_ids: Collection[UUID] = (),
        organisation_ids: Collection[UUID] = (),
    ) -> ResolvedSnapshotLists:
        """The entries of the ids given, for a reader with no whole snapshot (STY-281)."""
        return cls(
            families={family.id: family for family in reader.families(family_ids)},
            categories={entry.id: entry for entry in reader.categories(category_ids)},
            tags={tag.id: (rank, tag) for rank, tag in enumerate(reader.tags(tag_ids))},
            organisations={
                entry.id: (rank, entry)
                for rank, entry in enumerate(reader.organisations(organisation_ids))
            },
        )

    def family(self, family_id: UUID | None) -> Family | None:
        if family_id is None:
            return None
        return _named(self.families, family_id)

    def category(self, category_id: UUID | None) -> Category | None:
        if category_id is None:
            return None
        return _named(self.categories, category_id)

    def item_tags(self, tag_ids: Iterable[UUID]) -> tuple[Tag, ...]:
        ranked = sorted((_named(self.tags, tag_id) for tag_id in set(tag_ids)), key=itemgetter(0))
        return tuple(tag for _, tag in ranked)

    def item_organisations(self, organisation_ids: Iterable[UUID]) -> tuple[Organisation, ...]:
        ranked = sorted(
            (_named(self.organisations, entry_id) for entry_id in set(organisation_ids)),
            key=itemgetter(0),
        )
        return tuple(entry for _, entry in ranked)


def _named[Entry](entries: Mapping[UUID, Entry], entry_id: UUID) -> Entry:
    """The entry a snapshot names: list entries are retired, never deleted."""
    entry = entries.get(entry_id)
    if entry is None:
        raise UnreadableSnapshotError(Unreadable.LIST_ENTRY)
    return entry


def _item_order(item: SnapshotItem) -> tuple[int, int]:
    """Page order: by placement as the roadmap shows them, then by position."""
    return ROADMAP_ITEM_PLACEMENTS.index(item.placement), item.position


def parse_roadmap_snapshot(
    schema_version: int,
    content: object,
    *,
    snapshot_id: UUID | None = None,
) -> RoadmapSnapshot:
    """Validates `schema_version == 2` and parses `content` into a `RoadmapSnapshot`."""
    if schema_version != ROADMAP_SNAPSHOT_VERSION:
        raise UnreadableSnapshotError(Unreadable.SCHEMA_VERSION, snapshot_id)
    try:
        return RoadmapSnapshot.model_validate(content)
    except ValidationError:
        raise UnreadableSnapshotError(Unreadable.CONTENT, snapshot_id) from None


def resolved_item(item: SnapshotItem, lists: ResolvedSnapshotLists) -> ResolvedSnapshotItem:
    return ResolvedSnapshotItem(
        id=item.id,
        placement=item.placement,
        position=item.position,
        title=LocalisedText(en=item.title_en, cy=item.title_cy),
        description=optional_text(item.description_en, item.description_cy),
        expected_outcome=optional_text(item.expected_outcome_en, item.expected_outcome_cy),
        phase=optional_text(item.phase_en, item.phase_cy),
        details=optional_text(item.details_en, item.details_cy),
        tags=lists.item_tags(item.tag_ids),
        organisations=lists.item_organisations(item.organisation_ids),
    )


def resolve_roadmap_snapshot(
    snapshot: RoadmapSnapshot,
    lists: ResolvedSnapshotLists,
    *,
    snapshot_id: UUID | None = None,
) -> ResolvedRoadmapSnapshot:
    """Resolves one parsed v2 snapshot's list references and orders its items in page order."""
    try:
        return ResolvedRoadmapSnapshot(
            short_name=snapshot.short_name,
            slug=snapshot.slug,
            title=LocalisedText(en=snapshot.title_en, cy=snapshot.title_cy),
            family=lists.family(snapshot.family_id),
            category=lists.category(snapshot.category_id),
            status_label=optional_text(snapshot.status_label_en, snapshot.status_label_cy),
            product_lead=snapshot.product_lead,
            last_updated=snapshot.last_updated,
            vision=optional_text(snapshot.vision_en, snapshot.vision_cy),
            service_description=optional_text(
                snapshot.service_description_en, snapshot.service_description_cy
            ),
            items=tuple(
                resolved_item(item, lists) for item in sorted(snapshot.items, key=_item_order)
            ),
        )
    except UnreadableSnapshotError as error:
        raise UnreadableSnapshotError(error.reason, snapshot_id) from None
