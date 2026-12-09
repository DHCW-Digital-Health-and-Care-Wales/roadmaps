"""A row's text fields read and bounded as the database bounds them (`STY-164` S2)."""

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.sheets_import.findings import RowFindings
from roadmaps_api.sheets_import.worksheet import Row
from roadmaps_api.text import is_storable


def read_text(
    row: Row, column: str, bound: int, findings: RowFindings, *, fallback: str = ""
) -> LocalisedText | None:
    """A bilingual text field, each language within `bound`; Welsh needs English."""
    en = row.read(column) or fallback
    cy = row.read_welsh(column)
    if cy and not en:
        findings.quarantine("text.welsh_without_english", f"{column} (cy)", cy)
    check_bounded(en, column, bound, findings)
    check_bounded(cy, f"{column} (cy)", bound, findings)
    return LocalisedText(en=en, cy=cy or None) if en else None


def check_bounded(value: str, column: str, bound: int, findings: RowFindings) -> None:
    """Quarantines text longer than `bound` or holding what the database refuses."""
    if len(value) > bound:
        findings.quarantine("text.too_long", column, value)
    if not is_storable(value):
        findings.quarantine("text.not_storable", column)
