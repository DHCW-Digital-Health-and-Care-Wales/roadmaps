"""STY-164 S1: which tabs a run reads, and a tab `gviz` answered with the first tab instead."""

import pytest

from roadmaps_api.sheets_import.failures import ReadFailure, SourceError
from roadmaps_api.sheets_import.spreadsheet import read_spreadsheet
from roadmaps_api.sheets_import.worksheet import Worksheet

INDEX = Worksheet(
    name="Roadmaps",
    rows=(
        ("Sheet", "Enabled"),
        ("Product A", "Yes"),
        ("../../etc/passwd", "Yes"),
        ("Product A", "No"),
        ("Unknown", "Yes"),
        ("", "Yes"),
    ),
)
TAB = Worksheet(name="Product A", rows=(("Title", "Horizon"), ("Card", "Now")))


class FakeSource:
    """A sheet as `gviz` answers it: the first tab for any name it does not know."""

    def __init__(self, tabs: dict[str, Worksheet], index: Worksheet = INDEX) -> None:
        self._tabs = tabs
        self._index = index
        self.read: list[str] = []

    def read_index(self) -> Worksheet:
        return self._index

    def read_tab(self, name: str) -> Worksheet | None:
        self.read.append(name)
        return self._tabs.get(name, self._index)


def test_only_a_valid_short_name_s_tab_is_read_once_and_the_first_tab_answers_none() -> None:
    families = Worksheet(name="Families", rows=(("ID", "Name", "Colour"),))
    source = FakeSource({"Product A": TAB, "Families": families})

    spreadsheet = read_spreadsheet(source)

    assert source.read == ["Families", "Categories", "Product A", "Unknown"]
    assert (spreadsheet.families, spreadsheet.categories) == (families, None)
    assert spreadsheet.tabs == {"Product A": TAB, "Unknown": None}


def test_an_index_without_a_sheet_column_is_unreadable() -> None:
    index = Worksheet(name="Roadmaps", rows=(("Title",), ("A",)))

    with pytest.raises(SourceError) as raised:
        read_spreadsheet(FakeSource({}, index))

    assert (raised.value.failure, raised.value.tab) == (
        ReadFailure.INDEX_NO_SHEET_COLUMN,
        "Roadmaps",
    )
