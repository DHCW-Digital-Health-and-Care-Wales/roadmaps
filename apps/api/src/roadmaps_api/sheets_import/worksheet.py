"""A tab of the sheet as CSV, its columns found by their row-1 header (ADR-009, ADR-011).

Headers match as the public site and the editor match them: ignoring case, accents,
spaces and punctuation; the first header of a column wins; a Welsh column is its English
header with a Welsh suffix (`Title (cy)`, `Title - Cymraeg`, `Title (Welsh)`); unknown
columns are ignored but still make a row non-blank. Cells are trimmed as JavaScript
trims them, and a row whose every read cell is blank is skipped.
"""

import csv
import io
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Final

from roadmaps_api.sheets_import.failures import ReadFailure, SourceError
from roadmaps_api.sheets_import.findings import Finding, bounded_context
from roadmaps_api.text import fold_text, trim

# The most columns a tab may have: far past the 15 the index has.
MAX_COLUMNS: Final = 200
# Code points of a header cell read as a Welsh column's: far past the longest known
# header's, and short enough that matching one stays quick whatever its text.
WELSH_HEADER_MAX_LENGTH: Final = 100

_NOT_KEY: Final = re.compile(r"[^a-z0-9]")
_WELSH_HEADER: Final = re.compile(
    r"^(.+?)[\s(\[\-_]+(?:cy|cym|cymraeg|welsh)[\s)\]]*$", re.IGNORECASE
)
_WELSH_SUFFIX: Final = ":cy"


@dataclass(frozen=True)
class Worksheet:
    """A tab's name and its rows of cells, row 1 (index 0) the header."""

    name: str
    rows: tuple[tuple[str, ...], ...]


def parse_csv(name: str, data: bytes, *, max_rows: int) -> Worksheet:
    """The tab's CSV as rows, refusing text that is not UTF-8 or well-formed CSV.

    At most `max_rows` rows, header included, and `MAX_COLUMNS` cells in each.
    """
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise SourceError(ReadFailure.CSV_NOT_UTF8, name) from None
    rows: list[tuple[str, ...]] = []
    try:
        for row in csv.reader(io.StringIO(text, newline=""), strict=True):
            if len(rows) >= max_rows:
                raise SourceError(ReadFailure.CSV_TOO_MANY_ROWS, name)
            if len(row) > MAX_COLUMNS:
                raise SourceError(ReadFailure.CSV_TOO_MANY_COLUMNS, name)
            rows.append(tuple(row))
    except csv.Error:
        raise SourceError(ReadFailure.CSV_MALFORMED, name) from None
    return Worksheet(name=name, rows=tuple(rows))


def match_key(value: str) -> str:
    """A header or value as it is matched: `" GP & Community services"` is `gpcommunityservices`."""
    return _NOT_KEY.sub("", fold_text(value))


@dataclass(frozen=True)
class Columns:
    """A tab's known columns, by their English header, and those that may have Welsh."""

    required: tuple[str, ...]
    optional: tuple[str, ...]
    welsh: tuple[str, ...]


@dataclass(frozen=True)
class Row:
    """One non-blank row: its spreadsheet row number and its trimmed cells."""

    number: int
    cells: Mapping[str, str]

    def read(self, column: str) -> str:
        """The trimmed English cell of `column`, `""` when blank or missing."""
        return self.cells.get(match_key(column), "")

    def read_welsh(self, column: str) -> str:
        """The trimmed Welsh cell of `column`, `""` when blank or missing."""
        return self.cells.get(match_key(column) + _WELSH_SUFFIX, "")


@dataclass(frozen=True)
class Table:
    """A tab read by its header: its non-blank rows and what its header lacks."""

    rows: tuple[Row, ...]
    missing_required: tuple[str, ...]
    findings: tuple[Finding, ...] = field(default=())


def has_column(worksheet: Worksheet, column: str) -> bool:
    """Whether the tab's header names `column`, as gviz's first-tab answer is told apart."""
    header = worksheet.rows[0] if worksheet.rows else ()
    return any(match_key(cell) == match_key(column) for cell in header)


def _header_keys(worksheet: Worksheet, columns: Columns) -> tuple[list[str | None], list[Finding]]:
    """Each header cell's column key, or `None` for a cell whose column is ignored."""
    translatable = {match_key(column) for column in columns.welsh}
    header = worksheet.rows[0] if worksheet.rows else ()
    seen: set[str] = set()
    keys: list[str | None] = []
    findings: list[Finding] = []
    for cell in header:
        text = trim(cell)
        welsh = _WELSH_HEADER.match(text) if len(text) <= WELSH_HEADER_MAX_LENGTH else None
        key = match_key(cell)
        if welsh is not None:
            base = match_key(welsh.group(1))
            if base not in translatable:
                findings.append(_header_finding(worksheet, "header.welsh_not_allowed", cell))
                keys.append(None)
                continue
            key = base + _WELSH_SUFFIX
        if not key:
            keys.append(None)
            continue
        if key in seen:
            findings.append(_header_finding(worksheet, "header.duplicate_column", cell))
            keys.append(None)
            continue
        seen.add(key)
        keys.append(key)
    return keys, findings


def _header_finding(worksheet: Worksheet, reason: str, cell: str) -> Finding:
    return Finding(
        tab=worksheet.name, row=1, column=None, reason=reason, context=bounded_context(cell)
    )


def read_table(worksheet: Worksheet, columns: Columns) -> Table:
    """The tab's non-blank rows by column, numbered as the spreadsheet numbers them."""
    keys, findings = _header_keys(worksheet, columns)
    present = {key for key in keys if key is not None}
    missing_required = tuple(
        column for column in columns.required if match_key(column) not in present
    )
    findings.extend(
        Finding(tab=worksheet.name, row=1, column=column, reason="header.missing_column")
        for column in columns.optional
        if match_key(column) not in present
    )
    rows: list[Row] = []
    for index, cells in enumerate(worksheet.rows[1:], start=2):
        values = {
            key: trim(cells[position]) if position < len(cells) else ""
            for position, key in enumerate(keys)
            if key is not None
        }
        if any(values.values()):
            rows.append(Row(number=index, cells=values))
    return Table(rows=tuple(rows), missing_required=missing_required, findings=tuple(findings))
