"""Where a roadmap item appears: one of six placements, in the order its page shows them.

ADR-014, STY-135 S1. Pure, so the database model, the scratch and the merge
(`roadmap_merge.py`) share one list.
"""

from typing import Final, Literal, get_args

# A `type` statement, so the OpenAPI document names it once.
type RoadmapItemPlacement = Literal[
    "recently-delivered", "now", "next", "later", "delivered-this-year", "not-doing"
]
ROADMAP_ITEM_PLACEMENTS: Final[tuple[str, ...]] = get_args(RoadmapItemPlacement.__value__)
