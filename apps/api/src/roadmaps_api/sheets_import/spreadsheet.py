"""The sheet's tabs, read from a source: the index, the list tabs and each roadmap's tab.

A roadmap's tab is read only when its `Sheet` value is a valid short name (letters,
numbers, spaces and hyphens), so no other name reaches a URL or a path. A tab answered
with a `Sheet` column is the index: `gviz` answers the first tab for a name it does not
know, so the tab is missing (ADR-009).
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Final

from roadmaps_api.sheets_import.failures import ReadFailure, SourceError
from roadmaps_api.sheets_import.sources import CATEGORIES_TAB, FAMILIES_TAB, Source
from roadmaps_api.sheets_import.worksheet import Columns, Worksheet, has_column, read_table
from roadmaps_api.short_name import check_short_name

SHEET_COLUMN: Final = "Sheet"

INDEX_COLUMNS: Final = Columns(
    required=(SHEET_COLUMN,),
    optional=(
        "Enabled",
        "Title",
        "Category",
        "Family",
        "Status label",
        "Last updated",
        "Colour",
        "Vision",
        "Service description",
        "Product Lead",
    ),
    welsh=("Title", "Family", "Status label", "Vision", "Service description"),
)


@dataclass(frozen=True)
class Spreadsheet:
    index: Worksheet
    families: Worksheet | None
    categories: Worksheet | None
    # Each readable `Sheet` value's tab, `None` when the sheet has no such tab.
    tabs: Mapping[str, Worksheet | None]


def read_spreadsheet(source: Source) -> Spreadsheet:
    """Reads every tab the index names by a valid short name, and the list tabs."""
    index = source.read_index()
    table = read_table(index, INDEX_COLUMNS)
    if table.missing_required:
        raise SourceError(ReadFailure.INDEX_NO_SHEET_COLUMN, index.name)
    families = _read_optional(source, FAMILIES_TAB)
    categories = _read_optional(source, CATEGORIES_TAB)
    tabs: dict[str, Worksheet | None] = {}
    for row in table.rows:
        sheet = row.read(SHEET_COLUMN)
        if sheet in tabs or check_short_name(sheet).problem is not None:
            continue
        tabs[sheet] = _read_optional(source, sheet)
    return Spreadsheet(index=index, families=families, categories=categories, tabs=tabs)


def _read_optional(source: Source, name: str) -> Worksheet | None:
    worksheet = source.read_tab(name)
    if worksheet is None or has_column(worksheet, SHEET_COLUMN):
        return None
    return worksheet
