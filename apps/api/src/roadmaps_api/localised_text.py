"""Bilingual text as the services hold it: English always, Welsh beside it or absent.

The database keeps English and Welsh in split `_en`/`_cy` columns (ADR-015); a service
joins them into one `LocalisedText`, and a route maps it to `LocalisedTextResponse`
(`roadmaps_api.wire`) for the wire (ADR-017 _STY-116 amendments_).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class LocalisedText:
    en: str
    cy: str | None


def optional_text(en: str | None, cy: str | None) -> LocalisedText | None:
    """The text of two optional columns, or `None` with no English.

    Welsh without its English is never stored (each table's `_cy` check), so none is lost.
    """
    return None if en is None else LocalisedText(en=en, cy=cy)
