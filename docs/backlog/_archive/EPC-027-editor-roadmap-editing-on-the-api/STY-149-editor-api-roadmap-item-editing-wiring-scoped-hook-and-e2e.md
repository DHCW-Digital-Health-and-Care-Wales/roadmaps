# STY-149: Editor API-mode roadmap and item editing wiring, scoped publish hook and happy-path E2E

- **Status**: Done — API mode saves and publishes pending edits through tags, scratch and save, names choices no longer listed, and binds each write to its tenant
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-148](../EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md) (hard, Done), [STY-155](STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md) (hard, Done), [STY-142](STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-012, ADR-015 §Editing, §EPC-026 amendments, ADR-017 §Errors, §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — wires `publishRoadmapChanges` through `POST /tags` + `PUT /scratch` + `POST /save`, unified `not-listed` refusal, single-replay helper, scoped publish hook and happy-path E2E
- **Delivered**: _(PR link in merge history)_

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
- **D6** (owner, 2026-12-06, sizing refinement): move original S1 (`RoadmapTag.id` and UUIDv7 `addNewItem` factory) and the shared form length-validation bullets of original S3 verbatim into [STY-155](STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md) ahead of `STY-149`, keeping `STY-149` focused on `publishRoadmapChanges`, tenant-scoped hooks, `not-listed` notice and happy-path E2E.

## Starting point

- Audited at `1af5178b`:
  - `ApiHttpClient` (`apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts`) currently has `get`, `post`, `patch` and no `put`.
  - `usePublishRoadmapChanges` (`apps/editor/src/features/roadmaps/hooks/use-publish-roadmap-changes.ts`) is the last remaining caller of unscoped `useReadAgain`; `useSetRoadmapPublished` / `usePublishedState` (`STY-142`) is the worked example for start-bound scope variables and `readBackAfterWrite`.
  - `usePublish` (`apps/editor/src/features/roadmaps/editing/use-publish.ts:109-112`) already catches `AppError("forbidden")` and displays it while keeping pending edits intact.

## Out of scope

- `RoadmapTag.id`, UUIDv7 new-item ID factory and shared form length validation ([STY-155](STY-155-editor-roadmap-tag-ids-uuidv7-items-and-field-length-bounds.md)).
- Wiring `setRoadmapPublished` with pending `changes`, moving state-only `setRoadmapPublished` onto single-replay and conflict-review E2E (`STY-150`), plus `FakeApi` editing parity and shared contract suite (`STY-156`).
- Removing Sheets/Google wording in API-mode copy (`DEF-046`, `DEF-044`).
- Post-parity `GET /tags` cross-roadmap autocomplete, live server scratch and Welsh content editing UI.

## Delivery

### Departures

- **A pending tags value is held when its names match a read's as a set** (agent, S3,
  from the STY-155 hand-off): `reconcileEdits` compared a pending tags value with the
  read as text, so "Patients, Carers" read back as "Carers, Patients" stayed pending
  after a publish. Once every tag read has its ID (`tagsKnownById`, which
  `findEditedItem` shares), the names are compared as a set, case-folded (`holdsTags`,
  `domain/roadmap/roadmap-changes.ts`); a Sheets-mode read (tags without IDs) is
  compared as before.
- **`pendingTags` moved into the domain** (agent, S2): the scratch's `tagIds` value is
  the pending tags as `pendingTags` gives them, so it moved from
  `features/roadmaps/editing/pending-changes.ts` to `domain/roadmap/roadmap-changes.ts`,
  where infrastructure may read it (ADR-002).
- **One write scope type** (agent, S3): `RoadmapWriteScope`
  (`{ keys, hold, since, letGo }`, `hooks/use-publish-roadmap-changes.ts`), taken by
  `useRoadmapWriteScope()` as a write starts, replaces `useSetRoadmapPublished`'s `PublishedStateWriteScope`;
  `usePublishRoadmapChanges` returns `{ publish(changes, scope) }`, resolving with
  `{ outcome, readBack }` as `useSetRoadmapPublished` does (`STY-142`).
- **A write's answer after its tenant or session is let go of changes nothing** (review,
  S3): the stamp kept nothing held after a sign-out, but a late answer still settled
  changes and set a notice. `scope.letGo()` (`useWriteStart`, `write-hold-context.ts`,
  over the store's `isLetGo`) is checked once the answer comes and before a held
  read-back settles, in `usePublish` and `usePublishedState`, and first in each
  mutation's `onSuccess` and `onSettled`, as the query cache's keys don't name the
  person: no changes settle or return, no notice shows, no cache is patched or read
  again, and the publish ends.
- **The notice says what the save did** (review, S3): `published` carries `public`, the
  save's `published` (STY-148 D1), so a roadmap a co-lead published or unpublished since
  the page read it is said to be published or saved as it now is, in the notice and in
  the hold a save that landed unread makes.
- **An edit pending when a publish settles is based on the read's tags** (review, S2):
  settling keeps a later edit based on the tags sent, any typed new without an ID, which
  the scratch's base can't name. The read back lands before the publish settles, so
  `settleReadBack` settles, then reconciles with the items it read; once a read knows
  each tag by its ID and holds that base, `reconcileEdits` takes the item's tags and the
  base from it.
- **The API's item mapping and refusal reading are modules of their own** (agent, S2):
  `toRoadmapItem` moved out of `api-roadmap-repository.ts` to `to-roadmap-item.ts`, as a
  `removalConflicts` entry holds an item; the scratch request is built in
  `roadmap-scratch.ts` and a save's refusals read in `save-refusals.ts`.
- **A choice no longer listed is named from the lists cached when the publish began**
  (agent, S3): the read after the refusal no longer lists it. The family and category by
  their names, the organisations by their short names, English in both languages as a
  card shows them (ADR-014), and a tag by the name the save sent it under; a choice the
  cached lists don't hold is left out, so the notice never shows an ID. A tag typed new
  that `POST /tags` finds retired is named as typed, with no Welsh. The notice warns, as
  a conflict's refusal does, since the changes are kept.
- **A refusal is read only as far as it names what was sent** (review, S2):
  `refusedSave` rejects as `invalid-response` a `roadmap.choice_not_listed` naming an
  item, tag or organisation not sent, or nothing, a `roadmap.conflict` on nothing, and a
  conflict's `current` that is not its field's kind of value (an ID, a date, a
  placement, a title).
- **A refused save may leave a typed tag in the tenant's list** (review, S2): `POST /tags`
  adds each before the save, so `PublishOutcome`'s comment says none of the changes
  reached the roadmap, not that nothing was written.
- **A scratch replaced twice rejects as `unknown`** (agent, S2): D5 asks for a
  non-destructive `AppError`; `AppError("unknown")`, not retryable, shows the publish's
  failure notice with the changes kept.
- **Save, then publish, in one journey** (agent, S4): the full-stack spec saves the new
  roadmap's first edits while it is not published, publishes it, then publishes a second
  round, so both `POST /save` paths (a roadmap not published, and one republished) make
  the round trip.

### Contract for dependents

- `sendReplayingOnce(send)` (`infrastructure/roadmaps-api/send-replaying-once.ts`):
  sends under a new `Idempotency-Key`, replays once under the same key on
  `AppError("network")`, resolves `{ answered: true, answer }` or `{ answered: false }`
  (replay lost or `5xx`), and rejects with any other refusal of either send. `STY-150`
  moves state-only `setRoadmapPublished` and its save-and-publish onto it.
- `ApiRoadmapRepository`'s pipeline for `STY-150`: `typedTagNames(changes)` and
  `#typedTagIds` (`POST /tags` per name typed new, `tag.retired` names collected),
  `scratchWrite(changes, baseRevision, typedTagIds)` (`roadmap-scratch.ts`, the request
  and each tag ID's name), `#saveScratch` (`PUT …/scratch`, then the save through
  `sendReplayingOnce`, once more from the scratch on `scratch.version_conflict`) and
  `refusedSave(error, changes, write)` (`save-refusals.ts`, `roadmap.conflict` and
  `roadmap.choice_not_listed` as outcomes, anything outside the contract
  `invalid-response`). `baseRevision` is the revision the items were last read at, or
  read now.
- `ApiHttpClient.put(path, schema, { body, signal? })`: no `Idempotency-Key`.
- `PublishOutcome` and `PublishedStateOutcome` both take
  `{ status: "not-listed", unlisted: { fields, tags, organisationIds } }`;
  `usePublishedState` already shows it, from the lists it caches at its start.
- `PublishNotice` gains `{ kind: "not-listed", unlisted: UnlistedNames[] }`;
  `unlistedNames(unlisted, cachedChoiceLists(queryClient, keys))`
  (`features/roadmaps/editing/unlisted-names.ts`). Catalogue keys
  `roadmaps.publish.notice.notListed.{title, family, category, tags_*,
organisations_*, change.publish, change.save}`.
- `PublishOutcome`'s `published` takes an optional `public`, the roadmap's published
  state once saved, when the data source says.
- A write in a roadmap's tenant takes `useRoadmapWriteScope()()` as it starts and checks
  `scope.letGo()` before it settles, says or holds anything; `STY-150` builds on it.
- `usePublishRoadmapChanges`' mutation key is
  `["publish-roadmap-changes", tenantScope, roadmapId]`; the unscoped `useReadAgain` is
  gone.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2       | `api-roadmap-repository-publish.test.ts`: the three writes in order with the exact scratch, `overwrite: true` on `lastUpdated`, `tagIds` as UUIDs and `republishIfPublished: true`; tags an item holds, a retired one too, never sent to `POST /tags`; `tag.retired` and `roadmap.choice_not_listed` → `not-listed`; `roadmap.conflict` in all five kinds; refusals outside the contract; `scratch.version_conflict` once and twice; the save replayed under the same key, `unconfirmed` when lost again, a fresh save after the replay's `scratch.version_conflict`; `public` as the save answered; `404` → `roadmap-not-found`; `403` → `forbidden`; cancelled before it starts and not once sent. `send-replaying-once.test.ts`: each answer and refusal of the first send and its replay. `api-http-client.test.ts` (`PUTs as a POST writes…`)                                                                                                                                                                        |
| S3       | `roadmap-changes.test.ts` (`holdsTags`) and `pending-changes.test.ts`: tags read back in the API's order and case held, a Sheets read only as written. `use-publish.test.tsx` and `use-published-state.test.tsx`: settled, said and read back in the tenant it started in after a move; a lost answer held for that tenant; nothing settled, said, held or patched once the tenant or session is let go of, whatever the answer; the notice's and the hold's action as the save answered; `use-publish-roadmap-changes.test.tsx`: a refusal after a let-go patches and reads nothing; `pending-changes.test.ts` (`settleReadBack`) and `use-publish.test.tsx`: an edit made while a publish ran based on the tags read back, with their IDs; not-listed named from the lists cached at its start. `unlisted-names.test.ts`: names by list, none for a choice not cached. `roadmap-detail-page-not-listed.test.tsx` (en and cy): the notice's title and lines, English names marked `lang="en"` in Welsh, the changes kept |
| S4       | `apps/editor/tests/e2e/full-stack/editing-roadmap.spec.ts` (`a Product Lead edits a roadmap and its items, saves them, then publishes more, each kept after a reload (S4)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
