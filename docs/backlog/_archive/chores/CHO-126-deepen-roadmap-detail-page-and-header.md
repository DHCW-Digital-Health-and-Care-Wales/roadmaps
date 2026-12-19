# CHO-126: Deepen `RoadmapDetailPage` and `RoadmapHeader` via cohesive React Compiler-safe hooks and sections

- **Status**: Done — deepened `RoadmapDetailPage` (`useRoadmapViewState`, `useRoadmapPublicationControls`, `RoadmapItemsArea`) and `RoadmapHeader` (`RoadmapHeaderControls`, `RoadmapHeaderDetails`) behind unchanged public props with `100%` React Compiler coverage and pruned both files from `apps/editor/eslint-suppressions.json`
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-015, ADR-018
- **Suggested model**: Opus — `#1` churn hotspot coordinating queries, focus return refs, editing holds, sticky header actions and dual-mode presentation
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx` (`653` LOC, `cog 18`, `49` commits / `24` recent) is the `#1` churn × complexity hotspot in the codebase (`score 882`), and its paired `components/roadmap-header.tsx` (`396` LOC, `cog 25`, `14/14` commits) is `#8` (`score 350`). `RoadmapView` coordinates 25+ hooks, 8 focus refs, query refreshes, panel state, header triggers and publishing wiring in one function. Done deepens `RoadmapDetailPage` and `RoadmapHeader` into cohesive React Compiler-safe hooks and sections behind unchanged component props, preserves all focus-return, accessibility and dual-mode invariants, and prunes both files from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                              | Measurement                                                                               | Verdict                                                                                                                                                                          |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx` | `RoadmapView` (`cog 18`, `653` LOC, `8` refs, `49/24` commits, `score 882`, `#1` hotspot) | Extract cohesive React Compiler-safe hooks/sections (e.g. header publication-action derivation, refresh/navigation wiring, layout sections) behind unchanged `RoadmapDetailPage` |
| `apps/editor/src/features/roadmaps/components/roadmap-header.tsx` | Sticky render callback (`cog 25`, `396` LOC, `14/14` commits, `score 350`, `#8` hotspot)  | Extract focused sticky/unstuck header action & status subcomponents behind unchanged `RoadmapHeaderProps`                                                                        |

## Acceptance criteria

### S1: `RoadmapDetailPage` and `RoadmapHeader` are cleanly deepened with full React Compiler coverage

**Given** `roadmap-detail-page.tsx` and `roadmap-header.tsx`
**When** both modules are decomposed into cohesive React Compiler-safe hooks and subcomponents behind unchanged `RoadmapDetailPageProps` and `RoadmapHeaderProps` (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7, and leaving Sheets-only wiring untouched beyond preserving behaviour per `CHO-119` D4)
**Then** both files are pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** `build/react-compiler-coverage.test.ts` passes with `100%` coverage (no `useMemo`/`useCallback`, no hookless `use*`), and focused page/header suites (`roadmap-header.test.tsx`, `roadmap-detail-page*.test.tsx` and `vitest related` for touched files) pass with zero regressions
**And** any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D4, D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- User-visible layout, focus, copy or styling changes (no screenshots required unless DOM/visual behaviour changes, which is out of scope).
- Reworking `roadmap-items.tsx` (`maxCog 5`, already clean).

## Delivery

### Departures

- At `origin/main` (`8e1fe947`), `roadmap-detail-page.tsx` stood at `656` LOC (`RoadmapView` `cog 19`, `7` refs) and `roadmap-header.tsx` at `406` LOC (sticky render callback `cog 25`), slightly shifted from the `3ac112410` snapshot (`653` LOC / `cog 18` and `396` LOC / `cog 25`).

### Contract for dependents

- Public exports and prop interfaces remain unchanged (`CHO-119` D10):
  - `RoadmapDetailPageProps` and `RoadmapDetailPage` (`apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx`);
  - `RoadmapHeaderProps` and `RoadmapHeader` (`apps/editor/src/features/roadmaps/components/roadmap-header.tsx`).
- `RoadmapHeader` keeps `LAYOUT_CLASSES` and responsive/sticky grid assembly in `roadmap-header.tsx` (`298` LOC, sticky callback `cog 1`, `maxCog 2`) and delegates to two focused sibling components under unchanged React reconciliation keys (`key="controls"` and `key="details"`):
  - `components/roadmap-header-controls.tsx` (`175` LOC, `maxCog 10`): `RoadmapHeaderControls` + private `useFocusHandOff` and `moreMenuPublishedState`, owning the action strip (`AddItemButton`, `RoadmapMoreMenu` / `RefreshButton` read-only swap with focus hand-off, and narrow-width `JumpToMenu` + `ItemsViewSwitch`).
  - `components/roadmap-header-details.tsx` (`129` LOC, `maxCog 5`): `RoadmapHeaderDetails` + private `publicationStatusAction` and `joinSlotActions`, owning `LEFT_OUT` sticky hiding and Design `3A` `PublicationStatus` trailing action assembly.
- `RoadmapDetailPage` keeps its route gate (`RoadmapDetail`) and page composition (`RoadmapView`, `cog 4`; file `421` LOC, `maxCog 11`) in `roadmap-detail-page.tsx` and delegates to three cohesive page-private modules under `pages/roadmap-detail/`:
  - `pages/roadmap-detail/use-roadmap-view-state.ts` (`121` LOC, `maxCog 3`): coordinates roadmap queries (`items`, `organisations`, `lists`, `leads`, `changes`), the private-edit scratch-sync controller (`useRoadmapScratchSync`, supplying `editingHold` and `draftMode`), derived `shown`/`pageItems`/`groups`/`placementsShown`/`fetching`, and full-page `refresh()` with auth/tenant-scoped snapshot invalidation (`JOIN_READ`).
  - `pages/roadmap-detail/use-roadmap-publication-controls.tsx` (`187` LOC, `maxCog 7`): derives `headerPublishedState` (API unpublished -> open latest snapshot, API published -> `unpublishRoadmap.headerTrigger`, Sheets -> `sheetsPublishedState`), builds the Design `3A` header action slots (`publicationActions`, `publishLatestAction`, `historyAction`), owns the four header snapshot-return trigger refs wired through `useDraftSnapshotReturn`, and exposes `historyPanel` and `selectHistorySnapshot` from which `RoadmapView` renders `SnapshotHistoryPanel`.
  - `pages/roadmap-detail/roadmap-items-area.tsx` (`91` LOC, `maxCog 7`): `RoadmapItemsArea` loaded/stale-alert/gone/expired/error/skeleton states.
- `use-published-state.ts` (`EPC-028`) is untouched; the `usePublishedState` hook is called only by `roadmap-detail-page.tsx` (passing `sheetsPublishedState: PublishedStateTrigger` into `useRoadmapPublicationControls`, marked with `EPC-028` comments; `PublishedState` types remain imported by `editing/published-state-dialog.tsx`, `editing/published-state-notice.tsx` and `editing/roadmap-publishing.tsx`; `CHO-119` D4).
- Cognitive complexity across all seven edited/added production modules sits well within the `15` cap with zero new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts` (`CHO-119` D7), and both target files are pruned from `apps/editor/eslint-suppressions.json`.
- Internal dependency graph across all seven modules is strictly acyclic (verified across value, type-only and re-export edges) and respects `ADR-002` layer boundaries:
  1. Leaves (no edges into the cluster): `components/roadmap-header-controls.tsx`, `components/roadmap-header-details.tsx`, `pages/roadmap-detail/use-roadmap-view-state.ts`, `pages/roadmap-detail/use-roadmap-publication-controls.tsx`, `pages/roadmap-detail/roadmap-items-area.tsx`.
  2. `components/roadmap-header.tsx` → `components/roadmap-header-controls.tsx`, `components/roadmap-header-details.tsx`.
  3. `pages/roadmap-detail-page.tsx` → `components/roadmap-header.tsx`, `pages/roadmap-detail/use-roadmap-view-state.ts`, `pages/roadmap-detail/use-roadmap-publication-controls.tsx`, `pages/roadmap-detail/roadmap-items-area.tsx`.
- Test suites required no split (`roadmap-header.test.tsx` and the 31 existing `roadmap-detail-page*.test.tsx` files already sit on clean seams and pass intact with zero edits).
- Interface-change candidate logged (also appended to `CHO-119` `## Interface-change candidates`, `CHO-119` D10):
  - **CHO-126 — `apps/editor/src/features/roadmaps/components/roadmap-header.tsx`**: `RoadmapHeaderProps` takes 22 flat props (including 6 publication-status props and 7 header-action props re-threaded individually into `RoadmapHeaderControls` and `RoadmapHeaderDetails`, repeating types without their JSDoc) -> declare cohesive `publication` and `actions` prop types once beside the child components and compose `RoadmapHeaderProps` from them; trims the public surface from 22 flat props to ~9 cohesive props, lets `useRoadmapPublicationControls` feed `publication` directly without 5-prop forwarding, and eliminates duplicated prop declarations and double-destructuring across the header cluster while keeping imports acyclic.

### Scenario evidence

- [x] S1 — `RoadmapDetailPage` and `RoadmapHeader` are cleanly deepened with full React Compiler coverage.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (`roadmap-detail-page.tsx` and `roadmap-header.tsx` pruned); `apps/editor/build/lint-exceptions.test.ts` (`4/4`); `apps/editor/build/react-compiler-coverage.test.ts` (`5/5`, `100%` coverage with zero bailouts); observed static checks (`pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check`, `pnpm test:docs`) and verified acyclic import graph across all 7 cluster modules. |
| S1       | `apps/editor/src/features/roadmaps/components/roadmap-header.test.tsx` (`10/10`), all 31 `apps/editor/src/features/roadmaps/pages/roadmap-detail-page*.test.tsx` suites (`666/666`; `34` files / `685/685` tests including compiler-coverage and lint-exceptions), and `vitest related` across `106` test files (`1,703/1,703`).                                                                                                                                        |
