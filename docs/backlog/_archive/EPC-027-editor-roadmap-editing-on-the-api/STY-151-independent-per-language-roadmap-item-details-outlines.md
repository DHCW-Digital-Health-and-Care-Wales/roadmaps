# STY-151: Independent per-language roadmap item details outlines

- **Status**: Done — `RoadmapItem.details` is `LocalisedDetails` (`{ en, cy }`) with
  whole-outline fallback; the Sheets adapter keeps partly translated Welsh as written in
  `writtenWelshDetails` for removal conflicts
- **Type**: Refactor
- **Area**: Domain + Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-008, ADR-011, ADR-012 §STY-070 amendments, ADR-015 §Model the domain, not the spreadsheet, §STY-135 to STY-138 amendments
- **Suggested model**: Sonnet — domain, editing/conflict, Sheets parser and test-suite refactor to `LocalisedDetails` (`{ en, cy }`); design decisions already settled
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/458

## Summary

Refactors `RoadmapItem.details` from Sheets-era line-by-line zipped entries into independent per-language outlines (`LocalisedDetails`: `{ en, cy }`) with whole-outline fallback to English in Welsh UI, matching every other bilingual field. Keeps Sheets's dash-inheritance pairing and partial-Welsh removal-conflict detection inside the temporary Sheets adapter, while decoupling Welsh detail edit locks from outline presence so API mode can wire independent bilingual item reads cleanly in `STY-138`. Deliberately leaves `ApiRoadmapRepository.listRoadmapItems`, `matchRoadmapToLists`, `FakeApi` and API-mode viewing E2E to `STY-138`.

## Scope

Domain `RoadmapItem.details` model and helpers (`domain/roadmap/`), editor UI, pending-edit and conflict helpers (`features/roadmaps/`), Sheets parser (`infrastructure/google-sheets/`) and in-memory test repository, plus unit, component, repository-contract and Sheets Playwright E2E tests (with before/after screenshots if any live Sheets view changes visibly). No API repository wiring (`STY-138`) and no `RoadmapDetailPage` capability gating (`STY-139`).

## Acceptance criteria

### S1: ✅ `RoadmapItem.details` models independent per-language outlines with whole-outline fallback (`STY-138` S1, D2; R2 Q2a)

**Given** an item with English and optional Welsh details in either Sheets mode or API mode
**When** the domain, UI (`ItemFields`, `DetailList`, `ItemForm`) and edit helpers read or update `item.details`
**Then**:

- `RoadmapItem.details` replaces line-by-line zipped `RoadmapItemDetail[]` with independent per-language outlines (`LocalisedDetails`: `{ en: DetailLine[]; cy: DetailLine[] }`, where `DetailLine` is `{ text: string; level: number }`, empty arrays when absent)
- `localiseDetails(details, language)` renders `details.en` in English UI; in Welsh UI it renders `details.cy` when `details.cy.length > 0`, and otherwise falls back to `details.en` marked `lang="en"` — matching `description`, `expectedOutcome`, `vision` and `serviceDescription` with zero line-count or nesting-level pairing in API mode
- Updating English details in pending state (`pending-changes.ts` / `in-memory-roadmap-repository.ts`) preserves the item's existing `details.cy` in local state rather than blanking it (`{ en: detailsOf(value), cy: existing.cy }`; note that clearing all English details on an item with existing `details_cy` is constrained by `STY-135`'s `details_cy IS NULL OR details_en IS NOT NULL` rule and will be settled during `STY-149` grilling):
  - `itemValue(item, "details")` (`domain/roadmap/roadmap-changes.ts`) returns `detailsValue(item.details.en)`
  - `shownDetails(item)` (`domain/roadmap/find-edited-item.ts`) normalises **both** outlines (`{ en: shownOutline(item.details.en), cy: shownOutline(item.details.cy) }`) so `itemHoldsLoaded` and `changedFields` still detect Welsh-only detail edits as removal conflicts (`ADR-012` `STY-070` amendments)
  - `welshOf(item, "details")` (`features/roadmaps/editing/conflicts.ts`) returns `detailsValue(item.details.cy)` (canonical Welsh hyphen outline, or the preserved Sheets partial Welsh string below when `details.cy` is empty on a partly translated Sheets row, or `""` when absent)
- In temporary Sheets mode, `roadmap-tab-parser.ts` still pairs `Details (cy)` with `Details` first (because Sheets Welsh cells inherit dashes from English) and populates `details.cy` only when every English line has a Welsh translation; partly translated Sheets rows (using `-` on a line to borrow English) leave `details.cy` empty so the whole outline falls back cleanly to English. To preserve `ADR-012` `STY-070` removal-conflict detection on partly translated Sheets rows, the Sheets parser preserves the partial Welsh details content for comparison independently of display fallback (e.g. a Sheets-only comparison field alongside `hasWelshDetails`, analogous to `writtenHorizon`/`unknownOrganisationCodes`, always `null` in API mode) so `changedFields` and `welshOf` still detect and surface Welsh edits on partly translated rows rather than allowing silent deletion. Whole-outline fallback on partly translated rows is an intentional Sheets-mode Welsh display change (until `EPC-028` moves `apps/public-site/` to the same model, partly translated Sheets items show whole-outline English in the editor's Welsh view while the public site keeps per-line pairing)
- The Sheets-only Welsh edit locks (`hasWelshTags`, `hasWelshDetails` — or clearly renamed Sheets-lock flags so nobody ties them to `details.cy.length > 0`) stay governed by the Sheets parser in Sheets mode so `ApiRoadmapRepository` can set them `false` in `STY-138` (`STY-138` D1)

### S2: ✅ Sheets-mode unit, component, contract and Playwright E2E regression

**Given** the editor running in Sheets mode after the `LocalisedDetails` refactor
**When** unit, component, repository-contract and Sheets Playwright E2E suites run
**Then**:

- All Sheets-mode unit, component, contract and Playwright E2E tests pass, with `roadmap-tab-parser.test.ts` updated for S1's whole-outline fallback on partly translated Sheets rows and a regression test proving editing Welsh text on a partly translated Sheets item still raises a removal conflict
- Before/after screenshots (`screenshots.md`) are captured for the Welsh details display change if any live Sheets/editor view changes visibly

## Tests

- Domain, parser and editing unit tests for `LocalisedDetails`: `item-details.test.ts`, `localise-details.test.ts` (new), `nest-item-details.test.ts`, `publish-plan.test.ts`, `pending-changes.test.ts`, `conflicts.test.ts`, `roadmap-tab-parser.test.ts`, `google-sheets-roadmap-repository.test.ts`, `roadmap-repository-contract.ts`, `new-item-contract.ts`, and `item-removal.test.ts` (including a regression test proving editing Welsh text on a partly translated Sheets item still raises a removal conflict under `ADR-012` `STY-070`).
- Component tests (`roadmap-item-card.test.tsx`, `roadmap-detail-page-details.test.tsx`, `roadmap-detail-page-items.test.tsx`, `roadmap-detail-page-one-language.test.tsx`) and Sheets Playwright E2E regression.

## Decisions

- **D1** (owner, 2026-12-05, `STY-138` grilling R1 Q5a, Q6a & R2 Q2a, with Opus): refactor `RoadmapItem.details` to independent per-language outlines (`LocalisedDetails`: `{ en, cy }`) with whole-outline fallback to English in Welsh UI (`ADR-015` _STY-135 to STY-138 amendments_), keeping Sheets's dash-inheritance pairing inside `roadmap-tab-parser.ts` (partly translated Sheets items fall back whole-outline to English while preserving partial Welsh content for `ADR-012` `STY-070` removal-conflict detection).
- **D2** (owner, 2026-12-05): split from `STY-138` (`S1`) into prerequisite story `STY-151` (`STY-138` D3) so the ~25-file domain, editing/conflict and Sheets-adapter refactor stays cleanly within one agent's context and can land independently of `STY-135`–`STY-137`. Because `ApiRoadmapRepository.listRoadmapItems` remains stubbed until `STY-138`, `S1`'s independent-outline / API-mode branch is held here at domain and component level (`localiseDetails` and in-memory items whose `en` and `cy` outlines differ in length) and end to end in API mode by `STY-138` `S4`.

## Starting point

- Audited at `70ef558c`:
  - `RoadmapItem.details` array assumptions extend beyond `RoadmapItemDetail` type references (~25 files across `apps/editor/src/`, including test helpers and contract suites such as `roadmap-repository-contract.ts`, `publish-plan.test.ts` and `pending-changes.test.ts`).
  - `apps/editor/src/infrastructure/google-sheets/roadmap-tab-parser.test.ts:583-596` has one test asserting a partly translated Sheets cell (`Top` paired with `"-"` in Welsh) keeps mixed Welsh/English lines; update that test per S1/D1 so partly translated Sheets rows fall back whole-outline to English.

## Out of scope

- Wiring `ApiRoadmapRepository.listRoadmapItems`, `matchRoadmapToLists`, `FakeApi` items route and API-mode viewing E2E ([STY-138](../../EPC-027-editor-roadmap-editing-on-the-api/STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md)).
- Role- and assignment-aware read-only gating on `RoadmapDetailPage` ([STY-139](../../EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)).
- Switching `apps/public-site/` to the same `{ en, cy }` per-language details model ([EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).
- Settling clearing all English details on a bilingual item with existing `details_cy` ([STY-149](../../EPC-027-editor-roadmap-editing-on-the-api/STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md)).

## Delivery

### Departures

- **The Sheets comparison field** (agent, S1): `RoadmapItem.writtenWelshDetails: string | null`
  holds the `Details (cy)` cell as written whenever it holds Welsh that `details.cy` leaves
  out: Welsh that borrows a line's English with `-` or leaves one blank, a line count that
  differs (`welsh-count-mismatch`) and Welsh with no English (`welsh-without-english`), so a
  co-lead's change to any of them is a removal conflict, where before only partly
  translated rows' paired lines were compared. It is `null` when `details.cy` holds the
  Welsh, and from any data source that keeps the outlines apart. Welsh on a line whose
  English is blank is still dropped, as before.
- **The review's Welsh note for details** (agent, S1): `welshOf(item, "details")` gives the
  Welsh outline a line each, a hyphen per level it shows at, its text as read (not tidied
  as `detailsValue` tidies an edit, so `5 gradd` changed to `-5 gradd` still shows: review
  round 1), or `writtenWelshDetails` as written, so a removal's note shows partly
  translated Welsh as the cell holds it (`-` for a borrowed line) rather than the em dash
  the paired form used; Welsh tags keep theirs.
- **`hasWelshDetails` kept its name** (agent, S1): its comment now says the data source
  sets it and never `details.cy`'s length, rather than renaming it, so `STY-138` sets it
  `false` in `ApiRoadmapRepository`.
- **`englishDetails` removed** (agent): `pending-changes.ts`, `in-memory-roadmap-repository.ts`
  and `findEditedItem` build `{ en: detailsOf(value), cy }` themselves, keeping the item's
  (or the loaded item's) Welsh outline. `DetailLine` (`domain/roadmap/item-details.ts`) is
  now the one line type of both outlines; `RoadmapItemDetail` is gone.
- **ADR-011 amended** (agent): a _STY-151 amendment_ records the item model change the
  owner decided in ADR-015's _STY-135 to STY-138 amendments_.
- **No screenshots** (agent, S2): the example spreadsheet's only Welsh details
  (`fixtures/sheets/ProductA.csv`, _Example card with every column_) translate every
  line, and no E2E spec or fixture writes a partly translated `Details (cy)`, so no live
  Sheets view changes; the whole-outline fallback is held by component tests instead.
- **Test order** (agent): the S1 domain, editing and parser behaviours were test-first:
  44 new or updated tests (`localise-details.test.ts`, `roadmap-tab-parser.test.ts`,
  `item-removal.test.ts`, `pending-changes.test.ts`, `conflicts.test.ts`) ran red before
  the refactor.

### Contract for dependents

- `RoadmapItem.details: LocalisedDetails` (`domain/roadmap/roadmap-item.ts`), `{ en, cy }`
  of `DetailLine` (`{ text, level }`, `domain/roadmap/item-details.ts`), each `[]` when
  absent; `details.cy` may differ from `details.en` in length and nesting. `STY-138` maps
  `details_en` and `details_cy` through `detailsOf()` into the two outlines.
- `RoadmapItem.writtenWelshDetails: string | null`: Sheets-only; `ApiRoadmapRepository`
  sets `null`, with `hasWelshDetails` and `hasWelshTags` `false` (`STY-138` D1).
- `localiseDetails(details, language)` (`features/roadmaps/localise-details.ts`) shows
  `details.cy` whole in Welsh, or `details.en` whole marked `lang="en"`.
- A pending details value replaces `details.en` alone and keeps `details.cy`
  (`applyItemChanges`, the in-memory repository's write, and `findEditedItem`'s
  comparison with the loaded Welsh outline); clearing English details on an item with
  Welsh ones stays for `STY-149`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `localise-details.test.ts` (English, Welsh outline of its own length and nesting, whole English fallback marked `en`, none); `roadmap-detail-page-items.test.tsx` (_shows Welsh where an item has it_: a Welsh outline a line shorter than the English shown whole); `item-fields.tsx` and `item-form.tsx` read `details.en`                                                                                                                 |
| S1       | `pending-changes.test.ts` (_keeps the item's Welsh details, as they were, when its English ones change_; _an item without an ID holding Welsh details, found by the Welsh it shows too_: same Welsh list with other hyphens found, a moved Welsh line or changed partly translated Welsh not found); `item-details.test.ts` (`itemValue` gives the English outline alone)                                                                    |
| S1       | `item-removal.test.ts` (_planRemovals of an item a co-lead changed only the Welsh details of_: a whole Welsh outline changed in text or nesting, and partly translated Welsh, each a removal conflict on `details`; unchanged, found); `conflicts.test.ts` (Welsh note: the outline a line each with its hyphens, a hyphen of the text's own kept, red before the review round 1 fix; partly translated Welsh as written; `""` once removed) |
| S1       | `roadmap-tab-parser.test.ts` (table: Welsh that translates every line is the Welsh outline; borrowing with `-`, a blank line, another count or no English leaves it empty and keeps the cell as written; blank is neither; `-5 gradd` keeps its dash; the partly translated row falls back whole); `hasWelshDetails` table unchanged                                                                                                         |
| S1, S2   | `describeRoadmapRepositoryContract` on both adapters (_says an item has Welsh details even when none pairs with the English, keeping them as written_, round-tripping `writtenWelshDetails` through the Sheets rows)                                                                                                                                                                                                                         |
| S2       | full gate on the branch head before review: `pnpm editor:test` 182 files, 3775 tests; `pnpm editor:test:e2e` 455 passed; `pnpm editor:test:e2e:api` 22 passed; `pnpm editor:test:e2e:full-stack` 8 passed, 1 skipped                                                                                                                                                                                                                         |
