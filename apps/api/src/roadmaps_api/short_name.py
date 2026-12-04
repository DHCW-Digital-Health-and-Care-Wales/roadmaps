"""A roadmap's short name and the slug derived from it, as the editor has them (STY-128 S4).

The rule is the editor's `checkShortName` and the slug its `shortNameAddress`
(`apps/editor/src/domain/roadmap/short-name.ts`, STY-040 D8): trimmed and joined (NFC),
a short name holds Unicode letters, numbers, spaces and hyphens, at most 100 of them, and
its slug, folded to `a` to `z` and digits, is not empty. The editor counts UTF-16 units
where the API counts code points, so an astral letter makes the editor the stricter.
`fixtures/short-names/vectors.json` holds the cases both sides test.
"""

import re
import unicodedata
from dataclasses import dataclass
from typing import Final, Literal

from roadmaps_api.models import ROADMAP_SHORT_NAME_MAX_LENGTH
from roadmaps_api.text import fold_text, trim

type ShortNameProblem = Literal["blank", "invalid-character", "too-long", "no-address"]

_PERMITTED_SYMBOLS: Final = frozenset(" -")
_NOT_A_Z_OR_DIGIT: Final = re.compile(r"[^a-z0-9]+")


@dataclass(frozen=True)
class CheckedShortName:
    """The short name as it is kept, and what is wrong with it, if anything."""

    short_name: str
    problem: ShortNameProblem | None


def _is_permitted(character: str) -> bool:
    # `\p{L}`, `\p{N}`, a space or a hyphen.
    return character in _PERMITTED_SYMBOLS or unicodedata.category(character)[0] in "LN"


def short_name_slug(short_name: str) -> str:
    """The short name's slug: `Community Nursing` is `community-nursing` (ADR-009)."""
    return _NOT_A_Z_OR_DIGIT.sub("-", fold_text(short_name)).strip("-")


def check_short_name(typed: str) -> CheckedShortName:
    """Trims and joins the short name, then names its first problem, as the editor does."""
    short_name = unicodedata.normalize("NFC", trim(typed))
    return CheckedShortName(short_name=short_name, problem=_problem_with(short_name))


def _problem_with(short_name: str) -> ShortNameProblem | None:
    if not short_name:
        return "blank"
    if not all(_is_permitted(character) for character in short_name):
        return "invalid-character"
    if len(short_name) > ROADMAP_SHORT_NAME_MAX_LENGTH:
        return "too-long"
    if not short_name_slug(short_name):
        return "no-address"
    return None
