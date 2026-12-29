"""Service for a roadmap's histories: one item's (STY-281) and its product details' (STY-288).

Pages the saves that changed the thing, newest first, each with its saved version as
`GET …/snapshots` describes it and what it changed. Its `change_summaries` rows hold every
value, so no stored snapshot is parsed; tags, organisations, families and categories have
the names their lists hold today, as a snapshot preview's do (STY-281 D1).
"""

from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Annotated, Final, Literal, cast
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.item_placements import RoadmapItemPlacement
from roadmaps_api.localised_text import LocalisedText, optional_text
from roadmaps_api.repositories.roadmap_history import (
    ITEM,
    ITEM_ORGANISATION,
    ITEM_TAG,
    ReadChange,
    RoadmapHistoryRepository,
)
from roadmaps_api.repositories.roadmap_snapshots import ReadSnapshotsPage
from roadmaps_api.repositories.roadmaps import ReadRoadmap
from roadmaps_api.repositories.snapshot_lists import SnapshotListsRepository
from roadmaps_api.roadmap_snapshot import (
    ResolvedSnapshotLists,
    SnapshotItem,
    SnapshotProductDetails,
    resolved_item,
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
from roadmaps_api.services.roadmap_snapshots import (
    RoadmapSnapshotMetadata,
    SnapshotRoadmapItem,
    snapshot_metadata,
    snapshot_roadmap_item,
)

type ItemTextField = Literal["title", "description", "expectedOutcome", "phase", "details"]
type ProductTextField = Literal["title", "statusLabel", "vision", "serviceDescription"]
type TextLanguage = Literal["en", "cy"]

# The list entry's key in the value of a row that links an item to it.
_LINK_KEYS: Final = {ITEM_TAG: "tag_id", ITEM_ORGANISATION: "organisation_id"}
# Each text an item or the product details hold, by the name its two columns share before
# `_en` and `_cy`.
_ITEM_TEXTS: Final[Mapping[str, ItemTextField]] = {
    "title": "title",
    "description": "description",
    "expected_outcome": "expectedOutcome",
    "phase": "phase",
    "details": "details",
}
_PRODUCT_TEXTS: Final[Mapping[str, ProductTextField]] = {
    "title": "title",
    "status_label": "statusLabel",
    "vision": "vision",
    "service_description": "serviceDescription",
}


@dataclass(frozen=True)
class TextChange[Field]:
    """One language of a text, before and after a save; `None` where it had none.

    `had_welsh` is whether the text had Welsh before or after the save, as a reader is told
    which language changed only where it has both (EPC-032 _Words_, STY-281 D6).
    """

    field: Field
    language: TextLanguage
    before: str | None
    after: str | None
    had_welsh: bool


@dataclass(frozen=True)
class PlacementChange:
    before: RoadmapItemPlacement
    after: RoadmapItemPlacement


@dataclass(frozen=True)
class EntriesChange[Entry]:
    """The list entries a save gave an item and took from it."""

    added: tuple[Entry, ...]
    removed: tuple[Entry, ...]


@dataclass(frozen=True)
class ItemAdded:
    """The item as the save that added it left it."""

    item: SnapshotRoadmapItem


@dataclass(frozen=True)
class ItemRemoved:
    """The item as it was just before the save that removed it."""

    item: SnapshotRoadmapItem


@dataclass(frozen=True)
class ItemEdited:
    """What a save changed on an item it kept: at least one of these."""

    texts: tuple[TextChange[ItemTextField], ...]
    placement: PlacementChange | None
    tags: EntriesChange[RoadmapTag]
    organisations: EntriesChange[RoadmapOrganisation]


type ItemChange = ItemAdded | ItemRemoved | ItemEdited


@dataclass(frozen=True)
class ProductDetails:
    """What a comparison counts as product details: never **Last updated** or the short name."""

    title: LocalisedText
    family: RoadmapFamily | None
    category: RoadmapCategory | None
    status_label: LocalisedText | None
    product_lead: str | None
    vision: LocalisedText | None
    service_description: LocalisedText | None


@dataclass(frozen=True)
class ValueChange[Value]:
    """A value that has no language, before and after a save; `None` where there was none."""

    before: Value | None
    after: Value | None


@dataclass(frozen=True)
class ProductDetailsCreated:
    """The product details as the save that created the roadmap left them."""

    details: ProductDetails


@dataclass(frozen=True)
class ProductDetailsEdited:
    """What a save changed on the product details: at least one of these."""

    texts: tuple[TextChange[ProductTextField], ...]
    family: ValueChange[RoadmapFamily] | None
    category: ValueChange[RoadmapCategory] | None
    product_lead: ValueChange[str] | None


type ProductDetailsChange = ProductDetailsCreated | ProductDetailsEdited


@dataclass(frozen=True)
class HistorySave[Change]:
    """A save that changed the thing: its saved version, and what it changed."""

    snapshot: RoadmapSnapshotMetadata
    change: Change


@dataclass(frozen=True)
class HistoryPage[Change]:
    """One page of a thing's saves, newest first, and the next cursor, if more exist."""

    saves: tuple[HistorySave[Change], ...]
    next_before_revision: int | None


def _linked_ids(
    changes: Iterable[ReadChange], entity_type: str, action: str | None = None
) -> frozenset[UUID]:
    """The list entries the rows link to an item or unlink from it, or only one of the two."""
    return frozenset(
        UUID((change.new_value or change.old_value)[_LINK_KEYS[entity_type]])
        for change in changes
        if change.entity_type == entity_type and action in {None, change.action}
    )


def _whole_item(
    item_id: UUID,
    row: ReadChange,
    links: Sequence[ReadChange],
    lists: ResolvedSnapshotLists,
) -> SnapshotRoadmapItem:
    """An item added or removed, with the links added or removed with it."""
    content = SnapshotItem.model_validate(
        {
            **(row.new_value or row.old_value),
            "id": item_id,
            "tag_ids": list(_linked_ids(links, ITEM_TAG, row.action)),
            "organisation_ids": list(_linked_ids(links, ITEM_ORGANISATION, row.action)),
        }
    )
    return snapshot_roadmap_item(resolved_item(content, lists))


def _welsh_after(welsh: frozenset[str], rows: Iterable[ReadChange]) -> frozenset[str]:
    """The Welsh columns that hold text once `rows` are written, in order, over `welsh`.

    `rows` are of one thing alone, whose links hold no text. An adding starts afresh, so an
    item removed and then added back with its id keeps none of the Welsh it had before.
    """
    held = set(welsh)
    for row in rows:
        if row.entity_type in _LINK_KEYS:
            continue
        if row.action == "added":
            held = {column for column, text in row.new_value.items() if text is not None}
        elif row.field is not None and row.new_value is None:
            held.discard(row.field)
        elif row.field is not None:
            held.add(row.field)
    return frozenset(column for column in held if column.endswith("_cy"))


def _text_changes[Field](
    rows: Sequence[ReadChange], fields: Mapping[str, Field], welsh_before: frozenset[str]
) -> tuple[TextChange[Field], ...]:
    """The rows' changes to the texts of `fields`, in the order written, English first."""
    # A Welsh column that changed held text before the save or holds it after.
    welsh = welsh_before.union(row.field for row in rows if row.field is not None)
    texts: list[TextChange[Field]] = []
    for row in rows:
        stem, _, language = (row.field or "").rpartition("_")
        if (field := fields.get(stem)) is not None:
            texts.append(
                TextChange(
                    field=field,
                    language=cast("TextLanguage", language),
                    before=row.old_value,
                    after=row.new_value,
                    had_welsh=f"{stem}_cy" in welsh,
                )
            )
    return tuple(texts)


def _item_change(
    item_id: UUID,
    changes: Sequence[ReadChange],
    lists: ResolvedSnapshotLists,
    welsh_before: frozenset[str],
) -> ItemChange:
    """One save's rows, the item's own and its links', as the change they make together.

    A save adds an item, removes it or keeps it, never two of these (`roadmap_merge.merge`).
    """
    rows = [change for change in changes if change.entity_type == ITEM]
    for row in rows:
        if row.action == "added":
            return ItemAdded(_whole_item(item_id, row, changes, lists))
        if row.action == "removed":
            return ItemRemoved(_whole_item(item_id, row, changes, lists))

    def tags(action: str) -> tuple[RoadmapTag, ...]:
        ids = _linked_ids(changes, ITEM_TAG, action)
        return tuple(tag_entry(tag) for tag in lists.item_tags(ids))

    def organisations(action: str) -> tuple[RoadmapOrganisation, ...]:
        ids = _linked_ids(changes, ITEM_ORGANISATION, action)
        return tuple(organisation_entry(entry) for entry in lists.item_organisations(ids))

    moves = [row for row in rows if row.field == "placement"]
    return ItemEdited(
        texts=_text_changes(rows, _ITEM_TEXTS, welsh_before),
        placement=PlacementChange(moves[0].old_value, moves[0].new_value) if moves else None,
        tags=EntriesChange(added=tags("added"), removed=tags("removed")),
        organisations=EntriesChange(added=organisations("added"), removed=organisations("removed")),
    )


def _choice_ids(changes: Iterable[ReadChange], column: str) -> frozenset[UUID]:
    """The families or categories the rows name, `column` holding their ids."""
    named: set[str | None] = set()
    for change in changes:
        if change.action == "added":
            named.add(change.new_value[column])
        elif change.field == column:
            named.update((change.old_value, change.new_value))
    return frozenset(UUID(entry_id) for entry_id in named if entry_id is not None)


def _family(family_id: UUID | None, lists: ResolvedSnapshotLists) -> RoadmapFamily | None:
    entry = lists.family(family_id)
    return None if entry is None else family_entry(entry)


def _category(category_id: UUID | None, lists: ResolvedSnapshotLists) -> RoadmapCategory | None:
    entry = lists.category(category_id)
    return None if entry is None else category_entry(entry)


def _whole_product_details(row: ReadChange, lists: ResolvedSnapshotLists) -> ProductDetails:
    """The product details of the row of the save that created the roadmap."""
    content = SnapshotProductDetails.model_validate(row.new_value)
    return ProductDetails(
        title=LocalisedText(en=content.title_en, cy=content.title_cy),
        family=_family(content.family_id, lists),
        category=_category(content.category_id, lists),
        status_label=optional_text(content.status_label_en, content.status_label_cy),
        product_lead=content.product_lead,
        vision=optional_text(content.vision_en, content.vision_cy),
        service_description=optional_text(
            content.service_description_en, content.service_description_cy
        ),
    )


def _product_details_change(
    rows: Sequence[ReadChange], lists: ResolvedSnapshotLists, welsh_before: frozenset[str]
) -> ProductDetailsChange:
    """One save's rows as the change they make together: a roadmap is never deleted."""
    for row in rows:
        if row.action == "added":
            return ProductDetailsCreated(_whole_product_details(row, lists))

    changed = {row.field: row for row in rows}

    def value_change[Value](
        column: str, value_of: Callable[[str], Value | None]
    ) -> ValueChange[Value] | None:
        if (row := changed.get(column)) is None:
            return None
        before, after = (
            None if value is None else value_of(value) for value in (row.old_value, row.new_value)
        )
        return ValueChange(before, after)

    return ProductDetailsEdited(
        texts=_text_changes(rows, _PRODUCT_TEXTS, welsh_before),
        family=value_change("family_id", lambda value: _family(UUID(value), lists)),
        category=value_change("category_id", lambda value: _category(UUID(value), lists)),
        product_lead=value_change("product_lead", str),
    )


def _history_page[Change](
    history: RoadmapHistoryRepository,
    roadmap: ReadRoadmap,
    page: ReadSnapshotsPage,
    changes: Iterable[ReadChange],
    change_of: Callable[[Sequence[ReadChange], frozenset[str]], Change],
) -> HistoryPage[Change]:
    """The page's saves, each as `change_of` its rows and the Welsh columns held before it."""
    if not page.snapshots:
        return HistoryPage(saves=(), next_before_revision=None)
    rows: defaultdict[UUID, list[ReadChange]] = defaultdict(list)
    for change in changes:
        rows[change.snapshot_id].append(change)
    # Oldest first, to carry which texts have Welsh from each save to the next: a save that
    # changes any Welsh is on the page, as it changes the thing.
    welsh = _welsh_after(frozenset(), history.welsh_changes_before(page.snapshots[-1].revision))
    saves: list[HistorySave[Change]] = []
    for snapshot in reversed(page.snapshots):
        saves.append(
            HistorySave(
                snapshot=snapshot_metadata(snapshot, roadmap),
                change=change_of(rows[snapshot.id], welsh),
            )
        )
        welsh = _welsh_after(welsh, rows[snapshot.id])
    return HistoryPage(saves=tuple(reversed(saves)), next_before_revision=page.next_before_revision)


class RoadmapHistoryService:
    """Reads the saves that changed part of a roadmap, for any member of its organisation.

    Each read is one `REPEATABLE READ READ ONLY` transaction. A missing, foreign-tenant or
    retired roadmap the caller may not edit answers `404` before its history is looked up.
    """

    def list_item_saves(
        self,
        tenant: TenantContext,
        roadmap_id: UUID,
        item_id: UUID,
        *,
        limit: int,
        before_revision: int | None,
    ) -> HistoryPage[ItemChange]:
        """Pages the item's saves; an item the roadmap never held answers `404`."""
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            roadmap = readable_roadmap(session, tenant, roadmap_id)
            history = RoadmapHistoryRepository.of_item(
                session, tenant.tenant_id, roadmap_id, item_id
            )
            if not history.has_any():
                raise ApiError(ErrorCode.NOT_FOUND)
            page = history.list_saves(limit=limit, before_revision=before_revision)
            changes = history.changes([snapshot.id for snapshot in page.snapshots])
            lists = ResolvedSnapshotLists.read_entries(
                SnapshotListsRepository(session, tenant.tenant_id),
                tag_ids=_linked_ids(changes, ITEM_TAG),
                organisation_ids=_linked_ids(changes, ITEM_ORGANISATION),
            )
            return _history_page(
                history,
                roadmap,
                page,
                changes,
                lambda rows, welsh: _item_change(item_id, rows, lists, welsh),
            )

    def list_product_details_saves(
        self,
        tenant: TenantContext,
        roadmap_id: UUID,
        *,
        limit: int,
        before_revision: int | None,
    ) -> HistoryPage[ProductDetailsChange]:
        """Pages the product details' saves, back to the one that created the roadmap."""
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            roadmap = readable_roadmap(session, tenant, roadmap_id)
            history = RoadmapHistoryRepository.of_product_details(
                session, tenant.tenant_id, roadmap_id
            )
            page = history.list_saves(limit=limit, before_revision=before_revision)
            changes = history.changes([snapshot.id for snapshot in page.snapshots])
            lists = ResolvedSnapshotLists.read_entries(
                SnapshotListsRepository(session, tenant.tenant_id),
                family_ids=_choice_ids(changes, "family_id"),
                category_ids=_choice_ids(changes, "category_id"),
            )
            return _history_page(
                history,
                roadmap,
                page,
                changes,
                lambda rows, welsh: _product_details_change(rows, lists, welsh),
            )


def get_roadmap_history_service() -> RoadmapHistoryService:
    return RoadmapHistoryService()


RoadmapHistorySvc = Annotated[RoadmapHistoryService, Depends(get_roadmap_history_service)]
