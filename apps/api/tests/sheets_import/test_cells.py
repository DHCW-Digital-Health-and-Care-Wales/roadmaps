"""STY-164 S2: one cell's text read as the sheet's readers read it, in the database's form."""

import re
from datetime import date

import pytest

from roadmaps_api.models import ROADMAP_ITEM_DETAILS_PATTERN
from roadmaps_api.sheets_import.cells import (
    Outline,
    canonical_outline,
    name_key,
    normalised_colour,
    parse_sheet_date,
    welsh_outline,
)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("2026-10-01", date(2026, 10, 1)),
        ("2026-1-5", date(2026, 1, 5)),
        ("01/10/2026", date(2026, 10, 1)),
        ("5/1/2026", date(2026, 1, 5)),
        ("29/02/2028", date(2028, 2, 29)),
        ("29/02/2026", None),
        ("0000-01-01", None),
        ("2026-10-01T00:00", None),
        ("October 2026", None),
    ],
)
def test_last_updated_is_an_iso_or_uk_calendar_date(value: str, expected: date | None) -> None:
    assert parse_sheet_date(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("#ABCDEF", "#abcdef"),
        ("#325083", "#325083"),
        ("#abc", None),
        ("#abcdefa", None),
        ("abcdef", None),
    ],
)
def test_a_colour_is_any_case_rrggbb_kept_lower_case(value: str, expected: str | None) -> None:
    assert normalised_colour(value) == expected


def test_a_name_matches_folded_to_its_letters_and_numbers() -> None:
    assert name_key("Single-Record ") == name_key("single record") == "singlerecord"
    assert name_key("- !") == "- !"


@pytest.mark.parametrize(
    ("cell", "value", "levels", "placeholders"),
    [
        ("", None, (), 0),
        (
            "First\n- second\n--- third  deep\n  -- fourth\n\nfifth",
            "First\n- second\n-- third deep\n-- fourth\nfifth",
            (0, 1, 2, 2, 0),
            0,
        ),
        ("- nested first\r\ntop", "nested first\ntop", (0, 0), 0),
        ("a \t b\r- c\n-\n - \n--", "a b\n- c", (0, 1), 3),
    ],
)
def test_a_details_cell_is_canonical_hyphen_per_level_text(
    cell: str, value: str | None, levels: tuple[int, ...], placeholders: int
) -> None:
    outline = canonical_outline(cell)

    assert (outline.value, outline.levels, outline.placeholder_lines) == (
        value,
        levels,
        placeholders,
    )
    if value is not None:
        assert re.fullmatch(ROADMAP_ITEM_DETAILS_PATTERN, value)


@pytest.mark.parametrize(
    ("english", "welsh", "value", "placeholders", "orphans", "paired"),
    [
        ("One\n- two", "Un\n- dau", "Un\n- dau", 0, 0, True),
        ("One\n- two", "Un\ndau", "Un\n- dau", 0, 0, True),
        ("One\n- two", "Un\n-- dau", "Un\n- dau", 0, 0, True),
        ("One\n- two", "Un\n-dau", "Un\n- dau", 0, 0, True),
        ("One\n- two\n", "Un\ndau", "Un\n- dau", 0, 0, True),
        ("One", "-5 gradd", "-5 gradd", 0, 0, True),
        ("One\n- two\n-- three", "-\ndau\ntri", "dau\n- tri", 1, 0, True),
        ("One\n- two", "Un\n-", "Un", 1, 0, True),
        ("One\n-", "Un\ndau", "Un", 0, 1, True),
        ("One\n- two", "Un", "Un", 0, 0, False),
        ("One\n- two", "Un\n-\n- dau", "Un\n- dau", 1, 0, False),
    ],
    ids=[
        "nested-as-english",
        "nesting-borrowed",
        "own-dashes-stripped",
        "dashes-up-to-english-level",
        "trailing-blank-english",
        "a-dash-that-is-text",
        "partly-translated-settles",
        "placeholder",
        "beside-blank-english",
        "fewer-lines-own-outline",
        "more-lines-own-outline",
    ],
)
def test_welsh_details_take_the_english_nesting_line_by_line_else_their_own(  # noqa: PLR0913 - one table row
    english: str,
    welsh: str,
    value: str,
    *,
    placeholders: int,
    orphans: int,
    paired: bool,
) -> None:
    outline = welsh_outline(english, welsh)

    assert (outline.value, outline.placeholder_lines, outline.orphan_lines, outline.paired) == (
        value,
        placeholders,
        orphans,
        paired,
    )


@pytest.mark.parametrize(
    ("outline", "value"),
    [
        (canonical_outline("One\n- -5 gradd"), "One\n- -5 gradd"),
        (canonical_outline("- - two leads"), "- two leads"),
        (welsh_outline("One\n- two", "Un\n- -5 gradd"), "Un\n- -5 gradd"),
        (welsh_outline("One", "-5 gradd"), "-5 gradd"),
        (welsh_outline("One\nTwo", "Un\n- - dau"), "Un\n- dau"),
    ],
    ids=[
        "english-minus",
        "english-second-dash",
        "welsh-minus-after-nesting",
        "welsh-minus",
        "welsh-text-that-reads-as-nesting",
    ],
)
def test_a_line_whose_text_starts_with_a_hyphen_keeps_it_and_is_counted(
    outline: Outline, value: str
) -> None:
    assert (outline.value, outline.hyphen_lines) == (value, 1)
