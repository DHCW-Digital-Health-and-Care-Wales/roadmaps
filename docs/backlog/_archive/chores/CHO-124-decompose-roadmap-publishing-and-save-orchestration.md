# CHO-124: Decompose `RoadmapPublishing` and save orchestration behind unchanged component and hook seams

- **Status**: Done — decomposed `RoadmapPublishing` into three React Compiler-safe hooks and local subcomponents, isolated the retiring Google Sheets publish path in `sheets-publish.ts` with seam-matched `usePublish` tests, refactored `useControllerSave` and `PublishOutcomeNotice` cleanly, and pruned all four files from `apps/editor/eslint-suppressions.json`
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-008, ADR-010, ADR-015, ADR-018
- **Suggested model**: Opus — highest-density React publishing/save orchestration with focus management, write-hold settlement and dual API/Sheets mode boundaries
- **Delivered**: _(PR link in merge history)_

## Summary

The publishing/save UI cluster holds three of the repository's top 10 churn × complexity hotspots: `roadmap-publishing.tsx` (`711` LOC, `cog 31`, `11` `useState` / `14` `useRef` / `4` `useEffect`, `#3` hotspot), `use-publish.ts` (`325` LOC, `cog 31`, `#4` hotspot, `1,107`-line test), `use-controller-save.ts` (`355` LOC, `cog 30`) and `publish-outcome-notice.tsx` (`277` LOC, `cog 29`, `#9` hotspot). Done deepens `RoadmapPublishing` into cohesive React Compiler-safe hooks and subcomponents, cleanly isolates the API save path from the retiring Sheets branch in `use-publish.ts`, refactors `use-controller-save.ts` and `publish-outcome-notice.tsx` cleanly, preserves all public props/hook interfaces and `!draftMode` Sheets wiring untouched, and prunes all four files from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                   | Measurement                                                                                                    | Verdict                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/editor/src/features/roadmaps/editing/roadmap-publishing.tsx`     | `RoadmapPublishing` (`cog 31`, `711` LOC, `11` states / `14` refs / `4` effects, `18/8` commits, `#3` hotspot) | Deepen into cohesive React Compiler-safe hooks/subcomponents (e.g. discard flow, draft-save dialog state, notice/focus orchestration) behind unchanged `RoadmapPublishingProps`; leave `!draftMode` Sheets wiring intact |
| `apps/editor/src/features/roadmaps/editing/use-publish.ts`             | Returned callback (`cog 31`, `325` LOC, `14/8` commits, `#4` hotspot; `use-publish.test.tsx` `1,107` LOC)      | Isolate API controller-save flow cleanly from the retiring Sheets branch (do not invest in reworking Sheets internals beyond clean separation)                                                                           |
| `apps/editor/src/features/roadmaps/editing/use-controller-save.ts`     | Returned callback (`cog 30`, `355` LOC)                                                                        | Extract focused settlement and outcome-mapping helpers                                                                                                                                                                   |
| `apps/editor/src/features/roadmaps/editing/publish-outcome-notice.tsx` | Inline IIFE `content` (`cog 29`, `277` LOC, `12/7` commits, `#9` hotspot)                                      | Replace the inline IIFE with named content builders/subcomponents                                                                                                                                                        |

## Acceptance criteria

### S1: Publishing and save orchestration modules are cleanly deepened without behaviour or interface changes

**Given** the 4 modules listed in Measurement and the Sheets exclusion rule (`CHO-119` D4, D6, D10)
**When** `RoadmapPublishing` is decomposed into cohesive React Compiler-safe hooks and subcomponents, `use-publish.ts` cleanly separates its API flow from its retiring Sheets branch, and `use-controller-save.ts` and `publish-outcome-notice.tsx` are refactored cleanly (leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** all 4 files are pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** `build/react-compiler-coverage.test.ts` passes with `100%` coverage (no `useMemo`/`useCallback`, no hookless `use*`), public props/hook interfaces and `!draftMode` Sheets behaviour remain unchanged, and focused Vitest suites (`use-publish`, `use-controller-save`, `publish-outcome-notice`, `roadmap-detail-page-draft-save`, `roadmap-detail-page-publish-dialog` and `vitest related` for touched files) pass with zero regressions
**And** if `use-publish.ts` or `roadmap-publishing.tsx` splits into submodules whose paired test file benefits from a seam-matched split, case parity is verified in Delivery; any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing interfaces here.

## Decisions

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D4, D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Reworking Google Sheets-only publishing (`use-published-state.ts`, `published-state-dialog.tsx`, `pending-bar.tsx`, `publish-dialog.tsx`).
- Touching `conflict-review-dialog.tsx` (`maxCog 7`) or `conflicts.ts` (`maxCog 9`), which are already cleanly structured (`CHO-119` Measurement).
- User-visible UI or copy changes.

## Delivery

### Departures

None. Baseline count note: the carried-over Summary and Measurement table record `11` `useState`, `14` `useRef` and `4` `useEffect` for `roadmap-publishing.tsx` (matching grep counts including the `import` line); at base (`3eae4e9b59`), the component body held `10` `useState`, `13` `useRef` and `3` `useEffect` calls.

### Measurements

Baseline at `3eae4e9b59cd851ed819888cbcbfb0a996d5377d`:

| Area                         | Before                                                                  | After                                                                                                                                                                                                                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roadmap-publishing.tsx`     | `711` LOC, `cog 31` (`10` `useState`, `13` `useRef`, `3` `useEffect`)   | `552` LOC (`maxCog 9`, `maxDepth 1`; `0` `useState`, `7` `useRef`, `0` `useEffect`) over 3 cohesive hooks: `use-publishing-notices.ts` (`209` LOC, `maxCog 3`), `use-publish-confirmation.ts` (`236` LOC, `maxCog 5`), `use-roadmap-discard.ts` (`193` LOC, `maxCog 8`, `maxDepth 3`) |
| `use-publish.ts`             | `325` LOC, `cog 31`                                                     | `286` LOC (`maxCog 7`, `maxDepth 1`) owning API draft-save orchestration + isolated `sheets-publish.ts` (`150` LOC, `maxCog 9`, `maxDepth 2`) retiring in `EPC-028`                                                                                                                   |
| `use-controller-save.ts`     | `355` LOC, `cog 30`                                                     | `442` LOC (`maxCog 5`, `maxDepth 1`) with focused module-private settlement and outcome-mapping helpers around `SaveRunContext`                                                                                                                                                       |
| `publish-outcome-notice.tsx` | `277` LOC, `cog 29` (inline IIFE `content`)                             | `337` LOC (`maxCog 4`, `maxDepth 2`) with named content builders (`draftPublishedLine`, `buildPublishedContent`, `buildFailedContent`, `buildNoticeContent`)                                                                                                                          |
| `use-publish` tests          | `1,107` LOC in one file (`22` describe/it blocks → `29` expanded cases) | Split along the Sheets/API seam into `use-publish.test.tsx` (`360` LOC, `18` cases) and `use-publish-draft-save.test.tsx` (`747` LOC, `11` cases) sharing `testing/publish-fixtures.ts` (`28` LOC); exact `22`-block / `29`-case 1:1 title parity                                     |
| Suppressions                 | `4` entries in `apps/editor/eslint-suppressions.json`                   | All `4` pruned (`0` new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts`, `CHO-119` D7)                                                                                                                                                                               |

### Contract for dependents

- All public exports and signatures remain unchanged (`CHO-119` D10): `RoadmapPublishingProps` and `RoadmapPublishing` (`roadmap-publishing.tsx`), `usePublish` (`use-publish.ts`), `CURRENT_TEXT`, `ControllerSaveRequest`, `ControllerSaveResult` and `useControllerSave` (`use-controller-save.ts`), and `PublishOutcomeNoticeProps` and `PublishOutcomeNotice` (`publish-outcome-notice.tsx`). `!draftMode` Google Sheets wiring and behaviour remain untouched (`CHO-119` D4).
- Internal dependency graph across all 8 production modules is strictly acyclic (`0` cycles across value, type-only and re-export edges) and respects `ADR-002` layer boundaries:
  1. Leaves (no edges into the cluster): `publish-outcome-notice.tsx`, `use-controller-save.ts`, `sheets-publish.ts`, `use-publishing-notices.ts`, `use-roadmap-discard.ts`.
  2. `use-publish.ts` → `sheets-publish.ts`, `use-controller-save.ts`.
  3. `use-publish-confirmation.ts` → `use-publish.ts`.
  4. `roadmap-publishing.tsx` → `publish-outcome-notice.tsx`, `use-publish-confirmation.ts`, `use-publishing-notices.ts`, `use-roadmap-discard.ts`.
- `sheets-publish.ts` isolates the retiring Google Sheets publish path (`runSheetsPublish`) so `EPC-028` can delete it and remove the `controller === null` fallback in `use-publish.ts` without touching API draft-save orchestration.
- Every non-test editor source file compiles under React Compiler with zero bailouts (`build/react-compiler-coverage.test.ts`, no `useMemo`/`useCallback`, no hookless `use*`).
- Interface-change candidates logged: none.

### Scenario evidence

- [x] S1 — Publishing and save orchestration modules are cleanly deepened without behaviour or interface changes.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (the 4 target files pruned); `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` (zero errors, zero warnings); acyclic import-graph and per-module complexity check (`maxCog ≤ 9`, `maxDepth ≤ 3`, `0` cycles).                                                                                                                                                               |
| S1       | `use-publish.test.tsx` (`18`), `use-publish-draft-save.test.tsx` (`11`, verified `22/22` block and `29/29` case parity against baseline), `use-controller-save.test.tsx` (`9`), `publish-outcome-notice.test.tsx` (`5`), `roadmap-detail-page-draft-save.test.tsx` (`16`), `roadmap-detail-page-publish-dialog.test.tsx` (`7`), `build/react-compiler-coverage.test.ts` (`5`, `100%` coverage), `build/lint-exceptions.test.ts` (`4`) and `vitest related` (`105` files, `1,689` tests). |
