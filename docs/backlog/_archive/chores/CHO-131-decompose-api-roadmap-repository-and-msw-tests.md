# CHO-131: Decompose `ApiRoadmapRepository` behind its facade, split its MSW test suite, and tidy `publish-snapshot.ts`

- **Status**: Done — decomposed `ApiRoadmapRepository` (`maxCog 0` facade) into `4` domain-grouped internal resource modules (`api-roadmap/{roadmaps,lists,items,publication}.ts` plus `context.ts`, `maxCog 7`, `depth ≤ 2`), tidied `publish-snapshot.ts` (`sendPinnedPublish` `cog 17 → 4`, `maxCog 6`, `depth ≤ 2`) and pruned it from `apps/editor/eslint-suppressions.json`, and split `api-roadmap-repository.test.ts` across `4` seam-aligned stateless MSW suites (folding standalone publication cases into `api-roadmap-repository-publish.test.ts`) with `126/126` (`124 + 2`) exact test-title parity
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

- **Publication suite consolidation (`CHO-131` S2)**: moved the `22` standalone `setRoadmapPublished` cases from `api-roadmap-repository.test.ts` into the existing `api-roadmap-repository-publish.test.ts` alongside its `2` retired parity-shim cases (`24` cases across `3` `describe` blocks) so `api-roadmap/publication.ts` maps 1:1 to one test file without two near-identical filenames (`publish` vs `publication`).
- **Test-file pointer refreshes (`docs/AGENTS.md`)**: updated `docs/operations/replacing-google-sheets.md` to cite `api-roadmap-repository*.test.ts` and the comment in `apps/editor/tests/e2e/full-stack/roadmap-items.spec.ts` to cite `api-roadmap-repository-items.test.ts` after splitting `api-roadmap-repository.test.ts`.

### Measurements

Baseline at `a9e2d8b3a1ef22d0b141a78476bf18f06a6feccb`:

| Area                             | Before                                                                                                                                                                        | After                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `api-roadmap-repository.ts`      | `624` LOC; `maxCog 12` (`changeFamily: 12`, `addRoadmap: 8`, `addFamily: 7`)                                                                                                  | `219`-line facade (`maxCog 0`) over `5` internal modules under `api-roadmap/` totalling `701` LOC (`context.ts` `8`, `roadmaps.ts` `228`, `lists.ts` `291`, `items.ts` `60`, `publication.ts` `114`; `920` LOC combined with the facade); every function `cog ≤ 7`, `depth ≤ 2`                                                                                                |
| `publish-snapshot.ts`            | `168` LOC; `sendPinnedPublish` at `cog 17`, `sendUnpublish` at `cog 6`                                                                                                        | `201` LOC; `3` unexported helpers (`commonPublicationRefusal`, `toPublishRoadmapRequest`, `settlePublishRefusal`), `sendPinnedPublish` at `cog 4`, `sendUnpublish` at `cog 5`, max function `cog 6`, `depth ≤ 2`                                                                                                                                                               |
| `api-roadmap-repository` tests   | `api-roadmap-repository.test.ts` (`2,251` LOC, `13` `describe` blocks, `124` cases) + `api-roadmap-repository-publish.test.ts` (`64` LOC, `1` block, `2` cases) = `126` cases | `4` seam-aligned stateless MSW suites (`api-roadmap-repository.test.ts` `4` / `41`, `api-roadmap-repository-lists.test.ts` `5` / `48`, `api-roadmap-repository-items.test.ts` `2` / `13`, `api-roadmap-repository-publish.test.ts` `3` / `24` = `14` `describe` blocks / `126` cases, exact `124 + 2` sorted test-title parity) + `testing/api-roadmap-harness.ts` (`150` LOC) |
| Suppressions and lint exceptions | `1` entry (`publish-snapshot.ts`) in `apps/editor/eslint-suppressions.json`                                                                                                   | Pruned via `eslint --prune-suppressions` (`0` entries for `publish-snapshot.ts`, remaining `6` entries untouched; `0` new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts`)                                                                                                                                                                                    |

### Contract for dependents

- Public exports, constructor options and interfaces remain unchanged (`CHO-119` D10):
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts`: `ApiRoadmapRepository` implementing `RoadmapRepository` (re-exported through `index.ts`) with `{ http, tenantSlug, itemsRevisions? }`.
  - `apps/editor/src/infrastructure/roadmaps-api/publish-snapshot.ts`: `sendPinnedPublish` and `sendUnpublish` (shared by `ApiRoadmapRepository` and `ApiRoadmapScratchRepository`).
- Internal seam ownership and invariants (`ADR-002`, `ADR-015`, `ADR-019`):
  - `api-roadmap/roadmaps.ts` (`RoadmapsResource`) owns the per-tenant `roadmapUuids` closure cache (cleared on `listRoadmaps`, populated on `listRoadmaps` and `addRoadmap`, and refreshed via `listRoadmaps` on `matchRoadmapToLists`, `settleLostRoadmap`, and publication-conflict `readRoadmaps`).
  - `api-roadmap/items.ts` (`RoadmapItemsResource`) resolves roadmap UUIDs through injected `resolveRoadmapUuid` and writes read revisions to the shared `RoadmapItemsRevisionStore`.
  - `api-roadmap/lists.ts` (`ListsResource`) owns tenant list reads and family writes, preserving `#rrggbb` colour checks and refusal-param shape/bounds parsing (`zFamilyConflictParams`, alongside `zChoiceNotListedParams` in `roadmaps.ts` via `zod/mini` `z.object`).
  - `api-roadmap/publication.ts` (`PublicationResource`) owns standalone `setRoadmapPublished` wiring onto `publish-snapshot.ts` (re-reading roadmaps via injected `readRoadmaps` on `409 roadmap.publication_conflict`) and both fail-closed retired parity shims.
  - Every URL path segment (`tenantSlug`, roadmap UUIDs, `family.id`) remains encoded with `encodeURIComponent`, every response parses through `@roadmaps/api-types`, pre-send validation runs before `signal?.throwIfAborted()`, lost-answer replay stays on `sendReplayingOnce`, and `commonPublicationRefusal` keeps `isReplayedForbidden` → `unconfirmed` ahead of `isRoadmapGone` → `roadmap-not-found`.
  - Internal import graph across the `18`-module `roadmaps-api/` subgraph is strictly acyclic (`0` cycles verified by TypeScript AST traversal over value, type-only and re-export edges; leaf utilities & mappers → `publish-snapshot.ts` & `api-roadmap/context.ts` → `api-roadmap/{roadmaps,lists,items,publication}.ts` with zero sibling cross-imports → `api-roadmap-repository.ts` → `index.ts`).
- **Interface-change candidates (`CHO-119` D10)**: none logged — `RoadmapRepository` is the shared Sheets/API port until `EPC-028` retires Sheets, and `ApiRoadmapRepository` and `publish-snapshot.ts` already expose minimal, single-purpose seams.

### Scenario evidence

- [x] S1 — `ApiRoadmapRepository` and `publish-snapshot.ts` are cleanly decomposed behind unchanged seams.
- [x] S2 — `api-roadmap-repository.test.ts` is split along the resource seams with full case parity.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (`publish-snapshot.ts` pruned), `apps/editor/build/lint-exceptions.test.ts`, `apps/editor/build/react-compiler-coverage.test.ts`, AST acyclic import-graph check, `api-roadmap-scratch-repository.test.ts`, `composition.test.ts`, and `api-mode.test.tsx` (run details in PR).  |
| S2       | `api-roadmap-repository.test.ts`, `api-roadmap-repository-lists.test.ts`, `api-roadmap-repository-items.test.ts`, `api-roadmap-repository-publish.test.ts`, `save-refusals.test.ts`, `send-replaying-once.test.ts`, `api-error.test.ts`, and exact baseline-vs-split sorted test-title parity diff (run details in PR). |
