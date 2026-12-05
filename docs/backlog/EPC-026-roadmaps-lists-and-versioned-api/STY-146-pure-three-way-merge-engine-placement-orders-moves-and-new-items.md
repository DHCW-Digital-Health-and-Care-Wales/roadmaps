# STY-146: Pure three-way merge engine for placement orders, moves and new-item positions

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` alongside `STY-145`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-145](STY-145-pure-three-way-merge-engine-fields-sets-and-removals.md) (hard)
- **Binding ADRs**: ADR-012, ADR-015 §Model the domain, not the spreadsheet, §Editing, §EPC-026 parity planning amendments
- **Suggested model**: Opus — placement order conflict detection, move-to-end ordering, new-item insertion positions and shared cross-language vectors at 100% branch coverage

## Summary

Completes the API's pure three-way merge engine by adding placement order merging, item moves between placements and new-item positioning. Detects order conflicts against each reordered placement's carried `base` order (`ADR-012`), appends moved items last in their new placement in the order they were moved when that placement was not explicitly reordered (`STY-051`), inserts new items at their chosen position or at the end of their placement, and computes dense `1..n` integer positions for every affected placement — verified against a shared cross-language vector fixture.

## Why this is a placeholder

Split from `STY-145` and `STY-147` to keep merge ordering logic small, isolated and thoroughly tested before transactional database wiring (owner, 2026-12-05). Exact order-conflict payload details will be grilled alongside `STY-145`.

## Rough shape of the work

_Not acceptance criteria._

- Extend the pure Python merge engine (`STY-145`) with placement-order conflict detection (current placement item IDs differ from both `base` and target order), moved-item placement-end ordering (in move order), removed-item exclusion, and new-item insertion positions.
- Output dense `1..n` integer positions per affected placement ready for `STY-147` to write under the roadmap lock.
- Extend the shared JSON vector fixture (`pytest` + `vitest`) to prove order conflicts, concurrent moves, removals and new-item positioning match `ADR-012` / `STY-050` / `STY-051`.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): isolate placement order, move and new-item position calculation in its own pure-logic story (`STY-146`) verified by shared vectors ahead of `POST /save` (`STY-147`).
