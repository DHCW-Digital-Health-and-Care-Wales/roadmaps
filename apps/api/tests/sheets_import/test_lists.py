"""STY-164 D5: the import's built-in lists are the public site's, entry for entry, in order.

`apps/public-site/scripts/sheet-lists.ts` names the categories and organisations a sheet
picks; the import keeps its own copy, so this reads that file's literals and compares.
"""

import re
from pathlib import Path
from typing import Final

from roadmaps_api.sheets_import.lists import BUILT_IN_CATEGORIES, BUILT_IN_ORGANISATIONS

SHEET_LISTS: Final = (
    Path(__file__).parents[4] / "apps" / "public-site" / "scripts" / "sheet-lists.ts"
).read_text(encoding="utf-8")
_STRING: Final = r'"([^"]*)"'
_SPACE: Final = r"\s*"


def _section(start: str, end: str) -> str:
    begin = SHEET_LISTS.index(start)
    return SHEET_LISTS[begin : SHEET_LISTS.index(end, begin)]


def test_the_categories_are_the_public_site_s_in_its_order() -> None:
    section = _section("const categories", "export const SHEET_CATEGORIES")
    pattern = rf"\[{_SPACE}{_STRING},{_SPACE}{_STRING},{_SPACE}{_STRING},?{_SPACE}\]"
    entries = re.findall(pattern, section)

    assert entries == [(c.key, c.name_en, c.name_cy) for c in BUILT_IN_CATEGORIES]
    assert [c.position for c in BUILT_IN_CATEGORIES] == [1, 2, 3, 4, 5, 6]


def test_the_organisations_are_the_public_site_s_fourteen_in_its_order() -> None:
    section = _section("export const SHEET_ORGANISATIONS", "\n]\n")
    pair = rf"\[{_SPACE}{_STRING},{_SPACE}{_STRING},?{_SPACE}\]"
    pattern = (
        rf"organisation\({_SPACE}{_STRING},{_SPACE}{_STRING},{_SPACE}(?:null|{pair}),"
        rf"{_SPACE}{pair},{_SPACE}{pair},?{_SPACE}(true)?"
    )
    entries = re.findall(pattern, section)

    assert len(entries) == 14
    assert entries == [
        (
            o.key,
            o.sheet_code,
            o.abbreviation_en or "",
            o.abbreviation_cy or "",
            o.short_name_en,
            o.short_name_cy,
            o.name_en,
            o.name_cy,
            "true" if o.national else "",
        )
        for o in BUILT_IN_ORGANISATIONS
    ]
