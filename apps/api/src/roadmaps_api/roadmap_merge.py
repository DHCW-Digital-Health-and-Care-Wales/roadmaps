"""A scratch's edits merged three ways with its roadmap's draft (STY-145, STY-146, ADR-012).

A save (`STY-147`) reads the roadmap's draft under its lock and merges the caller's scratch
into it: each edited field against the `base` it was edited from, each removal against the
item as loaded (its `baseline`), as the editor's `planRoadmapPublish` publishes pending
edits over a fresh read of a spreadsheet (ADR-012 _Finding what to write_, ADR-015
_EPC-026 amendments_). The fixture `fixtures/roadmap-merge/vectors.json` holds the two to
the same cases.

Pure: it reads no database and imports no framework, which import-linter holds
(`pyproject.toml`). A field's values are compared exactly as read, never trimmed, a base
as the scratch kept it and a value as the scratch normalised it (`scratch_payload.py`):
details as canonical hyphen-per-level text, tags and organisations as unordered sets of
ids. A placement's items are its draft items in position order, and a merge that writes
gives each placement whose items change its whole sequence, to number from 1 (`STY-146`).
"""

from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date
from typing import Final, Literal, Protocol
from uuid import UUID

from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.localised_text import LocalisedText

# A roadmap's or an item's field a scratch edits, as the scratch names it.
type RoadmapField = Literal[
    "title",
    "statusLabel",
    "productLead",
    "vision",
    "serviceDescription",
    "familyId",
    "categoryId",
    "lastUpdated",
]
type ItemField = Literal[
    "title",
    "description",
    "expectedOutcome",
    "phase",
    "placement",
    "tagIds",
    "organisationIds",
    "details",
]
# A field's value: English text or a placement, an id, a date, a set of ids, or none.
type FieldValue = str | UUID | date | frozenset[UUID] | None

# The optional English fields whose Welsh a save clears with them (STY-147 D4).
_WELSH_CLEARED_ROADMAP_FIELDS: Final[frozenset[RoadmapField]] = frozenset(
    {"statusLabel", "vision", "serviceDescription"}
)
_WELSH_CLEARED_ITEM_FIELDS: Final[frozenset[ItemField]] = frozenset(
    {"description", "expectedOutcome", "phase", "details"}
)


@dataclass(frozen=True)
class FieldChange[T: FieldValue]:
    """A field edited from `base`, the value it held when loaded, to `value`."""

    base: T
    value: T


@dataclass(frozen=True)
class LastUpdatedChange(FieldChange[date | None]):
    """The roadmap's `Last updated`; `overwrite` sets it over whatever it holds when saved.

    "Mark as updated today" (STY-036): the one change that is never a conflict.
    """

    overwrite: bool = False


@dataclass(frozen=True)
class RoadmapFieldChanges:
    """The roadmap's English fields a scratch edits; `None` is a field not edited."""

    title: FieldChange[str] | None = None
    status_label: FieldChange[str | None] | None = None
    product_lead: FieldChange[str | None] | None = None
    vision: FieldChange[str | None] | None = None
    service_description: FieldChange[str | None] | None = None
    family_id: FieldChange[UUID | None] | None = None
    category_id: FieldChange[UUID | None] | None = None
    last_updated: LastUpdatedChange | None = None


@dataclass(frozen=True)
class ItemFieldChanges:
    """An item's English fields a scratch edits; `None` is a field not edited."""

    title: FieldChange[str] | None = None
    description: FieldChange[str | None] | None = None
    expected_outcome: FieldChange[str | None] | None = None
    phase: FieldChange[str | None] | None = None
    placement: FieldChange[str] | None = None
    tag_ids: FieldChange[frozenset[UUID]] | None = None
    organisation_ids: FieldChange[frozenset[UUID]] | None = None
    details: FieldChange[str | None] | None = None


@dataclass(frozen=True)
class ItemChange:
    """An item's edited fields."""

    item_id: UUID
    fields: ItemFieldChanges


@dataclass(frozen=True)
class ItemContent:
    """All an item holds but its id and position, English and Welsh.

    Optional text is `None` when it has no English; details are canonical text.
    """

    placement: str
    title: LocalisedText
    description: LocalisedText | None = None
    expected_outcome: LocalisedText | None = None
    phase: LocalisedText | None = None
    details: LocalisedText | None = None
    tag_ids: frozenset[UUID] = frozenset()
    organisation_ids: frozenset[UUID] = frozenset()


@dataclass(frozen=True)
class ItemRemoval:
    """An item removed, with all it held when loaded (ADR-012 _STY-070_)."""

    item_id: UUID
    baseline: ItemContent


@dataclass(frozen=True)
class NewItem:
    """An item added, with the id the editor made for it and its English fields."""

    id: UUID
    placement: str
    title: str
    description: str | None = None
    expected_outcome: str | None = None
    phase: str | None = None
    details: str | None = None
    tag_ids: frozenset[UUID] = frozenset()
    organisation_ids: frozenset[UUID] = frozenset()


@dataclass(frozen=True)
class PlacementOrder:
    """A placement reordered: its items as loaded (`base`) and as the caller left them.

    ADR-012 _STY-050 amendments_: one value, compared whole.
    """

    placement: str
    base: tuple[UUID, ...]
    items: tuple[UUID, ...]


@dataclass(frozen=True)
class ScratchChanges:
    """A scratch's edits to one roadmap: its fields, items', new items, orders and removals.

    Items moved to another placement come in the order they were moved (STY-051 D3). As
    the scratch holds them, no two new items share an id and no two orders a placement.
    """

    roadmap: RoadmapFieldChanges = field(default_factory=RoadmapFieldChanges)
    items: tuple[ItemChange, ...] = ()
    new_items: tuple[NewItem, ...] = ()
    orders: tuple[PlacementOrder, ...] = ()
    removals: tuple[ItemRemoval, ...] = ()


@dataclass(frozen=True)
class DraftRoadmap:
    """The roadmap's fields as its draft holds them, English only; `None` is none."""

    title: str
    status_label: str | None = None
    product_lead: str | None = None
    vision: str | None = None
    service_description: str | None = None
    family_id: UUID | None = None
    category_id: UUID | None = None
    last_updated: date | None = None


@dataclass(frozen=True)
class DraftItem:
    """An item of the roadmap's draft."""

    id: UUID
    content: ItemContent


@dataclass(frozen=True)
class Draft:
    """The roadmap's draft as read under its lock: its fields and its items.

    The items of each placement come in their position order.
    """

    roadmap: DraftRoadmap
    items: tuple[DraftItem, ...] = ()


@dataclass(frozen=True)
class RoadmapFieldWrite:
    """A roadmap field to write: `value`, `None` to clear it."""

    field: RoadmapField
    value: FieldValue

    @property
    def clears_welsh(self) -> bool:
        """Whether the write clears an optional English field, whose Welsh goes with it."""
        return self.value is None and self.field in _WELSH_CLEARED_ROADMAP_FIELDS


@dataclass(frozen=True)
class ItemFieldWrite:
    """An item's field to write: `value`, `None` to clear it, a set of ids to replace one."""

    item_id: UUID
    field: ItemField
    value: FieldValue

    @property
    def clears_welsh(self) -> bool:
        """Whether the write clears an optional English field, whose Welsh goes with it."""
        return self.value is None and self.field in _WELSH_CLEARED_ITEM_FIELDS


@dataclass(frozen=True)
class RoadmapFieldConflict:
    """A roadmap field someone else changed since its base: only the value it holds now.

    Never the scratch's `base` or `value` (ADR-017 _STY-130 and STY-132 amendments_).
    """

    field: RoadmapField
    current: FieldValue


@dataclass(frozen=True)
class ItemFieldConflict:
    """An item's field someone else changed since its base: only the value it holds now."""

    item_id: UUID
    field: ItemField
    current: FieldValue


@dataclass(frozen=True)
class RemovalConflict:
    """An item removed that someone else changed since it was loaded: all it holds now.

    Not which fields changed: the caller compares (STY-145 D3).
    """

    item_id: UUID
    current: ItemContent


@dataclass(frozen=True)
class OrderConflictItem:
    """An item a placement in an order conflict holds now: its id and bilingual title."""

    item_id: UUID
    title: LocalisedText


@dataclass(frozen=True)
class OrderConflict:
    """A placement whose items someone else changed since its order's base.

    Only the items it holds now, in order: never the scratch's `base` or `items` (STY-146
    D2).
    """

    placement: str
    current: tuple[OrderConflictItem, ...]


@dataclass(frozen=True)
class PlacementPositions:
    """A placement's items once merged, in order: each at a position from 1 up, no gaps."""

    placement: str
    item_ids: tuple[UUID, ...]

    @property
    def positions(self) -> tuple[tuple[UUID, int], ...]:
        """Each item with its position: the first 1, then each one more."""
        return tuple((item_id, at) for at, item_id in enumerate(self.item_ids, start=1))


@dataclass(frozen=True)
class MergeWrites:
    """A merge with something to write: fields, deletes, new items and positions.

    `placements` holds only those whose items change, in their page order.
    """

    roadmap: tuple[RoadmapFieldWrite, ...] = ()
    items: tuple[ItemFieldWrite, ...] = ()
    removals: tuple[UUID, ...] = ()
    new_items: tuple[NewItem, ...] = ()
    placements: tuple[PlacementPositions, ...] = ()


@dataclass(frozen=True)
class MergeConverged:
    """A merge with nothing to write: the draft already holds every edit."""


@dataclass(frozen=True)
class MergeRefused:
    """A merge that writes nothing: an edit or removal conflicts, or an edited item is gone.

    An item removed that the draft no longer holds is removed already, never missing.
    """

    roadmap_conflicts: tuple[RoadmapFieldConflict, ...] = ()
    item_conflicts: tuple[ItemFieldConflict, ...] = ()
    order_conflicts: tuple[OrderConflict, ...] = ()
    removal_conflicts: tuple[RemovalConflict, ...] = ()
    missing_item_ids: tuple[UUID, ...] = ()


type MergeOutcome = MergeWrites | MergeConverged | MergeRefused


def _english(text: LocalisedText | None) -> str | None:
    return None if text is None else text.en


# The value an item holds for each field a scratch edits: its English for text.
_ITEM_VALUES: Final[dict[ItemField, Callable[[ItemContent], FieldValue]]] = {
    "title": lambda content: content.title.en,
    "description": lambda content: _english(content.description),
    "expectedOutcome": lambda content: _english(content.expected_outcome),
    "phase": lambda content: _english(content.phase),
    "placement": lambda content: content.placement,
    "tagIds": lambda content: content.tag_ids,
    "organisationIds": lambda content: content.organisation_ids,
    "details": lambda content: _english(content.details),
}


def merge_scratch(draft: Draft, scratch: ScratchChanges) -> MergeOutcome:
    """What saving `scratch` over `draft` writes, all or nothing.

    Each edited field is written unless its value is its base (no edit), the draft holds
    the value already (converged, whoever wrote it) or holds another than the base
    (a conflict), but for `Last updated` set with `overwrite`. An item's edits are left
    beneath its removal; an edited item the draft no longer holds is missing. A removed
    item is deleted unless the draft holds anything else of it than its baseline, in either
    language (a conflict), and is removed already when the draft no longer holds it. A new
    item is written unless the draft holds its id, which an earlier save of it left. Any
    conflict or missing item refuses the whole; a merge writing nothing has converged.

    A reordered placement is in conflict unless the draft holds its items in its order's
    base, bar any edited or removed item gone already, or in the order it is to take
    (converged). A placement's items once merged are those it holds, bar any removed or
    moved out, then those moved in, in the order moved, then its new items: in its
    order's sequence when reordered, the rest after them (ADR-012 _STY-050_, _STY-051_).

    Raises `ValueError` for two new items with one id, which a scratch never holds.
    """
    if len({new_item.id for new_item in scratch.new_items}) != len(scratch.new_items):
        message = "A scratch never holds two new items with one id."
        raise ValueError(message)
    read = {item.id: item.content for item in draft.items}
    removing = frozenset(removal.item_id for removal in scratch.removals)
    roadmap_writes, roadmap_conflicts = _merge_roadmap(scratch.roadmap, draft.roadmap)
    item_writes, item_conflicts, missing_item_ids = _merge_items(scratch.items, read, removing)
    removals, removal_conflicts = _merge_removals(scratch.removals, read)
    new_items = tuple(new_item for new_item in scratch.new_items if new_item.id not in read)
    layout = _Layout(
        read,
        moved_to=_moves(scratch.items, read, removing),
        deleted=frozenset(removals),
        new_items=new_items,
    )
    gone = removing.difference(read)
    order_conflicts = _merge_orders(scratch.orders, layout, gone.union(missing_item_ids))
    if (
        roadmap_conflicts
        or item_conflicts
        or order_conflicts
        or removal_conflicts
        or missing_item_ids
    ):
        return MergeRefused(
            roadmap_conflicts=roadmap_conflicts,
            item_conflicts=item_conflicts,
            order_conflicts=order_conflicts,
            removal_conflicts=removal_conflicts,
            missing_item_ids=missing_item_ids,
        )
    placements = _placement_positions(scratch.orders, layout)
    if not (roadmap_writes or item_writes or removals or new_items or placements):
        return MergeConverged()
    return MergeWrites(
        roadmap=roadmap_writes,
        items=item_writes,
        removals=removals,
        new_items=new_items,
        placements=placements,
    )


def _merge_roadmap(
    changes: RoadmapFieldChanges, roadmap: DraftRoadmap
) -> tuple[tuple[RoadmapFieldWrite, ...], tuple[RoadmapFieldConflict, ...]]:
    """The roadmap's fields to write, and those in conflict."""
    writes: list[RoadmapFieldWrite] = []
    conflicts: list[RoadmapFieldConflict] = []
    for name, change, current in _roadmap_fields(changes, roadmap):
        overwrite = isinstance(change, LastUpdatedChange) and change.overwrite
        verdict = _verdict(change, current, overwrite=overwrite)
        if verdict == "write":
            writes.append(RoadmapFieldWrite(name, change.value))
        elif verdict == "conflict":
            conflicts.append(RoadmapFieldConflict(name, current))
    return tuple(writes), tuple(conflicts)


def _merge_items(
    items: tuple[ItemChange, ...], read: Mapping[UUID, ItemContent], removing: frozenset[UUID]
) -> tuple[tuple[ItemFieldWrite, ...], tuple[ItemFieldConflict, ...], tuple[UUID, ...]]:
    """The items' fields to write, those in conflict, and the edited items `read` lacks.

    An item's edits wait beneath its removal (`removing`, ADR-012 _STY-070_), and an item
    none of whose edits changes its field is no edit, so neither is missing.
    """
    writes: list[ItemFieldWrite] = []
    conflicts: list[ItemFieldConflict] = []
    missing: list[UUID] = []
    for item_change in items:
        if item_change.item_id in removing:
            continue
        edited = [
            (name, change)
            for name, change in _item_fields(item_change.fields)
            if change.value != change.base
        ]
        if not edited:
            continue
        content = read.get(item_change.item_id)
        if content is None:
            missing.append(item_change.item_id)
            continue
        for name, change in edited:
            current = _ITEM_VALUES[name](content)
            verdict = _verdict(change, current)
            if verdict == "write":
                writes.append(ItemFieldWrite(item_change.item_id, name, change.value))
            elif verdict == "conflict":
                conflicts.append(ItemFieldConflict(item_change.item_id, name, current))
    return tuple(writes), tuple(conflicts), tuple(missing)


def _merge_removals(
    removals: tuple[ItemRemoval, ...], read: Mapping[UUID, ItemContent]
) -> tuple[tuple[UUID, ...], tuple[RemovalConflict, ...]]:
    """The items to delete, and the removals in conflict; one `read` lacks is done already.

    A removed item is compared whole with its baseline, English and Welsh, its tags and
    organisations as sets; its position is no part of it (ADR-012 _STY-070_).
    """
    deleted: list[UUID] = []
    conflicts: list[RemovalConflict] = []
    for removal in removals:
        content = read.get(removal.item_id)
        if content is None:
            continue
        if content == removal.baseline:
            deleted.append(removal.item_id)
        else:
            conflicts.append(RemovalConflict(removal.item_id, content))
    return tuple(deleted), tuple(conflicts)


def _moves(
    items: tuple[ItemChange, ...], read: Mapping[UUID, ItemContent], removing: frozenset[UUID]
) -> dict[UUID, str]:
    """Where each item `read` holds is moved, in the order moved, its move written or not.

    An item being removed moves nowhere, whatever its edits beneath the removal say, as the
    editor's `movedTo` has it.
    """
    return {
        change.item_id: change.fields.placement.value
        for change in items
        if change.fields.placement is not None
        and change.fields.placement.value != change.fields.placement.base
        and change.item_id in read
        and change.item_id not in removing
    }


class _Layout:
    """Each placement's items in the draft, and the items it is to hold once merged.

    `read` is the draft's items, each placement's in position order; `moved_to` where items
    are moved (`_moves`), `deleted` the items the merge deletes and `new_items` those it adds.
    """

    def __init__(
        self,
        read: Mapping[UUID, ItemContent],
        *,
        moved_to: Mapping[UUID, str],
        deleted: frozenset[UUID],
        new_items: tuple[NewItem, ...],
    ) -> None:
        self._read = read
        self._moved_to = moved_to
        self._deleted = deleted
        self._new_items = new_items

    def held(self, placement: str) -> list[UUID]:
        """The items `placement` holds in the draft, in position order."""
        return [
            item_id for item_id, content in self._read.items() if content.placement == placement
        ]

    def title(self, item_id: UUID) -> LocalisedText:
        """The title of an item the draft holds."""
        return self._read[item_id].title

    def arranged(self, placement: str, order: Iterable[UUID] = ()) -> list[UUID]:
        """The items `placement` is to hold: those `order` names, in its sequence, then the rest.

        The items it is to hold are those it holds bar any deleted or moved out, then those
        moved in, then its new items, as the editor's `arrangedOrder` takes them (STY-050
        S5, S11).
        """
        present = [
            *(
                item_id
                for item_id in self.held(placement)
                if item_id not in self._deleted
                and self._moved_to.get(item_id, placement) == placement
            ),
            *(
                item_id
                for item_id, to in self._moved_to.items()
                if to == placement and self._read[item_id].placement != placement
            ),
            *(new_item.id for new_item in self._new_items if new_item.placement == placement),
        ]
        listed = list(dict.fromkeys(item_id for item_id in order if item_id in present))
        return [*listed, *(item_id for item_id in present if item_id not in listed)]


def _merge_orders(
    orders: tuple[PlacementOrder, ...], layout: _Layout, not_found: frozenset[UUID]
) -> tuple[OrderConflict, ...]:
    """The reordered placements in conflict (ADR-012 _STY-050_).

    An item edited or removed that is gone already (`not_found`) has left both orders, so
    an order that differs by it alone is none.
    """
    conflicts: list[OrderConflict] = []
    for order in orders:
        held = layout.held(order.placement)
        base = [item_id for item_id in order.base if item_id not in not_found]
        if base != held and layout.arranged(order.placement, order.items) != held:
            current = tuple(OrderConflictItem(item_id, layout.title(item_id)) for item_id in held)
            conflicts.append(OrderConflict(order.placement, current))
    return tuple(conflicts)


def _placement_positions(
    orders: tuple[PlacementOrder, ...], layout: _Layout
) -> tuple[PlacementPositions, ...]:
    """Each placement whose items change, with its items once merged, in page order.

    A placement left with no items has no position to write.
    """
    pending = {order.placement: order.items for order in orders}
    sequences = (
        (placement, layout.arranged(placement, pending.get(placement, ())))
        for placement in ROADMAP_ITEM_PLACEMENTS
    )
    return tuple(
        PlacementPositions(placement, tuple(items))
        for placement, items in sequences
        if items and items != layout.held(placement)
    )


class _Edit(Protocol):
    """Any field's change, read only, as the merge compares it."""

    @property
    def base(self) -> FieldValue: ...

    @property
    def value(self) -> FieldValue: ...


type _Verdict = Literal["unedited", "converged", "conflict", "write"]


def _verdict(change: _Edit, current: FieldValue, *, overwrite: bool = False) -> _Verdict:
    """How one edited field merges with the value the draft holds (ADR-012 Option 12)."""
    if change.value == change.base and not overwrite:
        return "unedited"
    if current == change.value:
        return "converged"
    if current != change.base and not overwrite:
        return "conflict"
    return "write"


def _roadmap_fields(
    changes: RoadmapFieldChanges, roadmap: DraftRoadmap
) -> list[tuple[RoadmapField, _Edit, FieldValue]]:
    """Each roadmap field edited, in the form's order, with the value the draft holds."""
    fields: list[tuple[RoadmapField, _Edit | None, FieldValue]] = [
        ("title", changes.title, roadmap.title),
        ("statusLabel", changes.status_label, roadmap.status_label),
        ("productLead", changes.product_lead, roadmap.product_lead),
        ("vision", changes.vision, roadmap.vision),
        ("serviceDescription", changes.service_description, roadmap.service_description),
        ("familyId", changes.family_id, roadmap.family_id),
        ("categoryId", changes.category_id, roadmap.category_id),
        ("lastUpdated", changes.last_updated, roadmap.last_updated),
    ]
    return [(name, change, current) for name, change, current in fields if change is not None]


def _item_fields(changes: ItemFieldChanges) -> list[tuple[ItemField, _Edit]]:
    """Each item field edited, in the same order as the editor's EDITABLE_ITEM_FIELDS."""
    fields: list[tuple[ItemField, _Edit | None]] = [
        ("title", changes.title),
        ("description", changes.description),
        ("expectedOutcome", changes.expected_outcome),
        ("phase", changes.phase),
        ("placement", changes.placement),
        ("tagIds", changes.tag_ids),
        ("organisationIds", changes.organisation_ids),
        ("details", changes.details),
    ]
    return [(name, change) for name, change in fields if change is not None]
