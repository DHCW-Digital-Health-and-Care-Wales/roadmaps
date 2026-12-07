# CHO-079: Strip the faithful API fake and align repository and E2E testing rules with the real API

- **Status**: Done — 2026-12-07; the TypeScript API fake and the two-tier contract gone, `FakeApi` an
  auth and read-only stub, lost-answer replay proved against the real API, and the guides,
  review skills and ADRs aligned
- **Type**: Chore + Refactor + Docs
- **Area**: Domain + Infrastructure + E2E + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-006, ADR-017
- **Suggested model**: Opus — removes the TypeScript API fake and dual-tier repository contract scaffolding, slims API-mode E2E to states the real API cannot reach on cue, moves lost-answer replay E2E onto the real API, and aligns guides, review skills and ADRs
- **Delivered**: _(PR link in merge history)_

## Summary

PR #494 (`STY-156`) built a 2,896-line TypeScript re-implementation of the Python API (`FakeRoadmapsApi`, a 3-way merge port of `roadmap_merge.py`, a request-validator port of `scratch_payload.py`, and 807 lines of tests solely for the fake) plus a ~1,800-line dual-tier repository contract split, on top of 638 lines in `FakeApi` and duplicate faked-API E2E write specs. The entire real Python backend (`routes/`, `services/`, `authz/`, `wire.py`, `scratch_payload.py`, `roadmap_merge.py`) is ~5,878 lines and already runs in CI (`pnpm editor:test:e2e:full-stack`), while `ApiRoadmapRepository` (~1,688 lines) is already covered at its HTTP boundary by 3,188 lines of direct stateless MSW tests (`api-roadmap-repository.test.ts` and `api-roadmap-repository-publish.test.ts`). Keeping a "faithful" TypeScript clone of a backend this repository owns and is about to expand heavily in post-parity `EPC-027` — while Google Sheets is slated for removal in `EPC-028` — is disproportionate in maintenance cost and creates false confidence. Done looks like: the faithful API fake, its tests, duplicate faked-API write specs, and the fake-backed dual-tier contract split are deleted; `FakeApi` serves only auth/clock/OIDC-refusal and read-only `GET` stubs; lost-answer replay is proved against the real API and PostgreSQL; and guides, review lenses and ADRs stop enforcing the "faithful fake" ratchet.

## Measurement

At commit `39908f0a` (after #494 merged):

| Area                                                                                                                   | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Verdict                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/tests/fixtures/roadmaps-api/`                                                                             | 5 files, 2,896 lines (`fake-roadmaps-api.ts` 1,461, `scratch-merge.ts` 403, `scratch-request.ts` 225, `fake-roadmaps-api.test.ts` 629, `scratch-merge.test.ts` 178) re-implementing `roadmap_merge.py` (656), `scratch_payload.py` (557), authz, idempotency and error ordering                                                                                                                                                                                                                                                                                                                                   | Delete in full                                                                                                                                                                                                                                                                                                                                                          |
| `apps/editor/tests/e2e/api/fixtures/fake-api.ts`                                                                       | 638 lines wrapping `FakeRoadmapsApi` (was 1,201 lines before #494)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Slim to auth/session/OIDC-callback/clock routes and read-only tenant `GET` stubs (keep `@roadmaps/api-types` Zod response checks and 1-based `position`s on seeded `NHS_WALES_APP_ITEMS`); remove all write endpoints, idempotency stores, merge/validation logic and write-permission engines                                                                          |
| `apps/editor/tests/e2e/api/` specs                                                                                     | 8 specs: `editing-roadmap.spec.ts` (222 lines), `families.spec.ts` (41), `publishing-roadmap.spec.ts` (33) duplicate `full-stack/` journeys; `sign-in.spec.ts` (62), `re-sign-in.spec.ts` (93), `shell.spec.ts` (47), `accessibility.spec.ts` (146), `read-only-roadmap.spec.ts` (112) test browser/clock/OIDC-refusal/layout/axe states using only auth + read-only `GET`s                                                                                                                                                                                                                                       | Delete `editing-roadmap.spec.ts`, `families.spec.ts` and `publishing-roadmap.spec.ts`; keep the 5 auth/read-only specs; move lost-answer replay E2E onto the real API in `tests/e2e/full-stack/` via `page.route` + `route.fetch()` + `route.abort()`                                                                                                                   |
| `apps/editor/src/infrastructure/roadmaps-api/testing/fake-api-contract.ts` & `apps/editor/src/domain/roadmap/testing/` | `fake-api-contract.ts` (321 lines) + `spreadsheet-repository-contract.ts` (1,494) + dual-tier split across 6 `*-contract.ts` files (+~2,500 net lines, running ~30 Sheets tests twice under the same title), all to run a black-box contract against the TS fake                                                                                                                                                                                                                                                                                                                                                  | Delete `fake-api-contract.ts`, remove the fake-API contract block from `api-roadmap-repository.test.ts`, and collapse `domain/roadmap/testing/*-contract.ts` back to the clean single-tier contract for Sheets and in-memory (keeping 100% of pre-#494 Sheets and in-memory coverage, plus any targeted stateless MSW test if a real `ApiRoadmapRepository` gap exists) |
| Guides, review skills, ADRs & live docs                                                                                | `apps/editor/tests/e2e/AGENTS.md` (requires `FakeApi` to mirror API check order/codes and encourages faked write round trips); `apps/editor/AGENTS.md`, `.agents/skills/code-review/SKILL.md`, `.agents/skills/code-review/references/data.md`, `.agents/skills/quality-review/SKILL.md` (demand the shared repository contract on every adapter); `docs/adr/ADR-002-layered-architecture-and-repository-boundary.md` & `docs/adr/ADR-006-testing-strategy.md`; `docs/operations/replacing-google-sheets.md`, `apps/editor/README.md`, `docs/backlog/EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md` | Amend ADRs and update guides, skills and live docs so `ApiRoadmapRepository` relies on stateless MSW boundary tests + real-API `full-stack` E2E, `FakeApi` stays strictly an auth + read-only stub, and reviewers flag fakes that model backend logic for an owned service CI runs for real                                                                             |

## Acceptance criteria

### S1: Delete the faithful API fake and slim `FakeApi` to auth and read-only stubs

**Given** `apps/editor/tests/fixtures/roadmaps-api/` and `apps/editor/tests/e2e/api/fixtures/fake-api.ts`
**When** the chore is delivered
**Then**:

- `apps/editor/tests/fixtures/roadmaps-api/` (`fake-roadmaps-api.ts`, `fake-roadmaps-api.test.ts`, `scratch-merge.ts`, `scratch-merge.test.ts`, `scratch-request.ts`) is deleted in full.
- `apps/editor/tests/e2e/api/fixtures/fake-api.ts` is self-contained and serves only the auth/session/OIDC-callback routes and read-only tenant `GET` stubs needed by the surviving `tests/e2e/api/` specs, keeping `@roadmaps/api-types` Zod checks on its answers and keeping 1-based `position`s on seeded `NHS_WALES_APP_ITEMS`.
- `FakeApi` holds no tenant write routes (`POST /roadmaps`, `POST /families`, `PATCH /families`, `POST /tags`, `PUT /scratch`, `POST /save`, `POST /save-and-publish`, `POST /publish`, `POST /unpublish`), no idempotency store, no three-way merge engine, no request-body validation port, and no write-permission engine; any unexpected write still fails via the hermetic guard.

### S2: Remove duplicate faked-API write E2E specs and prove lost-answer replay against the real API

**Given** `apps/editor/tests/e2e/api/` and `apps/editor/tests/e2e/full-stack/`
**When** `pnpm editor:test:e2e:api` and `pnpm editor:test:e2e:full-stack` run
**Then**:

- `apps/editor/tests/e2e/api/editing-roadmap.spec.ts`, `apps/editor/tests/e2e/api/families.spec.ts`, and `apps/editor/tests/e2e/api/publishing-roadmap.spec.ts` are deleted.
- The 5 surviving `tests/e2e/api/` specs (`sign-in.spec.ts`, `re-sign-in.spec.ts`, `shell.spec.ts`, `accessibility.spec.ts`, `read-only-roadmap.spec.ts`) pass cleanly against the slimmed `FakeApi`.
- `apps/editor/tests/e2e/full-stack/` proves lost-answer replay against the **real API and PostgreSQL**: intercepting the first `POST …/save` with Playwright `page.route` + `route.fetch()` (so the real API commits and records its idempotency entry) and aborting the response to the browser, verifying the editor replays once under the same `Idempotency-Key`, surfaces success, and persists the change once after reload.
- Any E2E helper now used only by `full-stack/` (such as `apps/editor/tests/e2e/fixtures/roadmap-journey.ts`) is tidied back to its narrowest home, and `pnpm knip` passes with zero unused files or exports.

### S3: Remove the fake-backed API contract run and collapse the dual-tier repository contract split

**Given** `apps/editor/src/infrastructure/roadmaps-api/` and `apps/editor/src/domain/roadmap/testing/`
**When** `pnpm editor:test` runs
**Then**:

- `apps/editor/src/infrastructure/roadmaps-api/testing/fake-api-contract.ts` is deleted and the `describeRoadmapRepositoryContract("ApiRoadmapRepository", …)` block is removed from `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts`, keeping all direct stateless MSW tests in `api-roadmap-repository.test.ts` and `api-roadmap-repository-publish.test.ts` (and adding any targeted stateless MSW test only if removing the fake-backed contract run exposes a genuine untested `ApiRoadmapRepository` behaviour).
- `apps/editor/src/domain/roadmap/testing/spreadsheet-repository-contract.ts` and the #494 split helpers (`contract-data-source.ts`, `contract-outcome.ts`, `contract-publish.ts`, `contract-changes.ts` where no longer needed) are deleted, restoring the single-tier `describeRoadmapRepositoryContract` for `GoogleSheetsRoadmapRepository` and `InMemoryRoadmapRepository` with no duplicate Sheets test runs and no loss of pre-#494 Sheets or in-memory contract coverage.

### S4: Align guides, review skills, ADRs and live docs to stop the "faithful fake" ratchet

**Given** the repository's guides, review skills, ADRs and live docs
**When** `pnpm repo:test` (`build/agent-guides.test.ts`, `markdown-links.test.ts`, backlog checks) runs and future deliveries follow those guides
**Then**:

- `apps/editor/tests/e2e/AGENTS.md` states that `FakeApi` is a thin auth and read-only stub strictly for browser, clock, OIDC-refusal and read-only states the real API cannot reach on cue (answers pass `@roadmaps/api-types` schemas), never a re-implementation of backend writes, validation, authz, idempotency or merge rules; write journeys and fault-injected real-API tests (`page.route` + `route.fetch()`) belong in `apps/editor/tests/e2e/full-stack/`; and the "one round trip through the fakes per kind of write" rule applies to Sheets mode alone.
- `apps/editor/AGENTS.md` clarifies that `describeRoadmapRepositoryContract` holds `GoogleSheetsRoadmapRepository` and `InMemoryRoadmapRepository`, while `ApiRoadmapRepository` is tested at its HTTP boundary by stateless MSW tests and against the real API in `tests/e2e/full-stack/`.
- `.agents/skills/quality-review/SKILL.md`, `.agents/skills/code-review/SKILL.md` and `.agents/skills/code-review/references/data.md` no longer require a stateful API fake or running the Sheets-era shared repository contract against a fake API, and `quality-review` explicitly flags fakes that re-implement backend rules or business logic for a service the repository owns and runs in CI.
- `docs/adr/ADR-002-layered-architecture-and-repository-boundary.md` and `docs/adr/ADR-006-testing-strategy.md` carry concise `### CHO-079 amendments` entries recording this decision.
- `docs/operations/replacing-google-sheets.md`, `apps/editor/README.md`, `docs/backlog/EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md`, and any other live doc hit by the `docs/AGENTS.md` sweep are updated so no live statement contradicts the new testing model.
- Every guide edit obeys `.agents/skills/writing-for-agents/SKILL.md` and `docs/operations/authoring-agent-instructions.md` (no record IDs in guides, sharpen/prune rather than bloat, root `AGENTS.md` within budget).

## Decisions

- **D1** (owner, 2026-12-07): After #494 (`STY-156`) auto-merged, chose Option 1: strip the faithful TypeScript API fake, its tests, duplicate faked-API write E2E specs, and the dual-tier fake-backed contract suite; keep `FakeApi` minimal for auth, clock, OIDC-refusal and read-only browser states; test API write journeys (including lost-answer replay via Playwright route interception) against the real API in `tests/e2e/full-stack/`; rely on stateless MSW boundary tests + real-API `full-stack` E2E for `ApiRoadmapRepository`; and adjust guides, review skills and ADRs so the "faithful fake" ratchet does not recur. Deleting large amounts of code is explicitly accepted. Leave the PR open for owner review (do not merge).

## Out of scope

- Removing Google Sheets, `GoogleSheetsRoadmapRepository`, or the Sheets/GIS E2E fakes (`apps/editor/tests/e2e/fixtures/fake-sheets.ts`, `fake-gis.ts`): `EPC-028` retires them at switch-over.
- Running `describeRoadmapRepositoryContract` against a live FastAPI + PostgreSQL instance: revisit only if a concrete need arises; post-parity `EPC-027` will diverge from the Sheets-shaped `RoadmapRepository` port.
- Removing `InMemoryRoadmapRepository` or its contract run: jsdom component and page tests still depend on it.

## Delivery

### Departures

- **S2, the faked write specs' other cases** (agent): only lost-answer replay moved to
  `full-stack/`, as S2 names. The deleted `api/editing-roadmap.spec.ts` also covered a
  tag new to the tenant, save-and-publish and a co-lead's conflict, which
  `full-stack/editing-roadmap.spec.ts` and `full-stack/saving-and-publishing-roadmap.spec.ts`
  already run against the real API. It also covered a right taken away after the page
  loaded, which the page tests and the API's own authz tests hold. `api/families.spec.ts`
  and `api/publishing-roadmap.spec.ts` repeated `full-stack/families-admin.spec.ts` and
  `full-stack/publishing-roadmap.spec.ts`.
- **S2, the replay test's save** (agent): the replay test loses the answer to a plain
  "Save changes" (`POST …/save`) on a roadmap the test adds, not to a republish, since a
  full-stack write spec writes in Cwm Aur under its own roadmap
  (`apps/editor/tests/e2e/AGENTS.md`). `sendReplayingOnce` is the one replay path for
  every save route, and `api-roadmap-repository-publish.test.ts` holds each route's
  replay.
- **S3, restored, not rewritten** (agent): `domain/roadmap/testing/`, the page tests that
  name `ContractWrite` and `SyncFault`, the in-memory repository, and the Google and API
  adapters' tests are restored byte for byte from `abd79a73`, the base #494 merged onto.
  So every pre-#494 Sheets and in-memory case runs once, under its old title.
- **S3, no new MSW test** (agent): no gap was found. #494 changed nothing in
  `api-roadmap-repository.ts`. Every method the fake-backed contract run reached
  (`listRoadmaps`, the three lists, `listRoadmapItems` and `itemsRevision`,
  `matchRoadmapToLists`, `addRoadmap`, `addFamily`, `changeFamily`, `newItemId`,
  `publishRoadmapChanges`, `setRoadmapPublished` with changes or without) has direct
  stateless MSW tests in `api-roadmap-repository.test.ts` or
  `api-roadmap-repository-publish.test.ts`, its lost answers and refusals included.
- **S1, `FakeApi`'s seed** (agent): `SIAN`, the Admin persona, and DHCW's tag list went
  with the write specs that alone used them, since no read the editor makes lists tags.
- **S4, the epic** (agent): `EPC-027`'s README keeps `STY-156` as delivered and notes
  that `CHO-079` stripped it (`CHO-077` archived the `roadmap-editing-on-api` slice
  before this rebase).

### Contract for dependents

- `FakeApi` serves `GET /me`, `GET /auth/providers`, sign-in and its provider's
  callback, extend, sign-out, and a tenant's `GET` of its roadmaps, families,
  categories, organisations and a roadmap's items. Every other route, writes included,
  is a violation that fails the test. Its state is the public `roadmaps`, `families`,
  `categories`, `organisations` and `items` maps, plus `readOnly(slug)`.
- An API write journey, and a fault injected around one, goes in
  `apps/editor/tests/e2e/full-stack/`. The pattern is in
  `saving-and-publishing-roadmap.spec.ts`: `page.route`, then `route.fetch()` so the API
  commits, then `route.abort("connectionreset")`.
- `describeRoadmapRepositoryContract` holds the Sheets and in-memory repositories, with
  the pre-#494 `ContractOptions` and `ContractWrite`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/tests/e2e/api/fixtures/fake-api.ts` (no write route, no idempotency store, merge or validation port); the 5 surviving `api/` specs pass against it (`pnpm editor:test:e2e:api`); `rg` finds no `tests/fixtures/roadmaps-api` left                                                                  |
| S2       | `apps/editor/tests/e2e/full-stack/saving-and-publishing-roadmap.spec.ts` (`a save whose answer is lost after the API kept it is sent once more under its key, and kept once after a reload`), against the real API and PostgreSQL. It went red (3 saves sent) when `sendReplayingOnce` replayed under a new key |
| S2, S3   | `pnpm knip` reports nothing unused; `roadmap-journey.ts` is back in `full-stack/fixtures/` and `typeTag` in `full-stack/editing-roadmap.spec.ts`                                                                                                                                                                |
| S3       | `git diff abd79a73 -- apps/editor/src/domain apps/editor/src/infrastructure apps/editor/src/features/roadmaps/testing` is empty; `pnpm editor:test` passes                                                                                                                                                      |
| S4       | `apps/editor/tests/e2e/AGENTS.md`, `apps/editor/AGENTS.md`, the `code-review` skill and its `references/data.md`, the `quality-review` skill, ADR-002 and ADR-006 _CHO-079 amendments_, `docs/operations/replacing-google-sheets.md`, `apps/editor/README.md`, `EPC-027`'s delivery notes; `pnpm repo:test`     |
