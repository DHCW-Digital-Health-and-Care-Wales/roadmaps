"""What the import found wrong with the sheet: a quarantined row, or a warning to fix later.

A finding names where it is (a tab, its 1-based spreadsheet row, row 1 being the header,
and a column by the import's own name for it) and why, as a reason code. Its `context` is
the cell's text, bounded, and goes only into the `--report-path` JSON file, never to
stdout or stderr (`STY-164` S3).
"""

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Final

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.text import is_storable

if TYPE_CHECKING:
    from roadmaps_api.sheets_import.worksheet import Row

# Code points of a cell kept as a finding's context.
CONTEXT_MAX_LENGTH: Final = 200
ELLIPSIS: Final = "\u2026"


@dataclass(frozen=True)
class Finding:
    tab: str
    row: int | None
    column: str | None
    reason: str
    context: str | None = None


def cut(value: str, limit: int) -> str:
    """`value` at most `limit` code points long, an ellipsis ending one cut short."""
    return value if len(value) <= limit else value[: limit - 1] + ELLIPSIS


def bounded_context(value: str | None) -> str | None:
    """The cell's text as a finding keeps it: at most `CONTEXT_MAX_LENGTH` code points."""
    if value is None or value == "":
        return None
    return cut(value, CONTEXT_MAX_LENGTH)


@dataclass
class RowFindings:
    """The findings of one row, which it is quarantined by when any is a quarantine.

    A row keeps one finding of each reason in each column, the first, so a cell of many
    bad entries is one finding, and a row's findings are bounded by its columns.
    """

    tab: str
    row: int
    quarantined: list[Finding] = field(default_factory=list)
    warnings: list[Finding] = field(default_factory=list)
    _seen: set[tuple[bool, str | None, str]] = field(default_factory=set, repr=False)

    def quarantine(self, reason: str, column: str | None, context: str | None = None) -> None:
        self._add(self.quarantined, reason, column, context)

    def warn(self, reason: str, column: str | None, context: str | None = None) -> None:
        self._add(self.warnings, reason, column, context)

    def _add(
        self, findings: list[Finding], reason: str, column: str | None, context: str | None
    ) -> None:
        key = (findings is self.quarantined, column, reason)
        if key in self._seen:
            return
        self._seen.add(key)
        findings.append(Finding(self.tab, self.row, column, reason, bounded_context(context)))

    def text(
        self,
        row: Row,
        column: str,
        bound: int,
        *,
        fallback: str = "",
    ) -> LocalisedText | None:
        """A bilingual text field, bounded as its columns are."""
        en = row.read(column) or fallback
        cy = row.read_welsh(column)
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
