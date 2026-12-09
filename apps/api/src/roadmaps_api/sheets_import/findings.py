"""What the import found wrong with the sheet: a quarantined row, or a warning to fix later.

A finding names where it is (a tab, its 1-based spreadsheet row, row 1 being the header,
and a column by the import's own name for it) and why, as a reason code. Its `context` is
the cell's text, bounded, and goes only into the `--report-path` JSON file, never to
stdout or stderr (`STY-164` S3).
"""

from dataclasses import dataclass
from typing import Final

# Code points of a cell kept as a finding's context.
CONTEXT_MAX_LENGTH: Final = 200


@dataclass(frozen=True)
class Finding:
    tab: str
    row: int | None
    column: str | None
    reason: str
    context: str | None = None


def bounded_context(value: str | None) -> str | None:
    """The cell's text as a finding keeps it: at most `CONTEXT_MAX_LENGTH` code points."""
    if value is None or value == "":
        return None
    if len(value) <= CONTEXT_MAX_LENGTH:
        return value
    return value[: CONTEXT_MAX_LENGTH - 1] + "\u2026"
