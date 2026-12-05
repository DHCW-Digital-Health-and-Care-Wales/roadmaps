# STY-145: Pure three-way merge engine for fields, sets, removals and missing items

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` ahead of `STY-147`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-143](STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md) (preferred order)
- **Binding ADRs**: ADR-012, ADR-015 §Editing, §CHO-005 amendments, §EPC-026 amendments
- **Suggested model**: Opus — pure domain three-way merge logic with shared cross-language conflict vectors matching `ADR-012` at 100% branch coverage

## Summary

Implements the first half of the API's framework-free three-way merge engine in Python: comparing per-field bases from a scratch against the current roadmap and item state to compute non-conflicting field updates, tag-set and organisation-set replacements, item removals, and structured field/removal conflicts and missing items. Handles `lastUpdated` overwrite semantics ("Mark as updated today") and `CHO-005`'s future-date bound, and proves behavioural parity with the editor's `ADR-012` rules against a shared cross-language test vector fixture. Placement ordering and item moves follow in `STY-146`.

## Why this is a placeholder

Split from placement ordering (`STY-146`) and HTTP/database wiring (`STY-147`) to keep each delivery focused and well within a single agent's context (owner, 2026-12-05). Exact conflict data shapes and shared vector coverage will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Build a pure, framework-free Python module merging roadmap fields (`title`, `familyId`, `categoryId`, `statusLabel`, `productLead`, `lastUpdated` including `overwrite`, `vision`, `serviceDescription`), item fields (`title`, `description`, `expectedOutcome`, `phase`, `placement`, `details`), unordered tag-ID sets, unordered organisation-ID sets, and item removals.
- Detect field conflicts (current differs from both base and pending), removal conflicts (removed item changed since baseline), and missing edited items (an edited item that no longer exists); treat an item already gone when removing as already removed so remaining changes publish cleanly (`ADR-012` _STY-070 amendments_), while keeping non-overlapping edits clean and leaving new items conflict-free.
- Add a shared JSON vector fixture exercised by both `pytest` and `vitest` (as `fixtures/short-names/vectors.json` does) for overlapping cases — including the already-removed item case — with zero SQL or HTTP code.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): split the pure merge engine into fields/sets/removals (`STY-145`) and placement orders/moves/new-item positions (`STY-146`), both verified with shared cross-language vectors before wiring SQL or HTTP.
- **D2** (owner, 2026-12-05, parity planning): compare item tags as an unordered set (matching `ADR-015` and alphabetical display), alongside unordered organisation sets.
