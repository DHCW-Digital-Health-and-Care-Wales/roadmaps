# CHO-132: Refactor `ApiRoadmapScratchRepository` and scratch hydration behind unchanged repository seams

- **Status**: Done — decomposed `ApiRoadmapScratchRepository` (`maxCog 1` facade) into internal modules (`api-scratch/{scratch,save}.ts`, `maxCog 8`, `depth ≤ 3`) over shared `tenant-api-context.ts` and `publish-snapshot.ts`, refactored `roadmap-scratch-hydration.ts` into focused tag/field/item/section helpers (`maxCog 10`, `depth ≤ 3`), pruned both files from `apps/editor/eslint-suppressions.json`, and split `api-roadmap-scratch-repository.test.ts` across `3` seam-aligned stateless MSW suites with `83/83` (`63 + 20`) exact test-title parity
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-015, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.ts` (`438` LOC, `#postSave` at `cog 27`, backed by `1,730`-line `api-roadmap-scratch-repository.test.ts`) and `roadmap-scratch-hydration.ts` (`420` LOC, three violating functions at `cog 26`, `19` and `17`, `depth 4`) handle API-mode private scratch hydration, writes, tag resolution and save/publish refusal mapping. Done refactors both modules into clean, cohesive helpers (splitting the repository and its `1,730`-line MSW test suite along cohesive seams if warranted, keeping already-clean `roadmap-scratch.ts` intact), preserves all replay/refusal/hydration invariants and public interfaces, and prunes both files from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                            | Measurement                                                                                            | Verdict                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.ts` | `#postSave` (`cog 27`, `438` LOC, `7/7` commits; `api-roadmap-scratch-repository.test.ts` `1,730` LOC) | Extract cohesive save/refusal/publication request helpers (or internal submodules behind unchanged `ApiRoadmapScratchRepository` facade, splitting its MSW test suite along matching seams only if the module decomposes) |
| `apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch-hydration.ts`      | `hydrateScratch` (`cog 26`), tag resolver (`19`, `depth 4`), `hydrateItemChange` (`17`), `420` LOC     | Extract focused field/tag/item hydration helpers behind unchanged `hydrateScratch` export                                                                                                                                 |

## Acceptance criteria

### S1: `ApiRoadmapScratchRepository` and `roadmap-scratch-hydration.ts` pass complexity checks without behaviour or interface changes

**Given** `api-roadmap-scratch-repository.ts` and `roadmap-scratch-hydration.ts`
**When** both modules are refactored cleanly behind unchanged `ApiRoadmapScratchRepository` (`RoadmapScratchRepository` port) and `hydrateScratch` interfaces (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** both files are pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** every `@roadmaps/api-types` Zod boundary parse, idempotency replay, `409`/refusal mapping and orphan/unreadable hydration invariant remains unchanged, and focused suites (`api-roadmap-scratch-repository*.test.ts`, `roadmap-scratch-hydration.test.ts` and `vitest related` for touched files; full case parity verified in Delivery if the test suite splits) pass with zero regressions
**And** any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Reworking `roadmap-scratch.ts` (`528` LOC, `maxCog 7`; 17 small cohesive mappers, deliberately left untouched per `CHO-119` Measurement).
- Changing `RoadmapScratchRepository` port methods or API wire schemas.

## Delivery

### Departures

- **Shared `TenantApiContext` consolidation**: hoisted `TenantApiContext` out of `api-roadmap/context.ts` into `apps/editor/src/infrastructure/roadmaps-api/tenant-api-context.ts` (alongside `createTenantApiContext` and `roadmapPath`) so `ApiRoadmapRepository` and `ApiRoadmapScratchRepository` share one context constructor and `api-roadmap/items.ts` plus `api-scratch/{scratch,save}.ts` share `roadmapPath` (`publish-snapshot.ts` and the untouched snapshots, assignments and members repositories keep their existing path encoding out of scope).
- `ApiRoadmapScratchRepository` decomposes into internal stateless modules under `api-scratch/` (`scratch.ts`, `save.ts`) while keeping `publishSnapshot` and `unpublishRoadmap` delegating directly to the already-extracted shared `publish-snapshot.ts` module rather than adding a shallow wrapper file (`CHO-119` D6). `api-roadmap-scratch-repository.test.ts` splits along those exact three seams (`scratch`, `save`, `publish`) with a shared stateless typed MSW harness (`testing/api-scratch-harness.ts`).

### Measurements

Baseline at `b10e27a6436fbd042bcd2a85df937c365079c2e6`:

| Area                                 | Before                                                                                                                                                                                                                          | After                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-roadmap-scratch-repository.ts`  | `438` LOC; `#postSave` at `cog 27`                                                                                                                                                                                              | `155`-line facade (`maxCog 1`, `depth 0`) over `2` internal modules under `api-scratch/` totalling `402` LOC (`scratch.ts` `191`, `save.ts` `211`; `557` LOC combined with the facade) plus shared `tenant-api-context.ts` (`27` LOC, replacing `api-roadmap/context.ts`); every function `cog ≤ 8`, `depth ≤ 3`                                                                                                                                           |
| `roadmap-scratch-hydration.ts`       | `420` LOC; `hydrateScratch` (`cog 26`), `resolveValueTags` (`cog 19`, `depth 4`), `hydrateItemChange` (`cog 17`)                                                                                                                | `577` LOC single-export module (`hydrateScratch`) with focused unexported helpers (`createScratchTagResolver`, `hydrateRoadmapFields`, `hydrateItemTextFields`, `hydrateItemTagsField`, `hydrateItemChange`, `hydrateItemChanges`, `hydrateNewItems`, `hydrateOrders`, `hydrateRemovalBaseline`, `hydrateRemovals`); `hydrateScratch` `cog 5`, max function `cog 10`, `depth ≤ 3`                                                                          |
| Scratch repository & hydration tests | `api-roadmap-scratch-repository.test.ts` (`1,730` LOC, `11` `describe` blocks, `52` test blocks, `63` cases) + `roadmap-scratch-hydration.test.ts` (`698` LOC, `2` `describe` blocks, `9` test blocks, `20` cases) = `83` cases | `3` seam-aligned stateless MSW suites (`api-roadmap-scratch-repository.test.ts` `6` / `21` / `26`, `api-roadmap-scratch-repository-save.test.ts` `3` / `20` / `23`, `api-roadmap-scratch-repository-publish.test.ts` `2` / `11` / `14` = `11` `describe` blocks / `52` test blocks / `63` cases) + `testing/api-scratch-harness.ts` (`72` LOC) + untouched `roadmap-scratch-hydration.test.ts` (`2` / `9` / `20`) = `83/83` exact sorted full-title parity |
| Suppressions and lint exceptions     | `2` entries (`api-roadmap-scratch-repository.ts`, `roadmap-scratch-hydration.ts`) in `apps/editor/eslint-suppressions.json`                                                                                                     | Both entries pruned via `eslint --prune-suppressions` (`4` remaining `CHO-133` entries untouched; `0` new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts`)                                                                                                                                                                                                                                                                                |

### Contract for dependents

- Public exports, constructor options and interfaces remain unchanged (`CHO-119` D10):
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.ts`: `ApiRoadmapScratchRepository` implementing `RoadmapScratchRepository` (re-exported through `index.ts`) with `{ http, tenantSlug, itemsRevisions }`.
  - `apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch-hydration.ts`: `hydrateScratch(stored, currentItems)`.
- Internal seam ownership and invariants (`ADR-002`, `ADR-015`, `ADR-019`):
  - `tenant-api-context.ts` owns `TenantApiContext`, `createTenantApiContext` (single-segment `encodeURIComponent(tenantSlug)`) and `roadmapPath` (single-segment `encodeURIComponent(roadmapUuid)`), shared across `api-roadmap/*` and `api-scratch/*`.
  - `api-scratch/scratch.ts` owns `GET`/`PUT`/`DELETE …/scratch` (`readRoadmapScratch`, `checkRoadmapPrivateEdits`, `writeRoadmapScratch`, `discardRoadmapScratch`), keeping `GET`/`PUT`/`DELETE` non-replaying, `baseRevision` safe-integer `>= 1` validation, `400`/`413`/`422` invalid-write refusal mapping, versioned vs unconditional discard guards, and shared `scratch.unreadable` / `scratch.version_conflict` / `request.not_found` mapping.
  - `api-scratch/save.ts` owns Save-time `POST /tags` (`resolvePendingTags`, validating and deduplicating all tag names before any HTTP call and never replaying on failure) and single-replay `POST …/save` / `POST …/save-and-publish` (`postRoadmapSave` via `sendReplayingOnce`, omitting `republishIfPublished`, trimming/omitting blank notes without echoing them in errors, settling replayed `403` and replayed `409 scratch.version_conflict` as `unconfirmed`, and delegating `roadmap.conflict` / `roadmap.choice_not_listed` to `refusedSave` + `saveRefusalWrite`).
  - `api-roadmap-scratch-repository.ts` keeps `publishSnapshot` and `unpublishRoadmap` delegating directly to `publish-snapshot.ts` (`sendPinnedPublish` with `GET …/roadmaps` conflict refresh and `sendUnpublish`).
  - `roadmap-scratch-hydration.ts` preserves exact tag-resolution order (items → newItems → removals → finalize), tenant-only base/baseline tag resolution, canonical pending-tag deduplication, orphan/converged-removal reconciliation, and fail-closed `unreadable` handling on missing/duplicate/colliding tags or blank required titles.
  - Internal import graph across the `CHO-132` subgraph is strictly acyclic (`0` cycles verified by TypeScript AST traversal over value, type-only and re-export edges; leaf mappers & `api-http-client.ts` → `to-localised-text.ts` → `roadmap-scratch-hydration.ts` and `tenant-api-context.ts` → `api-roadmap/*` & `api-scratch/{scratch,save}.ts` with zero sibling cross-imports → `api-roadmap-repository.ts` & `api-roadmap-scratch-repository.ts` → `index.ts`; untouched `roadmap-scratch.ts` ↔ `save-refusals.ts` retains only its pre-existing `import type` edge, `0` runtime cycles across all `33` `roadmaps-api/` modules).
- **Interface-change candidates (`CHO-119` D10)**: none logged — `RoadmapScratchRepository`, `ApiRoadmapScratchRepository` and `hydrateScratch` already expose minimal, cohesive, single-purpose seams.

### Scenario evidence

- [x] S1 — `ApiRoadmapScratchRepository` and `roadmap-scratch-hydration.ts` pass complexity checks without behaviour or interface changes.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (both files pruned), `apps/editor/build/lint-exceptions.test.ts`, `apps/editor/build/react-compiler-coverage.test.ts`, AST acyclic import-graph check, `api-roadmap-scratch-repository.test.ts`, `api-roadmap-scratch-repository-save.test.ts`, `api-roadmap-scratch-repository-publish.test.ts`, `roadmap-scratch-hydration.test.ts`, `roadmap-scratch.test.ts`, `save-refusals.test.ts`, `send-replaying-once.test.ts`, `api-error.test.ts`, `vitest related` (`composition.test.ts`, `api-mode.test.tsx`), `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm repo:duplication`, `pnpm format:check`, `pnpm test:docs` (run details in PR). |
