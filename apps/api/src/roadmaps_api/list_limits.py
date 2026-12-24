"""How many entries each of a tenant's lists holds, retired ones included (CHO-082).

An addition through the API takes a list to its limit and no further, checked under the
tenant's `'lists'` lock (`refuse_past_cap` in `services/lists.py`). No database constraint
holds the limits, so an import may pass one, with a warning, and a change to an entry
already listed never meets one (ADR-015 _CHO-082 amendments_).
"""

from typing import Final

# A ceiling on abuse, far above ordinary use: every Product Lead adds tags by typing them.
MAX_TAGS: Final = 10_000
# Admins alone add these, and each is copied into every `'lists'` snapshot.
MAX_FAMILIES: Final = 200
MAX_CATEGORIES: Final = 200
MAX_ORGANISATIONS: Final = 200
