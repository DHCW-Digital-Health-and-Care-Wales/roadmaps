# STY-156: Editor FakeApi editing parity and shared repository contract suite

- **Status**: Done — one fake of the API's tenant routes serves API mode's E2E suite and the shared `RoadmapRepository` contract, which now runs on `ApiRoadmapRepository`
- **Type**: Feature
- **Area**: Infrastructure + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: [STY-150](STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-006, ADR-012, ADR-015 §Editing, §Publication, ADR-017 §Errors, §The contract with the editor
- **Suggested model**: Opus — completes `FakeApi` editing/merge/conflict/idempotency parity and runs the shared `RoadmapRepository` contract suite against `ApiRoadmapRepository`
- **Delivered**: _(PR link in merge history)_

## Summary

Completes the API-mode test infrastructure behind roadmap editing by bringing `FakeApi` to full editing, merge, conflict and idempotency parity (`POST /tags`, `PUT /scratch`, `POST /save` with `republishIfPublished`, and `POST /save-and-publish`), fixing `NHS_WALES_APP_ITEMS` 1-based positions, and running the shared `RoadmapRepository` contract suite against `ApiRoadmapRepository` with MSW (factoring out Sheets-only assertions cleanly).

## Scope

API E2E `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`) and faked API E2E coverage (`pnpm editor:test:e2e:api`), plus the shared repository contract suite (`apps/editor/src/domain/roadmap/testing/`) and MSW-backed contract execution in `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts`. No production API-mode wiring (`STY-149`, `STY-150`) and no Google/Sheets copy cleanup (`DEF-046`, `DEF-044`).

## Acceptance criteria

### S1: `FakeApi` full parity and shared repository contract suite

**Given** `apps/editor/tests/e2e/api/fixtures/fake-api.ts` and `apps/editor/src/domain/roadmap/testing/roadmap-repository-contract.ts`
**When** the contract tests and API-mode E2E suite run
**Then**:

- `FakeApi` implements `POST /tags`, `PUT /scratch`, `POST /save` (with `republishIfPublished`) and `POST /save-and-publish` validated against `@roadmaps/api-types` schemas (fixing `NHS_WALES_APP_ITEMS` 1-based `position`s to match the database contract), enforcing person assertion, permissions, `scratchVersion`, idempotency replay and conflict responses
- `api-roadmap-repository.test.ts` runs the shared repository contract suite against `ApiRoadmapRepository` with MSW (covering `publishRoadmapChanges` and `setRoadmapPublished` with edits alongside existing methods)

## Tests

- MSW-backed shared `RoadmapRepository` contract suite in `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` (alongside the existing Sheets and in-memory runs, keeping all Sheets-only contract assertions intact for Sheets).
- Faked API E2E (`pnpm editor:test:e2e:api`) exercising `FakeApi`'s `POST /tags`, `PUT /scratch`, `POST /save`, `POST /save-and-publish`, permissions, idempotency replay and conflict responses.

## Decisions

- **D1** (owner, 2026-12-06, sizing refinement): split `STY-150`'s original S3 (`FakeApi` editing/merge parity and shared repository contract suite) verbatim into `STY-156`, keeping production `setRoadmapPublished` wiring, uniform single-replay settlement and full-stack conflict E2E cleanly sized in `STY-150` while giving `FakeApi` parity and contract-suite factoring dedicated review attention.
- **D2** (owner, 2026-12-07): keep `EPC-027` `Active` (with its `delivery-notes.md` live) after `STY-156` completes the 12 parity story rows, until the reserved post-parity stories are split or moved and live defects (`DEF-046`, `DEF-056`) are handled.

## Starting point

- Audited at `1af5178b` (carried from `STY-150`):
  - `FakeApi` (`apps/editor/tests/e2e/api/fixtures/fake-api.ts`, ~1,198 lines) currently seeds `NHS_WALES_APP_ITEMS` with 0-based `position` (`0, 1`), whereas `roadmap_items` enforces `position >= 1`.
  - The contract suite under `apps/editor/src/domain/roadmap/testing/` (~4,141 lines across seven `*-contract.ts` files, including `roadmap-repository-contract.ts`) currently mixes shared repository invariants with Sheets-specific assumptions (`twins`, `syncFaults`, `noStartingPoint`, missing-ID rows, `families: null`); separate Sheets-only assertions cleanly so `ApiRoadmapRepository` runs every shared contract test without weakening Sheets coverage.

## Out of scope

- Production `setRoadmapPublished` with edits, uniform single-replay settlement and full-stack PostgreSQL conflict/save-and-publish E2E (`STY-150`).
- Removing remaining Google/spreadsheet wording in API-mode copy (`DEF-046`, `DEF-044`).

## Delivery

### Departures

- **One fake of the tenant routes, two transports** (agent, S1): the routes are faked once,
  without a transport, in `apps/editor/tests/fixtures/roadmaps-api/fake-roadmaps-api.ts`
  (`FakeRoadmapsApi`), as `tests/fixtures/sheets/apply-batch-update.ts` serves both Sheets
  suites. Playwright's `FakeApi` keeps the session and sign-in and hands it every tenant
  route; the contract's MSW setup
  (`apps/editor/src/infrastructure/roadmaps-api/testing/fake-api-contract.ts`) hands it
  each request too, so a rule the fake enforces holds in both, and its `violations` fail
  both. Its save merges through `scratch-merge.ts`, a port of the API's
  `roadmap_merge.py` held to every case of `fixtures/roadmap-merge/vectors.json`.
- **The contract has two tiers, not one suite with flags** (agent, S1): the shared tier
  (`describeRoadmapRepositoryContract`) builds its fixtures through the setup's
  `dataSource` (`contract-data-source.ts`: `id(name)` and `tagId(en)`, a name on a
  spreadsheet, a UUID that sorts as the name does on the API) and lists them as every data
  source orders them (roadmaps by slug, items in page order, tags by name). The
  spreadsheet tier (`describeSpreadsheetRepositoryContract`,
  `spreadsheet-repository-contract.ts`), which the Google Sheets and in-memory runs call,
  runs the shared tier on `SPREADSHEET_DATA_SOURCE` and then, verbatim, every test whose
  rule only a spreadsheet's rows hold: rows without an ID or a placement, copied IDs, row
  positions, Welsh locks, unknown codes, twins, sync faults, missing lists, `otherNames`,
  `noStartingPoint` and answers lost and settled by a re-read. A test whose original
  fixture reached such a path is kept there as well as rewritten in the shared tier, so
  no Sheets or in-memory case was dropped; each sub-contract file exports one describe per
  tier. `ContractOptions` and `ContractWrite` hold only what every adapter fakes
  (`write: { fails }`, `families`, `categories`); `SpreadsheetContractOptions`,
  `SpreadsheetWrite` and `SyncFault` hold the rest. The shared fixtures' second roadmap
  is at `b-2027`, whose order among the slugs no collation changes, and the helpers both
  tiers use live in modules of their own (`contract-outcome.ts`'s `settled`,
  `contract-changes.ts`, `contract-publish.ts`). Every base test was matched against the
  head: those whose shared rewrite dropped a spreadsheet path (Welsh tags, unknown codes,
  rows out of page order, unsorted tags, a colour without a family) run verbatim in the
  spreadsheet tier too.
- **An outcome the API gives otherwise stays out of the shared tier** (agent, S1): a
  choice no longer listed (Sheets `invalid-data`, the API `not-listed`), an organisation
  the list doesn't hold, a family's folded name and its members confirmed, and a new item
  placed after the roadmap's last row stay spreadsheet-only; the API's are held in
  `api-roadmap-repository*.test.ts` (`STY-149`, `STY-150`). A publish's `public`, which
  only the API gives (`STY-148` D1), is checked and set aside by the shared tier's
  `settled`.
- **A shared test fixed** (agent, S1): "rejects lists with an AppError when the data
  source fails" started both reads before awaiting the first, which the API run showed as
  an unhandled rejection; each read now starts when it is awaited.
- **The permission case is a right taken away after the page read it** (agent, S1): the
  fake takes the Product Lead's assignment away, and `PUT …/scratch` is refused `403
authz.forbidden`, as the API refuses it, nothing saved.
- **The fake derives each right and keeps one key space** (agent, S1): as `edit_rights.py`
  does, a caller may edit a roadmap with `roadmaps:edit-any`, or with `roadmaps:edit` and
  its assignment (a seeded roadmap's `canEdit` for whoever signs in; one the fake creates,
  its creator alone), and publish it with `roadmaps:publish` too; every roadmap it answers
  gives `canEdit` and `canPublish` so. Every write's `Idempotency-Key` shares the tenant's
  one key space, replayed only for the same call by the same person
  (`open_change_set_internal`).
- **The fake reads a request as the API's models read it** (agent, S1): a write not sent
  as JSON is refused before anything else (`enforce_json_media_type`); a body with a
  field the schema doesn't declare is refused; a scratch is read as `scratch_payload.py`
  reads it (`scratch-request.ts`: storable text, values trimmed and details line by line
  before their bounds, a new item's id a UUIDv7, no id or placement named twice, a Last
  updated no later than today anywhere, the whole within 2 MiB), and a tag's name as
  `TagNameValue` reads it (storable, no comma or line break, collapsed before its
  bound). `fake-roadmaps-api.test.ts` holds these cases and the order
  `roadmap.choice_not_listed` names items in. Details' canonical form is left to the API's
  own tests: the editor keeps details canonical.
- **The journey helpers are shared** (agent): `roadmap-journey.ts` moved from
  `tests/e2e/full-stack/fixtures/` to `tests/e2e/fixtures/`, and `typeTag` from
  `full-stack/editing-roadmap.spec.ts` to `form-dialogs.ts`, so the faked API suite drives
  the page as the full-stack suite does.

### Contract for dependents

- A route the editor starts calling, or a rule the API adds to one, is faked in
  `FakeRoadmapsApi`, once; seed it as the database holds data (each placement's positions
  from 1, which it checks as it lists them). `FakeApi.tenants` is its state, which a spec
  changes to stand in for a co-lead; `FakeApi.writes` lists each tenant write sent, and
  `loseNextAnswer(method, pathEnd)` loses one answer after the write is made.
- A rule every `RoadmapRepository` adapter must honour goes in the shared tier, its
  fixtures through `setup.dataSource`; one only a spreadsheet's rows hold goes in the
  spreadsheet tier. The API run asserts the fake's `violations` are empty after each test.
- `ContractWrite` is `{ fails }` alone; a page test or adapter that loses a write's answer
  takes `SpreadsheetWrite`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/tests/fixtures/roadmaps-api/scratch-merge.test.ts` (every merge vector); `fake-roadmaps-api.test.ts` (each role's rights and assignment, the one key space, the media type first, the scratch bodies and tag names refused, the unlisted choices' order). `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` (_the shared contract, against the fake API_): every shared test, `publishRoadmapChanges` and `setRoadmapPublished` with edits among them, on `ApiRoadmapRepository` through MSW; the Google Sheets and in-memory runs keep every earlier case, shared or spreadsheet-only (Sheets 438 → 474 tests, in-memory 258 → 294, the API 271). `apps/editor/tests/e2e/api/editing-roadmap.spec.ts`: a tag the tenant lists and one new to it (`POST /tags`), the scratch and its save; "Save and publish"; a co-lead's conflicting change reviewed and published again; a lost answer replayed under its key and published once; a right taken away refused `403`. Red: with the merge's conflict check removed, the vectors and the contract's conflict cases failed; with the fake's `canEdit` check and key replay removed, the permission and replay specs failed; with rights read from the seeded flag alone, keys kept per route or for any person, scratch faults and undeclared fields allowed, the unlisted items in write order, scratches and tag names taken as sent, the size bound dropped, the media type checked last, or a created roadmap assigned to everyone, the matching `fake-roadmaps-api.test.ts` cases failed. At base, `NHS_WALES_APP_ITEMS` began each placement at position 0, which the fake now refuses; it begins at 1 |
