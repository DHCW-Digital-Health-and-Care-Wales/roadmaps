# STY-146: Pure three-way merge engine for placement orders, moves and new-item positions

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3, with Opus); ready to select once `STY-145` lands
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-145](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-145-pure-three-way-merge-engine-fields-sets-and-removals.md) (hard)
- **Binding ADRs**: ADR-012, ADR-015 §Model the domain, not the spreadsheet, §Editing, §EPC-026 amendments
- **Suggested model**: Opus — placement order conflict detection, move-to-end ordering, new-item insertion positions and shared cross-language vectors at 100% branch coverage
- **Delivered**: _(add on delivery)_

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
