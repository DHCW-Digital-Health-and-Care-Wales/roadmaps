"""STY-164 S1, S2: a tab's CSV and its header, read as the public site and the editor read them."""

import time

import pytest

from roadmaps_api.sheets_import.failures import ReadFailure, SourceError
from roadmaps_api.sheets_import.worksheet import (
    MAX_COLUMNS,
    Columns,
    Worksheet,
    has_column,
    match_key,
    parse_csv,
    read_table,
)

COLUMNS = Columns(required=("Title", "Horizon"), optional=("Details",), welsh=("Title", "Details"))


def sheet(*rows: tuple[str, ...]) -> Worksheet:
    return Worksheet(name="Tab", rows=rows)


def test_csv_is_read_with_quoted_commas_line_breaks_and_a_byte_order_mark() -> None:
    data = '\ufeffTitle,Details\r\n"A, b","one\n- two"\r\n'.encode()

    assert parse_csv("Tab", data, max_rows=10).rows == (
        ("Title", "Details"),
        ("A, b", "one\n- two"),
    )


@pytest.mark.parametrize(
    ("data", "max_rows", "failure"),
    [
        (b"\xff\xfe", 10, ReadFailure.CSV_NOT_UTF8),
        (b'a,"b\nc', 10, ReadFailure.CSV_MALFORMED),
        (b'a,"b"c\n', 10, ReadFailure.CSV_MALFORMED),
        (b"a\nb\nc\n", 2, ReadFailure.CSV_TOO_MANY_ROWS),
        (b"," * MAX_COLUMNS + b"\n", 10, ReadFailure.CSV_TOO_MANY_COLUMNS),
    ],
    ids=["not-utf8", "open-quote", "text-after-quote", "rows", "columns"],
)
def test_a_tab_that_is_not_bounded_csv_fails_naming_it(
    data: bytes, max_rows: int, failure: ReadFailure
) -> None:
    with pytest.raises(SourceError) as raised:
        parse_csv("Tab", data, max_rows=max_rows)

    assert (raised.value.failure, raised.value.tab) == (failure, "Tab")


def test_a_header_matches_ignoring_case_accents_spaces_and_punctuation() -> None:
    assert match_key(" Status-Label ") == "statuslabel"
    assert match_key("Ŵyneb") == "wyneb"
    assert has_column(sheet(("x", " sHeEt ")), "Sheet")
    assert not has_column(sheet(), "Sheet")


@pytest.mark.parametrize(
    "welsh_header", ["Title (cy)", "Title(CY)", "Title - Cymraeg", "Title (Welsh)", "title_cym"]
)
def test_a_welsh_column_is_its_english_header_with_a_welsh_suffix(welsh_header: str) -> None:
    table = read_table(
        sheet(("Title", welsh_header, "Horizon", "Details"), ("A", "B", "Now", "")), COLUMNS
    )

    assert table.rows[0].read_welsh("Title") == "B"
    assert table.findings == ()


def test_a_header_cell_too_long_to_be_a_welsh_column_s_is_read_quickly_as_unknown() -> None:
    # Matching this against the Welsh suffix backtracks for minutes; a header this long
    # is no column's, Welsh or not.
    long_header = "a" + "-" * 100_000 + "x"
    started = time.perf_counter()

    table = read_table(sheet(("Title", "Horizon", long_header), ("A", "Now", "B")), COLUMNS)

    assert time.perf_counter() - started < 10
    assert table.rows[0].read("Title") == "A"
    assert table.missing_required == ()


def test_rows_are_numbered_as_the_sheet_numbers_them_trimmed_and_blank_ones_skipped() -> None:
    table = read_table(
        sheet(
            ("Title", "Horizon", "Notes"),
            ("\u00a0A\ufeff ", "Now", ""),
            ("", "", ""),
            ("", "", "only a note"),
            ("B",),
        ),
        COLUMNS,
    )

    assert [(row.number, row.read("Title"), row.read("Horizon")) for row in table.rows] == [
        (2, "A", "Now"),
        (4, "", ""),
        (5, "B", ""),
    ]


def test_a_header_s_problems_are_warnings_and_a_missing_required_column_is_named() -> None:
    table = read_table(
        sheet(("Title", "TITLE", "Colour (cy)", "", "Notes"), ("A", "B", "C", "D", "E")),
        COLUMNS,
    )

    assert table.rows[0].read("Title") == "A"
    assert table.missing_required == ("Horizon",)
    assert [(f.row, f.column, f.reason, f.context) for f in table.findings] == [
        (1, None, "header.duplicate_column", "TITLE"),
        (1, None, "header.welsh_not_allowed", "Colour (cy)"),
        (1, "Details", "header.missing_column", None),
    ]
