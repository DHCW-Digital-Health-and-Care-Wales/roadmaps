# STY-145: Pure three-way merge engine for fields, sets, removals and missing items

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3, with Opus); `STY-153` done, ready to select
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-153](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-153-put-roadmap-scratch-upsert-api.md) (preferred order, Done)
- **Binding ADRs**: ADR-012, ADR-015 §Editing, §CHO-005 amendments, §EPC-026 amendments
- **Suggested model**: Opus — pure domain three-way merge logic with shared cross-language conflict vectors matching `ADR-012` at 100% branch coverage
- **Delivered**: _(add on delivery)_

## Summary

Implements the first half of the API's framework-free three-way merge engine in Python: comparing per-field bases from a scratch against the current roadmap and item state to compute non-conflicting field updates, unordered tag-ID and organisation-ID set replacements, item removals, structured server-values-only conflicts, and missing edited items. Handles `lastUpdated` overwrite semantics ("Mark as updated today"), bilingual removal conflict detection, already-gone removals, and proves behavioural parity with the editor's `ADR-012` rules against a shared cross-language test vector fixture. Placement ordering and item moves follow in `STY-146`.

## Scope

Pure, framework-free Python module under `apps/api/src/roadmaps_api/` (zero SQL, SQLAlchemy, FastAPI or HTTP imports), shared JSON vector fixture under `fixtures/` (exercised by both `pytest` in `apps/api/` and `vitest` in `apps/editor/`, following `fixtures/short-names/vectors.json`), and unit tests at 100% branch coverage for the merge module. No placement-order merging or move positioning (`STY-146`) and no database/HTTP wiring (`STY-147`).

## Acceptance criteria

### S1: Roadmap and item field three-way merge with convergent no-ops and `overwrite`

**Given** current roadmap state, current items, and a scratch's pending roadmap and item field changes (each carrying `base` and `value`, plus optional `overwrite: true` on `lastUpdated` only)
**When** the pure merge engine runs
**Then**:

- Merges roadmap fields (`title`, `familyId`, `categoryId`, `statusLabel`, `productLead`, `lastUpdated`, `vision`, `serviceDescription`) and item fields (`title`, `description`, `expectedOutcome`, `phase`, `placement`, `details`, unordered `tagIds` set, unordered `organisationIds` set)
- For each edited field:
  - if `value == base` and not `overwrite` → ignored (no write, no conflict)
  - if `current == value` → convergent no-op (no write, no conflict — whoever wrote it)
  - if `current != base` and not `overwrite` → records a field conflict carrying **only** the field name (and `itemId` for items) and the server's `current` value (never echoing `base` or `value`, matching `ADR-017` _STY-132_)
  - otherwise (`current == base` or `overwrite` on `lastUpdated`) → emits the field update to apply (marking optional English fields set to `None` cleanly so `STY-147`'s apply step clears their paired `*_cy` column per `STY-147` D4)
- Compares item `tagIds` and `organisationIds` as **unordered sets** (`frozenset[UUID]`, D2), so reordering tags or organisations produces neither a write nor a conflict
- Compares `details` as canonical hyphen-per-level text (matching `ADR-015` _STY-135 to STY-138 amendments_)
- Leaves edits to an item that is also in `removals` skipped (matching `ADR-012` _STY-070_), and leaves `newItems` conflict-free (skipping any `newItem` whose `id` already exists on the roadmap as an idempotent no-op, while detecting duplicate `id`s within `newItems`)

### S2: Item removals, bilingual removal conflicts and missing edited items (R1 Q4a)

**Given** pending item edits and pending item removals (each removal carrying `itemId` and its full bilingual loaded `baseline` — `placement`, English and Welsh `title`/`description`/`expectedOutcome`/`phase`/`details`, `tagIds` set and `organisationIds` set)
**When** the pure merge engine runs
**Then**:

- An edited (non-removed) item whose `itemId` no longer exists on the roadmap is recorded in `missing_item_ids` (never as a field conflict)
- A removed item whose `itemId` no longer exists on the roadmap is treated as **already removed** (`gone`): excluded from `missing_item_ids`, produces no conflict, and allows remaining non-conflicting changes to merge cleanly (`ADR-012` _STY-070_)
- A removed item that still exists on the roadmap is compared against its full bilingual `baseline` across all fields (English and Welsh text/details, `placement`, unordered `tagIds` set, unordered `organisationIds` set; ignoring `position` alone per `ADR-012` _STY-070_):
  - if any field differs → records a removal conflict carrying `{ itemId, current }` (the full current item state; no redundant `changedFields` list per R1 Q4a)
  - if unchanged → emits `itemId` in the removal set to delete
- All-or-nothing merge outcome: if any conflict or `missing_item_ids` exists, reports a refused outcome with zero writes; if zero conflicts, zero missing items and zero effective writes remain, reports a convergent no-op outcome

### S3: Shared cross-language test vectors verified by both `pytest` and `vitest` (D1)

**Given** a shared JSON vector fixture (e.g. `fixtures/roadmap-merge/vectors.json`) covering overlapping and non-overlapping roadmap/item field edits, convergent no-ops, `lastUpdated` overwrite, unordered organisation sets, removal of unchanged items, removal conflict on English and Welsh field edits, already-gone removals, missing edited items, and new items
**When** `pnpm api:test` (`pytest`) and `pnpm editor:test` (`vitest`) run
**Then**:

- Both suites load and verify every shared vector against Python's merge engine and TypeScript's `planRoadmapPublish` (plus Python-only unit tests for unordered `tagIds` set parity where Sheets-mode `planRoadmapPublish` keeps ordered tag names)
- The pure Python merge module imports zero SQL, ORM or FastAPI modules and reaches 100% branch coverage

## Tests

- Pure Python unit tests (`apps/api/tests/test_roadmap_merge.py`): every branch of S1 and S2 including unordered `tagIds`/`organisationIds` sets, Welsh-only removal conflicts, `lastUpdated` overwrite, convergent no-ops, already-gone removals, edits hidden beneath removals, missing edited items, and idempotent/duplicate `newItems`.
- Shared JSON vector fixture runner in both `apps/api/tests/test_roadmap_merge.py` and `apps/editor/src/domain/roadmap/publish-plan.test.ts` (or dedicated vector test beside it).

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): split the pure merge engine into fields/sets/removals (`STY-145`) and placement orders/moves/new-item positions (`STY-146`), both verified with shared cross-language vectors before wiring SQL or HTTP.
- **D2** (owner, 2026-12-05, parity planning): compare item tags as an unordered set (matching `ADR-015` and alphabetical display), alongside unordered organisation sets.
- **D3** (owner, 2026-12-06, grilling R1 Q4a & Q7a, with Opus): emit server-values-only conflicts (no echoed `base`/`value`; removal conflicts carry `{ itemId, current }` without a server-computed `changedFields` list, and already-gone removals are excluded from `missing_item_ids`); keep clearing paired `*_cy` columns in `STY-147`'s database apply step rather than the pure merge engine.

## Starting point

- Audited at `1af5178b`:
  - `apps/editor/src/domain/roadmap/publish-plan.ts`, `item-removal.ts` and `find-edited-item.ts` hold the exact `ADR-012` reference rules to match (`publish-plan.ts` works on spreadsheet rows with positions, repeated IDs and `gainedWelsh`, so the `vitest` runner adapts shared vectors into `planRoadmapPublish`'s inputs).
  - `fixtures/short-names/vectors.json` (exercised by `apps/api/tests/test_short_name.py` and `apps/editor/src/domain/roadmap/short-name.test.ts`) is the repository's worked example for shared cross-language fixtures.

## Out of scope

- Placement orders, item moves between placements, and dense `1..n` position calculation (`STY-146`).
- Database locking, `FOR SHARE` list checks, `*_cy` clearing on apply, and `POST /save` HTTP contract (`STY-147`).
