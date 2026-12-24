"""Text as the editor treats it, so a value the editor checked reads the same here.

`trim` removes what ECMAScript's `String.prototype.trim` removes, not what `str.strip`
does, `collapse_white_space` collapses what ECMAScript's white space class matches, and
`fold_text` and `is_visible_text` are the editor's `foldText` and `isVisibleText`
(`apps/editor/src/lib/text.ts`).
"""

import re
import unicodedata
from typing import Final

# ECMAScript's WhiteSpace and LineTerminator: tab, vertical tab, form feed, the byte order
# mark, every space separator (Zs), line feed, carriage return and the two Unicode line
# and paragraph separators. `str.strip` also removes U+001C to U+001F and U+0085, and keeps
# U+FEFF.
_ECMASCRIPT_WHITE_SPACE: Final = (
    "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009"
    "\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
)
_MARK: Final = frozenset({"Mn", "Mc", "Me"})
_NOT_A_Z_OR_DIGIT: Final = re.compile(r"[^a-z0-9]+")
_WHITE_SPACE_RUN: Final = re.compile(f"[{re.escape(_ECMASCRIPT_WHITE_SPACE)}]+")
_ZERO_WIDTH_JOINER: Final = "\u200d"
_BLACK_FLAG: Final = "\U0001f3f4"
# The flags of England, Scotland and Wales, the only ones Unicode recommends that are spelt
# in tag characters: a black flag, `gbeng`, `gbsct` or `gbwls` in tags, and a cancel tag.
_SUBDIVISION_FLAG: Final = re.compile(
    f"{_BLACK_FLAG}\U000e0067\U000e0062(?:"
    "\U000e0065\U000e006e\U000e0067|"
    "\U000e0073\U000e0063\U000e0074|"
    "\U000e0077\U000e006c\U000e0073"
    ")\U000e007f"
)


def trim(value: str) -> str:
    """The value without leading or trailing white space, as JavaScript's `trim()` has it."""
    return value.strip(_ECMASCRIPT_WHITE_SPACE)


def collapse_white_space(value: str) -> str:
    """Each run of white space as one space, as JavaScript's white space class matches it."""
    return _WHITE_SPACE_RUN.sub(" ", value)


def is_storable(value: str) -> bool:
    """Whether PostgreSQL can hold the text.

    JSON may escape a NUL, which a `text` column cannot store, or an unpaired UTF-16
    surrogate, which UTF-8 cannot encode.
    """
    try:
        value.encode()
    except UnicodeEncodeError:
        return False
    return "\x00" not in value


def is_visible_text(value: str) -> bool:
    """Whether a reader can see the text, and all of it but white space (CHO-080 D6).

    It holds a letter, number, punctuation mark or symbol, no control character, and no
    format character (a bidirectional override, a zero-width space, a hidden tag) but those
    an emoji is spelt with: a joiner between two characters that are neither white space nor
    controls themselves, and the tags of the United Kingdom's three subdivision flags.
    Collapse white space first: a tab or line break is a control character.
    """
    # Each flag read once as the plain one it starts with, so tags left over are refused.
    text = _SUBDIVISION_FLAG.sub(_BLACK_FLAG, value)
    categories = [unicodedata.category(ch) for ch in text]
    return any(category[0] in "LNPS" for category in categories) and all(
        category not in {"Cc", "Cf"} or (text[at] == _ZERO_WIDTH_JOINER and _joins(categories, at))
        for at, category in enumerate(categories)
    )


def _joins(categories: list[str], at: int) -> bool:
    """Whether the character at `at` stands between two that are no control or white space."""
    return 0 < at < len(categories) - 1 and all(
        categories[beside][0] not in "CZ" for beside in (at - 1, at + 1)
    )


def fold_text(value: str) -> str:
    """Lower case with accents removed: `Ŵ` folds to `w`."""
    decomposed = unicodedata.normalize("NFKD", value)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) not in _MARK).lower()


def slug(value: str) -> str:
    """The text folded to `a` to `z` and digits, a hyphen for each run of anything else.

    `Môn & Rural Care` is `mon-rural-care`. A letter that folds to no other, as `ß` or `ł`,
    is such a run too, so text with no letter or digit left is an empty slug.
    """
    return _NOT_A_Z_OR_DIGIT.sub("-", fold_text(value)).strip("-")
