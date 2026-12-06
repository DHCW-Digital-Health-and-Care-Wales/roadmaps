# STY-138: Editor API-mode roadmap items read, matchRoadmapToLists and item-viewing E2E

- **Status**: Done — API mode reads a roadmap's items (`listRoadmapItems`) and settles
  "Make it match" by one re-read (`matchRoadmapToLists`); `S1` was delivered by `STY-151`
  (D3)
- **Type**: Feature
- **Area**: Infrastructure + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-151](STY-151-independent-per-language-roadmap-item-details-outlines.md) (hard, Done), [STY-137](../EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard, Done), [STY-133](STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-011, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §STY-135 to STY-138 amendments; ADR-017 §The contract with the editor
- **Suggested model**: Sonnet — wires `listRoadmapItems` and `matchRoadmapToLists` over `STY-151`'s `LocalisedDetails` model, updates `FakeApi` and adds viewing E2E
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/459

## Summary

Brings `/#/$tenantSlug/roadmaps/$roadmapId` online in API mode by wiring `ApiRoadmapRepository.listRoadmapItems` against `GET /roadmaps/{roadmapId}/items` (resolving slug to UUID per tenant, mapping independent bilingual `LocalisedDetails` from `STY-151`, keeping Sheets-mode Welsh locks off, and caching the transaction's `revision` for `STY-149`) and `matchRoadmapToLists` as a read-only `listRoadmaps()` re-read, with `FakeApi` parity and full-stack item-viewing E2E. The `LocalisedDetails` domain and Sheets refactor lives in `STY-151` (D3); detail-page role and assignment gating follows in `STY-139`.

## Scope

`ApiRoadmapRepository.listRoadmapItems` and `matchRoadmapToLists` (`infrastructure/roadmaps-api/`), `FakeApi` parity (`GET /roadmaps/{roadmapId}/items`), and unit/MSW/API E2E/full-stack Playwright tests (`S2`–`S4`; `S1`'s `LocalisedDetails` refactor moved to `STY-151` per D3). No `RoadmapDetailPage` capability gating (`STY-139`) and no write mutations (`STY-142`, `STY-149`).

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
- The remaining unimplemented write methods (`publishRoadmapChanges`, `setRoadmapPublished`) continue rejecting with `not-implemented`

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

- Unit/MSW tests in `api-roadmap-repository.test.ts` for `listRoadmapItems` (cached slug->UUID hit, cold cache miss via `listRoadmaps()`, unknown/retired slug `not-found`, mapping of all fields + independent `details.en`/`details.cy` with `hasWelshTags: false`/`hasWelshDetails: false`, `revision` caching, HTTP errors, `invalid-response`, `network`, abort) and `matchRoadmapToLists` (`changed`, `roadmap-not-found`, failure, abort).
- Composed API-mode check (`apps/editor/src/app/api-mode.test.tsx`) replacing the remaining `"Not available yet"` items expectation, `FakeApi` API E2E, and full-stack Playwright E2E spec for seeded roadmap item viewing (English + Welsh including different-line-count Welsh details and English-only fallback, Cards + Compact, empty roadmap).

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): wire `matchRoadmapToLists` here as a read-only re-read with zero backend work, and set `hasWelshTags: false` / `hasWelshDetails: false` so Welsh list names and details do not lock API-mode editing (`ADR-015`).
- **D2** (owner, 2026-12-05, grilling R1 Q5a, Q6a & R2 Q2a, with Opus): refactor `RoadmapItem.details` to independent per-language outlines (`LocalisedDetails`: `{ en, cy }`) with whole-outline fallback to English in Welsh UI (matching modern bilingual CMS practice and `ADR-015` _STY-135 to STY-138 amendments_), keeping Sheets's dash-inheritance pairing inside `roadmap-tab-parser.ts` (partly translated Sheets items fall back whole-outline to English), resolving `slug -> uuid` per tenant via a map with one `listRoadmaps()` fallback (retired roadmaps naturally return `not-found` until a retired view lands), and caching `revision` from `GET /items` rather than `GET /roadmaps`.
- **D3** (owner, 2026-12-05): split `S1` (the `LocalisedDetails` refactor, whole-outline fallback, Sheets parser/conflict updates and Sheets regression/screenshots in `S4`, spanning ~25 editor files) into prerequisite story [STY-151](STY-151-independent-per-language-roadmap-item-details-outlines.md), so `STY-138` depends on `STY-151` and delivers `S2`–`S4`'s API-mode wiring, `FakeApi` parity and full-stack viewing E2E only (with `ApiRoadmapRepository` setting `hasWelshTags: false` and `hasWelshDetails: false` per D1 and S2).

## Starting point

- Audited at `70ef558c`:
  - `ApiRoadmapRepository` is already instantiated per tenant (`{ http, tenantSlug }`), so an instance-level `Map<string, string>` for `slug -> uuid` and `Map<string, number>` for `uuid -> revision` stay strictly tenant-scoped.
  - `apps/editor/tests/e2e/full-stack/not-available.spec.ts` currently holds `a roadmap's items` alone (after `STY-133` dropped `/families`), so wiring `listRoadmapItems` retires the spec or removes its last remaining route.
- `STY-151` delivered `S1` and the Sheets side of `S4` (D3): `RoadmapItem.details` is `LocalisedDetails`, the parser and its tests hold the whole-outline fallback on partly translated rows, and no live Sheets view changed, so no Sheets screenshots were due. What is left here is the API-mode mapping (`details_en`/`details_cy` through `detailsOf()`, `writtenWelshDetails: null`) and the API-mode and full-stack E2E (the `STY-151` record's _Contract for dependents_).

## Out of scope

- Refactoring `RoadmapItem.details` to independent per-language outlines (`LocalisedDetails`) and Sheets parser/conflict updates ([STY-151](STY-151-independent-per-language-roadmap-item-details-outlines.md)).
- Role- and assignment-aware read-only gating on `RoadmapDetailPage` ([STY-139](../../EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)).
- Switching `apps/public-site/` to the same `{ en, cy }` per-language details model ([EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).
- Editing and publishing items on the API ([STY-142](../../EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md), [STY-149](../../EPC-027-editor-roadmap-editing-on-the-api/STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md), [STY-150](../../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md)).

## Delivery

### Departures

- **`S1` and the Sheets side of `S4`** (agent): delivered by `STY-151` (D3); this story
  maps the API's `details` into its `LocalisedDetails`, with `writtenWelshDetails: null`.
- **A placement the editor doesn't know is `invalid-response`** (agent, S2): the contract
  types `placement` as a string, while the database holds the six placements alone, so
  any other value is outside the contract and fails the read, rather than showing an
  unplaced item (`writtenHorizon` stays a spreadsheet's).
- **`itemsRevision(roadmapId)`** (agent, S2): the cached revision's reader, on
  `ApiRoadmapRepository` alone, not the port, for `STY-149`'s writes: `undefined` until
  the items are read or while the list no longer holds the roadmap, kept from the items'
  own read, and left as it was by a failed read.
- **The slug map** (agent, S2): it holds the roadmaps the tenant listed last, every
  `listRoadmaps()` call replacing it (so `matchRoadmapToLists`'s re-read and a lost
  create's settling read do too), and each roadmap `addRoadmap()` answers or settles
  with since. A roadmap retired after one list is found until the next list: the API
  answers its items read with `404` to someone who can't edit it, and with its items to
  an Admin or its assigned Product Lead (`STY-137` D4); once a list leaves it out, it is
  `not-found` with no items read (review round 1: the map first kept every slug it had
  found).
- **`matchRoadmapToLists` never writes** (agent, S3): a roadmap the API lists is never
  `outOfStep`, so `planListMatch` always settles; its `write` plan, which nothing the API
  lists reaches, rejects with `AppError("unknown")` rather than writing.
- **Retired organisations** (agent, S2): an item's `organisationIds` hold every linked
  organisation, retired ones included (`STY-137` D5), while `listOrganisations()` lists
  only active ones, so a retired one is not shown until the organisation-retirement
  story (`STY-137` _Out of scope_).
- **The `FakeApi` API E2E** (agent, S4): the item-viewing journey runs full-stack; the
  API suite scans the roadmap's page, its items served by `FakeApi`'s new route, with
  axe in both themes (`tests/e2e/api/accessibility.spec.ts`), as its other API-mode
  screens.
- **Organisations All Wales first** (agent, S4): the seed's organisations sort the same
  by short name alone, All Wales first, so the full-stack spec shows the API's ids named
  in order, and `sort-organisations.test.ts` holds national ones first.
- **One home for the item locators** (agent, review round 1): the full-stack spec finds
  an item and a field as the Sheets specs did, so `itemOf` and `fieldOf` moved from
  `long-fields.ts` (`cardOf`) and `moved-items.ts` to `tests/e2e/fixtures/item-locators.ts`,
  which knows no fake.
- **`not-available.spec.ts` retired** (agent, S4): no full-page route stays on _Not
  available yet_; `seeded-roadmaps.spec.ts` now finds the opened roadmap's items and
  `adding-a-roadmap.spec.ts` the new roadmap's _No items yet_, read by the UUID the write
  answered with.

### Contract for dependents

- `ApiRoadmapRepository.listRoadmapItems(slug)` reads
  `GET /tenants/{tenantSlug}/roadmaps/{uuid}/items`, finding the UUID among the roadmaps
  the instance listed last or added since, or by one `listRoadmaps()`; a slug that list
  doesn't hold is `AppError("not-found")` with no items read.
- `ApiRoadmapRepository.itemsRevision(slug)`: the revision of the last successful items
  read of that roadmap, `undefined` before one. A later read, a background refetch
  included, moves it on, and the repository outlives a sign-out, so `STY-149` takes a
  write's base from the read whose items the edit was made on, not from this alone.
- `ApiRoadmapRepository.matchRoadmapToLists(loaded)`: one `listRoadmaps()` re-read,
  `changed` (the roadmap as listed now) or `roadmap-not-found`; it never writes.
- `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`) serves each roadmap's
  items from `items`, by roadmap UUID, at the roadmap's `revision`; the NHS Wales App's
  are a shortened subset of the seed's, over the fake's organisations.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2       | `api-roadmap-repository.test.ts` _ApiRoadmapRepository.listRoadmapItems (STY-138 S2)_, red before the code: cold cache by one roadmaps read, every field mapped in the API's order (independent `details.en`/`details.cy`, `hasWelshTags`/`hasWelshDetails` `false`, `writtenWelshDetails` `null`), a listed and an added roadmap found with no roadmaps read, each tenant's map apart, an unknown or retired slug `not-found` with no items read, and one a later list leaves out (red before the review round 1 fix), no person asserted and the tenant one encoded segment, the items' own revision kept per roadmap, `404`/`403`/schema/unknown placement/network refusals, a failed roadmaps read, abort while finding the roadmap and, the roadmap found, once its items request is sent |
| S3       | `api-roadmap-repository.test.ts` _ApiRoadmapRepository.matchRoadmapToLists (STY-138 S3)_, red before the code: `changed` as re-read with only one `GET` sent, `roadmap-not-found`, a failed read, abort; `publishRoadmapChanges` and `setRoadmapPublished` still `not-implemented`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| S4       | `api-mode.test.tsx` (a listed roadmap's items read by its UUID; an empty roadmap's _No items yet_), red against the base repository; `tests/e2e/full-stack/roadmap-items.spec.ts` (all six placements and their links' counts, a link focusing its placement, fields, nested details to level 2, tags by English name, organisations by short name, Compact; Welsh: an outline of its own, one shorter than its English, an English-only outline whole and marked `en`; an empty roadmap); `seeded-roadmaps.spec.ts`, `adding-a-roadmap.spec.ts`; `tests/e2e/api/accessibility.spec.ts` (the roadmap's page from `FakeApi`, both themes)                                                                                                                                                       |
| S4       | full gate on the branch before review: `pnpm repo:test` 379; `pnpm editor:test` 182 files, 3792 tests; `pnpm editor:build`; `pnpm editor:test:e2e` 455 passed; `pnpm editor:test:e2e:api` 24 passed; `pnpm editor:test:e2e:full-stack` 10 passed, 1 skipped; `pnpm knip`, `api-types` checks (9 tests), skill scripts (75), `pnpm test:docs` (159)                                                                                                                                                                                                                                                                                                                                                                                                                                             |
