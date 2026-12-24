"""A row's text fields read and bounded as the database bounds them (`STY-164` S2).

A list's or a tag's name is also held to the rule its API routes hold it to, as a warning
the owner should fix before the import, since the database does not hold it (`CHO-080` S3).
"""

from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.models import LIST_NAME_MAX_LENGTH
from roadmaps_api.sheets_import.findings import RowFindings
from roadmaps_api.sheets_import.worksheet import Row
from roadmaps_api.text import collapse_white_space, is_storable, is_visible_text, trim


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


def read_list_name(row: Row, column: str, findings: RowFindings) -> LocalisedText | None:
    """A list's bilingual name, warning of one the API would refuse as unseen."""
    warn_unseen(row.read(column), column, findings)
    warn_unseen(row.read_welsh(column), f"{column} (cy)", findings)
    return read_text(row, column, LIST_NAME_MAX_LENGTH, findings)


def warn_unseen(name: str, column: str, findings: RowFindings) -> None:
    """Warns of a name that, its white space collapsed, holds a character none can see."""
    if name and not is_visible_text(trim(collapse_white_space(name))):
        findings.warn("text.invisible_character", column, name)


def check_bounded(value: str, column: str, bound: int, findings: RowFindings) -> None:
    """Quarantines text longer than `bound` or holding what the database refuses."""
    if len(value) > bound:
        findings.quarantine("text.too_long", column, value)
    if not is_storable(value):
        findings.quarantine("text.not_storable", column)
