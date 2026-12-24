"""Checks a whole sheet against every database constraint, quarantining what one refuses.

Every rule `models.py` and `short_name.py` hold for lists, roadmaps and items is checked
here, none loosened (ADR-015 _Model the domain, not the spreadsheet_, `STY-164` S2). A row
a rule refuses is quarantined with its tab, 1-based row, column and a reason code; a
quarantined roadmap keeps its items out too. What the database takes but the owner should
still fix (a partly translated `Details (cy)`, a header the import ignores, a list's or a
tag's name holding a character that cannot be seen, `CHO-080`; more families or tags than
the API adds to, `CHO-082`) is a warning.

Rules that compare rows are judged among rows that passed on their own, in sheet order,
the first keeping its value: a derived family's colour and Welsh name, and a tag's Welsh
name, so a quarantined row never blocks a later valid one.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Final, Literal
from uuid import UUID, uuid7

from roadmaps_api.list_limits import MAX_FAMILIES, MAX_TAGS
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import (
    ROADMAP_PRODUCT_LEAD_MAX_LENGTH,
    ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH,
    ROADMAP_SLUG_MAX_LENGTH,
    ROADMAP_SLUG_PATTERN,
    ROADMAP_STATUS_LABEL_MAX_LENGTH,
    ROADMAP_TITLE_MAX_LENGTH,
    ROADMAP_VISION_MAX_LENGTH,
)
from roadmaps_api.sheets_import.cells import name_key, normalised_colour, parse_sheet_date
from roadmaps_api.sheets_import.fields import check_bounded, read_list_name, read_text
from roadmaps_api.sheets_import.findings import Finding, RowFindings
from roadmaps_api.sheets_import.items import ITEM_COLUMNS, Item, read_item, tag_key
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

FAMILY_COLUMNS: Final = Columns(required=("ID", "Name", "Colour"), optional=(), welsh=("Name",))
CATEGORY_COLUMNS: Final = Columns(required=("ID", "Name"), optional=(), welsh=("Name",))

_SLUG: Final = re.compile(ROADMAP_SLUG_PATTERN)
_CATEGORIES: Final = {match_key(category.name_en): category for category in BUILT_IN_CATEGORIES}


@dataclass
class _FamilyCells:
    """The family a roadmap's row names, as its own cells write it."""

    family_id: str
    name: LocalisedText | None
    colour_cell: str
    colour: str | None


@dataclass
class _Roadmap:
    findings: RowFindings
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
    items: list[Item] = field(default_factory=list)

    @property
    def valid(self) -> bool:
        return not self.findings.quarantined


@dataclass
class _ListTab[T]:
    """A list tab's valid entries, by ID and by name."""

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
            # The lists' own first, so neither the summary's nor the report's cap drops them.
            warnings=(
                *_over_limit("family", len(planned_families), MAX_FAMILIES),
                *_over_limit("tag", len(tags), MAX_TAGS),
                *self._warnings,
            ),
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

    def _collect(self, findings: RowFindings) -> None:
        self._quarantined.extend(findings.quarantined)
        self._warnings.extend(findings.warnings)

    # The list tabs.

    def _list_tab[T](
        self,
        worksheet: Worksheet | None,
        columns: Columns,
        entry: Callable[[Row, RowFindings], T | None],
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
            findings = RowFindings(worksheet.name, row.number)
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
        def family(row: Row, findings: RowFindings) -> PlannedFamily | None:
            name = read_list_name(row, "Name", findings)
            colour = normalised_colour(row.read("Colour"))
            if colour is None:
                findings.quarantine("colour.invalid", "Colour", row.read("Colour"))
            if name is None or colour is None:
                return None
            return PlannedFamily(key=name_key(name.en), name=name, colour=colour)

        return self._list_tab(self._sheet.families, FAMILY_COLUMNS, family)

    def _categories_tab(self) -> _ListTab[BuiltInCategory] | None:
        def category(row: Row, findings: RowFindings) -> BuiltInCategory | None:
            name = row.read("Name")
            built_in = _CATEGORIES.get(match_key(name))
            if name and built_in is None:
                findings.quarantine("category.not_built_in", "Name", name)
            return built_in

        return self._list_tab(self._sheet.categories, CATEGORY_COLUMNS, category)

    # Roadmaps: the index's rows.

    def _roadmap(self, row: Row) -> _Roadmap:
        findings = RowFindings(INDEX_TAB, row.number)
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
        title = read_text(row, "Title", ROADMAP_TITLE_MAX_LENGTH, findings, fallback=sheet)
        product_lead = row.read("Product Lead")
        check_bounded(product_lead, "Product Lead", ROADMAP_PRODUCT_LEAD_MAX_LENGTH, findings)
        return _Roadmap(
            findings=findings,
            row=row,
            sheet=sheet,
            short_name=checked.short_name,
            slug=slug,
            published=enabled == "Yes",
            title=title,
            status_label=read_text(row, "Status label", ROADMAP_STATUS_LABEL_MAX_LENGTH, findings),
            vision=read_text(row, "Vision", ROADMAP_VISION_MAX_LENGTH, findings),
            service_description=read_text(
                row, "Service description", ROADMAP_SERVICE_DESCRIPTION_MAX_LENGTH, findings
            ),
            product_lead=product_lead or None,
            last_updated=self._last_updated(row, findings),
            family=self._family_cells(row, findings),
        )

    def _last_updated(self, row: Row, findings: RowFindings) -> date | None:
        value = row.read("Last updated")
        if value == "":
            return None
        parsed = parse_sheet_date(value)
        if parsed is None:
            findings.quarantine("last_updated.invalid", "Last updated", value)
        elif parsed > self._latest_date:
            findings.quarantine("last_updated.future", "Last updated", value)
        return parsed

    def _family_cells(self, row: Row, findings: RowFindings) -> _FamilyCells:
        colour_cell = row.read("Colour")
        colour = normalised_colour(colour_cell)
        if colour_cell and colour is None:
            findings.quarantine("colour.invalid", "Colour", colour_cell)
        return _FamilyCells(
            family_id=row.read("Family ID"),
            name=read_list_name(row, "Family", findings),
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
        self._read_tab_items(roadmap, table)

    def _read_tab_items(self, roadmap: _Roadmap, table: Table) -> None:
        seen_ids: set[str] = set()
        for row in table.rows:
            item = read_item(row, RowFindings(roadmap.sheet, row.number))
            if item.sheet_item_id:
                if item.sheet_item_id in seen_ids:
                    item.findings.quarantine(
                        "item.duplicate_item_id", "Item ID", item.sheet_item_id
                    )
                seen_ids.add(item.sheet_item_id)
            roadmap.items.append(item)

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
                    and (known := tags.get(tag_key(tag.en))) is not None
                    and known.name.cy not in {None, tag.cy}
                ]
                if conflicts:
                    for tag in conflicts:
                        item.findings.quarantine("tag.welsh_conflict", "Labels (cy)", tag.cy)
                    continue
                for tag in item.tags:
                    key = tag_key(tag.en)
                    known = tags.get(key)
                    if known is None or (known.name.cy is None and tag.cy is not None):
                        en = tag.en if known is None else known.name.en
                        tags[key] = PlannedTag(key=key, name=LocalisedText(en=en, cy=tag.cy))
        return list(tags.values())


def _over_limit(entry: Literal["family", "tag"], planned: int, limit: int) -> list[Finding]:
    """The warning that a planned list passes the API's limit, if it does (CHO-082 S3).

    All of it is imported; its reason says, as its context spells out, what follows.
    """
    if planned <= limit:
        return []
    note = f"{planned} planned, limit {limit}: the API refuses additions until it is raised"
    return [Finding(INDEX_TAB, None, None, f"{entry}.over_limit_additions_refused", note)]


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
                tag_keys=tuple(tag_key(tag.en) for tag in item.tags),
                organisation_keys=item.organisation_keys,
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
