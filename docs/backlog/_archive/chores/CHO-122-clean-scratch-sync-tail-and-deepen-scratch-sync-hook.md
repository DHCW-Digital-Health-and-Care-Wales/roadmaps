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

None. Baseline count note: the carried-over Summary and Measurement table record `5` `useState`, `9` `useRef` and `6` `useEffect` for `use-roadmap-scratch-sync.ts`; at base (`550191000`), the file held `4` `useState`, `8` `useRef` and `5` `useEffect`.

### Contract for dependents

- Public exports and signatures remain unchanged: `ScratchSyncController`, `ScratchSyncSnapshot`, `useRoadmapScratchSync`, `RoadmapScratchSync`, `UseRoadmapScratchSyncOptions` and `unsyncedChanges`.
- PR #705's 13-module `apps/editor/src/features/roadmaps/editing/scratch-sync/` layout is preserved intact (`state.ts`, `scratch-sync-policy.ts` and `pump.ts` untouched); `save.ts`, `publication.ts`, `writes.ts` and `hydration.ts` use local helpers only, with `save.ts` keeping repository `await`s and `run.current()` ownership checks adjacent inside `executeSave` so a fully synced Save reaches `POST` in the same turn and no stale write starts after cancellation.
- Behind `use-roadmap-scratch-sync.ts`, two cohesive sibling hooks own distinct concerns with acyclic imports and React Compiler compilation:
  - `use-scratch-sync-hydration.ts`: cached-remount fresh-read gate, mount/access-flip/detach hydration lifecycle, `More → Refresh`, and shared `FreshRoadmapReads` / `readFreshRoadmap`.
  - `use-scratch-sync-refetches.ts`: edge-triggered `403`/`404` query invalidations/access rechecks and post-unconfirmed-save stale-cache refetches.
- All 6 resolved files are pruned from `apps/editor/eslint-suppressions.json`, with zero new entries in `apps/editor/build/lint-exceptions.test.ts` (`CHO-119` D7).
- Interface-change candidates logged: none.

### Scenario evidence

- [x] S1 — All six scratch-sync and domain modules pass complexity checks without changing public seams or PR #705's layout.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (the 6 target files pruned); `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs`, plus an acyclic import-graph check across `use-roadmap-scratch-sync.ts`, `scratch-sync-controller.ts` and `unsynced-changes.ts`.                                                                                                                                        |
| S1       | `scratch-sync-save.test.ts` (including test-first cancellation regressions after `resolveTags` and pre-save `writeScratch` settle), `scratch-sync-{hydration,writes,auth,lifecycle,tags,save-recovery,publication,snapshot-and-presence,policy,registry}.test.ts`, `unsynced-changes.test.ts`, `roadmap-detail-page-private-edits.test.tsx`, `roadmap-detail-page-draft-save.test.tsx`, `build/react-compiler-coverage.test.ts` and `build/lint-exceptions.test.ts`. |
