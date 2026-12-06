# STY-146: Pure three-way merge engine for placement orders, moves and new-item positions

- **Status**: Done — placement order conflicts, moves, new-item positions and each changed placement's whole `1..n` sequence added to the pure merge, held to `planRoadmapPublish` by the shared cross-language vectors
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-145](STY-145-pure-three-way-merge-engine-fields-sets-and-removals.md) (hard, Done)
- **Binding ADRs**: ADR-012, ADR-015 §Model the domain, not the spreadsheet, §Editing, §EPC-026 amendments
- **Suggested model**: Opus — placement order conflict detection, move-to-end ordering, new-item insertion positions and shared cross-language vectors at 100% branch coverage
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/479

## Summary

Completes the API's pure three-way merge engine by adding placement order merging, item moves between placements and new-item positioning. Detects order conflicts against each reordered placement's carried `base` order (`ADR-012`), appends moved items last in their new placement in the order they were moved when that placement was not explicitly reordered (`STY-051`), inserts new items at their chosen position or at the end of their placement, and computes dense `1..n` integer positions for every affected placement — verified against the shared cross-language vector fixture.

## Scope

Extends `STY-145`'s pure, framework-free Python merge module and the shared cross-language JSON vector fixture (`pytest` + `vitest`) with placement ordering, move-to-end sequencing, removed/gone-item exclusion and dense `1..n` position computation. Zero SQL or HTTP code (`STY-147`).

## Acceptance criteria

### S1: Placement order conflict detection and resolution rules (`ADR-012` _STY-050_)

**Given** current items grouped by placement in current position order, pending `orders` (each `{ placement, base: list[UUID], items: list[UUID] }`), pending item placement moves, pending `newItems`, and the `STY-145` missing/removed/gone outcomes
**When** the merge engine evaluates each placement in `orders`
**Then**:

- Computes `was` as the current item IDs in `placement` in current position order
- Computes `present` as `[...staying current items (not removed, not moved out), ...items moved INTO placement (in items order), ...newItems placed in placement (in newItems order)]`
- Computes target sequence `arranged` as the IDs in `order.items` that belong to `present` (in `order.items` sequence), followed by any remaining IDs of `present` (such as items a co-lead added or moved in) in their existing order
- Filters `order.base` to exclude `notFound` items (`missing_item_ids` and already-gone removals per `ADR-012` _STY-050_)
- Treats the placement order as **non-conflicting** if and only if `filtered_base == was` (base held) OR `arranged == was` (convergent no-op)
- Otherwise records an order conflict carrying **only** `{ placement, current: [{ itemId, title }] }` (each current item's UUID and bilingual `title` in current position order, never echoing `base` or `pending`, matching `STY-147` R1 Q4a)

### S2: Moved items, new-item positioning and dense `1..n` positions (`ADR-012` _STY-045_, _STY-051_)

**Given** a conflict-free merge with any combination of item moves, reorders, removals and `newItems`
**When** final placement positions are calculated
**Then**:

- For every placement with a pending order: assigns contiguous `1..n` positions matching `arranged` (inserting any new item at its exact position in `arranged`, and appending moved-in/co-lead items not listed in `order.items` last)
- For every placement **without** a pending order that loses an item (removed or moved out) or gains an item (moved in or newly added): keeps staying items in their relative current order, appends items moved into that placement last in the order they appear in `changes.items` (matching `publish-plan.ts`'s `movedTo` rule), appends `newItems` for that placement after them in `newItems` order, and assigns contiguous `1..n` positions
- Leaves unaffected placements untouched (emitting zero position rewrites for placements whose item sequence did not change)
- If every pending order and move converges to the existing sequence with no other writes, reports a convergent no-op outcome

### S3: Shared cross-language vector parity and 100% branch coverage (D1)

**Given** extended shared JSON vectors covering reorder happy path, order conflict on co-lead reorder/add/remove, already-gone item filtered out of `base` without conflict, convergent reorder, move to end of unordered placement, multiple moves preserving move order, move into an explicitly ordered placement, new item appended last vs inserted at an explicit order position, and removal compacting positions
**When** `pnpm api:test` (`pytest`) and `pnpm editor:test` (`vitest`) run
**Then**:

- Both suites verify every shared order/move/new-item vector identically against Python's merge engine and TypeScript's `planRoadmapPublish`
- The pure Python merge module stays framework-free and maintains 100% branch coverage

## Tests

- Pure Python unit tests (`apps/api/tests/test_roadmap_merge.py`) covering every branch of S1 and S2, verifying contiguous `1..n` positions on every affected placement and zero redundant writes on unaffected placements.
- Shared JSON vector tests in `pytest` and `vitest` (`fixtures/roadmap-merge/vectors.json`).

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): isolate placement order, move and new-item position calculation in its own pure-logic story (`STY-146`) verified by shared vectors ahead of `POST /save` (`STY-147`).
- **D2** (owner, 2026-12-06, grilling R1 Q4a, with Opus): order conflicts carry `{ placement, current: [{ itemId, title }] }` (server state only, no echoed `base`/`pending`) so `ConflictReviewDialog` renders titles without an extra fetch.

## Starting point

- Audited at `1af5178b`:
  - `apps/editor/src/domain/roadmap/publish-plan.ts:330-411`, `placement-order.ts:67-81` and `item-moves.ts:52-65` hold the exact order, move and new-item positioning rules to mirror.

## Out of scope

- Transactional SQL position rewrites (`UPDATE … FROM (VALUES …)` under `DEFERRABLE INITIALLY IMMEDIATE`) and `POST /save` HTTP wiring (`STY-147`).

## Delivery

### Departures

- **Each changed placement's whole sequence, not each moved item's number** (agent):
  `MergeWrites.placements` holds a `PlacementPositions` (`placement`, `item_ids`) for each
  placement whose items change, in page order, its items in their merged order;
  `positions` numbers them `1..n`. `STY-147` rewrites a placement's positions in one
  statement, so the merge hands it the whole placement; an unchanged placement is left
  out (S2), and so is one left with no items, which has no position to write.
- **The six placements moved to a pure module** (agent): `roadmaps_api/item_placements.py`
  now holds `RoadmapItemPlacement` and `ROADMAP_ITEM_PLACEMENTS`, which `models.py`,
  `scratch_payload.py`, `repositories/roadmap_items.py` and their tests import, so the
  merge, which import-linter keeps free of SQLAlchemy, walks them in page order. The
  OpenAPI document is unchanged (`pnpm api:contract` wrote no diff).
- **A move counts for an order whether written or not** (agent), as `planRoadmapPublish`'s
  `movedTo` does: an item with an edited placement leaves the placement it is in and joins
  the one it was moved to when comparing an order, even when a co-lead made the move too;
  a move beneath a removal moves nothing (STY-049 D5).
- **The editor's runner compares where the plan leaves each placement's items** (agent): it
  sets the plan's placement writes on the items as read and makes its moves, new items
  (`before` or last) and removals through `writtenItems`
  (`apps/editor/src/domain/roadmap/testing/written-items.ts`), which the in-memory repository's
  `apply` now calls too, so the runner and the repository contract's double share one
  rule; it compares each changed placement's items, not the moves themselves. New items
  compare in the order added, since the order a spreadsheet writes them in is its own. An
  order conflict's `current` compares each item's id and title, the Welsh `""` there for
  none.
- **Three STY-145 vectors gained positions** (agent): an item moved, an item removed and a
  new item now also change their placements, so "an item moved from the placement it
  holds is written", "an item removed as loaded is deleted" and "a new item is written"
  carry `placements`, and `test_a_new_item_to_write_is_handed_back_whole` reads the new
  items alone.
- **Test order** (agent): the 19 new order, move and new-item vectors ran red first (an
  import error, then 16 failing on the types alone) before the rules were written. Each
  rule's condition was then broken in turn: three left the suite green (a move beneath a
  removal, a placement back at its base, a move a co-lead made too), and gained a vector
  each, which each break turns red. `PlacementPositions.positions` was written with the
  types, so its test passed first and was shown red by numbering from 0. The editor's
  runner tests existing code, so it passed first and was shown to discriminate by
  breaking every placement and order-conflict outcome (21 of 57 red in both runners) and
  each of its own conditions (placement writes, moves, inserts, removals, empty and
  unchanged placements, new items' order: each red). `writtenItems`, lifted from the
  in-memory repository in review, is held by the repository contract: breaking its
  moves, inserts or deletes turns 31, 3 and 16 of `vitest related`'s 1428 tests red.

### Contract for dependents

- `ScratchChanges.orders` holds a `PlacementOrder` (`placement`, `base`, `items`, ids in
  order) per reordered placement, as `ScratchPlacementOrder` carries it, and
  `ScratchChanges.items` keeps the scratch's order, which is the order items were moved.
  `Draft.items` must hold each placement's items in their position order.
- `MergeRefused.order_conflicts` holds `OrderConflict` (`placement`, `current`: each item
  the placement holds now as `OrderConflictItem(item_id, title)`, `title` bilingual
  `LocalisedText`, in position order), never the scratch's `base` or `items` (D2).
- `MergeWrites.placements` holds each placement whose items change, in page order:
  `item_ids` in merged order, new items' ids among them, and `positions` as
  `(item_id, 1..n)` for `STY-147`'s single-statement rewrite under `STY-135`'s
  `DEFERRABLE INITIALLY IMMEDIATE` constraint. A merge whose orders and moves leave every
  placement as it is, with nothing else to write, is `MergeConverged`.

### Scenario evidence

| Scenario                                                    | Held by                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 order written; conflict naming only current items        | Vectors "a placement reordered from the order it holds is written, and no other placement", "a placement a co-lead reordered…", "…added an item to…", "…removed an item from is an order conflict", "any conflict or missing item refuses every other change", in both runners (each conflict's `current` ids and bilingual titles) |
| S1 gone items filtered from `base`; convergent order        | Vectors "an item removed already leaves the order's base…", "an edited item gone from a reordered placement is missing, and the order no conflict", "an order a co-lead made too is a convergent no-op", "a move and an order a co-lead made too converge"                                                                          |
| S2 moves last in move order; moves into and out of an order | Vectors "a moved item goes last in a placement not reordered…", "items moved to one placement go last in the order they were moved", "an item moved into a reordered placement goes where its order puts it", "…its order does not name goes last", "an item moved out of a reordered placement leaves its order"                   |
| S2 new items last or at their order position                | Vectors "a new item goes last in a placement not reordered", "a new item goes where a reordered placement's order puts it", "new items a reordered placement's order puts in another sequence than added go there", "a new item goes after the items moved into its placement"                                                      |
| S2 removals close up; unaffected placements untouched       | Vectors "a removal closes up its placement", "an item moved out of the only place it held empties that placement…", "a move beneath a removal moves nothing", "an item whose placement is back at its base stays where a co-lead moved it", "a move a co-lead made too is a convergent no-op"                                       |
| S2 dense `1..n`                                             | `test_placement_positions_number_from_one_without_a_gap`                                                                                                                                                                                                                                                                            |
| S3 both runners, one fixture                                | `pnpm api:test` (`test_a_scratch_merges_as_the_editor_publishes_it`, 57 vectors; `test_the_vectors_cover_every_outcome_and_part_of_one` now names `placements` and `orderConflicts`) and `pnpm editor:test` (`roadmap-merge-vectors.test.ts`, 57 vectors)                                                                           |
| S3 pure, 100% branch coverage                               | `pnpm api:lint` (`lint-imports`: "The roadmap merge is pure…" kept, `item_placements.py` importing nothing); `roadmap_merge.py` at 100% line and branch coverage from `test_roadmap_merge.py` alone and in `pnpm api:test`'s floor                                                                                                  |
