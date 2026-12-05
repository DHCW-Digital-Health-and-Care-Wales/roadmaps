# STY-138: Editor API-mode roadmap items read, independent bilingual details, matchRoadmapToLists and item-viewing E2E

- **Status**: Proposed — grilled with owner (2026-12-05, rounds 1–2, with Opus); awaits
  `STY-137` (`STY-133` done)
- **Type**: Feature + Refactor
- **Area**: Domain + Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-137](../EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard), [STY-133](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-011, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §STY-135 to STY-138 amendments; ADR-017 §The contract with the editor
- **Suggested model**: Sonnet — refactors `RoadmapItem.details` to independent per-language outlines, wires `listRoadmapItems` and `matchRoadmapToLists`, updates `FakeApi` and adds viewing E2E

## Summary

Brings `/#/$tenantSlug/roadmaps/$roadmapId` online in API mode by wiring `ApiRoadmapRepository.listRoadmapItems` against `GET /roadmaps/{roadmapId}/items` (resolving slug to UUID per tenant and caching the transaction's `revision` for `STY-149`) and `matchRoadmapToLists` as a read-only `listRoadmaps()` re-read. Refactors `RoadmapItem.details` from Sheets-era line-by-line zipped entries to independent per-language outlines (`LocalisedDetails`: `{ en, cy }`) with whole-outline fallback to English in Welsh UI, while keeping Sheets-mode Welsh locks off in API mode. Detail-page role and assignment gating follows in `STY-139`.

## Scope

Domain `RoadmapItem.details` refactor (`domain/roadmap/roadmap-item.ts`, `item-details.ts`, `roadmap-changes.ts`, `find-edited-item.ts`, `pending-changes.ts`, `conflicts.ts`, `localise-details.ts`, `item-form.tsx`, `item-fields.tsx`, Sheets `roadmap-tab-parser.ts` and in-memory test repository), `ApiRoadmapRepository.listRoadmapItems` and `matchRoadmapToLists` (`infrastructure/roadmaps-api/`), `FakeApi` parity (`GET /roadmaps/{roadmapId}/items`), and unit/MSW/component/API E2E/full-stack Playwright tests. No `RoadmapDetailPage` capability gating (`STY-139`) and no write mutations (`STY-142`, `STY-149`).

## Acceptance criteria

### S1: `RoadmapItem.details` models independent per-language outlines with whole-outline fallback (R2 Q2a)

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
- The Sheets-only Welsh edit locks (`hasWelshTags`, `hasWelshDetails` — or clearly renamed Sheets-lock flags so nobody ties them to `details.cy.length > 0`) stay governed by the Sheets parser in Sheets mode and are always `false` in `ApiRoadmapRepository` (`STY-138` D1)

### S2: `ApiRoadmapRepository.listRoadmapItems` maps API items, resolves slug to UUID per tenant and caches `revision` (R1 Q5a, Q6a, Q11a; R2 Q1a, Q2a)

**Given** an `ApiRoadmapRepository({ http, tenantSlug })`
**When** `listRoadmapItems(roadmapSlug, { signal })` is called
**Then**:

- It resolves `roadmapSlug` to its roadmap UUID using a per-instance (per-tenant) `Map<slug, uuid>` populated by `listRoadmaps()` and `addRoadmap()`, falling back to **one** `listRoadmaps({ signal })` call on a cache miss (safe because `slug` is immutable and reserved forever per `ADR-015`); if `roadmapSlug` is absent from the active list (unknown slug or retired roadmap), it rejects with non-retryable `AppError("not-found")` without calling `GET /items`
- It calls `GET /tenants/{encodedSlug}/roadmaps/{encodedUuid}/items` (sending no `X-Roadmaps-Person-Id` header), parses the response with `@roadmaps/api-types`'s `zRoadmapItemsResponse`, and caches the response's `revision` (from the same transaction as `items`, not from `GET /roadmaps`) per roadmap UUID for `STY-149`
- It maps each item in API order to `RoadmapItem`: `id` (UUID string), `placement`, `writtenHorizon: null`, `title: toLocalisedText(title)`, optional `description` / `expectedOutcome` / `phase`, `tags: tags.map(({ name }) => toLocalisedText(name))` (already alphabetically sorted by the API), `hasWelshTags: false`, `organisationIds: [...item.organisationIds]`, `unknownOrganisationCodes: []`, `details: { en: details ? detailsOf(details.en) : [], cy: details?.cy ? detailsOf(details.cy) : [] }`, and `hasWelshDetails: false`
- Refusals map through `toApiError` (`404` → non-retryable `AppError("not-found")`, triggering `useRoadmapItems`'s list invalidation), schema violations reject with `AppError("invalid-response")`, network failures reject with retryable `AppError("network")`, and aborting `signal` rejects with the abort reason

### S3: `ApiRoadmapRepository.matchRoadmapToLists` settles with one read-only `listRoadmaps()` re-read (D1)

**Given** an `ApiRoadmapRepository({ http, tenantSlug })`
**When** `matchRoadmapToLists(loaded, { signal })` is called
**Then**:

- It performs **one** `listRoadmaps({ signal })` re-read (never writing, since `outOfStep` is always `false` in API mode) and delegates to `planListMatch(loaded, current)`
- It returns `{ status: "roadmap-not-found" }` when `loaded.id` is absent from the active list, or `{ status: "changed", roadmap: current }` when present (and propagates `AppError` / abort from `listRoadmaps`)
- The remaining unimplemented write methods (`publishRoadmapChanges`, `setRoadmapPublished` — plus `addFamily`/`changeFamily` if `STY-134` has not landed yet) continue rejecting with `not-implemented`

### S4: `FakeApi` serves roadmap items and full-stack Playwright E2E proves item viewing

**Given** the API-mode editor build running against `FakeApi` and against the real API + PostgreSQL
**When** API E2E, full-stack E2E and Sheets regression suites run
**Then**:

- `FakeApi` serves `GET /tenants/{tenantSlug}/roadmaps/{roadmapId}/items` validated against `zRoadmapItemsResponse` (returning seeded DHCW items and `404` for unknown/other-tenant IDs)
- `apps/editor/tests/e2e/full-stack/not-available.spec.ts` drops `a roadmap's items` (or retires the spec once no full-page route stays on `"Not available yet"`)
- A full-stack Playwright spec opens seeded `dhcw` roadmaps (`/#/dhcw/roadmaps/nhs-wales-app` and empty `/#/dhcw/roadmaps/national-data-resource`) and verifies:
  - cards view and compact view render all six placements, jump-to navigation, item fields, nested details (levels 0–2), alphabetically sorted tags and NHS Wales organisations sorted with All Wales first
  - switching to Welsh renders independent Welsh details — including the seeded item whose Welsh outline has a different line count from its English outline — and falls back whole-outline to English marked `lang="en"` for the English-only details item
  - the empty roadmap (`national-data-resource`) renders the empty state cleanly
- All Sheets-mode unit, component, contract and Playwright E2E tests pass (with `roadmap-tab-parser.test.ts:583-596` updated for S1's whole-outline fallback on partly translated Sheets rows), and before/after screenshots (`screenshots.md`) are captured for the Welsh details display change if any live Sheets/editor view changes visibly

## Tests

- Unit/MSW tests in `api-roadmap-repository.test.ts` for `listRoadmapItems` (cached slug->UUID hit, cold cache miss via `listRoadmaps()`, unknown/retired slug `not-found`, mapping of all fields + independent `details.en`/`details.cy`, `revision` caching, HTTP errors, `invalid-response`, `network`, abort) and `matchRoadmapToLists` (`changed`, `roadmap-not-found`, failure, abort).
- Domain & parser unit tests for `LocalisedDetails` (`item-details.test.ts`, `localise-details.test.ts`, `find-edited-item.test.ts`, `item-removal.test.ts` including a regression test proving editing Welsh text on a partly translated Sheets item still raises a removal conflict, `conflicts.test.ts`, `roadmap-tab-parser.test.ts`, `roadmap-repository-contract.ts`).
- Full-stack Playwright E2E spec for seeded roadmap item viewing (English + Welsh, Cards + Compact, empty roadmap) + `FakeApi` API E2E + Sheets E2E regression.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): wire `matchRoadmapToLists` here as a read-only re-read with zero backend work, and set `hasWelshTags: false` / `hasWelshDetails: false` so Welsh list names and details do not lock API-mode editing (`ADR-015`).
- **D2** (owner, 2026-12-05, grilling R1 Q5a, Q6a & R2 Q2a, with Opus): refactor `RoadmapItem.details` to independent per-language outlines (`LocalisedDetails`: `{ en, cy }`) with whole-outline fallback to English in Welsh UI (matching modern bilingual CMS practice and `ADR-015` _STY-135 to STY-138 amendments_), keeping Sheets's dash-inheritance pairing inside `roadmap-tab-parser.ts` (partly translated Sheets items fall back whole-outline to English), resolving `slug -> uuid` per tenant via a map with one `listRoadmaps()` fallback (retired roadmaps naturally return `not-found` until a retired view lands), and caching `revision` from `GET /items` rather than `GET /roadmaps`.

## Starting point

- Audited at `37bbd72e`:
  - 11 files in `apps/editor/src/` reference `RoadmapItemDetail`, `localiseDetails` or `englishDetails` (`roadmap-item.ts`, `item-details.ts`, `item-details.test.ts`, `find-edited-item.ts`, `localise-details.ts`, `nest-item-details.test.ts`, `item-fields.tsx`, `item-form.tsx`, `pending-changes.ts`, `in-memory-roadmap-repository.ts`, `roadmap-tab-parser.ts`), plus 2 non-test callers reading `item.details` directly (`domain/roadmap/roadmap-changes.ts:140-143` `itemValue` and `features/roadmaps/editing/conflicts.ts:269-273` `welshOf`), keeping the `LocalisedDetails` refactor compact.
  - `apps/editor/src/infrastructure/google-sheets/roadmap-tab-parser.test.ts:583-596` has one test asserting a partly translated Sheets cell (`Top` paired with `"-"` in Welsh) keeps mixed Welsh/English lines; update that test per S1/D2 so partly translated Sheets rows fall back whole-outline to English.
  - `ApiRoadmapRepository` is already instantiated per tenant (`{ http, tenantSlug }`), so an instance-level `Map<string, string>` for `slug -> uuid` and `Map<string, number>` for `uuid -> revision` stay strictly tenant-scoped.

## Out of scope

- Role- and assignment-aware read-only gating on `RoadmapDetailPage` ([STY-139](STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)).
- Switching `apps/public-site/` to the same `{ en, cy }` per-language details model ([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).
- Editing and publishing items on the API ([STY-142](STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md), [STY-149](STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md), [STY-150](STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md)).
