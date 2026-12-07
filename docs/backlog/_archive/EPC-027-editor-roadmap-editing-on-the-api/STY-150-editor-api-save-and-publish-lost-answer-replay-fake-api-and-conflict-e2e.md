# STY-150: Editor API-mode save-and-publish with edits, idempotent lost-answer replay and conflict E2E

- **Status**: Done — API mode saves and publishes a roadmap with its pending edits in one write, and replays every roadmap write once under its key when its answer is lost
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-149](STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-012, ADR-015 §Editing, §History, §Publication, ADR-017 §Errors, §The contract with the editor
- **Suggested model**: Opus — wires `setRoadmapPublished` with pending edits, unifies idempotent lost-answer replay across `setRoadmapPublished` and proves conflict review E2E
- **Delivered**: _(PR link in merge history)_

## Summary

Completes user-facing roadmap-editing parity in API mode by wiring `ApiRoadmapRepository.setRoadmapPublished` with pending edits (including `"Mark as updated today"`) through `STY-149`'s `POST /tags` + `PUT /scratch` pipeline and `STY-148`'s atomic `POST /save-and-publish`, removing the last `not-implemented` stub on the editing path. Moves state-only `setRoadmapPublished` onto `STY-149`'s shared single-replay lost-answer helper so every roadmap write settles lost network answers uniformly, and proves co-lead conflict review and `"Save and publish"` end-to-end against PostgreSQL. `FakeApi` editing parity and the shared repository contract suite follow in `STY-156`.

## Scope

Infrastructure (`apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts` and unit/MSW tests), features (`usePublishedState` / `PublishedStateNotice` handling `not-listed` outcome), and parallel-safe full-stack Playwright E2E (`apps/editor/tests/e2e/full-stack/`). No `FakeApi` editing parity or shared repository contract suite (`STY-156`), no backend changes (`STY-148`) and no Google/Sheets copy cleanup (`DEF-046`, `DEF-044`).

## Acceptance criteria

### S1: `ApiRoadmapRepository.setRoadmapPublished` wires `"Save and publish"` with edits and removes the last editing stub (R1 Q1a, Q4a, Q8a)

**Given** an API-mode `ApiRoadmapRepository` bound to `tenantSlug`
**When** `setRoadmapPublished(loaded, { published: true, changes }, options)` is called (with pending edits or `"Mark as updated today"`)
**Then**:

- Reuses `STY-149`'s shared tag-resolution (`POST /tags`), `PUT /scratch` and `409 scratch.version_conflict` single-retry (fresh `Idempotency-Key`) pipeline, then calls `POST /tenants/{tenantSlug}/roadmaps/{uuid}/save-and-publish` with `{ scratchVersion }` and an `Idempotency-Key`
- Translates responses cleanly onto `PublishedStateOutcome`:
  - `200 OK` → `{ status: "set" }`
  - `404 request.not_found` → `{ status: "roadmap-not-found" }`
  - `409 roadmap.conflict` → `{ status: "refused", conflicts, missingItems }`
  - `409 tag.retired` / `409 roadmap.choice_not_listed` → `{ status: "not-listed", ... }` (rendered by `usePublishedState` / `PublishedStateNotice` keeping pending edits intact)
  - `403 authz.forbidden` / other errors → rethrown `AppError`
- Removes the last `notImplemented` branch from `ApiRoadmapRepository`

### S2: Uniform single-replay lost-answer settlement across `setRoadmapPublished` (D1, D2, R1 Q9a)

**Given** a network drop (`AppError("network")`) on either `POST /save-and-publish` (with edits) or state-only `POST /publish` / `POST /unpublish`
**When** `setRoadmapPublished` settles the lost answer
**Then**:

- Reuses `STY-149`'s single-replay helper, replaying the exact `POST` **once** with the **exact same `Idempotency-Key`** (replacing `STY-142`'s re-read-only settlement on state-only publish/unpublish so every roadmap write settles uniformly)
- If the replay returns `200`/`409 roadmap.conflict`/`404`/`403`, handles that response normally; if a replay of `POST /save-and-publish` answers `409 scratch.version_conflict` (after a convergent full no-op deleted the scratch with no change set), runs one fresh `PUT /scratch` + `POST /save-and-publish` via `STY-149`'s helper; if the replay also fails with `AppError("network")` or `5xx`, returns `{ status: "unconfirmed" }` (opening the `WriteHold` Refresh dialog)
- Network drops during `POST /tags` or `PUT /scratch` before `POST /save-and-publish` rethrow `AppError("network")` directly (nothing committed to the roadmap)

### S4: Parallel-safe full-stack Playwright E2E for co-lead conflict review and `"Save and publish"`

**Given** the API-mode editor build running against the real API and PostgreSQL
**When** the full-stack E2E suite runs
**Then**:

- A parallel-safe full-stack spec proves:
  1. **Co-lead conflict review**: two signed-in contexts (e.g. Admin + assigned Product Lead in Cwm Aur) open the same roadmap; one edits and publishes a field and placement order (or edits an item the other marked for removal); the second attempts to publish conflicting edits, sees `ConflictReviewDialog` with both values, resolves conflicts with `"Keep mine"` and `"Use theirs"`, publishes again cleanly, and verifies the resolved state persists across reload
  2. **"Save and publish" with pending edits**: on an unpublished roadmap, makes pending edits (and ticks `"Mark as updated today"`), chooses `"Publish roadmap"` → `"Save and publish"`, and verifies both the edits and published state persist across reload
- Sheets-mode and API-mode E2E suites stay green

## Tests

- Unit/MSW tests (`api-roadmap-repository.test.ts`): `setRoadmapPublished` with pending edits (`POST /tags` → `PUT /scratch` → `POST /save-and-publish`), `409 roadmap.conflict` → `refused`, `409 tag.retired`/`roadmap.choice_not_listed` → `not-listed`, `409 scratch.version_conflict` single retry with fresh key + second-conflict failure, single-replay lost-answer settlement on both `POST /save-and-publish` and state-only `POST /publish`/`/unpublish` (replay succeeds, replay returns `409`/`404`, double-drop → `unconfirmed`).
- Component/hook test (`use-published-state.test.tsx`): `not-listed` outcome notice keeping pending edits intact.
- Full-stack Playwright E2E (`apps/editor/tests/e2e/full-stack/`).

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus; refined in `STY-142` grilling R1 Q7a): settle a lost network answer on `POST /save`, `save-and-publish` and state-only `POST /publish`/`/unpublish` (moving both `setRoadmapPublished` paths together so they settle uniformly) by replaying once with the exact same `Idempotency-Key` (`ADR-015` idempotency guarantee), amending `EPC-027`'s re-read-only delivery note.
- **D2** (owner, 2026-12-06, grilling R1 Q1a, Q8a & Q9a, with Opus): reuse `STY-149`'s single-replay lost-answer helper (falling back to `{ status: "unconfirmed" }` on second drop/`5xx`), `scratch.version_conflict` single-retry helper (new `Idempotency-Key`), and unified `not-listed` refusal across `setRoadmapPublished`.
- **D3** (owner, 2026-12-06, sizing refinement): move original S3 (`FakeApi` editing/merge parity and running the shared repository contract suite against `ApiRoadmapRepository`) verbatim to [STY-156](../../EPC-027-editor-roadmap-editing-on-the-api/STY-156-editor-fake-api-editing-parity-and-shared-repository-contract-suite.md) so production `setRoadmapPublished` wiring + conflict E2E and `FakeApi` + contract-suite factoring each stay balanced and reviewable.

## Starting point

- Audited at `1af5178b`:
  - `ApiRoadmapRepository.setRoadmapPublished` (`api-roadmap-repository.ts:652-680`) currently returns `notImplemented` whenever `change.published && change.changes !== undefined` and uses `#settleLostPublishedState` (re-read) for state-only calls.

## Out of scope

- `FakeApi` editing/merge parity and running the shared repository contract suite against `ApiRoadmapRepository` ([STY-156](../../EPC-027-editor-roadmap-editing-on-the-api/STY-156-editor-fake-api-editing-parity-and-shared-repository-contract-suite.md)).
- Removing remaining Google/spreadsheet wording in API-mode copy (`DEF-046`, `DEF-044`).
- Moving `addRoadmap`, `addFamily` or `changeFamily` off their existing re-read lost-answer settlement.
- Live multi-tab server scratch (`GET`/`DELETE /scratch`) and explicit shared-draft vs publish UI (post-parity `EPC-027`).

## Delivery

### Departures

- **One save pipeline, two routes** (agent, S1): "Publish changes" and "Save and publish"
  differ only in the route that saves the scratch, its body and what the answer comes to,
  so `publishRoadmapChanges` and `setRoadmapPublished` with changes share
  `#saveChanges(roadmapId, changes, route, signal)` (`POST /tags`, `PUT …/scratch`, then
  `POST …/save` with `republishIfPublished: true` or `POST …/save-and-publish` with the
  scratch's version alone). Its tests run each case of the pipeline once, on
  `publishRoadmapChanges`, and what the route changes for both writes
  (`describe.each(SAVES)`): the route, body and key, the outcomes and the replay.
- **"Save and publish" finds the roadmap by its slug** (agent, S1), as "Publish changes"
  does, for the revision its items were read at: a roadmap the tenant no longer lists is
  `roadmap-not-found`, nothing written. Its state alone is still sent by the UUID the page
  loaded (`STY-142`).
- **A replay that finds the scratch gone writes it afresh** (agent, S2, from the record's
  S2 over `STY-148`'s _Contract for dependents_, which suggested reading the roadmap): the
  fresh save under a new key converges and keeps nothing on a roadmap already published at
  its latest snapshot, so its answer settles the write, as `STY-149`'s save already did.
- **A replay answering the roadmap published otherwise than asked is `unconfirmed`**
  (agent, S2, review): a replay answers the roadmap as it now is, so a co-lead's publish
  or unpublish between the two sends leaves it unknown whether this write landed first;
  `set` would have the page say the state asked for. It is held for a Refresh, as a
  replay lost again is.
- **A first send failing on the server rejects, unreplayed** (agent, S2): its answer
  came, so it is not lost, as `STY-149` D5 sets for a save; only a lost first answer is
  replayed, state alone included.
- **The port's docs say what the API does** (agent, S1, S2): `RoadmapRepository`'s
  `publishRoadmapChanges` said it never retries, and `setRoadmapPublished` that a lost
  answer is settled by a re-read; both now name the replay where the data source applies
  a key once.
- **`usePublishedState` needed no change** (agent, S1): `STY-149` wired its `not-listed`
  outcome, kept the edits sent pending and named the choices from the lists cached at the
  start; its test there holds it.
- **A second person in the full-stack suite** (agent, S4): the conflict journey needs two
  sessions, so the hermetic guard's request and page-error checks became
  `guardRequests` and `guardPageErrors` (`tests/e2e/fixtures/hermetic.ts`), the
  full-stack policy check `guardPolicy`, and `otherPage` opens a context of its own held to
  all three. The co-lead is Cwm Aur's Admin, who saves and publishes first; the Product
  Lead's page, as it was, is refused.
- **The copied helpers are shared, not copied** (agent, S4, review): the form dialogs
  (`openDialog`, the roadmap and item dialogs, `addItem`, `backToTop`) moved from the
  Sheets suite's `dialogs.ts` to `tests/e2e/fixtures/form-dialogs.ts`, and "Product
  details" and the facts line from its `roadmap-page.ts` to `product-details.ts`, both
  loading no Sheets fake, which both suites import. What only the full-stack specs do
  (`quickAdd`, `move`, `sendChanges`, `saveAndPublish`, `shownToday`) is in
  `full-stack/fixtures/roadmap-journey.ts`; `detailOf` gave way to `item-locators.ts`'
  `fieldOf`, the same locator. A roadmap with no items offers no quick add, so its first
  item is added by the form.

### Contract for dependents

- `ApiRoadmapRepository` has no `not-implemented` method left; `notImplemented` is gone.
  Nothing raises the kind now, but its notice and copy are `STY-107` D11's, so deleting
  them waits on the owner in
  [CHO-078](../../chores/CHO-078-retire-the-not-implemented-error-kind.md).
  `STY-156`'s `FakeApi` serves the routes it now calls: `POST …/save-and-publish`
  (`{ scratchVersion }`, `Idempotency-Key`), and `POST …/save` and `…/save-and-publish`
  replayed under their key, answering the roadmap as it now is, as it already answers a
  replay of `…/publish` and `…/unpublish`.
- `setRoadmapPublished(loaded, { published: true, changes })` resolves as a publish of the
  changes does, `published` read as `set`: `not-listed`, `refused`, `roadmap-not-found`,
  `unconfirmed`, or a rejection (`forbidden` among them). With changes or not, an answer
  whose `published` is not as asked, which only a replay gives, is `unconfirmed`.
  `setRoadmapPublished` is never `changed` or `unpublishable` in API mode.
- `refusedSave` returns `SaveRefusal` (`refused` or `not-listed`).
- E2E fixtures loading no Sheets fake: `tests/e2e/fixtures/form-dialogs.ts` and
  `product-details.ts`, for either suite; `full-stack/fixtures/roadmap-journey.ts` (`main`,
  `roadmapFact`, `titlesUnder`, `quickAdd`, `move`, `sendChanges`, `saveAndPublish`,
  `shownToday`); `full-stack/fixtures/roadmaps.ts`' `AddedRoadmap.slug` and
  `openRoadmapAs`; `full-stack/fixtures/test.ts`' `otherPage`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `api-roadmap-repository-publish.test.ts` (_saved by its route_, both writes): `POST /tags` → `PUT …/scratch` → `POST …/save-and-publish` with `{ scratchVersion }` alone and a key; `Last updated` marked today alone; `200` → `set`; a roadmap the tenant no longer lists and `404` → `roadmap-not-found`; `roadmap.conflict` → `refused`; `roadmap.choice_not_listed` → `not-listed`; `403` → `forbidden`. The pipeline's cases, on `publishRoadmapChanges`: `tag.retired` → `not-listed`, refusals outside the contract, `scratch.version_conflict` once and twice. Written first, red (`not-implemented`) before the code. `use-published-state.test.tsx` (`STY-149` S3): `not-listed` keeps the edits sent                                                                                                                                                                                                                   |
| S2       | `api-roadmap-repository.test.ts` (_its state alone, once its answer is lost_): publish and unpublish replayed under the same key and `set`, reading nothing; the replay answering the other state → `unconfirmed`; the replay's `404` → `roadmap-not-found`, `403` → `forbidden`; lost again or `503` → `unconfirmed`; a first `503` rejects, sent once. Written first, red before the code. `api-roadmap-repository-publish.test.ts` (_once the save's answer is lost_, both writes): replay under the same key; lost again or `503` → `unconfirmed`; `scratch.version_conflict` → scratch afresh under a new key; "Save and publish"'s replay answering it unpublished → `unconfirmed`. On `publishRoadmapChanges`: the replay's `roadmap.conflict` and `404` read as the save's, its `403` rejects, the fresh save lost twice → `unconfirmed`, and a lost `POST /tags` or `PUT …/scratch` rejects as `network`, saving nothing |
| S4       | `apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts`: a Product Lead's "Save and publish" with an edit, an item and `Last updated` marked today; the Admin's "Save and publish" first, the Product Lead's refused, reviewed ("Use theirs" Status, "Keep mine" Now's order) and published again, both read back by both people. `editing-roadmap.spec.ts` on the shared fixtures. At base (`22f503f0`), "Save and publish" in API mode ended in "This can't be changed here yet." (the PR's before captures)                                                                                                                                                                                                                                                                                                                                                                                                   |
