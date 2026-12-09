"""What a validated sheet would import: only what no database constraint refuses.

The contract `STY-165`'s writer takes: the built-in categories and organisations, the
tenant's families and tags, and each roadmap that passed with its items that passed, at
contiguous positions `1..n` within each placement in sheet row order. Every text is
trimmed and bounded as its column is, details are canonical hyphen-per-level text and a
colour is lower-case `#rrggbb`. A sheet's `Item ID` is mapped to a fresh UUIDv7 for the
run alone, never stored (ADR-015 _STY-135 to STY-138 amendments_).
"""

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date
from uuid import UUID

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.sheets_import.findings import Finding
from roadmaps_api.sheets_import.lists import BuiltInCategory, BuiltInOrganisation


@dataclass(frozen=True)
class PlannedFamily:
    """A family, `key` its English name as names match (folded, letters and digits)."""

    key: str
    name: LocalisedText
    colour: str


@dataclass(frozen=True)
class PlannedTag:
    """A tag, `key` its English name case-folded: no finer than `lower(btrim(name_en))`."""

    key: str
    name: LocalisedText


@dataclass(frozen=True)
class PlannedItem:
    id: UUID
    row: int
    placement: str
    position: int
    title: LocalisedText
    description: LocalisedText | None
    expected_outcome: LocalisedText | None
    phase: LocalisedText | None
    details: LocalisedText | None
    tag_keys: tuple[str, ...]
    organisation_codes: tuple[str, ...]


@dataclass(frozen=True)
class PlannedRoadmap:
    row: int
    short_name: str
    slug: str
    published: bool
    title: LocalisedText
    status_label: LocalisedText | None
    vision: LocalisedText | None
    service_description: LocalisedText | None
    product_lead: str | None
    last_updated: date | None
    family_key: str | None
    category_key: str | None
    items: tuple[PlannedItem, ...]
    # Each item's sheet `Item ID`, where it has one, to its key for this run.
    item_ids: Mapping[str, UUID] = field(default_factory=dict)


@dataclass(frozen=True)
class ImportPlan:
    categories: tuple[BuiltInCategory, ...]
    organisations: tuple[BuiltInOrganisation, ...]
    families: tuple[PlannedFamily, ...]
    tags: tuple[PlannedTag, ...]
    roadmaps: tuple[PlannedRoadmap, ...]


@dataclass(frozen=True)
class Counts:
    roadmaps_read: int
    roadmaps_valid: int
    items_read: int
    items_valid: int
    # Items that passed on their own, left out with the roadmap quarantined around them.
    items_in_quarantined_roadmaps: int
    families: int
    tags: int
    list_rows_quarantined: int


@dataclass(frozen=True)
class Validation:
    """The plan, what was quarantined (keeping its row out) and what to fix later."""

    plan: ImportPlan
    quarantined: tuple[Finding, ...]
    warnings: tuple[Finding, ...]
    counts: Counts
