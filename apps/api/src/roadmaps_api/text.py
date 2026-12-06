"""Text as the editor treats it, so a value the editor checked reads the same here.

`trim` removes what ECMAScript's `String.prototype.trim` removes, not what `str.strip`
does, `collapse_white_space` collapses what ECMAScript's white space class matches, and
`fold_text` is the editor's `foldText` (`apps/editor/src/lib/text.ts`).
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
_WHITE_SPACE_RUN: Final = re.compile(f"[{re.escape(_ECMASCRIPT_WHITE_SPACE)}]+")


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


def fold_text(value: str) -> str:
    """Lower case with accents removed: `Ŵ` folds to `w`."""
    decomposed = unicodedata.normalize("NFKD", value)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) not in _MARK).lower()
