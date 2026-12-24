"""What the import found wrong with the sheet: a quarantined row, or a warning to fix later.

A finding names where it is (a tab, its 1-based spreadsheet row, row 1 being the header,
and a column by the import's own name for it) and why, as a reason code. One about a whole
planned list names the index tab alone. Its `context` is the cell's text, bounded, or a
planned list's size and limit, and goes only into the `--report-path` JSON file, never to
stdout or stderr (`STY-164` S3).
"""

from dataclasses import dataclass, field
from typing import Final, Literal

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


type _Kind = Literal["quarantine", "warning"]


@dataclass
class RowFindings:
    """The findings of one row, which it is quarantined by when any is a quarantine.

    A row keeps one finding of each kind and reason in each column, the first, so a cell of
    many bad entries is one finding, and a row's findings are bounded by its columns.
    """

    tab: str
    row: int
    quarantined: list[Finding] = field(default_factory=list)
    warnings: list[Finding] = field(default_factory=list)
    _seen: set[tuple[_Kind, str | None, str]] = field(default_factory=set, repr=False)

    def quarantine(self, reason: str, column: str | None, context: str | None = None) -> None:
        self._add("quarantine", reason, column, context)

    def warn(self, reason: str, column: str | None, context: str | None = None) -> None:
        self._add("warning", reason, column, context)

    def _add(self, kind: _Kind, reason: str, column: str | None, context: str | None) -> None:
        if (kind, column, reason) in self._seen:
            return
        self._seen.add((kind, column, reason))
        findings = self.quarantined if kind == "quarantine" else self.warnings
        findings.append(Finding(self.tab, self.row, column, reason, bounded_context(context)))
