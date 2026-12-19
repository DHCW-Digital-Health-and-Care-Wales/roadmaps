# CHO-127: Deepen `RoadmapSnapshotPage`, `SnapshotHistoryPanel` and history panel positioning

- **Status**: Done — deepened `RoadmapSnapshotPage` (`useRoadmapSnapshotPageState`, `snapshot-status-panels`, `LoadedSnapshotView`), `SnapshotHistoryPanel` (`SnapshotHistoryBody`, `SnapshotHistoryList`) and `useHistoryPanelPosition` (`history-panel-geometry`) behind unchanged public seams with `100%` React Compiler coverage and pruned all three files from `apps/editor/eslint-suppressions.json`
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-015, ADR-018
- **Suggested model**: Opus — read-only snapshot viewing, filtered history panel rendering and sticky/viewport DOM geometry measurement effects
- **Delivered**: _(PR link in merge history)_

## Summary

The snapshot-viewing and history-panel slice (`STY-229`, `STY-188`, `STY-218`) introduced three high-complexity modules: `roadmap-snapshot-page.tsx` (`572` LOC, `cog 28`), `snapshot-history-panel.tsx` (`370` LOC, `cog 32`) and `use-history-panel-position.ts` (`357` LOC, `cog 17`, `depth 4`, `3` `useState` / `7` `useRef` / `5` `useEffect`). Done deepens all three behind their unchanged public component/hook interfaces with React Compiler-safe hooks, subcomponents and pure geometry helpers, and prunes them from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                      | Measurement                                                                       | Verdict                                                                                                             |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page.tsx`       | `RoadmapSnapshotPage` (`cog 28`, `572` LOC)                                       | Extract cohesive status/header/content sections and data-wiring helpers behind unchanged `RoadmapSnapshotPageProps` |
| `apps/editor/src/features/roadmaps/components/snapshot-history-panel.tsx` | `SnapshotHistoryPanel` (`cog 32`, `370` LOC)                                      | Extract focused filter/list/row/empty-error subcomponents behind unchanged `SnapshotHistoryPanelProps`              |
| `apps/editor/src/features/roadmaps/hooks/use-history-panel-position.ts`   | `useEffect` (`cog 17`, `depth 4`, `357` LOC, `3` states / `7` refs / `5` effects) | Extract pure layout/geometry calculation helpers and focused observer wiring behind unchanged hook signature        |

## Acceptance criteria

### S1: Snapshot viewing and history panel modules pass complexity checks with full React Compiler coverage

**Given** `roadmap-snapshot-page.tsx`, `snapshot-history-panel.tsx` and `use-history-panel-position.ts`
**When** all three modules are deepened into cohesive React Compiler-safe subcomponents, hooks and pure helpers (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** all 3 files are pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** `build/react-compiler-coverage.test.ts` passes with `100%` coverage, public component/hook seams remain unchanged, and focused Vitest suites (`roadmap-snapshot-page`, `snapshot-history-panel`, `use-history-panel-position` and `vitest related` for touched files) pass with zero regressions
**And** any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Changing snapshot URLs, history filter semantics, positioning behaviour or visible UI.

## Delivery

### Departures

- At `origin/main` (`779bca73`), `roadmap-snapshot-page.tsx` stood at `501` LOC (`RoadmapSnapshotPage` `cog 28`, down from `572` LOC at `3ac112410`), `snapshot-history-panel.tsx` at `370` LOC (`SnapshotHistoryPanel` `cog 32`), and `use-history-panel-position.ts` at `357` LOC (`useEffect` `cog 17`, `depth 4`) holding `2` `useState` / `6` `useRef` / `4` `useEffect` (shifted from the `3ac112410` note's `3` states / `7` refs / `5` effects). `use-history-panel-position.ts` uses `getBoundingClientRect` / `getComputedStyle` scroll-container and viewport visibility geometry checks rather than DOM observers, so the extraction separates pure DOM geometry helpers from arrival-position and pagination-focus hooks.

### Contract for dependents

- Public exports, prop interfaces and hook signatures remain unchanged (`CHO-119` D10):
  - `RoadmapSnapshotPageProps` and `RoadmapSnapshotPage` (`apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page.tsx`);
  - `SnapshotHistoryPanelProps` and `SnapshotHistoryPanel` (`apps/editor/src/features/roadmaps/components/snapshot-history-panel.tsx`);
  - `HistoryPanelPositionOptions` and `useHistoryPanelPosition` (`apps/editor/src/features/roadmaps/hooks/use-history-panel-position.ts`).
- `useHistoryPanelPosition` (`hooks/use-history-panel-position.ts`, `330` LOC, `maxCog 7`, `maxDepth 3`) delegates pure DOM scroll-container and viewport focus-target geometry to `hooks/history-panel-geometry.ts` (`131` LOC, `maxCog 9`, `maxDepth 2`, framework-free DOM helpers) and separates DOM attachment (`useHistoryPanelDom`), per-filter scroll persistence/restoration and arrival/show-all focus (`useHistoryReadingPosition`), and D15 pagination append focus/announcements (`useOlderVersionsFocus`) behind the unchanged returned API.
- `SnapshotHistoryPanel` (`components/snapshot-history-panel.tsx`, `230` LOC, `SnapshotHistoryPanel` `cog 1`, `maxCog 2`, `maxDepth 1`) retains dialog framing, header cue, filter segmented switch and event wiring, and delegates body states and loaded rows/pagination to two focused sibling components:
  - `components/snapshot-history-body.tsx` (`225` LOC, `maxCog 5`, `maxDepth 1`): `SnapshotHistoryBody` + private `NeverPublishedSelectionAlert`, `HistoryLoadingSkeleton`, `HistoryEmptyState` and early-return `HistoryContent` (replacing the 5-way chained ternary), taking `view`, `problem` and grouped `SnapshotHistoryPagination`.
  - `components/snapshot-history-list.tsx` (`130` LOC, `maxCog 4`, `maxDepth 1`): `SnapshotHistoryList`, `SnapshotHistoryPagination` + private `HistoryPaginationFooter` (`olderPageError` alert vs `Load older versions` control) rendering `SnapshotHistoryRow` entries with `snapshotTimePrecisions`.
- `RoadmapSnapshotPage` (`pages/roadmap-snapshot-page.tsx`, `149` LOC, `maxCog 12`, `maxDepth 1`) retains the route-state gate and preserved reconciliation keys (`${tenantSlug}/${resolvedRoadmap.id}` on `SnapshotHistoryPanel`, `${tenantSlug}/${resolvedRoadmap.id}/${loadedSnapshot.id}` on `LoadedSnapshotView`), delegating to three cohesive page-private modules under `pages/roadmap-snapshot/`:
  - `pages/roadmap-snapshot/use-roadmap-snapshot-page-state.ts` (`170` LOC, `maxCog 7`, `maxDepth 1`): coordinates `useRoadmap`, `useRoadmapSnapshot`, `useSnapshotHistoryPanel`, `useSnapshotExitCleanup`, auth/tenant-scoped `snapshotKeysFor` and `invalidateRoadmapSnapshotLists`, `cachedSnapshotMetadata` lookup for unreadable snapshots, and selective stale-read alert derivation (`buildStaleAlert`).
  - `pages/roadmap-snapshot/snapshot-status-panels.tsx` (`236` LOC, `maxCog 1`, `maxDepth 0`): `SnapshotConnectPrompt`, `SnapshotNotFoundPanel` (`3R1`), `SnapshotListErrorPanel`, `UnreadableSnapshotPanel` (`3R2`), `SnapshotLoadErrorPanel` (`3L5`) and `SnapshotLoadingSkeleton` (`3L1`).
  - `pages/roadmap-snapshot/loaded-snapshot-view.tsx` (`210` LOC, `maxCog 5`, `maxDepth 0`): `LoadedSnapshotView` + private `LoadedSnapshotNotices`, preserving banner arrival focus, read-only item grouping/navigation, assigned leads cue and `PublishVersionDialog` / `PublishVersionNotice` wiring.
- Cognitive complexity across all nine edited/added production modules sits well within the `15` cap (and depth `<= 3`) with zero new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts` (`CHO-119` D7), and all three target files are pruned from `apps/editor/eslint-suppressions.json` (`CHO-119` D5).
- Internal dependency graph across all nine cluster modules is strictly acyclic (verified across value, type-only and re-export edges) and respects `ADR-002` layer boundaries:
  1. Leaves (no edges into the cluster): `hooks/history-panel-geometry.ts`, `components/snapshot-history-list.tsx`, `pages/roadmap-snapshot/use-roadmap-snapshot-page-state.ts`, `pages/roadmap-snapshot/snapshot-status-panels.tsx`.
  2. `hooks/use-history-panel-position.ts` → `hooks/history-panel-geometry.ts`.
  3. `components/snapshot-history-body.tsx` → `components/snapshot-history-list.tsx`.
  4. `components/snapshot-history-panel.tsx` → `hooks/use-history-panel-position.ts`, `components/snapshot-history-body.tsx`.
  5. `pages/roadmap-snapshot/loaded-snapshot-view.tsx` → `pages/roadmap-snapshot/use-roadmap-snapshot-page-state.ts` (type-only `LoadedSnapshotStaleAlert`).
  6. `pages/roadmap-snapshot-page.tsx` → `components/snapshot-history-panel.tsx`, `pages/roadmap-snapshot/use-roadmap-snapshot-page-state.ts`, `pages/roadmap-snapshot/snapshot-status-panels.tsx`, `pages/roadmap-snapshot/loaded-snapshot-view.tsx`.
- Test parity: all six existing suites (`roadmap-snapshot-page.test.tsx` `18`, `roadmap-snapshot-page-publishing.test.tsx` `10`, `snapshot-history-panel.test.tsx` `9`, `snapshot-history-row.test.tsx` `7`, `history-panel-view.test.ts` `5`, `use-history-panel-position.test.tsx` `7`; `56/56` baseline and post-refactor) already sit on clean seams and pass intact with zero edits.
- Interface-change candidates (`CHO-119` D10): none — `RoadmapSnapshotPageProps` (`2` props), `SnapshotHistoryPanelProps` (`12` decoupled props) and `HistoryPanelPositionOptions` (`8` options) are already minimal and well-factored.

### Scenario evidence

- [x] S1 — Snapshot viewing and history panel modules pass complexity checks with full React Compiler coverage.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/editor/eslint-suppressions.json` (`roadmap-snapshot-page.tsx`, `snapshot-history-panel.tsx` and `use-history-panel-position.ts` pruned); `apps/editor/build/lint-exceptions.test.ts` (`4/4`); `apps/editor/build/react-compiler-coverage.test.ts` (`5/5`, `100%` coverage with zero bailouts); observed static checks (`pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check`, `pnpm test:docs`) and verified acyclic import graph across all 9 cluster modules. |
| S1       | Focused Vitest suites (`roadmap-snapshot-page.test.tsx` `18/18`, `roadmap-snapshot-page-publishing.test.tsx` `10/10`, `snapshot-history-panel.test.tsx` `9/9`, `snapshot-history-row.test.tsx` `7/7`, `history-panel-view.test.ts` `5/5`, `use-history-panel-position.test.tsx` `7/7`; `8` files / `65/65` tests with compiler-coverage and lint-exceptions), plus `vitest related` across `105` affected test files (`1,693/1,693`).                                                                              |
