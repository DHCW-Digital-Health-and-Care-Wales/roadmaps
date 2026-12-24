"""One roadmap tab's row read as an item, each cell checked against `roadmap_items`'s rules.

The item's own findings go on its `RowFindings`; rules that compare items across the sheet
(a tag's Welsh name, a repeated `Item ID`) are the validator's.
"""

import re
from dataclasses import dataclass
from typing import Final

from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    ROADMAP_ITEM_DETAILS_MAX_LENGTH,
    ROADMAP_ITEM_DETAILS_PATTERN,
    ROADMAP_ITEM_OPTIONAL_BILINGUAL_MAX_LENGTHS,
    ROADMAP_ITEM_TITLE_MAX_LENGTH,
    TAG_NAME_FORBIDDEN_PATTERN,
    TAG_NAME_MAX_LENGTH,
)
from roadmaps_api.sheets_import.cells import (
    Outline,
    canonical_outline,
    or_blank,
    split_entries,
    welsh_outline,
)
from roadmaps_api.sheets_import.fields import read_text, warn_unseen
from roadmaps_api.sheets_import.findings import RowFindings
from roadmaps_api.sheets_import.lists import BUILT_IN_ORGANISATIONS
from roadmaps_api.sheets_import.worksheet import Columns, Row, match_key
from roadmaps_api.text import collapse_white_space, is_storable, trim

ITEM_COLUMNS: Final = Columns(
    required=("Title", "Horizon"),
    optional=("Description", "Outcome", "Phase", "Labels", "Organisations", "Details"),
    welsh=("Title", "Description", "Outcome", "Phase", "Labels", "Details"),
)

_TAG_FORBIDDEN: Final = re.compile(TAG_NAME_FORBIDDEN_PATTERN)
_DETAILS: Final = re.compile(ROADMAP_ITEM_DETAILS_PATTERN)
_PLACEMENTS: Final = {match_key(placement): placement for placement in ROADMAP_ITEM_PLACEMENTS}
_ORGANISATIONS: Final = {
    match_key(organisation.sheet_code): organisation.key for organisation in BUILT_IN_ORGANISATIONS
}
_ORGANISATION_ORDER: Final = [organisation.key for organisation in BUILT_IN_ORGANISATIONS]
_BOUNDS: Final = ROADMAP_ITEM_OPTIONAL_BILINGUAL_MAX_LENGTHS


@dataclass
class Item:
    """An item row as read: its findings, and its cells in the form the plan takes."""

    findings: RowFindings
    sheet_item_id: str
    placement: str | None
    title: LocalisedText | None
    description: LocalisedText | None
    expected_outcome: LocalisedText | None
    phase: LocalisedText | None
    details: LocalisedText | None
    tags: list[LocalisedText]
    organisation_keys: tuple[str, ...]


def tag_key(name: str) -> str:
    """A tag's identity: its English name case-folded, never finer than `tags`'s index.

    `tags` is unique on `lower(btrim(name_en))`; case-folding merges at least what
    `lower` does, so no two planned tags can break that index.
    """
    return name.casefold()


def read_item(row: Row, findings: RowFindings) -> Item:
    """A tab's row as an item, its findings on `findings`."""
    title = read_text(row, "Title", ROADMAP_ITEM_TITLE_MAX_LENGTH, findings)
    if title is None:
        findings.quarantine("item.title_blank", "Title")
    horizon = row.read("Horizon")
    placement = _PLACEMENTS.get(match_key(horizon))
    if placement is None:
        findings.quarantine("item.unplaced", "Horizon", horizon)
    return Item(
        findings=findings,
        sheet_item_id=row.read("Item ID"),
        placement=placement,
        title=title,
        description=read_text(row, "Description", _BOUNDS["description"], findings),
        expected_outcome=read_text(row, "Outcome", _BOUNDS["expected_outcome"], findings),
        phase=read_text(row, "Phase", _BOUNDS["phase"], findings),
        details=_details(row, findings),
        tags=_tags(row, findings),
        organisation_keys=_organisations(row, findings),
    )


def _details(row: Row, findings: RowFindings) -> LocalisedText | None:
    """The item's details: each language an outline (ADR-015, `STY-164` D5).

    A Welsh outline is kept whenever it is valid beside English details, nested as the
    English when it has as many lines; one partly translated, with placeholder lines or
    with another line count is a warning.
    """
    english_cell = row.read("Details")
    welsh_cell = row.read_welsh("Details")
    english = canonical_outline(english_cell)
    welsh = welsh_outline(english_cell, welsh_cell)
    for outline, column in ((english, "Details"), (welsh, "Details (cy)")):
        if outline.value is None:
            continue
        if len(outline.value) > ROADMAP_ITEM_DETAILS_MAX_LENGTH:
            findings.quarantine("details.too_long", column)
        elif (
            outline.hyphen_lines
            or not is_storable(outline.value)
            or _DETAILS.fullmatch(outline.value) is None
        ):
            findings.quarantine("details.not_canonical", column)
    if welsh.orphan_lines or (welsh.value is not None and english.value is None):
        findings.quarantine("text.welsh_without_english", "Details (cy)", welsh_cell)
    if english.value is None:
        return None
    if welsh_cell:
        _warn_welsh_details(welsh, findings)
    return LocalisedText(en=english.value, cy=welsh.value)


def _warn_welsh_details(welsh: Outline, findings: RowFindings) -> None:
    """Warns of Welsh details the owner should finish: kept, never dropped (`STY-164` D5)."""
    if welsh.placeholder_lines:
        findings.warn("details_cy.placeholder_lines", "Details (cy)")
    if not welsh.paired:
        findings.warn("details_cy.line_count_differs", "Details (cy)")


def _tags(row: Row, findings: RowFindings) -> list[LocalisedText]:
    """The item's tags, paired English to Welsh by position, each English name once.

    Each name's inner runs of white space are one space, as the API and the editor keep it
    (`STY-253` D5), so names that differ only in spacing are one tag. A name repeated in the
    cell keeps the first non-blank Welsh name; another is a conflict, as it is between items.
    """
    english = split_entries(row.read("Labels"))
    welsh = [or_blank(entry) for entry in split_entries(row.read_welsh("Labels"))]
    if any(welsh) and len(welsh) != len(english):
        reason = "tag.welsh_without_english" if not any(english) else "tag.welsh_count_mismatch"
        findings.quarantine(reason, "Labels (cy)", row.read_welsh("Labels"))
        welsh = []
    tags: dict[str, LocalisedText] = {}
    for index, written in enumerate(english):
        written_cy = welsh[index] if index < len(welsh) else ""
        if written == "":
            if written_cy:
                findings.quarantine("tag.welsh_without_english", "Labels (cy)", written_cy)
            continue
        en = _tag_name(written, "Labels", findings)
        cy = _tag_name(written_cy, "Labels (cy)", findings)
        key = tag_key(en)
        known = tags.get(key)
        if known is None:
            tags[key] = LocalisedText(en=en, cy=cy or None)
        elif cy and known.cy is None:
            tags[key] = LocalisedText(en=known.en, cy=cy)
        elif cy and known.cy != cy:
            findings.quarantine("tag.welsh_conflict", "Labels (cy)", cy)
    return list(tags.values())


def _tag_name(written: str, column: str, findings: RowFindings) -> str:
    """A tag's name with its white space collapsed, its findings recorded.

    The name is checked for what the API refuses as it was written: a carriage return is
    white space, so collapsing first would pass it as a space.
    """
    if _TAG_FORBIDDEN.search(written) or not is_storable(written):
        findings.quarantine("tag.invalid_character", column)
    name = trim(collapse_white_space(written))
    if len(name) > TAG_NAME_MAX_LENGTH:
        findings.quarantine("tag.too_long", column, name)
    warn_unseen(name, column, findings)
    return name


def _organisations(row: Row, findings: RowFindings) -> tuple[str, ...]:
    """The item's organisations' keys, in the built-in list's order, each once."""
    found: set[str] = set()
    for value in split_entries(row.read("Organisations")):
        if value == "":
            continue
        key = _ORGANISATIONS.get(match_key(value))
        if key is None:
            findings.quarantine("organisation.unknown", "Organisations", value)
        else:
            found.add(key)
    return tuple(key for key in _ORGANISATION_ORDER if key in found)
