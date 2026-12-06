# STY-145: Pure three-way merge engine for fields, sets, removals and missing items

- **Status**: Done — a pure, framework-free three-way merge of a scratch's field edits, unordered tag and organisation sets, removals and new items with the draft, held to `planRoadmapPublish` by shared cross-language vectors
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-153](STY-153-put-roadmap-scratch-upsert-api.md) (preferred order, Done)
- **Binding ADRs**: ADR-012, ADR-015 §Editing, §CHO-005 amendments, §EPC-026 amendments
- **Suggested model**: Opus — pure domain three-way merge logic with shared cross-language conflict vectors matching `ADR-012` at 100% branch coverage
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/478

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

## Delivery

### Departures

- **One module, `roadmaps_api/roadmap_merge.py`, with its own frozen dataclasses**
  (agent): the scratch's Pydantic models (`scratch_payload.py`) import `models.py`, and
  so SQLAlchemy, so the merge takes plain `Draft` and `ScratchChanges` values and imports
  only the standard library and `localised_text.py`. An import-linter `forbidden`
  contract in `apps/api/pyproject.toml` holds it free of SQLAlchemy, psycopg, Alembic,
  FastAPI, Starlette, uvicorn, requests, Pydantic and OpenTelemetry, directly or through
  another module (`pnpm api:lint`); `test_confinement.py`'s probe, renamed
  `test_import_linter_rejects_confinement_breaks` as it now covers more than sign-in and
  sessions, proves the contract refuses the merge importing `models.py`.
- **An edited item is missing only when one of its edits changes its field** (agent), as
  `planRoadmapPublish` finds it: an item whose every edit is back at its base is no edit,
  so it is neither written nor missing (vector "an item whose every edit is back at its
  base is not missing").
- **Details are compared as stored, which is canonical** (agent): the database holds
  `details_en` and `details_cy` canonical (`ROADMAP_ITEM_DETAILS_PATTERN`), the scratch
  canonicalises a `value` and refuses a `base` or `baseline` that is not, and canonical
  hyphen-per-level text spells one list one way, so exact comparison is comparison as
  the list; the merge canonicalises nothing.
- **Two new items with one id raise `ValueError`** (agent): the scratch refuses them
  (`duplicate_id`), as `planRoadmapPublish` throws for them, so the merge treats them as
  never sent rather than as an outcome.
- **A write marks the Welsh it clears** (agent): `RoadmapFieldWrite.clears_welsh` and
  `ItemFieldWrite.clears_welsh` are true when a write clears one of the seven optional
  English fields (`statusLabel`, `vision`, `serviceDescription`; `description`,
  `expectedOutcome`, `phase`, `details`), which `STY-147`'s apply step clears `*_cy` for
  (D3, `STY-147` D4); the merge clears nothing.
- **Field names are the scratch's camelCase** (agent), as `family.conflict` names
  `nameEn`, so `STY-154` passes them to `409 roadmap.conflict` as they are. Writes and
  conflicts come in the form's order, `planRoadmapPublish`'s, so both runners compare
  them in order.
- **The editor's runner compares what the API's merge decides** (agent): it reads a
  vector as spreadsheet rows (`""` for none, a tag named by its id, each language's
  details outline apart as the API keeps them, STY-151 S1) and compares the writes,
  removals, new items, conflicts and missing items, not the moves, orders and new IDs a
  spreadsheet also needs (`STY-146` adds orders). The vectors keep tags in one order,
  since `planRoadmapPublish` compares the ordered names; tags as a set are the API's
  tests alone (S3).
- **Test order** (agent): the API's tests ran red first (the module missing, then 32 of
  55 failing on a stub returning `MergeConverged`) before the rules were written.
  `clears_welsh` was written with the types, so its table passed on the stub: each of its
  conditions was then shown red by breaking it, and the item side's field check, green
  when dropped, gained a row. The editor's runner tests existing code, so it passed
  first and was shown to discriminate by breaking every vector's outcome (35 of 35 red,
  and 36 of the API's 56).

### Contract for dependents

- `merge_scratch(draft, scratch)` answers `MergeWrites`, `MergeConverged` or
  `MergeRefused`, all or nothing. `MergeRefused` holds `roadmap_conflicts`
  (`{ field, current }`), `item_conflicts` (`{ item_id, field, current }`),
  `removal_conflicts` (`{ item_id, current }`, `current` the item's `ItemContent`, all
  but its id and position) and `missing_item_ids`, never a `base` or `value`; an item
  removed already is in none of them. `MergeWrites` holds `roadmap` and `items` field
  writes (`value` `None` clears; a `tagIds` or `organisationIds` write is the whole set
  to keep), `removals` (item ids to delete) and `new_items` (`NewItem`s the draft does
  not hold yet, whole).
- `STY-146` adds the placement orders to `ScratchChanges`, their conflicts to
  `MergeRefused` and positions to `MergeWrites`. `Draft.items` is the draft's items in
  each placement's position order, for it to read.
- `STY-147` builds `Draft` from the roadmap and its items, tags and organisations under
  the roadmap lock, and `ScratchChanges` from `RoadmapScratchPayload` (each id list a
  `frozenset`, a removal's `baseline` an `ItemContent` with its Welsh), and applies
  `MergeWrites`, clearing `*_cy` where `clears_welsh`.
- A change to a merge rule changes `fixtures/roadmap-merge/vectors.json`, which
  `apps/api/tests/test_roadmap_merge.py` and
  `apps/editor/src/domain/roadmap/roadmap-merge-vectors.test.ts` both run.

### Scenario evidence

| Scenario                                                                        | Held by                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 roadmap and item fields: write, conflict with `current` only, untrimmed base | Vectors "a roadmap field edited…", "…a conflict naming only its current value", "a base is compared as read, untrimmed", "non-overlapping roadmap and item edits…", "an item field a co-lead changed…", "an item moved…", "a family chosen…", "a category a co-lead chose differently…", in both runners                       |
| S1 no edit and convergent no-ops                                                | Vectors "a change a co-lead made too…", "a value back at its base…", "organisations reordered alone…"; `test_tags_are_an_unordered_set` ("tags reordered alone…", "tags a co-lead set in another order converge")                                                                                                              |
| S1 `lastUpdated` overwrite                                                      | Vectors "a date marked as updated today overwrites…", "…that a co-lead's date already is converges", "a date edited without overwrite is a conflict…"                                                                                                                                                                          |
| S1 optional fields cleared to `None`, Welsh marked                              | Vector "optional fields cleared are written as none"; `test_a_write_clearing_an_optional_english_field_says_its_welsh_goes_too` (14 cases), red with each condition broken                                                                                                                                                     |
| S1 unordered sets, canonical details                                            | Vectors "organisations are a set…", "organisations a co-lead changed…", "tags edited from those the item holds…", "details are compared as canonical text"; `test_tags_are_an_unordered_set` (4 cases, the API's alone)                                                                                                        |
| S1 edits beneath removals; new items                                            | Vectors "edits beneath a removal are not merged", "…of an item already gone…", "…in conflict add no conflict of their own", "a new item is written", "a new item the roadmap holds already…"; `test_a_new_item_to_write_is_handed_back_whole`; `test_two_new_items_with_one_id_are_refused_as_never_sent`                      |
| S2 missing, gone, removal conflicts (English, Welsh, details, placement, tags)  | Vectors "an edited item no longer on the roadmap is missing…", "an item whose every edit is back at its base is not missing", "a removal of an item already gone is done…", "an item removed as loaded is deleted", the five "a removal of an item a co-lead…" vectors; the API's runner also checks each conflict's `current` |
| S2 all or nothing                                                               | Vector "any conflict or missing item refuses every other change"; `test_the_vectors_cover_every_outcome_and_part_of_one`                                                                                                                                                                                                       |
| S3 both runners, one fixture                                                    | `pnpm api:test` (`test_a_scratch_merges_as_the_editor_publishes_it`, 35 vectors) and `pnpm editor:test` (`roadmap-merge-vectors.test.ts`, 35 vectors), each red on the broken fixture                                                                                                                                          |
| S3 pure, 100% branch coverage                                                   | `pnpm api:lint` (`lint-imports`: "The roadmap merge is pure…" kept), `test_import_linter_rejects_confinement_breaks` (red without the contract); `roadmap_merge.py` at 100% line and branch coverage from `test_roadmap_merge.py` alone and in `pnpm api:test`'s floor                                                         |
