# CHO-131: Decompose `ApiRoadmapRepository` behind its facade, split its MSW test suite, and tidy `publish-snapshot.ts`

- **Status**: Done — decomposed `ApiRoadmapRepository` (`maxCog 0` facade) into `4` domain-grouped internal resource modules (`api-roadmap/{roadmaps,lists,items,publication}.ts` plus `context.ts`, `maxCog 7`, `depth ≤ 2`), tidied `publish-snapshot.ts` (`sendPinnedPublish` `cog 17 → 4`, `maxCog 6`, `depth ≤ 2`) and pruned it from `apps/editor/eslint-suppressions.json`, and split `api-roadmap-repository.test.ts` into `4` stateless MSW suites with `124/124` exact test-title parity
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-015, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts` (`624` LOC, `maxCog 12`, `23/23` recent commits) is one of the highest-churn modules in `apps/editor/`, holding roadmap reads/creation, item reads, family CRUD, list reads and publication wiring inside one `440`-line class backed by a monolithic `2,251`-line `api-roadmap-repository.test.ts`. Its sibling `publish-snapshot.ts` (`168` LOC) exceeds the cap at `cog 17`. Done decomposes `ApiRoadmapRepository` behind its unchanged class facade into domain-grouped internal handlers (e.g. roadmaps, items, lists/families), splits `api-roadmap-repository.test.ts` along those exact seams with verified 1:1 case parity, cleans `publish-snapshot.ts`, and prunes `publish-snapshot.ts` from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                         | Measurement                                                                                                        | Verdict                                                                                                                                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts`      | `624` LOC, `maxCog 12`, `23/23` commits since `2026-11-18` (intelligently selected sub-15 target per `CHO-119` D6) | Decompose behind unchanged `ApiRoadmapRepository` facade into domain-grouped internal adapters (roadmaps, items, lists/families)                            |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.test.ts` | `2,251` LOC in one file                                                                                            | Split into focused stateless MSW suites matching the decomposed resource seams with shared typed response builders and verified 1:1 case parity (`ADR-006`) |
| `apps/editor/src/infrastructure/roadmaps-api/publish-snapshot.ts`            | `sendPinnedPublish` (`cog 17`, `168` LOC)                                                                          | Clean local extraction of refusal/outcome mapping                                                                                                           |

## Acceptance criteria

### S1: `ApiRoadmapRepository` and `publish-snapshot.ts` are cleanly decomposed behind unchanged seams

**Given** `api-roadmap-repository.ts` and `publish-snapshot.ts`
**When** `ApiRoadmapRepository` is decomposed into focused domain-grouped internal modules behind its unchanged `ApiRoadmapRepository` facade (`RoadmapRepository` port) and `publish-snapshot.ts` is tidied locally (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** `publish-snapshot.ts` is pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** every HTTP request path encoding, `@roadmaps/api-types` Zod parse, lost-answer replay and `ADR-002` layer boundary stays unchanged; any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

### S2: `api-roadmap-repository.test.ts` is split along the resource seams with full case parity

**Given** the `2,251`-line `api-roadmap-repository.test.ts`
**When** it is split into focused stateless MSW suites mirroring the decomposed seams (`ADR-006`: no stateful write fake, shared typed fixtures)
**Then** every existing test block and expanded case is preserved (count verified against baseline in Delivery), and all split suites plus `api-roadmap-repository-publish.test.ts` and `vitest related` for touched files pass with zero regressions.

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Touching `google-sheets-roadmap-repository.ts` (retiring in `EPC-028`, excluded per `CHO-119` D4).
- Changing `RoadmapRepository` port methods or API wire schemas.

## Delivery

### Departures

- **Test-file pointer refreshes (`docs/AGENTS.md`)**: updated `docs/operations/replacing-google-sheets.md` to cite `api-roadmap-repository*.test.ts` and the comment in `apps/editor/tests/e2e/full-stack/roadmap-items.spec.ts` to cite `api-roadmap-repository-items.test.ts` after splitting `api-roadmap-repository.test.ts`.

### Measurements

Baseline at `a9e2d8b3a1ef22d0b141a78476bf18f06a6feccb`:

| Area                             | Before                                                                       | After                                                                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-roadmap-repository.ts`      | `624` LOC; `maxCog 12` (`changeFamily: 12`, `addRoadmap: 8`, `addFamily: 7`) | `210`-line facade (`maxCog 0`) over `5` internal modules under `api-roadmap/` (`context.ts` `8`, `roadmaps.ts` `218`, `lists.ts` `274`, `items.ts` `52`, `publication.ts` `105`; `867` LOC total); every function `cog ≤ 7`, `depth ≤ 2`       |
| `publish-snapshot.ts`            | `168` LOC; `sendPinnedPublish` at `cog 17`, `sendUnpublish` at `cog 6`       | `201` LOC; `3` unexported helpers (`commonPublicationRefusal`, `toPublishRoadmapRequest`, `settlePublishRefusal`), `sendPinnedPublish` at `cog 4`, `sendUnpublish` at `cog 5`, max function `cog 6`, `depth ≤ 2`                               |
| `api-roadmap-repository` tests   | `2,251` LOC in one file (`124` expanded cases across `13` `describe` blocks) | `4` seam-aligned stateless MSW suites (`2,199` LOC total) + `150`-line shared harness (`testing/api-roadmap-harness.ts`); exact `124/124` sorted test-title parity; `api-roadmap-repository-publish.test.ts` untouched (`64` LOC, `2/2` cases) |
| Suppressions and lint exceptions | `1` entry (`publish-snapshot.ts`) in `apps/editor/eslint-suppressions.json`  | Pruned via `eslint --prune-suppressions` (`0` entries for `publish-snapshot.ts`, remaining `6` entries untouched; `0` new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts`)                                                    |

### Test parity

Exact `1:1` sorted test-title parity verified via Vitest JSON output diff (`124/124` cases across `13/13` `describe` blocks, zero title or assertion drift):

| Suite                                        | Resource seam                | `describe` blocks | Expanded cases | LOC   |
| -------------------------------------------- | ---------------------------- | ----------------- | -------------- | ----- |
| `api-roadmap-repository.test.ts`             | `api-roadmap/roadmaps.ts`    | `4`               | `41`           | `627` |
| `api-roadmap-repository-lists.test.ts`       | `api-roadmap/lists.ts`       | `5`               | `48`           | `693` |
| `api-roadmap-repository-items.test.ts`       | `api-roadmap/items.ts`       | `2`               | `13`           | `373` |
| `api-roadmap-repository-publication.test.ts` | `api-roadmap/publication.ts` | `2`               | `22`           | `506` |
| **Split total**                              | **Baseline: `13` / `124`**   | **`13`**          | **`124`**      | —     |
| `api-roadmap-repository-publish.test.ts`     | Retired parity shim (unch.)  | `1`               | `2`            | `64`  |

### Contract for dependents

- Public exports, constructor options and interfaces remain unchanged (`CHO-119` D10):
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts`: `ApiRoadmapRepository` implementing `RoadmapRepository` (re-exported through `index.ts`) with `{ http, tenantSlug, itemsRevisions? }`.
  - `apps/editor/src/infrastructure/roadmaps-api/publish-snapshot.ts`: `sendPinnedPublish` and `sendUnpublish` (shared by `ApiRoadmapRepository` and `ApiRoadmapScratchRepository`).
- Every runtime and security invariant (`ADR-002`, `ADR-015`, `ADR-019`) is preserved verbatim:
  - URL path-segment encoding via `encodeURIComponent` on `tenantSlug`, roadmap UUIDs (`listRoadmapItems`, `sendPinnedPublish`, `sendUnpublish`), and `family.id` (`changeFamily`);
  - `@roadmaps/api-types` Zod (`zod/mini`) boundary parsing on every response plus strict refusal-param parsing (`zChoiceNotListedParams`, `zFamilyConflictParams`) and `#rrggbb` colour checks (`toWrittenFamily`, `listFamilies`);
  - Pre-send input validation before `signal?.throwIfAborted()`, fresh UUIDv7 IDs and `Idempotency-Key`s per write, single lost-write re-read settlement (`addRoadmap`, `addFamily`, `changeFamily`), and lost-answer replay through `sendReplayingOnce` (`sendPinnedPublish`, `sendUnpublish`);
  - Publication refusal precedence (`isReplayedForbidden` → `unconfirmed` before `isRoadmapGone` → `roadmap-not-found`, `roadmap.snapshot_unreadable`, and `409 roadmap.publication_conflict` → single `readRoadmaps()` refresh), verbatim non-blank snapshot IDs on `POST …/publish`, and fail-closed retired parity shims with zero HTTP calls;
  - Encapsulated per-tenant `#roadmapUuids` cache inside `api-roadmap/roadmaps.ts` (cleared on `listRoadmaps`, populated on `listRoadmaps` and `addRoadmap`, refreshed on `matchRoadmapToLists` and publication-conflict `readRoadmaps`), and shared `RoadmapItemsRevisionStore` writes in `api-roadmap/items.ts`.
- Internal import graph across the `18`-module `roadmaps-api/` subgraph (`api-error.ts`, `api-http-client.ts`, `to-localised-text.ts`, `to-organisation.ts`, `to-roadmap.ts`, `to-roadmap-item.ts`, `uuid7.ts`, `roadmap-items-revisions.ts`, `send-replaying-once.ts`, `save-refusals.ts`, `publish-snapshot.ts`, `api-roadmap/{context,roadmaps,lists,items,publication}.ts`, `api-roadmap-repository.ts`, `index.ts`) is strictly acyclic (`0` cycles verified via TypeScript AST traversal over value, type-only and re-export edges) and honours `ADR-002` layer boundaries:
  1. `api-error.ts`, `to-localised-text.ts`, `uuid7.ts`, `roadmap-items-revisions.ts`, `send-replaying-once.ts` → `@roadmaps/api-types`, `@/domain/`, `@/lib/`
  2. `api-http-client.ts` → `api-error.ts`; `to-organisation.ts`, `to-roadmap.ts`, `to-roadmap-item.ts` → `to-localised-text.ts`; `save-refusals.ts` → `api-error.ts`, `roadmap-scratch.ts`, `to-localised-text.ts`, `to-roadmap-item.ts`
  3. `publish-snapshot.ts` → `api-error.ts`, `api-http-client.ts` (type), `send-replaying-once.ts`, `to-roadmap.ts`
  4. `api-roadmap/context.ts` → `api-http-client.ts` (type)
  5. `api-roadmap/roadmaps.ts` → `api-roadmap/context.ts` (type), `api-error.ts`, `save-refusals.ts`, `to-roadmap.ts`, `uuid7.ts`
  6. `api-roadmap/lists.ts` → `api-roadmap/context.ts` (type), `api-error.ts`, `to-localised-text.ts`, `to-organisation.ts`, `uuid7.ts`
  7. `api-roadmap/items.ts` → `api-roadmap/context.ts` (type), `roadmap-items-revisions.ts` (type), `to-roadmap-item.ts`, `uuid7.ts`
  8. `api-roadmap/publication.ts` → `api-roadmap/context.ts` (type), `publish-snapshot.ts`
  9. `api-roadmap-repository.ts` → `api-http-client.ts` (type), `roadmap-items-revisions.ts`, `api-roadmap/{context,items,lists,publication,roadmaps}.ts`
  10. `index.ts` → `api-roadmap-repository.ts` (unchanged)
- **Interface-change candidates (`CHO-119` D10)**: none logged — `RoadmapRepository` is the shared Sheets/API port until `EPC-028` retires Sheets, and `ApiRoadmapRepository` and `publish-snapshot.ts` already expose minimal, single-purpose seams.

### Scenario evidence

- [x] S1 — `ApiRoadmapRepository` and `publish-snapshot.ts` are cleanly decomposed behind unchanged seams.
- [x] S2 — `api-roadmap-repository.test.ts` is split along the resource seams with full case parity.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (`publish-snapshot.ts` pruned); `apps/editor/build/lint-exceptions.test.ts` (`4/4` tests, zero new `ALLOWED` entries); `apps/editor/build/react-compiler-coverage.test.ts` (`5/5` tests, `100%` coverage, `0` bailouts); observed runs: `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm repo:duplication` (`0` new clones), `pnpm format:check`, `pnpm test:docs`, and AST acyclic import-graph check (`0` cycles across `18` modules).                                                                                                                                                                                              |
| S2       | Focused Vitest suites (`10` files, `217` tests): split `api-roadmap-repository.test.ts` (`41`) + `api-roadmap-repository-lists.test.ts` (`48`) + `api-roadmap-repository-items.test.ts` (`13`) + `api-roadmap-repository-publication.test.ts` (`22`) = `124/124` exact title parity against baseline, plus `api-roadmap-repository-publish.test.ts` (`2`), `save-refusals.test.ts` (`16`), `send-replaying-once.test.ts` (`8`), `api-error.test.ts` (`58`), `build/react-compiler-coverage.test.ts` (`5`), `build/lint-exceptions.test.ts` (`4`); `vitest related --run` (`8` files, `214` tests, including `api-roadmap-scratch-repository.test.ts` `63`, `composition.test.ts` `16`, `api-mode.test.tsx` `9`). |
