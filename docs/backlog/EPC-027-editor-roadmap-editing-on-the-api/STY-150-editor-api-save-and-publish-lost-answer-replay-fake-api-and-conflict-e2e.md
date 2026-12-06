# STY-150: Editor API-mode save-and-publish with edits, idempotent lost-answer replay, FakeApi and conflict E2E

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3, with Opus); ready to select once `STY-149` lands
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-149](STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md) (hard)
- **Binding ADRs**: ADR-002, ADR-012, ADR-015 §Editing, §History, §Publication, ADR-017 §Errors, §The contract with the editor
- **Suggested model**: Opus — wires `setRoadmapPublished` with pending edits, unifies idempotent lost-answer replay across `setRoadmapPublished`, completes `FakeApi` and proves conflict review E2E
- **Delivered**: _(add on delivery)_

## Summary

Completes roadmap-editing parity in API mode by wiring `ApiRoadmapRepository.setRoadmapPublished` with pending edits (including `"Mark as updated today"`) through `STY-149`'s `POST /tags` + `PUT /scratch` pipeline and `STY-148`'s atomic `POST /save-and-publish`, removing the last `not-implemented` stub on the editing path. Moves state-only `setRoadmapPublished` onto `STY-149`'s shared single-replay lost-answer helper so every roadmap write settles lost network answers uniformly, brings `FakeApi` to full parity, runs the shared repository contract suite against `ApiRoadmapRepository`, and proves co-lead conflict review and "Save and publish" end-to-end against PostgreSQL.

## Scope

Infrastructure (`apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts` and contract/unit tests), features (`usePublishedState` / `PublishedStateNotice` handling `not-listed` outcome), API E2E `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`), and parallel-safe full-stack Playwright E2E (`apps/editor/tests/e2e/full-stack/`). No backend changes (`STY-148`) and no Google/Sheets copy cleanup (`DEF-046`, `DEF-044`).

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

### S3: `FakeApi` full parity and shared repository contract suite

**Given** `apps/editor/tests/e2e/api/fixtures/fake-api.ts` and `apps/editor/src/domain/roadmap/testing/roadmap-repository-contract.ts`
**When** the contract tests and API-mode E2E suite run
**Then**:

- `FakeApi` implements `POST /tags`, `PUT /scratch`, `POST /save` (with `republishIfPublished`) and `POST /save-and-publish` validated against `@roadmaps/api-types` schemas (fixing `NHS_WALES_APP_ITEMS` 1-based `position`s to match the database contract), enforcing person assertion, permissions, `scratchVersion`, idempotency replay and conflict responses
- `api-roadmap-repository.test.ts` runs the shared repository contract suite against `ApiRoadmapRepository` with MSW (covering `publishRoadmapChanges` and `setRoadmapPublished` with edits alongside existing methods)

### S4: Parallel-safe full-stack Playwright E2E for co-lead conflict review and `"Save and publish"`

**Given** the API-mode editor build running against the real API and PostgreSQL
**When** the full-stack E2E suite runs
**Then**:

- A parallel-safe full-stack spec proves:
  1. **Co-lead conflict review**: two signed-in contexts (e.g. Admin + assigned Product Lead in Cwm Aur) open the same roadmap; one edits and publishes a field and placement order (or edits an item the other marked for removal); the second attempts to publish conflicting edits, sees `ConflictReviewDialog` with both values, resolves conflicts with `"Keep mine"` and `"Use theirs"`, publishes again cleanly, and verifies the resolved state persists across reload
  2. **"Save and publish" with pending edits**: on an unpublished roadmap, makes pending edits (and ticks `"Mark as updated today"`), chooses `"Publish roadmap"` → `"Save and publish"`, and verifies both the edits and published state persist across reload
- Sheets-mode and API-mode E2E suites stay green

## Tests

- Unit/MSW tests (`api-roadmap-repository.test.ts`): `setRoadmapPublished` with pending edits (`POST /tags` → `PUT /scratch` → `POST /save-and-publish`), `409 roadmap.conflict` → `refused`, `409 tag.retired`/`roadmap.choice_not_listed` → `not-listed`, `409 scratch.version_conflict` single retry with fresh key + second-conflict failure, single-replay lost-answer settlement on both `POST /save-and-publish` and state-only `POST /publish`/`/unpublish` (replay succeeds, replay returns `409`/`404`, double-drop → `unconfirmed`), plus full shared repository contract suite.
- Component/hook test (`use-published-state.test.tsx`): `not-listed` outcome notice keeping pending edits intact.
- Full-stack Playwright E2E (`apps/editor/tests/e2e/full-stack/`) + faked API E2E (`pnpm editor:test:e2e:api`).

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus; refined in `STY-142` grilling R1 Q7a): settle a lost network answer on `POST /save`, `save-and-publish` and state-only `POST /publish`/`/unpublish` (moving both `setRoadmapPublished` paths together so they settle uniformly) by replaying once with the exact same `Idempotency-Key` (`ADR-015` idempotency guarantee), amending `EPC-027`'s re-read-only delivery note.
- **D2** (owner, 2026-12-06, grilling R1 Q1a, Q8a & Q9a, with Opus): reuse `STY-149`'s single-replay lost-answer helper (falling back to `{ status: "unconfirmed" }` on second drop/`5xx`), `scratch.version_conflict` single-retry helper (new `Idempotency-Key`), and unified `not-listed` refusal across `setRoadmapPublished`.

## Starting point

- Audited at `1af5178b`:
  - `ApiRoadmapRepository.setRoadmapPublished` (`api-roadmap-repository.ts:652-680`) currently returns `notImplemented` whenever `change.published && change.changes !== undefined` and uses `#settleLostPublishedState` (re-read) for state-only calls.
  - `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`) currently seeds `NHS_WALES_APP_ITEMS` with 0-based `position` (`0, 1`), whereas `roadmap_items` enforces `position >= 1`.

## Out of scope

- Removing remaining Google/spreadsheet wording in API-mode copy (`DEF-046`, `DEF-044`).
- Moving `addRoadmap`, `addFamily` or `changeFamily` off their existing re-read lost-answer settlement.
- Live multi-tab server scratch (`GET`/`DELETE /scratch`) and explicit shared-draft vs publish UI (post-parity `EPC-027`).
