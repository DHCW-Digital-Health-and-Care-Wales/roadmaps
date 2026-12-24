"""The key a new list entry is given, the public site's stable name for it (ADR-015).

Derived once from the entry's English text and never changed by a rename, so an address or
a lookup made from it keeps working (STY-242 D7).
"""

from collections.abc import Collection
from typing import Final

from roadmaps_api.text import slug

# Leaves room for a `-<n>` within `models.LIST_KEY_MAX_LENGTH`.
_BASE_MAX_LENGTH: Final = 54


def free_list_key(text: str, *, fallback: str, taken: Collection[str]) -> str:
    """The text's slug, or `fallback` for text with none, made one `taken` does not hold.

    A key taken already is numbered from `-2` up. Give every key the tenant's list holds,
    retired entries' included, read under the lists lock.
    """
    base = slug(text)[:_BASE_MAX_LENGTH].rstrip("-") or fallback
    key, number = base, 1
    while key in taken:
        number += 1
        key = f"{base}-{number}"
    return key
