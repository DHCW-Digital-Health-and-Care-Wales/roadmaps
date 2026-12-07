# STY-149: Editor API-mode roadmap and item editing wiring, scoped publish hook and happy-path E2E

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3) and split from domain/form groundwork (`STY-155`); ready to select (`STY-155`, `STY-142` and `STY-148` done)
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-148](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md) (hard, Done), [STY-155](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md) (hard, Done), [STY-142](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-012, ADR-015 §Editing, §EPC-026 amendments, ADR-017 §Errors, §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — wires `publishRoadmapChanges` through `POST /tags` + `PUT /scratch` + `POST /save`, unified `not-listed` refusal, single-replay helper, scoped publish hook and happy-path E2E
- **Delivered**: _(add on delivery)_

## Summary

Enables full roadmap and item editing in API mode on top of `STY-155`'s tag IDs, UUIDv7 item IDs and form length bounds by wiring `ApiRoadmapRepository.publishRoadmapChanges`: resolving newly typed tags via `POST /tags`, upserting `PUT /scratch` (`ApiHttpClient.put`), committing via `POST /save` (`republishIfPublished: true`) with single-retry on `scratch.version_conflict` and single-replay lost-answer settlement, mapping `409` conflicts and `not-listed` refusals onto `PublishOutcome`, tenant-scoping `usePublishRoadmapChanges`, and proving happy-path editing end-to-end against PostgreSQL.

## Scope

Domain (`apps/editor/src/domain/roadmap/`: unified `not-listed` refusal on `PublishOutcome`/`PublishedStateOutcome`), infrastructure (`apps/editor/src/infrastructure/roadmaps-api/`: `ApiHttpClient.put`, `ApiRoadmapRepository.publishRoadmapChanges`, single-replay lost-answer helper, `scratch.version_conflict` retry helper, `409` conflict and `not-listed` mappers), features/UI (`usePublishRoadmapChanges` tenant-scoping + start-bound write stamp, `usePublish` / `PublishOutcomeNotice` handling `not-listed`), i18n (`en.ts` + `cy.ts` for `not-listed` refusal messages, following the `copywriter` skill), `EPC-027/delivery-notes.md` update for single-replay lost-answer settlement, and parallel-safe full-stack Playwright E2E. No `RoadmapTag.id`, UUIDv7 ID factory or form length validation (`STY-155`), no `setRoadmapPublished` with edits or conflict-review E2E (`STY-150`), and no Google/Sheets copy cleanup (`DEF-046`).

## Acceptance criteria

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

### S3: Unified `not-listed` refusal notice and tenant-scoped `usePublishRoadmapChanges` (D3, D5, R1 Q8a)

**Given** a user editing and publishing/saving a roadmap in the editor
**When** they hit a retired/unlisted choice or switch tenants mid-publish
**Then**:

- `usePublishRoadmapChanges` and `usePublish` bind tenant scope (`mutationKey: ["publish-roadmap-changes", tenantScope, roadmapId]`), capture `{ keys, hold, since: stampWrite() }` at mutation start, replace the last unscoped `useReadAgain` call with `readBackAfterWrite(queryClient, scope.keys, roadmapPageReads(roadmapId))`, and pass `since: scope.since` to `holdAfterWrite` (matching `STY-142` S2)
- `PublishOutcome` and `PublishedStateOutcome` share the unified `{ status: "not-listed", ... }` refusal; `usePublish` / `PublishOutcomeNotice` render clear English and Welsh copy naming the retired tag(s) or unlisted family/category/organisation(s) while keeping all pending edits intact

### S4: Parallel-safe full-stack Playwright E2E happy-path editing journey

**Given** the API-mode editor build running against the real API and PostgreSQL
**When** the full-stack E2E suite runs
**Then**:

- A parallel-safe full-stack spec (creating its own roadmap in Cwm Aur, following `STY-142`) exercises editing roadmap About fields (including "Mark as updated today"), adding a new item (via form and quick add), editing item fields, adding a brand-new tag and reusing an existing tag, selecting organisations, editing nested details, moving and reordering items, removing an item, saving/publishing, and verifying every change persists across a full page reload
- Existing Sheets-mode and API-mode tests stay green

## Tests

- Unit/MSW tests (`api-roadmap-repository.test.ts`, `api-http-client.test.ts`): `PUT` client method, `POST /tags` + `PUT /scratch` + `POST /save` (`republishIfPublished: true`) happy path, retained retired tags skipping `POST /tags`, `409 tag.retired` and `409 roadmap.choice_not_listed` → `not-listed`, `409 roadmap.conflict` (all 5 categories + unordered tags + `changedFields` derivation), `409 scratch.version_conflict` single retry with new `Idempotency-Key` + second-conflict failure, `AppError("network")` single replay on `POST /save` with same `Idempotency-Key` + double-drop `unconfirmed` + `PUT /scratch`/`POST /tags` network rethrow, `404` → `roadmap-not-found`, `403` → `AppError("forbidden")`.
- Hook/component tests: tenant-scoped `usePublishRoadmapChanges`/`usePublish` (`renderHookWithProviders` `scope`, start-bound read-back and `since` hold), `not-listed` notice rendering (en + cy).
- Full-stack Playwright E2E (`apps/editor/tests/e2e/full-stack/`) + Sheets regression suite.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): split the roadmap-editing editor wiring by user path — `publishRoadmapChanges` + scoped hook + happy-path E2E (`STY-149`), then `setRoadmapPublished` with changes + lost-answer replay + conflict E2E (`STY-150`).
- **D2** (owner, 2026-12-05, parity planning): call `POST /tags` before `PUT /scratch` for any new tags, and use server-side `republish_if_published` mode on `POST /save`.
- **D3** (owner, 2026-12-05, `STY-138`/`STY-139` grilling R1 Q2a, R2 Q2a & Q3a, with Opus): `STY-139` drops all interim edit gates so no unlock step is needed here; align item form length bounds with `STY-135`, keep `details_cy` intact when non-empty English `details` is edited, and settle clearing all English details on a bilingual item (`details_cy IS NULL OR details_en IS NOT NULL`) when `STY-149` is grilled.
- **D4** (agent, 2026-12-06, `STY-139` delivery, its Contract for dependents): the pending bar's publish follows pending changes, not `canEdit`, so a member who lost `canEdit` with changes pending can still send them; `publishRoadmapChanges` turns the API's refusal of that write into an outcome the page shows without losing the edits.
- **D5** (owner, 2026-12-06, grilling R1 Q1a, Q7a, Q8a, Q9a, Q10a & R3 Q2a, with Opus; settles D2's wire spelling, D3's clearing question and D4's refusal mapping, amending `ADR-015` and `ADR-017`): carry `id: string | null` on `RoadmapItem.tags` (UUIDv7 in API mode, `null` in Sheets mode; zero hidden tag-ID cache in `ApiRoadmapRepository`); send `republishIfPublished: true` on `POST /save`; let `403 authz.forbidden` reject as `AppError("forbidden")` (already shown by `usePublish` without losing pending edits); automatically retry `PUT /scratch` + `POST /save` once with a new `Idempotency-Key` on `409 scratch.version_conflict` (including if a lost-answer replay after a convergent no-op hits `scratch.version_conflict`); map both `409 tag.retired` and `409 roadmap.choice_not_listed` onto one unified `not-listed` domain refusal; land the single-replay lost-answer helper directly in `STY-149` (replaying `POST /save` once with the same `Idempotency-Key`, falling back to `{ status: "unconfirmed" }` on second drop/`5xx`, and updating `EPC-027` delivery notes); enforce shared trimmed code-point length bounds (including canonical `details` <= 8,000 and tags <= 100) with inline errors in both Sheets and API modes; rely on `STY-147` clearing paired `*_cy` columns when optional English fields are cleared.
- **D6** (owner, 2026-12-06, sizing refinement): move original S1 (`RoadmapTag.id` and UUIDv7 `addNewItem` factory) and the shared form length-validation bullets of original S3 verbatim into [STY-155](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md) ahead of `STY-149`, keeping `STY-149` focused on `publishRoadmapChanges`, tenant-scoped hooks, `not-listed` notice and happy-path E2E.

## Starting point

- Audited at `1af5178b`:
  - `ApiHttpClient` (`apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts`) currently has `get`, `post`, `patch` and no `put`.
  - `usePublishRoadmapChanges` (`apps/editor/src/features/roadmaps/hooks/use-publish-roadmap-changes.ts`) is the last remaining caller of unscoped `useReadAgain`; `useSetRoadmapPublished` / `usePublishedState` (`STY-142`) is the worked example for start-bound scope variables and `readBackAfterWrite`.
  - `usePublish` (`apps/editor/src/features/roadmaps/editing/use-publish.ts:109-112`) already catches `AppError("forbidden")` and displays it while keeping pending edits intact.

## Out of scope

- `RoadmapTag.id`, UUIDv7 new-item ID factory and shared form length validation ([STY-155](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md)).
- Wiring `setRoadmapPublished` with pending `changes`, moving state-only `setRoadmapPublished` onto single-replay and conflict-review E2E (`STY-150`), plus `FakeApi` editing parity and shared contract suite (`STY-156`).
- Removing Sheets/Google wording in API-mode copy (`DEF-046`, `DEF-044`).
- Post-parity `GET /tags` cross-roadmap autocomplete, live server scratch and Welsh content editing UI.
