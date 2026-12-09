"""Checks a whole sheet against every database constraint, quarantining what one refuses.

Every rule `models.py` and `short_name.py` hold for lists, roadmaps and items is checked
here, none loosened (ADR-015 _Model the domain, not the spreadsheet_, `STY-164` S2). A row
a rule refuses is quarantined with its tab, 1-based row, column and a reason code; a
quarantined roadmap keeps its items out too. What the database takes but the owner should
still fix (a partly translated `Details (cy)`, a header the import ignores) is a warning.

Rules that compare rows are judged among rows that passed on their own, in sheet order,
the first keeping its value: a derived family's colour and Welsh name, and a tag's Welsh
name, so a quarantined row never blocks a later valid one.
"""

import re
import unicodedata
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date
from typing import Final
from uuid import UUID, uuid7

from roadmaps_api.item_placements import ROADMAP_ITEM_PLACEMENTS
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    FAMILY_COLOUR_PATTERN,
    LIST_NAME_MAX_LENGTH,
    ROADMAP_ITEM_DETAILS_MAX_LENGTH,
    ROADMAP_ITEM_DETAILS_PATTERN,
    ROADMAP_ITEM_TITLE_MAX_LENGTH,
    ROADMAP_PRODUCT_LEAD_MAX_LENGTH,
    ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH,
    ROADMAP_SLUG_MAX_LENGTH,
    ROADMAP_SLUG_PATTERN,
    ROADMAP_STATUS_LABEL_MAX_LENGTH,
    ROADMAP_TITLE_MAX_LENGTH,
    ROADMAP_VISION_MAX_LENGTH,
    TAG_NAME_FORBIDDEN_PATTERN,
    TAG_NAME_MAX_LENGTH,
)
from roadmaps_api.sheets_import.findings import Finding, bounded_context
from roadmaps_api.sheets_import.lists import (
    BUILT_IN_CATEGORIES,
    BUILT_IN_ORGANISATIONS,
    BuiltInCategory,
)
from roadmaps_api.sheets_import.plan import (
    Counts,
    ImportPlan,
    PlannedFamily,
    PlannedItem,
    PlannedRoadmap,
    PlannedTag,
    Validation,
)
from roadmaps_api.sheets_import.sources import INDEX_TAB
from roadmaps_api.sheets_import.spreadsheet import INDEX_COLUMNS, SHEET_COLUMN, Spreadsheet
from roadmaps_api.sheets_import.worksheet import (
    Columns,
    Row,
    Table,
    Worksheet,
    match_key,
    read_table,
)
from roadmaps_api.short_name import check_short_name, short_name_slug
from roadmaps_api.text import collapse_white_space, fold_text, is_storable, trim

ITEM_COLUMNS: Final = Columns(
    required=("Title", "Horizon"),
    optional=("Description", "Outcome", "Phase", "Labels", "Organisations", "Details"),
    welsh=("Title", "Description", "Outcome", "Phase", "Labels", "Details"),
)
FAMILY_COLUMNS: Final = Columns(required=("ID", "Name", "Colour"), optional=(), welsh=("Name",))
CATEGORY_COLUMNS: Final = Columns(required=("ID", "Name"), optional=(), welsh=("Name",))

_SLUG: Final = re.compile(ROADMAP_SLUG_PATTERN)
_COLOUR: Final = re.compile(FAMILY_COLOUR_PATTERN.removeprefix("^").removesuffix("$"))
_ANY_CASE_COLOUR: Final = re.compile(r"#[0-9A-Fa-f]{6}")
_TAG_FORBIDDEN: Final = re.compile(TAG_NAME_FORBIDDEN_PATTERN)
_DETAILS: Final = re.compile(ROADMAP_ITEM_DETAILS_PATTERN)
_ISO_DATE: Final = re.compile(r"([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})")
_UK_DATE: Final = re.compile(r"([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})")
_LIST_SEPARATOR: Final = re.compile(r"[,\n]")
_LINE_BREAK: Final = re.compile(r"\r\n|\r|\n")
_DETAIL_LEAD: Final = re.compile(r"^[\s-]*")
_MAX_DETAIL_LEVEL: Final = 2

_PLACEMENTS: Final = {match_key(placement): placement for placement in ROADMAP_ITEM_PLACEMENTS}
_CATEGORIES: Final = {match_key(category.name_en): category for category in BUILT_IN_CATEGORIES}
_ORGANISATIONS: Final = {
    match_key(organisation.code): organisation.code for organisation in BUILT_IN_ORGANISATIONS
}
_ORGANISATION_ORDER: Final = [organisation.code for organisation in BUILT_IN_ORGANISATIONS]


def name_key(name: str) -> str:
    """A list entry's name as names match, as the editor's `nameKey` folds one."""
    folded = fold_text(name)
    return "".join(ch for ch in folded if unicodedata.category(ch)[0] in "LN") or trim(folded)


def parse_sheet_date(value: str) -> date | None:
    """`YYYY-MM-DD` or UK `DD/MM/YYYY` as a real calendar date, else `None`."""
    iso = _ISO_DATE.fullmatch(value)
    uk = _UK_DATE.fullmatch(value)
    if iso is not None:
        year, month, day = iso.groups()
    elif uk is not None:
        day, month, year = uk.groups()
    else:
        return None
    try:
        return date(int(year), int(month), int(day))
    except ValueError:
        return None


def normalised_colour(value: str) -> str | None:
    """Any-case `#RRGGBB` as lower-case `#rrggbb`, else `None` (`#rgb` included)."""
    if _ANY_CASE_COLOUR.fullmatch(value) is None:
        return None
    colour = value.lower()
    return colour if _COLOUR.fullmatch(colour) else None


@dataclass(frozen=True)
class Outline:
    """An outline cell read on its own: its canonical text and how it was written."""

    value: str | None
    levels: tuple[int, ...]
    placeholder_lines: int


def _shown_levels(levels: Iterable[int]) -> list[int]:
    """Each line one level under the last line before it written shallower, at most 2."""
    open_levels: list[int] = []
    shown: list[int] = []
    for level in levels:
        while open_levels and open_levels[-1] >= level:
            open_levels.pop()
        open_levels.append(level)
        shown.append(min(len(open_levels) - 1, _MAX_DETAIL_LEVEL))
    return shown


def canonical_outline(cell: str) -> Outline:
    """A details cell as canonical hyphen-per-level text, as the editor keeps details.

    Each line's leading hyphens nest it (ADR-011); its text has no hyphen or space before
    it and its white space collapsed. A line of hyphens alone is a placeholder, dropped.
    Levels settle as the editor's `settleDetails` settles them (ADR-015 _STY-135 to
    STY-138 amendments_).
    """
    texts: list[str] = []
    written: list[int] = []
    placeholders = 0
    for raw in _LINE_BREAK.split(cell):
        line = trim(raw)
        text = trim(collapse_white_space(_DETAIL_LEAD.sub("", line, count=1)))
        if text == "":
            placeholders += line != ""
            continue
        texts.append(text)
        written.append(len(line) - len(line.lstrip("-")))
    levels = _shown_levels(written)
    value = "\n".join(
        f"{'-' * level} {text}" if level else text
        for text, level in zip(texts, levels, strict=True)
    )
    return Outline(value=value or None, levels=tuple(levels), placeholder_lines=placeholders)


def _split_entries(cell: str) -> list[str]:
    """A list cell's trimmed entries; blanks keep their place, trailing ones dropped."""
    entries = [trim(entry) for entry in _LIST_SEPARATOR.split(cell)]
    while entries and entries[-1] == "":
        entries.pop()
    return entries


def _or_blank(entry: str) -> str:
    """A Welsh entry of only hyphens means "use the English here"."""
    return "" if entry.strip("-") == "" else entry


@dataclass
class _RowFindings:
    """The findings of one row, which it is quarantined by when any is a quarantine."""

    tab: str
    row: int
    quarantined: list[Finding] = field(default_factory=list)
    warnings: list[Finding] = field(default_factory=list)

    def quarantine(self, reason: str, column: str | None, context: str | None = None) -> None:
        self.quarantined.append(
            Finding(self.tab, self.row, column, reason, bounded_context(context))
        )

    def warn(self, reason: str, column: str | None, context: str | None = None) -> None:
        self.warnings.append(Finding(self.tab, self.row, column, reason, bounded_context(context)))

    def text(
        self,
        row: Row,
        column: str,
        bound: int,
        *,
        fallback: str = "",
        welsh: bool = True,
    ) -> LocalisedText | None:
        """A bilingual (or English-only) text field, bounded as its columns are."""
        en = row.read(column) or fallback
        cy = row.read_welsh(column) if welsh else ""
        if cy and not en:
            self.quarantine("text.welsh_without_english", f"{column} (cy)", cy)
        self.bounded(en, column, bound)
        self.bounded(cy, f"{column} (cy)", bound)
        return LocalisedText(en=en, cy=cy or None) if en else None

    def bounded(self, value: str, column: str, bound: int) -> None:
        if len(value) > bound:
            self.quarantine("text.too_long", column, value)
        if not is_storable(value):
            self.quarantine("text.not_storable", column)


@dataclass
class _Item:
    findings: _RowFindings
    sheet_item_id: str
    placement: str | None
    title: LocalisedText | None
    description: LocalisedText | None
    expected_outcome: LocalisedText | None
    phase: LocalisedText | None
    details: LocalisedText | None
    tags: list[LocalisedText]
    organisation_codes: tuple[str, ...]


@dataclass
class _FamilyCells:
    """The family a roadmap's row names, as its own cells write it."""

    family_id: str
    name: LocalisedText | None
    colour_cell: str
    colour: str | None


@dataclass
class _Roadmap:
    findings: _RowFindings
    row: Row
    sheet: str
    short_name: str
    slug: str
    published: bool
    title: LocalisedText | None
    status_label: LocalisedText | None
    vision: LocalisedText | None
    service_description: LocalisedText | None
    product_lead: str | None
    last_updated: date | None
    family: _FamilyCells
    family_key: str | None = None
    category_key: str | None = None
    items: list[_Item] = field(default_factory=list)

    @property
    def valid(self) -> bool:
        return not self.findings.quarantined


@dataclass
class _ListTab[T]:
    """A list tab's valid entries by ID and by name, or `None` when it has no list."""

    by_id: dict[str, T]
    by_name: dict[str, T]


def validate(spreadsheet: Spreadsheet, *, latest_date: date) -> Validation:
    """Validates the whole sheet; `latest_date` is today at UTC+14 (ADR-015 _CHO-005_)."""
    return _Validator(spreadsheet, latest_date).run()


class _Validator:
    def __init__(self, spreadsheet: Spreadsheet, latest_date: date) -> None:
        self._sheet = spreadsheet
        self._latest_date = latest_date
        self._quarantined: list[Finding] = []
        self._warnings: list[Finding] = []
        self._list_rows_quarantined = 0

    def run(self) -> Validation:
        families = self._families_tab()
        categories = self._categories_tab()
        index = read_table(self._sheet.index, INDEX_COLUMNS)
        self._warnings.extend(index.findings)
        roadmaps = [self._roadmap(row) for row in index.rows]
        self._quarantine_duplicate_slugs(roadmaps)
        for roadmap in roadmaps:
            self._link_category(roadmap, categories)
            if families is not None:
                self._link_listed_family(roadmap, families)
            self._read_items(roadmap)
        planned_families = (
            list(families.by_id.values())
            if families is not None
            else self._derive_families(roadmaps)
        )
        tags = self._resolve_tags(roadmaps)
        for roadmap in roadmaps:
            self._collect(roadmap.findings)
            for item in roadmap.items:
                self._collect(item.findings)
        planned = [_planned_roadmap(roadmap) for roadmap in roadmaps if roadmap.valid]
        return Validation(
            plan=ImportPlan(
                categories=BUILT_IN_CATEGORIES,
                organisations=BUILT_IN_ORGANISATIONS,
                families=tuple(planned_families),
                tags=tuple(tags),
                roadmaps=tuple(planned),
            ),
            quarantined=tuple(self._quarantined),
            warnings=tuple(self._warnings),
            counts=Counts(
                roadmaps_read=len(roadmaps),
                roadmaps_valid=len(planned),
                items_read=sum(len(roadmap.items) for roadmap in roadmaps),
                items_valid=sum(len(roadmap.items) for roadmap in planned),
                items_in_quarantined_roadmaps=sum(
                    1
                    for roadmap in roadmaps
                    if not roadmap.valid
                    for item in roadmap.items
                    if not item.findings.quarantined
                ),
                families=len(planned_families),
                tags=len(tags),
                list_rows_quarantined=self._list_rows_quarantined,
            ),
        )

    def _collect(self, findings: _RowFindings) -> None:
        self._quarantined.extend(findings.quarantined)
        self._warnings.extend(findings.warnings)

    # The list tabs.

    def _list_tab[T](
        self,
        worksheet: Worksheet | None,
        columns: Columns,
        entry: Callable[[Row, _RowFindings], T | None],
    ) -> _ListTab[T] | None:
        """A list tab's entries, or `None` when the sheet has none or it lacks a column."""
        if worksheet is None:
            return None
        table = read_table(worksheet, columns)
        self._warnings.extend(table.findings)
        if table.missing_required:
            self._quarantined.extend(
                Finding(worksheet.name, 1, column, "list_tab.missing_column")
                for column in table.missing_required
            )
            return None
        entries = _ListTab[T](by_id={}, by_name={})
        for row in table.rows:
            findings = _RowFindings(worksheet.name, row.number)
            entry_id = row.read("ID")
            name = row.read("Name")
            if entry_id == "":
                findings.quarantine("list.blank_id", "ID")
            elif entry_id in entries.by_id:
                findings.quarantine("list.duplicate_id", "ID", entry_id)
            if name == "":
                findings.quarantine("list.blank_name", "Name")
            elif name_key(name) in entries.by_name:
                findings.quarantine("list.duplicate_name", "Name", name)
            value = entry(row, findings)
            if findings.quarantined or value is None:
                self._list_rows_quarantined += 1
            else:
                entries.by_id[entry_id] = value
                entries.by_name[name_key(name)] = value
            self._collect(findings)
        return entries

    def _families_tab(self) -> _ListTab[PlannedFamily] | None:
        def family(row: Row, findings: _RowFindings) -> PlannedFamily | None:
            name = findings.text(row, "Name", LIST_NAME_MAX_LENGTH)
            colour = normalised_colour(row.read("Colour"))
            if colour is None:
                findings.quarantine("colour.invalid", "Colour", row.read("Colour"))
            if name is None or colour is None:
                return None
            return PlannedFamily(key=name_key(name.en), name=name, colour=colour)

        return self._list_tab(self._sheet.families, FAMILY_COLUMNS, family)

    def _categories_tab(self) -> _ListTab[BuiltInCategory] | None:
        def category(row: Row, findings: _RowFindings) -> BuiltInCategory | None:
            name = row.read("Name")
            built_in = _CATEGORIES.get(match_key(name))
            if name and built_in is None:
                findings.quarantine("category.not_built_in", "Name", name)
            return built_in

        return self._list_tab(self._sheet.categories, CATEGORY_COLUMNS, category)

    # Roadmaps: the index's rows.

    def _roadmap(self, row: Row) -> _Roadmap:
        findings = _RowFindings(INDEX_TAB, row.number)
        sheet = row.read(SHEET_COLUMN)
        checked = check_short_name(sheet)
        slug = short_name_slug(checked.short_name)
        if checked.problem is not None:
            reason = checked.problem.replace("-", "_")
            findings.quarantine(f"short_name.{reason}", SHEET_COLUMN, sheet)
        elif len(slug) > ROADMAP_SLUG_MAX_LENGTH or not _SLUG.fullmatch(slug):  # pragma: no cover
            # Unreachable: a valid short name's slug is a-z, 0-9 and inner hyphens, and 100
            # code points fold to far fewer than 1000; kept as the `roadmaps` checks' twin.
            findings.quarantine("short_name.slug_invalid", SHEET_COLUMN, sheet)
        enabled = row.read("Enabled")
        if enabled not in {"", "Yes", "No"}:
            findings.quarantine("enabled.invalid", "Enabled", enabled)
        title = findings.text(row, "Title", ROADMAP_TITLE_MAX_LENGTH, fallback=sheet)
        product_lead = row.read("Product Lead")
        findings.bounded(product_lead, "Product Lead", ROADMAP_PRODUCT_LEAD_MAX_LENGTH)
        return _Roadmap(
            findings=findings,
            row=row,
            sheet=sheet,
            short_name=checked.short_name,
            slug=slug,
            published=enabled == "Yes",
            title=title,
            status_label=findings.text(row, "Status label", ROADMAP_STATUS_LABEL_MAX_LENGTH),
            vision=findings.text(row, "Vision", ROADMAP_VISION_MAX_LENGTH),
            service_description=findings.text(
                row, "Service description", ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH
            ),
            product_lead=product_lead or None,
            last_updated=self._last_updated(row, findings),
            family=self._family_cells(row, findings),
            category_key=None,
        )

    def _last_updated(self, row: Row, findings: _RowFindings) -> date | None:
        value = row.read("Last updated")
        if value == "":
            return None
        parsed = parse_sheet_date(value)
        if parsed is None:
            findings.quarantine("last_updated.invalid", "Last updated", value)
        elif parsed > self._latest_date:
            findings.quarantine("last_updated.future", "Last updated", value)
        return parsed

    def _family_cells(self, row: Row, findings: _RowFindings) -> _FamilyCells:
        colour_cell = row.read("Colour")
        colour = normalised_colour(colour_cell)
        if colour_cell and colour is None:
            findings.quarantine("colour.invalid", "Colour", colour_cell)
        return _FamilyCells(
            family_id=row.read("Family ID"),
            name=findings.text(row, "Family", LIST_NAME_MAX_LENGTH),
            colour_cell=colour_cell,
            colour=colour,
        )

    def _quarantine_duplicate_slugs(self, roadmaps: list[_Roadmap]) -> None:
        """A later roadmap whose slug an earlier one has; its address is the earlier's."""
        seen: set[str] = set()
        for roadmap in roadmaps:
            if not roadmap.slug:
                continue
            if roadmap.slug in seen:
                roadmap.findings.quarantine(
                    "roadmap.duplicate_slug", SHEET_COLUMN, roadmap.short_name
                )
            seen.add(roadmap.slug)

    def _link_category(
        self, roadmap: _Roadmap, categories: _ListTab[BuiltInCategory] | None
    ) -> None:
        """The roadmap's category: its listed `Category ID`, else its `Category` by name."""
        category_id = roadmap.row.read("Category ID")
        name = roadmap.row.read("Category")
        findings = roadmap.findings
        listed = None
        if categories is not None and category_id:
            listed = categories.by_id.get(category_id)
            if listed is None:
                findings.quarantine("category.unknown_id", "Category ID", category_id)
                return
        by_name = _CATEGORIES.get(match_key(name)) if name else None
        if name and by_name is None and listed is None:
            findings.quarantine("category.unknown", "Category", name)
            return
        if listed is not None and name != listed.name_en:
            findings.warn("category.out_of_step", "Category", name)
        chosen = listed or by_name
        roadmap.category_key = chosen.key if chosen is not None else None

    def _link_listed_family(self, roadmap: _Roadmap, families: _ListTab[PlannedFamily]) -> None:
        """The listed family the row names by `Family ID`, else by name, in step with it."""
        cells = roadmap.family
        findings = roadmap.findings
        listed = None
        if cells.family_id:
            listed = families.by_id.get(cells.family_id)
            if listed is None:
                findings.quarantine("family.unknown_id", "Family ID", cells.family_id)
                return
        elif cells.name is not None:
            listed = families.by_name.get(name_key(cells.name.en))
            if listed is None:
                findings.quarantine("family.unknown", "Family", cells.name.en)
                return
        if listed is None:
            return
        own = cells.name or LocalisedText(en="", cy=None)
        if (own.en, own.cy or "", cells.colour_cell.lower()) != (
            listed.name.en,
            listed.name.cy or "",
            listed.colour,
        ):
            findings.quarantine("family.out_of_step", "Family", own.en)
        roadmap.family_key = listed.key

    def _derive_families(self, roadmaps: list[_Roadmap]) -> list[PlannedFamily]:
        """Families from the index rows, among roadmaps that passed: the first row names it.

        A later row giving one another colour or another Welsh name is quarantined.
        """
        families: dict[str, PlannedFamily] = {}
        for roadmap in roadmaps:
            cells = roadmap.family
            if cells.name is None or not roadmap.valid:
                continue
            if cells.colour is None:
                roadmap.findings.quarantine("colour.missing", "Colour")
                continue
            key = name_key(cells.name.en)
            family = families.get(key)
            if family is None:
                families[key] = PlannedFamily(key=key, name=cells.name, colour=cells.colour)
            elif family.colour != cells.colour:
                roadmap.findings.quarantine("family.conflict", "Colour", cells.colour_cell)
                continue
            elif cells.name.cy is not None and family.name.cy not in {None, cells.name.cy}:
                roadmap.findings.quarantine("family.conflict", "Family (cy)", cells.name.cy)
                continue
            elif family.name.cy is None and cells.name.cy is not None:
                families[key] = PlannedFamily(
                    key=key,
                    name=LocalisedText(en=family.name.en, cy=cells.name.cy),
                    colour=family.colour,
                )
            roadmap.family_key = key
        return list(families.values())

    # Items: each roadmap's tab.

    def _read_items(self, roadmap: _Roadmap) -> None:
        """The roadmap's items, from its tab, read only for a valid short name."""
        if roadmap.sheet not in self._sheet.tabs:
            return
        worksheet = self._sheet.tabs[roadmap.sheet]
        if worksheet is None:
            roadmap.findings.quarantine("roadmap.missing_tab", SHEET_COLUMN, roadmap.sheet)
            return
        table = read_table(worksheet, ITEM_COLUMNS)
        self._warnings.extend(table.findings)
        if table.missing_required:
            for column in table.missing_required:
                roadmap.findings.quarantine("tab.missing_column", column)
            return
        self._read_tab_items(roadmap, table, roadmap.sheet)

    def _read_tab_items(self, roadmap: _Roadmap, table: Table, sheet: str) -> None:
        seen_ids: set[str] = set()
        for row in table.rows:
            item = self._item(row, _RowFindings(sheet, row.number))
            if item.sheet_item_id:
                if item.sheet_item_id in seen_ids:
                    item.findings.quarantine(
                        "item.duplicate_item_id", "Item ID", item.sheet_item_id
                    )
                seen_ids.add(item.sheet_item_id)
            roadmap.items.append(item)

    def _item(self, row: Row, findings: _RowFindings) -> _Item:
        title = findings.text(row, "Title", ROADMAP_ITEM_TITLE_MAX_LENGTH)
        if title is None:
            findings.quarantine("item.title_blank", "Title")
        horizon = row.read("Horizon")
        placement = _PLACEMENTS.get(match_key(horizon))
        if placement is None:
            findings.quarantine("item.unplaced", "Horizon", horizon)
        return _Item(
            findings=findings,
            sheet_item_id=row.read("Item ID"),
            placement=placement,
            title=title,
            description=findings.text(row, "Description", ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH),
            expected_outcome=findings.text(row, "Outcome", ROADMAP_VISION_MAX_LENGTH),
            phase=findings.text(row, "Phase", ROADMAP_STATUS_LABEL_MAX_LENGTH),
            details=_details(row, findings),
            tags=_tags(row, findings),
            organisation_codes=_organisations(row, findings),
        )

    def _resolve_tags(self, roadmaps: list[_Roadmap]) -> list[PlannedTag]:
        """The tenant's tags, among items that passed in roadmaps that passed, in order.

        A tag is its English name case-folded; the first non-blank Welsh name stays, and
        a later item giving it another is quarantined.
        """
        tags: dict[str, PlannedTag] = {}
        for roadmap in roadmaps:
            if not roadmap.valid:
                continue
            for item in roadmap.items:
                if item.findings.quarantined:
                    continue
                conflicts = [
                    tag
                    for tag in item.tags
                    if tag.cy is not None
                    and (known := tags.get(tag.en.casefold())) is not None
                    and known.name.cy not in {None, tag.cy}
                ]
                if conflicts:
                    for tag in conflicts:
                        item.findings.quarantine("tag.welsh_conflict", "Labels (cy)", tag.cy)
                    continue
                for tag in item.tags:
                    key = tag.en.casefold()
                    known = tags.get(key)
                    if known is None or (known.name.cy is None and tag.cy is not None):
                        en = tag.en if known is None else known.name.en
                        tags[key] = PlannedTag(key=key, name=LocalisedText(en=en, cy=tag.cy))
        return list(tags.values())


def _details(row: Row, findings: _RowFindings) -> LocalisedText | None:
    """The item's details: each language an outline of its own (ADR-015, `STY-164` D5).

    A Welsh outline is kept whenever it is valid beside English details; one partly
    translated, with placeholder lines or nested otherwise than the English is a warning.
    """
    english = canonical_outline(row.read("Details"))
    welsh_cell = row.read_welsh("Details")
    welsh = canonical_outline(welsh_cell)
    for outline, column in ((english, "Details"), (welsh, "Details (cy)")):
        if outline.value is None:
            continue
        if len(outline.value) > ROADMAP_ITEM_DETAILS_MAX_LENGTH:
            findings.quarantine("details.too_long", column)
        elif not is_storable(outline.value) or _DETAILS.fullmatch(outline.value) is None:
            findings.quarantine("details.not_canonical", column)
    if welsh.value is not None and english.value is None:
        findings.quarantine("text.welsh_without_english", "Details (cy)", welsh_cell)
    if english.value is None:
        return None
    if welsh_cell:
        _warn_welsh_details(english, welsh, findings)
    return LocalisedText(en=english.value, cy=welsh.value)


def _warn_welsh_details(english: Outline, welsh: Outline, findings: _RowFindings) -> None:
    """Warns of Welsh details the owner should finish: kept, never dropped (`STY-164` D5)."""
    if welsh.placeholder_lines:
        findings.warn("details_cy.placeholder_lines", "Details (cy)")
    if len(welsh.levels) != len(english.levels):
        findings.warn("details_cy.line_count_differs", "Details (cy)")
    elif welsh.levels != english.levels:
        findings.warn("details_cy.levels_differ", "Details (cy)")


def _tags(row: Row, findings: _RowFindings) -> list[LocalisedText]:
    """The item's tags, paired English to Welsh by position, each English name once."""
    english = _split_entries(row.read("Labels"))
    welsh = [_or_blank(entry) for entry in _split_entries(row.read_welsh("Labels"))]
    if any(welsh) and len(welsh) != len(english):
        reason = "tag.welsh_without_english" if not any(english) else "tag.welsh_count_mismatch"
        findings.quarantine(reason, "Labels (cy)", row.read_welsh("Labels"))
        welsh = []
    tags: dict[str, LocalisedText] = {}
    for index, en in enumerate(english):
        cy = welsh[index] if index < len(welsh) else ""
        if en == "":
            if cy:
                findings.quarantine("tag.welsh_without_english", "Labels (cy)", cy)
            continue
        for value, column in ((en, "Labels"), (cy, "Labels (cy)")):
            if len(value) > TAG_NAME_MAX_LENGTH:
                findings.quarantine("tag.too_long", column, value)
            if _TAG_FORBIDDEN.search(value) or not is_storable(value):
                findings.quarantine("tag.invalid_character", column)
        tags.setdefault(en.casefold(), LocalisedText(en=en, cy=cy or None))
    return list(tags.values())


def _organisations(row: Row, findings: _RowFindings) -> tuple[str, ...]:
    """The item's organisation codes, in the built-in list's order, each once."""
    found: set[str] = set()
    for value in _split_entries(row.read("Organisations")):
        if value == "":
            continue
        code = _ORGANISATIONS.get(match_key(value))
        if code is None:
            findings.quarantine("organisation.unknown", "Organisations", value)
        else:
            found.add(code)
    return tuple(code for code in _ORGANISATION_ORDER if code in found)


def _planned_roadmap(roadmap: _Roadmap) -> PlannedRoadmap:
    positions: dict[str, int] = {}
    items: list[PlannedItem] = []
    item_ids: dict[str, UUID] = {}
    for item in roadmap.items:
        if item.findings.quarantined or item.placement is None or item.title is None:
            continue
        positions[item.placement] = positions.get(item.placement, 0) + 1
        key = uuid7()
        if item.sheet_item_id:
            item_ids[item.sheet_item_id] = key
        items.append(
            PlannedItem(
                id=key,
                row=item.findings.row,
                placement=item.placement,
                position=positions[item.placement],
                title=item.title,
                description=item.description,
                expected_outcome=item.expected_outcome,
                phase=item.phase,
                details=item.details,
                tag_keys=tuple(tag.en.casefold() for tag in item.tags),
                organisation_codes=item.organisation_codes,
            )
        )
    title = roadmap.title or LocalisedText(en=roadmap.short_name, cy=None)
    return PlannedRoadmap(
        row=roadmap.findings.row,
        short_name=roadmap.short_name,
        slug=roadmap.slug,
        published=roadmap.published,
        title=title,
        status_label=roadmap.status_label,
        vision=roadmap.vision,
        service_description=roadmap.service_description,
        product_lead=roadmap.product_lead,
        last_updated=roadmap.last_updated,
        family_key=roadmap.family_key,
        category_key=roadmap.category_key,
        items=tuple(items),
        item_ids=item_ids,
    )
