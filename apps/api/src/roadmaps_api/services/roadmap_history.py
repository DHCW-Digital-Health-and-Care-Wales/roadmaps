"""Service for `GET …/roadmaps/{roadmapId}/items/{itemId}/history` (STY-281).

Pages the saves that changed one item, newest first, each with its saved version as
`GET …/snapshots` describes it and what it changed. The item's own `change_summaries` rows
hold every value, so no stored snapshot is parsed; tags and organisations have the names
their lists hold today, as a snapshot preview's do (STY-281 D1).
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Annotated, Final, Literal, cast
from uuid import UUID

from fastapi import Depends

from roadmaps_api.authz import TenantContext
from roadmaps_api.database import begin_one_snapshot
from roadmaps_api.errors import ApiError, ErrorCode
from roadmaps_api.item_placements import RoadmapItemPlacement
from roadmaps_api.repositories.roadmap_history import (
    ITEM,
    ITEM_ORGANISATION,
    ITEM_TAG,
    ReadItemChange,
    RoadmapHistoryRepository,
)
from roadmaps_api.repositories.snapshot_lists import SnapshotListsRepository
from roadmaps_api.roadmap_snapshot import ResolvedSnapshotLists, SnapshotItem, resolved_item
from roadmaps_api.services.edit_rights import readable_roadmap
from roadmaps_api.services.lists import (
    RoadmapOrganisation,
    RoadmapTag,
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
type TextLanguage = Literal["en", "cy"]

# The list entry's key in the value of a row that links an item to it.
_LINK_KEYS: Final = {ITEM_TAG: "tag_id", ITEM_ORGANISATION: "organisation_id"}
# Each text an item holds, by the name its two columns share before `_en` and `_cy`.
_TEXT_FIELDS: Final[Mapping[str, ItemTextField]] = {
    "title": "title",
    "description": "description",
    "expected_outcome": "expectedOutcome",
    "phase": "phase",
    "details": "details",
}


@dataclass(frozen=True)
class TextChange:
    """One language of a text, before and after a save; `None` where it had none.

    `had_welsh` is whether the text had Welsh before or after the save, as a reader is told
    which language changed only where it has both (EPC-032 _Words_, STY-281 D6).
    """

    field: ItemTextField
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

    texts: tuple[TextChange, ...]
    placement: PlacementChange | None
    tags: EntriesChange[RoadmapTag]
    organisations: EntriesChange[RoadmapOrganisation]


type ItemChange = ItemAdded | ItemRemoved | ItemEdited


@dataclass(frozen=True)
class ItemSave:
    """A save that changed the item: its saved version, and what it changed."""

    snapshot: RoadmapSnapshotMetadata
    change: ItemChange


@dataclass(frozen=True)
class ItemHistoryPage:
    """One page of an item's saves, newest first, and the next cursor, if more exist."""

    saves: tuple[ItemSave, ...]
    next_before_revision: int | None


def _linked_ids(
    changes: Iterable[ReadItemChange], entity_type: str, action: str | None = None
) -> frozenset[UUID]:
    """The list entries the rows link to an item or unlink from it, or only one of the two."""
    return frozenset(
        UUID((change.new_value or change.old_value)[_LINK_KEYS[entity_type]])
        for change in changes
        if change.entity_type == entity_type and action in {None, change.action}
    )


def _whole_item(
    item_id: UUID,
    row: ReadItemChange,
    links: Sequence[ReadItemChange],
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


def _welsh_after(welsh: frozenset[str], rows: Iterable[ReadItemChange]) -> frozenset[str]:
    """The Welsh columns that hold text once `rows` are written, in order, over `welsh`.

    `rows` are of one thing alone, the item, never its links.

    An adding starts afresh, so an item removed and then added back with its id keeps none
    of the Welsh it had before.
    """
    held = set(welsh)
    for row in rows:
        if row.action == "added":
            held = {column for column, text in row.new_value.items() if text is not None}
        elif row.field is not None and row.new_value is None:
            held.discard(row.field)
        elif row.field is not None:
            held.add(row.field)
    return frozenset(column for column in held if column.endswith("_cy"))


def _text_changes(
    rows: Sequence[ReadItemChange], welsh_before: frozenset[str]
) -> tuple[TextChange, ...]:
    """The rows' text changes, in the order an item holds its texts, English first."""
    # A Welsh column that changed held text before the save or holds it after.
    welsh = welsh_before.union(row.field for row in rows if row.field is not None)
    texts: list[TextChange] = []
    for row in rows:
        stem, _, language = (row.field or "").rpartition("_")
        if (field := _TEXT_FIELDS.get(stem)) is not None:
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
    rows: Sequence[ReadItemChange],
    links: Sequence[ReadItemChange],
    lists: ResolvedSnapshotLists,
    welsh_before: frozenset[str],
) -> ItemChange:
    """One save's rows, the item's own and its links', as the change they make together.

    A save adds an item, removes it or keeps it, never two of these (`roadmap_merge.merge`).
    """
    for row in rows:
        if row.action == "added":
            return ItemAdded(_whole_item(item_id, row, links, lists))
        if row.action == "removed":
            return ItemRemoved(_whole_item(item_id, row, links, lists))

    def tags(action: str) -> tuple[RoadmapTag, ...]:
        ids = _linked_ids(links, ITEM_TAG, action)
        return tuple(tag_entry(tag) for tag in lists.item_tags(ids))

    def organisations(action: str) -> tuple[RoadmapOrganisation, ...]:
        ids = _linked_ids(links, ITEM_ORGANISATION, action)
        return tuple(organisation_entry(entry) for entry in lists.item_organisations(ids))

    moves = [row for row in rows if row.field == "placement"]
    return ItemEdited(
        texts=_text_changes(rows, welsh_before),
        placement=PlacementChange(moves[0].old_value, moves[0].new_value) if moves else None,
        tags=EntriesChange(added=tags("added"), removed=tags("removed")),
        organisations=EntriesChange(added=organisations("added"), removed=organisations("removed")),
    )


class RoadmapHistoryService:
    """Reads the saves that changed a roadmap's item, for any member of its organisation."""

    def list_item_saves(
        self,
        tenant: TenantContext,
        roadmap_id: UUID,
        item_id: UUID,
        *,
        limit: int,
        before_revision: int | None,
    ) -> ItemHistoryPage:
        """Pages the item's saves in one `REPEATABLE READ READ ONLY` transaction.

        A missing, foreign-tenant or retired roadmap the caller may not edit answers `404`
        before the item is looked up, and so does an item the roadmap never held.
        """
        with tenant.open_session() as session:
            begin_one_snapshot(session)
            roadmap = readable_roadmap(session, tenant, roadmap_id)
            history = RoadmapHistoryRepository(session, tenant.tenant_id)
            if not history.held_item(roadmap_id, item_id):
                raise ApiError(ErrorCode.NOT_FOUND)
            page = history.list_item_saves(
                roadmap_id, item_id, limit=limit, before_revision=before_revision
            )
            if not page.snapshots:
                return ItemHistoryPage(saves=(), next_before_revision=None)
            changes = history.item_changes(
                roadmap_id, item_id, [snapshot.id for snapshot in page.snapshots]
            )
            lists = ResolvedSnapshotLists.read_entries(
                SnapshotListsRepository(session, tenant.tenant_id),
                tag_ids=_linked_ids(changes, ITEM_TAG),
                organisation_ids=_linked_ids(changes, ITEM_ORGANISATION),
            )
            rows: defaultdict[UUID, list[ReadItemChange]] = defaultdict(list)
            links: defaultdict[UUID, list[ReadItemChange]] = defaultdict(list)
            for change in changes:
                (rows if change.entity_type == ITEM else links)[change.snapshot_id].append(change)
            # Oldest first, to carry which texts have Welsh from each save to the next: a
            # save that changes any Welsh is on the page, as it changes the item.
            welsh = _welsh_after(
                frozenset(),
                history.welsh_changes_before(roadmap_id, item_id, page.snapshots[-1].revision),
            )
            saves: list[ItemSave] = []
            for snapshot in reversed(page.snapshots):
                saves.append(
                    ItemSave(
                        snapshot=snapshot_metadata(snapshot, roadmap),
                        change=_item_change(
                            item_id, rows[snapshot.id], links[snapshot.id], lists, welsh
                        ),
                    )
                )
                welsh = _welsh_after(welsh, rows[snapshot.id])
            return ItemHistoryPage(
                saves=tuple(reversed(saves)), next_before_revision=page.next_before_revision
            )


def get_roadmap_history_service() -> RoadmapHistoryService:
    return RoadmapHistoryService()


RoadmapHistorySvc = Annotated[RoadmapHistoryService, Depends(get_roadmap_history_service)]
