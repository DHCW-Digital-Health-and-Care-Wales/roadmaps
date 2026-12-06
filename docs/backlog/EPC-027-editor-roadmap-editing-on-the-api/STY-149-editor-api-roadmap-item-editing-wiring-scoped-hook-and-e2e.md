# STY-149: Editor API-mode roadmap and item editing wiring, scoped publish hook and happy-path E2E

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3, with Opus); ready to select once `STY-148` lands (`STY-142` done)
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-148](../EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md) (hard), [STY-142](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-012, ADR-015 §Editing, §EPC-026 amendments, ADR-017 §Errors, §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — wires `publishRoadmapChanges` through `POST /tags` + `PUT /scratch` + `POST /save`, adds `RoadmapTag.id`, unified `not-listed` refusal, single-replay helper, scoped publish hook, shared field length validation and happy-path E2E
- **Delivered**: _(add on delivery)_

## Summary

Enables full roadmap and item editing in API mode by wiring `ApiRoadmapRepository.publishRoadmapChanges`: adding `id: string | null` onto `RoadmapItem.tags`, resolving newly typed tags via `POST /tags`, upserting `PUT /scratch` (`ApiHttpClient.put`), committing via `POST /save` (`republishIfPublished: true`) with single-retry on `scratch.version_conflict` and single-replay lost-answer settlement, and mapping `409` conflicts and `not-listed` refusals onto `PublishOutcome`. Uses UUIDv7 new-item IDs in API mode, tenant-scopes `usePublishRoadmapChanges`, adds shared code-point length bounds across forms, and proves happy-path editing end-to-end against PostgreSQL.

## Scope

Domain (`apps/editor/src/domain/roadmap/`: `RoadmapItem.tags` gaining `id: string | null`, unified `not-listed` refusal on `PublishOutcome`/`PublishedStateOutcome`, shared length-bound constants and validation helpers), infrastructure (`apps/editor/src/infrastructure/roadmaps-api/`: `ApiHttpClient.put`, `ApiRoadmapRepository.publishRoadmapChanges`, single-replay lost-answer helper, `scratch.version_conflict` retry helper, `409` conflict and `not-listed` mappers, UUIDv7 new-item ID factory), features/UI (`usePublishRoadmapChanges` tenant-scoping + start-bound write stamp, `usePublish` / `PublishOutcomeNotice` handling `not-listed`, roadmap/item/tag/details/quick-add inline length validation, `useItemDialog`/`QuickAdd` mode-appropriate ID factory), i18n (`en.ts` + `cy.ts` for `not-listed` refusal and length-bound messages, following the `copywriter` skill), `EPC-027/delivery-notes.md` update for single-replay lost-answer settlement, and parallel-safe full-stack Playwright E2E. No `setRoadmapPublished` with edits or conflict-review E2E (`STY-150`) and no Google/Sheets copy cleanup (`DEF-046`).

## Acceptance criteria

### S1: `RoadmapItem.tags` carries `id: string | null` and API mode creates UUIDv7 new-item IDs (R3 Q2a)

**Given** the editor running in API mode or Sheets mode
**When** roadmap items are read, edited, removed, rebased on conflict, or newly added
**Then**:

- Each tag on `RoadmapItem.tags` carries `id: string | null` (`RoadmapTag = LocalisedText & { readonly id: string | null }`, matching `RoadmapItem.id: string | null`): `ApiRoadmapRepository.listRoadmapItems` preserves each tag's UUID from `GET /items`, while the Google Sheets adapter sets `id: null`
- `ItemChanges.item.tags`, `ItemRemoval.item.tags`, and `"Keep mine"` rebases on `409 roadmap.conflict` (which returns tags as `[{ id, name }]`) preserve tag UUIDs without any hidden tag-ID cache in `ApiRoadmapRepository`, and API-mode tag conflicts compare unordered sets (`STY-145` D2)
- `addNewItem` (called from `use-item-dialog.ts` and `quick-add.tsx`) uses a mode-appropriate ID factory: `createUuid7` in API mode and 8-character `createItemId` in Sheets mode

### S2: `ApiRoadmapRepository.publishRoadmapChanges` pipeline, `scratch.version_conflict` retry and single-replay lost-answer settlement (D2, D4, D5, R1 Q1a, Q4a, Q8a, Q9a)

**Given** an API-mode `ApiRoadmapRepository` bound to `tenantSlug`
**When** `publishRoadmapChanges(roadmapId, changes, options)` is called
**Then**:

- `ApiHttpClient` provides `put` (attaching `X-Roadmaps-Person-Id` and `Content-Type: application/json`, mapping errors through `toApiError`)
- Respects `options?.signal?.throwIfAborted()` before starting; once the save is sent, waits for its answer without aborting
- Resolves any newly typed tag (`id: null`) via `POST /tenants/{tenantSlug}/tags` (with a client UUIDv7 `id` and fresh `Idempotency-Key`), leaving tags that already carry a UUID (including retained retired tags) untouched:
  - if `POST /tags` fails with `AppError("network")`, rethrows `AppError("network")` (nothing committed to the roadmap)
  - if `POST /tags` fails with `409 tag.retired`, returns `{ status: "not-listed", ... }` naming the retired tag(s) without losing pending edits
- Upserts `PUT /tenants/{tenantSlug}/roadmaps/{uuid}/scratch` carrying `baseRevision`, per-field/order/full-bilingual-removal bases (with `overwrite: true` preserved for `markedUpdated` and `tagIds` UUIDs), receiving `{ version }`; if `PUT /scratch` fails with `AppError("network")`, rethrows `AppError("network")`
- Calls `POST /tenants/{tenantSlug}/roadmaps/{uuid}/save` with `{ scratchVersion: version, republishIfPublished: true }` and a fresh `Idempotency-Key` UUID:
  - `200 OK` → returns `{ status: "published" }`
  - `404 request.not_found` → returns `{ status: "roadmap-not-found" }`
  - `403 authz.forbidden` (e.g. caller lost `canEdit` with pending edits, D4) → rejects with `AppError("forbidden")`, which `usePublish` shows without losing pending edits
  - `409 roadmap.conflict` → translates `roadmapConflicts`, `itemConflicts`, `orderConflicts`, `removalConflicts` (deriving `changedFields` via `changedFields(removal.item, current)`) and `missingItemIds` into `{ status: "refused", conflicts, missingItems }`
  - `409 roadmap.choice_not_listed` → translates unified `{ fields, items }` into `{ status: "not-listed", ... }` naming the unlisted family, category, tags or organisations
  - `409 scratch.version_conflict` → automatically retries `PUT /scratch` + `POST /save` **once** with a **new** `Idempotency-Key`; if the retry also answers `409 scratch.version_conflict`, rejects with a non-destructive `AppError` keeping pending edits intact
  - `AppError("network")` on `POST /save` → replays `POST /save` **once** with the **exact same `Idempotency-Key`** (reusable helper ready for `STY-150`); if the replay also fails with `AppError("network")` or `5xx`, returns `{ status: "unconfirmed" }` (triggering the `WriteHold` Refresh dialog); if the replay answers `409 scratch.version_conflict` (e.g. the first request was a convergent no-op that deleted the scratch with no change set), runs one fresh `PUT /scratch` + `POST /save` with a new `Idempotency-Key` (converging cleanly to `200 OK`); if the replay returns `200`/`409 roadmap.conflict`/`404`/`403`, handles that outcome normally
- Updates `docs/backlog/EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md` to record single-replay lost-answer settlement for roadmap saves

### S3: Unified `not-listed` refusal notice, tenant-scoped `usePublishRoadmapChanges` and shared field length validation (D3, D5, R1 Q8a, Q10a)

**Given** a user editing and publishing/saving a roadmap in the editor
**When** they hit a field length bound, a retired/unlisted choice, or switch tenants mid-publish
**Then**:

- `usePublishRoadmapChanges` and `usePublish` bind tenant scope (`mutationKey: ["publish-roadmap-changes", tenantScope, roadmapId]`), capture `{ keys, hold, since: stampWrite() }` at mutation start, replace the last unscoped `useReadAgain` call with `readBackAfterWrite(queryClient, scope.keys, roadmapPageReads(roadmapId))`, and pass `since: scope.since` to `holdAfterWrite` (matching `STY-142` S2)
- `PublishOutcome` and `PublishedStateOutcome` share the unified `{ status: "not-listed", ... }` refusal; `usePublish` / `PublishOutcomeNotice` render clear English and Welsh copy naming the retired tag(s) or unlisted family/category/organisation(s) while keeping all pending edits intact
- Shared domain length constants matching PostgreSQL's `char_length` bounds (`title` 300, `statusLabel`/`phase`/`tag` 100, `productLead` 200, `vision`/`expectedOutcome` 2000, `serviceDescription`/`description` 4000, `details` 8000) validate trimmed Unicode code points (`[...value.trim()].length`, and canonical hyphen-per-level serialised text for `details`) with inline English + Welsh error messages across `edit-roadmap-form`, `item-form`, `tags-field`, `details-field` and `quick-add` in **both** Sheets and API modes (deliberate Sheets-mode alignment ahead of `EPC-028` import; server `422` stays as backstop)
- Non-empty English edits keep `details.cy` (and all other Welsh columns) intact; clearing an optional English field clears its paired `*_cy` column server-side on save (`STY-147` D4)

### S4: Parallel-safe full-stack Playwright E2E happy-path editing journey

**Given** the API-mode editor build running against the real API and PostgreSQL
**When** the full-stack E2E suite runs
**Then**:

- A parallel-safe full-stack spec (creating its own roadmap in Cwm Aur, following `STY-142`) exercises editing roadmap About fields (including "Mark as updated today"), adding a new item (via form and quick add), editing item fields, adding a brand-new tag and reusing an existing tag, selecting organisations, editing nested details, moving and reordering items, removing an item, saving/publishing, and verifying every change persists across a full page reload
- Existing Sheets-mode and API-mode tests stay green

## Tests

- Unit/MSW tests (`api-roadmap-repository.test.ts`, `api-http-client.test.ts`): `PUT` client method, `POST /tags` + `PUT /scratch` + `POST /save` (`republishIfPublished: true`) happy path, retained retired tags skipping `POST /tags`, `409 tag.retired` and `409 roadmap.choice_not_listed` → `not-listed`, `409 roadmap.conflict` (all 5 categories + unordered tags + `changedFields` derivation), `409 scratch.version_conflict` single retry with new `Idempotency-Key` + second-conflict failure, `AppError("network")` single replay on `POST /save` with same `Idempotency-Key` + double-drop `unconfirmed` + `PUT /scratch`/`POST /tags` network rethrow, `404` → `roadmap-not-found`, `403` → `AppError("forbidden")`.
- Hook/component tests: tenant-scoped `usePublishRoadmapChanges`/`usePublish` (`renderHookWithProviders` `scope`, start-bound read-back and `since` hold), `not-listed` notice rendering (en + cy), inline code-point length validation on roadmap/item/tag/details/quick-add forms, UUIDv7 vs 8-char `addNewItem` ID factory.
- Full-stack Playwright E2E (`apps/editor/tests/e2e/full-stack/`) + Sheets regression suite.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): split the roadmap-editing editor wiring by user path — `publishRoadmapChanges` + scoped hook + happy-path E2E (`STY-149`), then `setRoadmapPublished` with changes + lost-answer replay + conflict E2E (`STY-150`).
- **D2** (owner, 2026-12-05, parity planning): call `POST /tags` before `PUT /scratch` for any new tags, and use server-side `republish_if_published` mode on `POST /save`.
- **D3** (owner, 2026-12-05, `STY-138`/`STY-139` grilling R1 Q2a, R2 Q2a & Q3a, with Opus): `STY-139` drops all interim edit gates so no unlock step is needed here; align item form length bounds with `STY-135`, keep `details_cy` intact when non-empty English `details` is edited, and settle clearing all English details on a bilingual item (`details_cy IS NULL OR details_en IS NOT NULL`) when `STY-149` is grilled.
- **D4** (agent, 2026-12-06, `STY-139` delivery, its Contract for dependents): the pending bar's publish follows pending changes, not `canEdit`, so a member who lost `canEdit` with changes pending can still send them; `publishRoadmapChanges` turns the API's refusal of that write into an outcome the page shows without losing the edits.
- **D5** (owner, 2026-12-06, grilling R1 Q1a, Q7a, Q8a, Q9a, Q10a & R3 Q2a, with Opus; settles D2's wire spelling, D3's clearing question and D4's refusal mapping, amending `ADR-015` and `ADR-017`): carry `id: string | null` on `RoadmapItem.tags` (UUIDv7 in API mode, `null` in Sheets mode; zero hidden tag-ID cache in `ApiRoadmapRepository`); send `republishIfPublished: true` on `POST /save`; let `403 authz.forbidden` reject as `AppError("forbidden")` (already shown by `usePublish` without losing pending edits); automatically retry `PUT /scratch` + `POST /save` once with a new `Idempotency-Key` on `409 scratch.version_conflict` (including if a lost-answer replay after a convergent no-op hits `scratch.version_conflict`); map both `409 tag.retired` and `409 roadmap.choice_not_listed` onto one unified `not-listed` domain refusal; land the single-replay lost-answer helper directly in `STY-149` (replaying `POST /save` once with the same `Idempotency-Key`, falling back to `{ status: "unconfirmed" }` on second drop/`5xx`, and updating `EPC-027` delivery notes); enforce shared trimmed code-point length bounds (including canonical `details` <= 8,000 and tags <= 100) with inline errors in both Sheets and API modes; rely on `STY-147` clearing paired `*_cy` columns when optional English fields are cleared.

## Starting point

- Audited at `1af5178b`:
  - `ApiHttpClient` (`apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts`) currently has `get`, `post`, `patch` and no `put`.
  - `usePublishRoadmapChanges` (`apps/editor/src/features/roadmaps/hooks/use-publish-roadmap-changes.ts`) is the last remaining caller of unscoped `useReadAgain`; `useSetRoadmapPublished` / `usePublishedState` (`STY-142`) is the worked example for start-bound scope variables and `readBackAfterWrite`.
  - `usePublish` (`apps/editor/src/features/roadmaps/editing/use-publish.ts:109-112`) already catches `AppError("forbidden")` and displays it while keeping pending edits intact.
  - `addNewItem` is called in `use-item-dialog.ts:195` and `quick-add.tsx:121`.
  - `item-form.tsx`, `edit-roadmap-form.tsx`, `tags-field.tsx`, `details-field.tsx` and `quick-add.tsx` currently have no length validation (`add-roadmap-form.tsx` and `family-form.tsx` use HTML `maxLength`).

## Out of scope

- Wiring `setRoadmapPublished` with pending `changes`, moving state-only `setRoadmapPublished` onto single-replay, `FakeApi` editing parity and conflict-review E2E (`STY-150`).
- Removing Sheets/Google wording in API-mode copy (`DEF-046`, `DEF-044`).
- Post-parity `GET /tags` cross-roadmap autocomplete, live server scratch and Welsh content editing UI.
