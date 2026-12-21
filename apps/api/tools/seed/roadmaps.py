"""Declarative roadmap, timeline event and private-scratch specs for `tools.seed`.

Each tenant's concrete roadmap world lives in `tools/seed/tenants/<tenant>.py` and is
indexed by slug in `tools.seed.tenants.TENANT_ROADMAPS`.

An item's position is its place among the items of its placement, in written order; its
details are canonical hyphen-per-level outlines (`ROADMAP_ITEM_DETAILS_PATTERN`). Each
roadmap's `events` replay in declared order through the real PostgreSQL change-set
triggers (`SaveEvent`, `PublishEvent`, `UnpublishEvent`, `RetireEvent`), so any state
combination — draft ahead of publication, rolled-back publication, unpublished after
publication, or retired — is produced honestly rather than fixed by one pipeline.
"""

from dataclasses import dataclass
from datetime import date
from enum import Enum, auto
from typing import Final

from roadmaps_api.item_placements import RoadmapItemPlacement


class _UnsetType(Enum):
    UNSET = auto()


# Sentinel distinguishing "field not edited" from "optional field cleared to None".
UNSET: Final = _UnsetType.UNSET
type Maybe[T] = T | _UnsetType


@dataclass(frozen=True)
class Bilingual:
    en: str
    cy: str | None = None


@dataclass(frozen=True, kw_only=True)
class RoadmapItemSpec:
    """An item, keyed within its roadmap for its deterministic id, with links in written order."""

    key: str
    placement: RoadmapItemPlacement
    title: Bilingual
    description: Bilingual | None = None
    expected_outcome: Bilingual | None = None
    phase: Bilingual | None = None
    details: Bilingual | None = None
    tags: tuple[str, ...] = ()
    organisations: tuple[str, ...] = ()


@dataclass(frozen=True, kw_only=True)
class RoadmapMetadataEdit:
    """Changes to a roadmap's own fields inside a `SaveEvent`; `UNSET` leaves a field alone."""

    title: Maybe[Bilingual] = UNSET
    family: Maybe[str | None] = UNSET
    category: Maybe[str | None] = UNSET
    status_label: Maybe[Bilingual | None] = UNSET
    product_lead: Maybe[str | None] = UNSET
    last_updated: Maybe[date | None] = UNSET
    vision: Maybe[Bilingual | None] = UNSET
    service_description: Maybe[Bilingual | None] = UNSET


@dataclass(frozen=True, kw_only=True)
class RoadmapItemEdit:
    """Changes to one existing item (by `key`) in a `SaveEvent`; `UNSET` leaves a field alone."""

    key: str
    title: Maybe[Bilingual] = UNSET
    description: Maybe[Bilingual | None] = UNSET
    expected_outcome: Maybe[Bilingual | None] = UNSET
    phase: Maybe[Bilingual | None] = UNSET
    details: Maybe[Bilingual | None] = UNSET
    placement: Maybe[RoadmapItemPlacement] = UNSET
    tags: Maybe[tuple[str, ...]] = UNSET
    organisations: Maybe[tuple[str, ...]] = UNSET


@dataclass(frozen=True, kw_only=True)
class SaveEvent:
    """A member's `'save'` change set, storing a new snapshot (optionally named by `label`)."""

    persona_key: str
    note: str | None = None
    label: str | None = None
    roadmap: RoadmapMetadataEdit | None = None
    updated_items: tuple[RoadmapItemEdit, ...] = ()
    added_items: tuple[RoadmapItemSpec, ...] = ()
    removed_items: tuple[str, ...] = ()
    reordered_placements: tuple[tuple[RoadmapItemPlacement, tuple[str, ...]], ...] = ()


@dataclass(frozen=True, kw_only=True)
class PublishEvent:
    """A member's `'publish'` change set pinning the latest snapshot or `snapshot_label`."""

    persona_key: str
    note: str | None = None
    snapshot_label: str | None = None


@dataclass(frozen=True, kw_only=True)
class UnpublishEvent:
    """A member's `'unpublish'` change set ending the roadmap's active publication."""

    persona_key: str
    note: str | None = None


@dataclass(frozen=True, kw_only=True)
class RetireEvent:
    """A member's `'retire'` change set retiring the roadmap and ending any active publication."""

    persona_key: str
    note: str | None = None


type RoadmapEvent = SaveEvent | PublishEvent | UnpublishEvent | RetireEvent


@dataclass(frozen=True, kw_only=True)
class RoadmapSpec:
    """A roadmap's initial state (`import` when `created_by` is None, else `'create'`) & events."""

    slug: str
    short_name: str
    title: Bilingual
    created_by: str | None = None
    family: str | None = None
    category: str | None = None
    status_label: Bilingual | None = None
    product_lead: str | None = None
    last_updated: date | None = None
    vision: Bilingual | None = None
    service_description: Bilingual | None = None
    items: tuple[RoadmapItemSpec, ...] = ()
    events: tuple[RoadmapEvent, ...] = ()


@dataclass(frozen=True)
class RoadmapAssignmentSpec:
    """A person (named persona or generated slot key) assigned to lead a roadmap."""

    slug: str
    persona_key: str
    ended: bool = False


@dataclass(frozen=True, kw_only=True)
class ScratchRoadmapEditSpec:
    """Private unsaved edits to roadmap metadata; bases derive from the seeded draft."""

    title: Maybe[str] = UNSET
    status_label: Maybe[str | None] = UNSET
    product_lead: Maybe[str | None] = UNSET
    vision: Maybe[str | None] = UNSET
    service_description: Maybe[str | None] = UNSET
    family: Maybe[str | None] = UNSET
    category: Maybe[str | None] = UNSET
    last_updated: Maybe[date | None] = UNSET
    last_updated_overwrite: bool = False


@dataclass(frozen=True, kw_only=True)
class ScratchItemEditSpec:
    """Private unsaved edits to one item (by `key`); bases derive from the seeded draft."""

    key: str
    title: Maybe[str] = UNSET
    description: Maybe[str | None] = UNSET
    expected_outcome: Maybe[str | None] = UNSET
    phase: Maybe[str | None] = UNSET
    placement: Maybe[RoadmapItemPlacement] = UNSET
    details: Maybe[str | None] = UNSET
    tags: Maybe[tuple[str, ...]] = UNSET
    organisations: Maybe[tuple[str, ...]] = UNSET


@dataclass(frozen=True, kw_only=True)
class ScratchNewItemSpec:
    """An unsaved new item in a person's private scratch."""

    key: str
    placement: RoadmapItemPlacement
    title: str
    description: str | None = None
    expected_outcome: str | None = None
    phase: str | None = None
    details: str | None = None
    tags: tuple[str, ...] = ()
    organisations: tuple[str, ...] = ()


@dataclass(frozen=True, kw_only=True)
class RoadmapScratchSpec:
    """A person's private scratch on a roadmap, validated through `RoadmapScratchPayload`."""

    slug: str
    persona_key: str
    roadmap: ScratchRoadmapEditSpec | None = None
    item_edits: tuple[ScratchItemEditSpec, ...] = ()
    new_items: tuple[ScratchNewItemSpec, ...] = ()
    removed_items: tuple[str, ...] = ()
    reordered_placements: tuple[tuple[RoadmapItemPlacement, tuple[str, ...]], ...] = ()
    new_tags: tuple[str, ...] = ()


@dataclass(frozen=True)
class TenantRoadmapsSpec:
    roadmaps: tuple[RoadmapSpec, ...]
    assigned_by: str
    assignments: tuple[RoadmapAssignmentSpec, ...]
    scratches: tuple[RoadmapScratchSpec, ...] = ()
