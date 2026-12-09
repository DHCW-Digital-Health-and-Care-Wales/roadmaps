"""Pure readers of one cell's text: names, dates, colours, list entries and details outlines.

Each reads a cell as the editor and the public site read it from the sheet (ADR-009,
ADR-011), into the form the database keeps (ADR-015); none records a finding.
"""

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from typing import Final

from roadmaps_api.models import FAMILY_COLOUR_PATTERN
from roadmaps_api.text import collapse_white_space, fold_text, trim

_COLOUR: Final = re.compile(FAMILY_COLOUR_PATTERN)
_ANY_CASE_COLOUR: Final = re.compile(r"#[0-9A-Fa-f]{6}")
_ISO_DATE: Final = re.compile(r"([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})")
_UK_DATE: Final = re.compile(r"([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})")
LIST_SEPARATOR: Final = re.compile(r"[,\n]")
_LINE_BREAK: Final = re.compile(r"\r\n|\r|\n")
# The nesting dashes the sheet's readers strip: the editor's `^-+\s*` for English, and
# its `^-+\s+` for Welsh dashes followed by a space.
_ENGLISH_LEAD: Final = re.compile(r"^-+\s*")
_WELSH_LEAD: Final = re.compile(r"^-+\s+")
_MAX_DETAIL_LEVEL: Final = 2


def name_key(name: str) -> str:
    """A list entry's name as names match, as the editor's `nameKey` folds one."""
    folded = fold_text(name)
    return "".join(ch for ch in folded if unicodedata.category(ch)[0] in "LN") or trim(folded)


def parse_sheet_date(value: str) -> date | None:
    """`YYYY-MM-DD` or UK `DD/MM/YYYY` as a real calendar date, else `None`."""
    iso = _ISO_DATE.fullmatch(value)
    uk = _UK_DATE.fullmatch(value)
    if iso is not None:
        year, month, day = iso.groups()
    elif uk is not None:
        day, month, year = uk.groups()
    else:
        return None
    try:
        return date(int(year), int(month), int(day))
    except ValueError:
        return None


def normalised_colour(value: str) -> str | None:
    """Any-case `#RRGGBB` as lower-case `#rrggbb`, else `None` (`#rgb` included)."""
    if _ANY_CASE_COLOUR.fullmatch(value) is None:
        return None
    colour = value.lower()
    return colour if _COLOUR.fullmatch(colour) else None


def split_entries(cell: str, separator: re.Pattern[str] = LIST_SEPARATOR) -> list[str]:
    """A cell's trimmed entries; blanks keep their place, trailing ones dropped."""
    entries = [trim(entry) for entry in separator.split(cell)]
    while entries and entries[-1] == "":
        entries.pop()
    return entries


def or_blank(entry: str) -> str:
    """A Welsh entry of only hyphens means "use the English here"."""
    return "" if entry.strip("-") == "" else entry


@dataclass(frozen=True)
class Outline:
    """A details cell as canonical text, its settled levels and its placeholder lines.

    `paired` says a Welsh outline took its nesting from the English, line by line; one
    read on its own, its line count differing, is not paired. `orphan_lines` counts the
    Welsh lines of a paired outline beside a blank English line, which no reader shows.
    `hyphen_lines` counts lines whose text itself starts with a hyphen (`-5 gradd`), which
    canonical text cannot hold without reading it as nesting.
    """

    value: str | None
    levels: tuple[int, ...]
    placeholder_lines: int
    paired: bool = False
    orphan_lines: int = 0
    hyphen_lines: int = 0


def _shown_levels(levels: Iterable[int]) -> list[int]:
    """Each line one level under the last line before it written shallower, at most 2."""
    open_levels: list[int] = []
    shown: list[int] = []
    for level in levels:
        while open_levels and open_levels[-1] >= level:
            open_levels.pop()
        open_levels.append(level)
        shown.append(min(len(open_levels) - 1, _MAX_DETAIL_LEVEL))
    return shown


def _written_level(line: str) -> int:
    return len(line) - len(line.lstrip("-"))


def _detail_text(text: str) -> str:
    return trim(collapse_white_space(text))


def _outline(
    lines: list[tuple[int, str]], placeholders: int, *, paired: bool, orphans: int = 0
) -> Outline:
    """Lines of (written level, text) as canonical hyphen-per-level text, levels settled."""
    levels = _shown_levels(level for level, _ in lines)
    value = "\n".join(
        f"{'-' * level} {text}" if level else text
        for (_, text), level in zip(lines, levels, strict=True)
    )
    return Outline(
        value=value or None,
        levels=tuple(levels),
        placeholder_lines=placeholders,
        paired=paired,
        orphan_lines=orphans,
        hyphen_lines=sum(text.startswith("-") for _, text in lines),
    )


def canonical_outline(cell: str) -> Outline:
    """A details cell as canonical hyphen-per-level text, as the editor keeps details.

    Each line's leading hyphens nest it (ADR-011), stripped with the white space after them
    as the editor strips them; its white space is collapsed. A line of hyphens alone is a
    placeholder, dropped.
    Levels settle as the editor's `settleDetails` settles them (ADR-015 _STY-135 to
    STY-138 amendments_).
    """
    lines: list[tuple[int, str]] = []
    placeholders = 0
    for raw in _LINE_BREAK.split(cell):
        line = trim(raw)
        text = _english_text(line)
        if text == "":
            placeholders += line != ""
            continue
        lines.append((_written_level(line), text))
    return _outline(lines, placeholders, paired=False)


def _english_text(line: str) -> str:
    """An English line's text: its nesting dashes and the white space after them stripped."""
    return _detail_text(_ENGLISH_LEAD.sub("", line, count=1))


def _strip_welsh_dashes(line: str, level: int) -> str:
    """A Welsh line's text, as the editor's `stripWelshDashes` strips it.

    Dashes then white space are nesting, stripped; otherwise at most as many dashes as
    the English line has, so `-5 gradd` beside a top-level line keeps its dash.
    """
    if _WELSH_LEAD.match(line):
        return _detail_text(or_blank(_WELSH_LEAD.sub("", line, count=1)))
    return _detail_text(or_blank(line[min(level, _written_level(line)) :]))


def welsh_outline(english_cell: str, welsh_cell: str) -> Outline:
    """The Welsh details beside the English, kept whenever they are valid (`STY-164` D5).

    With as many lines as the English, each Welsh line takes the nesting of the English
    line beside it, as the sheet's readers show it (ADR-011 _STY-151 amendment_); a line
    beside a blank English one is dropped with it, and a blank or `-` Welsh line is a
    placeholder. With another count, the Welsh is read as an outline of its own.
    """
    english = split_entries(english_cell, _LINE_BREAK)
    welsh = split_entries(welsh_cell, _LINE_BREAK)
    if len(welsh) != len(english):
        return canonical_outline(welsh_cell)
    lines: list[tuple[int, str]] = []
    placeholders = 0
    orphans = 0
    for en, cy in zip(english, welsh, strict=True):
        level = _written_level(en)
        text = _strip_welsh_dashes(cy, level)
        if _english_text(en) == "":
            orphans += text != ""
        elif text == "":
            placeholders += 1
        else:
            lines.append((level, text))
    return _outline(lines, placeholders, paired=True, orphans=orphans)
