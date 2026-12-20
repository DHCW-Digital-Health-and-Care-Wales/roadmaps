# CHO-133: Decompose `FakeApi`, clean remaining test helpers, delete editor bulk suppressions and close `CHO-119`

- **Status**: Done — decomposed `FakeApi` (`431`-line facade, `maxCog 5`) into `7` acyclic internal modules under `fake-api/` (`maxCog 7`, `depth ≤ 2`, `ADR-006` read-only preserved), tidied `react-compiler-coverage.test.ts`, `catalogue-syntax.ts` and `in-memory-roadmap-repository.ts`, deleted `apps/editor/eslint-suppressions.json` (`0` bulk suppressions workspace-wide), closed `CHO-119` Done and consolidated its `3` logged interface-change candidates into `CHO-136`
- **Type**: Refactor + Chore
- **Area**: E2E + Features/UI + CI/CD + Docs
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121, CHO-096, CHO-122, CHO-123, CHO-124, CHO-125, CHO-126, CHO-127, CHO-128, CHO-129, CHO-130, CHO-131, CHO-132
- **Binding ADRs**: ADR-002, ADR-006, ADR-016
- **Delivered**: _(PR link in merge history)_

## Summary

Four editor test/build helpers remain in `apps/editor/eslint-suppressions.json` after `CHO-122`–`CHO-132`: `apps/editor/tests/e2e/api/fixtures/fake-api.ts` (`1,339` LOC, `cog 20` & `19`, high-churn permanent API-mode E2E fixture), `apps/editor/build/react-compiler-coverage.test.ts` (`cog 21`, `depth 4`), `apps/editor/src/test/catalogue-syntax.ts` (`cog 21`) and `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts` (`cog 21`, surviving jsdom page-test double). Done decomposes `FakeApi` behind its unchanged class facade into focused route/state submodules (keeping `ADR-006`'s read-only stub rule intact), tidies the other three helpers, deletes `apps/editor/eslint-suppressions.json` so zero bulk suppressions remain anywhere in the workspace, closes umbrella `CHO-119` as Done (`docs/backlog/_archive/chores/`), and consolidates all entries logged in `CHO-119`'s `## Interface-change candidates` into one single `Needs grilling` follow-up refactor chore (skipping creation if none were logged).

## Measurement

At commit `3ac112410`:

| Area                                                                        | Measurement                                                                   | Verdict                                                                                                                                                                                                 |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/tests/e2e/api/fixtures/fake-api.ts`                            | `1,339` LOC, `snapshotRowsFor` (`cog 20`), `answer` (`cog 19`), `25+` commits | Decompose behind unchanged `FakeApi` facade into focused route/fixture submodules (session/auth, roadmaps/items, snapshots, lists, members/invitations) without adding any write simulation (`ADR-006`) |
| `apps/editor/build/react-compiler-coverage.test.ts`                         | `topLevelHooks` (`cog 21`, `depth 4`, `375` LOC)                              | Clean local AST-walker helper extraction                                                                                                                                                                |
| `apps/editor/src/test/catalogue-syntax.ts`                                  | `parityMismatches` (`cog 21`, `293` LOC)                                      | Clean local helper extraction                                                                                                                                                                           |
| `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts` | `setRoadmapPublished` (`cog 21`, `664` LOC)                                   | Small local tidy keeping the surviving jsdom test double under the standing complexity gate (`CHO-119` D4)                                                                                              |

## Acceptance criteria

### S1: `FakeApi` and the remaining editor test/build helpers pass complexity checks with zero suppressions remaining

**Given** the 4 files listed in Measurement and `apps/editor/eslint-suppressions.json`
**When** `FakeApi` is decomposed behind its unchanged `FakeApi` class facade into cohesive route/fixture submodules (honouring `ADR-006`: read-only GETs + public invitation lookup only, zero write simulation) and the other 3 helpers receive clean local refactors (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** `apps/editor/eslint-suppressions.json` is empty and deleted — zero `eslint-suppressions.json` files remain anywhere in the repository
**And** `pnpm lint` (`--max-warnings=0`), `pnpm typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass across the entire workspace with zero errors and zero warnings
**And** focused Vitest suites (`build/react-compiler-coverage.test.ts`, `build/lint-exceptions.test.ts`, `catalogue-syntax`, `in-memory-roadmap-repository.test.ts` and `vitest related` for touched files; CI runs the full `editor:test:e2e:api` Playwright suite) pass with zero regressions, and the `FakeApi` submodule import graph is acyclic.

### S2: Umbrella `CHO-119` closes Done and logged interface-change candidates are consolidated into one `Needs grilling` follow-up chore

**Given** all prerequisite sub-chores (`CHO-121`, `CHO-096`, `CHO-122`–`CHO-132`) are Done and `CHO-119`'s `## Interface-change candidates` section holds every candidate logged during the run (including any spotted in `CHO-133` itself)
**When** `CHO-133` completes S1
**Then** `CHO-119` is updated with its Delivery summary, marked `Done`, moved to `docs/backlog/_archive/chores/`, and its row in `docs/backlog/README.md` moves to `docs/backlog/_archive/README.md` (`docs/backlog/_templates/status-lifecycle.md`)
**And** if `CHO-119`'s `## Interface-change candidates` contains one or more entries, all candidates are consolidated into **one single new backlog chore** (`docs/backlog/chores/CHO-<next>-….md`, indexed in `docs/backlog/README.md`) with Status `Needs grilling` and each candidate listed as a structured option/question for owner review (`CHO-119` D10); if zero candidates were logged, no empty follow-up chore is created and Delivery states that none were logged
**And** the `docs/AGENTS.md` record sweep and `pnpm test:docs` pass cleanly.

## Decisions

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D4, D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Adding write simulation to `FakeApi` (`ADR-006`).
- Removing `EPC-028` Sheets ignores on `complexityRules` (tracked in [EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) step 4 alongside Sheets removal and reworking/deleting `publish-plan.ts` and `published-state.ts`).
- Implementing any logged interface-change candidates in this PR (consolidated into the single `Needs grilling` follow-up chore [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) for owner review).

## Delivery

### Departures

- **Unified `read()` tenant guard for `GET …/snapshots/{snapshotId}`**: routed `readSnapshotRoute` through `FakeApi`'s shared `read()` tenant guard (using `readRefusal(409, "roadmap.snapshot_unreadable")` for `NHS_WALES_APP_UNREADABLE_SNAPSHOT`) instead of duplicating `PERSON_HEADER`, auth and tenant checks; preserves identical HTTP statuses, error codes and violation enforcement while distinguishing unheld vs unseeded tenants consistently with every other tenant read.
- **Per-instance `invitations` array**: initialised `FakeApi.invitations` with `[...DHCW_INVITATIONS]` rather than aliasing the module-level array directly, preventing cross-instance mutation while keeping `api.invitations = []` identical.
- **Archived link refresh (`docs/AGENTS.md`)**: updated the relative `CHO-119` links inside the `14` already-archived chore records (`CHO-096`, `CHO-121`–`CHO-132`, `CHO-135`) when archiving umbrella `CHO-119` so `build/markdown-links.test.ts` stays green.

### Measurements

Baseline at `3732d7df325d9d07e95c0f130a380c53e6ac176f`:

| Area                                                                        | Before                                                                 | After                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/tests/e2e/api/fixtures/fake-api.ts`                            | `1,339` LOC; `snapshotRowsFor` (`cog 20`), `answer` (`cog 19`)         | `431`-line facade (`answer` `cog 1`, `maxCog 5`, `depth ≤ 2`) over `7` internal modules under `fake-api/` totalling `1,326` LOC (`http.ts` `52`, `people.ts` `185`, `lists.ts` `88`, `session.ts` `188`, `roadmaps.ts` `372`, `members.ts` `128`, `snapshots.ts` `313`; `snapshotRowsFor` `cog 1`, max across submodules `cog 7`, `depth ≤ 2`) |
| `apps/editor/build/react-compiler-coverage.test.ts`                         | `375` LOC; `topLevelHooks` (`cog 21`, `depth 4`)                       | `389` LOC; `topLevelHooks` (`cog 0`, `depth 0`) via `unwrapStatementDeclaration` (`1`), `hookFromDeclarator` (`3`) and `hooksFromStatement` (`4`); file `maxCog 10`, `depth ≤ 3`                                                                                                                                                               |
| `apps/editor/src/test/catalogue-syntax.ts`                                  | `293` LOC; `parityMismatches` (`cog 21`)                               | `332` LOC; `parityMismatches` (`cog 3`) via `resolveSourceKey` (`2`), `allowedCountPlaceholders` (`3`) and `pushCountMismatch` (`4`); file `maxCog 10`, `depth ≤ 3`                                                                                                                                                                            |
| `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts` | `664` LOC; `setRoadmapPublished` (`cog 21`)                            | `696` LOC; `setRoadmapPublished` (`cog 5`) via `applyPublishedState` (`2`), `overwritePublishedState` (`2`), `settlePublishedStateWrite` (`8`) and shared `settleHeldWrite` (`1`); file `maxCog 12`, `depth ≤ 2`                                                                                                                               |
| Bulk suppressions and lint exceptions                                       | `4` files (`5` suppressions) in `apps/editor/eslint-suppressions.json` | All `4` entries pruned cleanly via `eslint --prune-suppressions` (`{}`), `apps/editor/eslint-suppressions.json` deleted (`0` `eslint-suppressions.json` files anywhere in the repository), `0` new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts`                                                                            |
| Focused Vitest suites                                                       | `5` files, `253` tests (`17` + `11` + `216` + `4` + `5`)               | `5` files, `253` tests (`17` + `11` + `216` + `4` + `5`), exact 1:1 parity                                                                                                                                                                                                                                                                     |

### Contract for dependents

- Every public export and signature remains unchanged (`CHO-119` D10):
  - `apps/editor/tests/e2e/api/fixtures/fake-api.ts`: `FakeApi` (all public fields, constructor and methods), `FakePerson`, `Refusal`, `INVITATION_TOKEN`, `CARYS`, `GARETH`, `BETHAN`, `NHS_WALES_APP_PUBLISHED_SNAPSHOT`, `NHS_WALES_APP_DRAFT_SNAPSHOT`, `NHS_WALES_APP_EARLIER_SNAPSHOT`, `NHS_WALES_APP_UNREADABLE_SNAPSHOT`.
  - `apps/editor/src/test/catalogue-syntax.ts`: `catalogueShape`, `parseMessage`, `parityMismatches`.
  - `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.ts`: `InMemoryRoadmapItems`, `InMemoryRoadmapRepositoryOptions`, `InMemoryRoadmapRepository`, `createInMemoryRoadmapRepository`.
- `FakeApi` internal seam ownership (`ADR-006`: read-only `GET`s + public invitation lookup + provider sign-in stub only, zero write simulation, every answer validated through `@roadmaps/api-types`):
  - `fake-api/http.ts`: `MINUTE`, `PROVIDER_ORIGIN`, `ReadRefusal` helpers, `refuse`, `redirect`, `assertNoPersonHeader`.
  - `fake-api/people.ts`: `FakePerson`, `FakeMember`, DHCW memberships/roles, `CARYS`, `GARETH`, `NIA`, `BETHAN`, `DHCW_MEMBERS`, `NIA_MEMBER`, `DHCW_INVITATIONS`.
  - `fake-api/lists.ts`: DHCW family, category and organisation fixtures plus `tenantListReader` (`Object.hasOwn` lookup).
  - `fake-api/session.ts`: `Refusal`, `INVITATION_TOKEN`, `buildMeResponse`, `buildPendingInvitation`, `listProvidersRoute`, `lookUpInvitationRoute`, `startSignInRoute`, `providerCallbackRoute`.
  - `fake-api/roadmaps.ts`: roadmap/item fixtures, snapshot ID constants, pure read-stub transforms (`appendMoreRoadmaps`, `renamePublicServicesFamily`, `markRoadmapReadOnly`, `markRoadmapDraftAhead`, `markRoadmapHasScratch`) and `readRoadmapsList`/`readRoadmapItems`/`readRoadmapScratch`.
  - `fake-api/members.ts`: `managesMembers`, `readMembersList`, `readInvitationsList`, `readRolesList`, `readRoadmapAssignments`.
  - `fake-api/snapshots.ts`: `parseSnapshotsQuery`, `listRoadmapSnapshots`, `readRoadmapSnapshotDetail`.
- Internal import graph across all `10` modules under `apps/editor/tests/e2e/api/fixtures/` is strictly acyclic (`0` cycles verified by TypeScript AST traversal over value, type-only and re-export edges):
  1. Leaves: `fake-api/http.ts`, `fake-api/people.ts`, `fake-api/lists.ts`.
  2. Layer 1: `fake-api/session.ts` → `http.ts`, `people.ts`; `fake-api/roadmaps.ts` → `http.ts`, `lists.ts`.
  3. Layer 2: `fake-api/members.ts` → `people.ts`, `roadmaps.ts`; `fake-api/snapshots.ts` → `http.ts`, `lists.ts`, `people.ts`, `roadmaps.ts`.
  4. Facade & consumers: `fake-api.ts` → all `7` `fake-api/*` modules ← `test.ts` ← `unsynced-edit.ts`.
- **Interface-change candidates (`CHO-119` D10)**: none logged by `CHO-133` itself. All `3` candidates logged across the umbrella (`CHO-126` `RoadmapHeaderProps`, `CHO-128` `EditFormField<F>` and `EditableItemProps`) are consolidated into [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) (`Needs grilling`).

### Scenario evidence

- [x] S1 — `FakeApi` and the remaining editor test/build helpers pass complexity checks with zero suppressions remaining.
- [x] S2 — Umbrella `CHO-119` closes Done and logged interface-change candidates are consolidated into one `Needs grilling` follow-up chore.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/editor/eslint-suppressions.json` deleted (`find . -name 'eslint-suppressions.json' -not -path '*/node_modules/*'` empty); `apps/editor/build/lint-exceptions.test.ts` (`4/4`); `apps/editor/build/react-compiler-coverage.test.ts` (`5/5`); `apps/editor/src/test/catalogue-syntax.test.ts` (`17/17`); `apps/editor/src/i18n/catalogue.test.ts` (`11/11`); `apps/editor/src/features/roadmaps/testing/in-memory-roadmap-repository.test.ts` (`216/216`); AST acyclic import-graph check (`0` cycles across `10` fixture modules); observed workspace `pnpm lint` (`--max-warnings=0`), `pnpm typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm repo:duplication` and `pnpm format:check` (full `editor:test:e2e:api` Playwright suite run by CI; details in PR). |
| S2       | Archived [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) and `CHO-133` moved to `docs/backlog/_archive/chores/` with rows moved to `docs/backlog/_archive/README.md`; consolidated [CHO-136](../../chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) indexed in `docs/backlog/README.md` (`Needs grilling`); observed `docs/AGENTS.md` live grep sweep and `pnpm test:docs` (details in PR).                                                                                                                                                                                                                                                                                                      |
