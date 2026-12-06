"""A scratch's edits merged three ways with its roadmap's draft (STY-145, ADR-012).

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
ids. Placement orders and positions are not merged here (`STY-146`).
"""

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import date
from typing import Final, Literal, Protocol
from uuid import UUID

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
class ScratchChanges:
    """A scratch's edits to one roadmap: its fields, its items', new items and removals."""

    roadmap: RoadmapFieldChanges = field(default_factory=RoadmapFieldChanges)
    items: tuple[ItemChange, ...] = ()
    new_items: tuple[NewItem, ...] = ()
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
    """The roadmap's draft as read under its lock: its fields and its items."""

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
class MergeWrites:
    """A merge with something to write: fields, items to delete and new items to add."""

    roadmap: tuple[RoadmapFieldWrite, ...] = ()
    items: tuple[ItemFieldWrite, ...] = ()
    removals: tuple[UUID, ...] = ()
    new_items: tuple[NewItem, ...] = ()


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

    Raises `ValueError` for two new items with one id, which a scratch never holds.
    """
    if len({new_item.id for new_item in scratch.new_items}) != len(scratch.new_items):
        message = "A scratch never holds two new items with one id."
        raise ValueError(message)
    read = {item.id: item.content for item in draft.items}
    roadmap_writes, roadmap_conflicts = _merge_roadmap(scratch.roadmap, draft.roadmap)
    item_writes, item_conflicts, missing_item_ids = _merge_items(scratch, read)
    removals, removal_conflicts = _merge_removals(scratch.removals, read)
    if roadmap_conflicts or item_conflicts or removal_conflicts or missing_item_ids:
        return MergeRefused(
            roadmap_conflicts=roadmap_conflicts,
            item_conflicts=item_conflicts,
            removal_conflicts=removal_conflicts,
            missing_item_ids=missing_item_ids,
        )
    new_items = tuple(new_item for new_item in scratch.new_items if new_item.id not in read)
    if not (roadmap_writes or item_writes or removals or new_items):
        return MergeConverged()
    return MergeWrites(
        roadmap=roadmap_writes, items=item_writes, removals=removals, new_items=new_items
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
    scratch: ScratchChanges, read: Mapping[UUID, ItemContent]
) -> tuple[tuple[ItemFieldWrite, ...], tuple[ItemFieldConflict, ...], tuple[UUID, ...]]:
    """The items' fields to write, those in conflict, and the edited items `read` lacks.

    An item's edits wait beneath its removal (ADR-012 _STY-070_), and an item none of whose
    edits changes its field is no edit, so neither is missing.
    """
    removed = {removal.item_id for removal in scratch.removals}
    writes: list[ItemFieldWrite] = []
    conflicts: list[ItemFieldConflict] = []
    missing: list[UUID] = []
    for item_change in scratch.items:
        if item_change.item_id in removed:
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
    """Each item field edited, in the form's order."""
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
