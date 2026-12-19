# CHO-122: Clean remaining scratch-sync complexity hits and deepen `useRoadmapScratchSync`

- **Status**: Done — refactored the 4 remaining `scratch-sync/` hits and `unsynced-changes.ts` within complexity limits, deepened `useRoadmapScratchSync` into React Compiler-safe sub-hooks and pure lifecycle policy behind its unchanged interface, and pruned all 6 files from `apps/editor/eslint-suppressions.json`
- **Type**: Refactor
- **Area**: Domain + Features/UI
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-015, ADR-018, ADR-019
- **Suggested model**: Opus — concurrency-sensitive scratch-sync async workflows and React hook effect/ref coordination
- **Delivered**: _(PR link in merge history)_

## Summary

PR #705 (`CHO-116`) decomposed `scratch-sync-controller.ts` into a 79-line facade over 13 clean internal modules, eliminating all `depth > 4` hits in TS/TSX, but 4 of the internal modules still sit at `cog 18–27` from local `try/catch` and branch nesting. Meanwhile its React bridge `use-roadmap-scratch-sync.ts` (`374` LOC, `cog 27`) juggles `5` `useState`, `9` `useRef` and `6` `useEffect` hooks, and `domain/roadmap/unsynced-changes.ts` has one `cog 17` helper. Done brings all 6 modules within limits cleanly, deepens `useRoadmapScratchSync` into cohesive React Compiler-safe helpers/hooks without disturbing PR #705's settled `scratch-sync/` layout or public interfaces, and prunes their entries from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                    | Measurement                                                            | Verdict                                                                                                   |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/roadmaps/editing/scratch-sync/save.ts`        | `runSave` (`cog 27`, `366` LOC)                                        | Local extraction of pre-save/settlement steps inside `save.ts`; keep PR #705 module layout intact         |
| `apps/editor/src/features/roadmaps/editing/scratch-sync/publication.ts` | `runPublicationWrite` (`cog 23`, `104` LOC)                            | Local extraction of failure handling inside `publication.ts`                                              |
| `apps/editor/src/features/roadmaps/editing/scratch-sync/writes.ts`      | `runAutoSyncStep` (`cog 21`, `211` LOC)                                | Split zero-edit auto-delete vs auto-write helpers inside `writes.ts`                                      |
| `apps/editor/src/features/roadmaps/editing/scratch-sync/hydration.ts`   | `runRefreshCheck` (`cog 18`, `251` LOC)                                | Local extraction of refresh resume/error triage helper inside `hydration.ts`                              |
| `apps/editor/src/features/roadmaps/editing/use-roadmap-scratch-sync.ts` | `useEffect` (`cog 27`, `374` LOC, `5` states / `9` refs / `6` effects) | Deepen into cohesive React Compiler-safe hooks/helpers behind unchanged `useRoadmapScratchSync` interface |
| `apps/editor/src/domain/roadmap/unsynced-changes.ts`                    | `countItemFieldDiffs` (`cog 17`, `341` LOC)                            | Clean local helper extraction                                                                             |

## Acceptance criteria

### S1: All six scratch-sync and domain modules pass complexity checks without changing public seams or PR #705's layout

**Given** the 6 modules listed in Measurement and PR #705's settled `scratch-sync/` architecture (`CHO-119` D3, D6, D10)
**When** the 4 `scratch-sync/` modules and `unsynced-changes.ts` receive clean local extractions and `use-roadmap-scratch-sync.ts` is deepened into cohesive React Compiler-safe sub-hooks/helpers (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** all 6 files are pruned from `apps/editor/eslint-suppressions.json`, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** public exports (`ScratchSyncController`, `useRoadmapScratchSync`, `unsyncedChanges`), `ADR-002` layer boundaries, acyclic imports and `build/react-compiler-coverage.test.ts` remain green
**And** focused unit/component suites (`scratch-sync-*.test.ts`, `unsynced-changes.test.ts`, `roadmap-detail-page-private-edits.test.tsx`, `roadmap-detail-page-draft-save.test.tsx` and `vitest related` for touched files) pass with full invariant parity; any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing interfaces here.

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D3, D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Re-opening PR #705's settled `scratch-sync/` decomposition (`state.ts` `maxCog 5`, `scratch-sync-policy.ts` `maxCog 13`, `pump.ts` `cog 15`).
- Changing `ScratchSyncController`, `ScratchSyncSnapshot` or `RoadmapScratchSync` public interfaces (log any better seam in `CHO-119`).

## Delivery

### Departures

None. All 6 target modules sit cleanly at `maxCog ≤ 13` with zero new entries in `apps/editor/build/lint-exceptions.test.ts` (`CHO-119` D7), zero public interface changes (`CHO-119` D10), and PR #705's 13-module `scratch-sync/` layout preserved untouched.

### Measurements

| Area                                                                    | Before                                                                | After                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/roadmaps/editing/scratch-sync/save.ts`        | `runSave` `cog 27` (`366` LOC)                                        | `maxCog 12` (`422` LOC): extracted local `reconcileBeforeSave`, `resolveSaveTags`, `flushScratchForSave`, `settleSaveOutcome` while preserving zero-extra-`await` same-turn `POST`                                                                      |
| `apps/editor/src/features/roadmaps/editing/scratch-sync/publication.ts` | `runPublicationWrite` `cog 23` (`104` LOC)                            | `maxCog 9` (`115` LOC): extracted local `publicationWriteFailed`                                                                                                                                                                                        |
| `apps/editor/src/features/roadmaps/editing/scratch-sync/writes.ts`      | `runAutoSyncStep` `cog 21` (`211` LOC)                                | `maxCog 13` (`runAutoSyncStep` `cog 7`, `230` LOC): split local `autoDeleteEmptyScratch` and `autoWriteScratch`                                                                                                                                         |
| `apps/editor/src/features/roadmaps/editing/scratch-sync/hydration.ts`   | `runRefreshCheck` `cog 18` (`251` LOC)                                | `maxCog 11` (`runRefreshCheck` `cog 6`, `255` LOC): extracted local `refreshResumeKind` and `failRefreshCheck`                                                                                                                                          |
| `apps/editor/src/features/roadmaps/editing/use-roadmap-scratch-sync.ts` | `useEffect` `cog 27` (`374` LOC, `4` states / `8` refs / `5` effects) | `maxCog 1` (`134` LOC, `1` state / `0` refs / `0` effects) facade over `roadmap-scratch-sync-lifecycle.ts` (`186` LOC, `maxCog 12`), `use-scratch-sync-hydration.ts` (`200` LOC, `maxCog 7`) and `use-scratch-sync-refetches.ts` (`71` LOC, `maxCog 5`) |
| `apps/editor/src/domain/roadmap/unsynced-changes.ts`                    | `countItemFieldDiffs` `cog 17` (`341` LOC)                            | `maxCog 12` (`346` LOC): extracted local `countDefinedItemFields`                                                                                                                                                                                       |

### Contract for dependents

- Public exports and signatures remain unchanged: `ScratchSyncController`, `ScratchSyncSnapshot`, `useRoadmapScratchSync`, `RoadmapScratchSync`, `UseRoadmapScratchSyncOptions` and `unsyncedChanges`.
- PR #705's 13-module `apps/editor/src/features/roadmaps/editing/scratch-sync/` layout is preserved intact (`state.ts`, `scratch-sync-policy.ts` and `pump.ts` untouched).
- Behind `use-roadmap-scratch-sync.ts`, three cohesive sibling modules own distinct concerns with acyclic imports (`0` cycles across `113` reachable modules, including type-only imports) and `100%` React Compiler coverage:
  - `roadmap-scratch-sync-lifecycle.ts`: pure lifecycle decision (`nextLifecycleSync`), `readFreshRoadmap`, `syncWithController`, `deriveEditingHold` and `FreshRoadmapReads`.
  - `use-scratch-sync-hydration.ts`: cached-remount fresh-read gate, mount/access-flip/detach hydration lifecycle and `More → Refresh`.
  - `use-scratch-sync-refetches.ts`: edge-triggered `403`/`404` query invalidations/access rechecks and post-unconfirmed-save stale-cache refetches.
- All 6 resolved files are pruned from `apps/editor/eslint-suppressions.json` (`29` files remain for `CHO-123`–`CHO-133`).
- Interface-change candidates logged: none.

### Scenario evidence

- [x] S1 — All six scratch-sync and domain modules pass complexity checks without changing public seams or PR #705's layout.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | Pruned all 6 files from `apps/editor/eslint-suppressions.json` (`--prune-suppressions` + Prettier); `pnpm editor:lint` (`--max-warnings=0`), `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` (`5` files / `420` tests) all passed with zero errors and zero warnings.                                                                                                                                                                                                                                                |
| S1       | Focused Vitest suites passed (`17` files / `255` tests): all `11` `scratch-sync-*.test.ts` suites, `unsynced-changes.test.ts` (`16` tests), new `roadmap-scratch-sync-lifecycle.test.ts` (`22` tests covering every `nextLifecycleSync`, `readFreshRoadmap`, `syncWithController` and `deriveEditingHold` branch at the lowest seam), `roadmap-detail-page-private-edits.test.tsx` (`17`), `roadmap-detail-page-draft-save.test.tsx` (`16`), `build/react-compiler-coverage.test.ts` (`5`, `0` bailouts) and `build/lint-exceptions.test.ts` (`4`, `ALLOWED` unchanged). |
| S1       | `vitest related` across all 9 touched/new production files passed (`121` files / `1,968` tests); an import-graph traversal from `use-roadmap-scratch-sync.ts`, `scratch-sync-controller.ts` and `unsynced-changes.ts` confirmed `0` cycles across `113` reachable modules (including type-only imports). Full Playwright E2E and non-editor suites left to CI per owner policy.                                                                                                                                                                                          |
