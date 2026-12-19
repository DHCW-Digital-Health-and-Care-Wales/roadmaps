# CHO-124: Decompose `RoadmapPublishing` and save orchestration behind unchanged component and hook seams

- **Status**: Proposed — sub-chore of `CHO-119`: deepen `roadmap-publishing.tsx`, `use-publish.ts`, `use-controller-save.ts` and `publish-outcome-notice.tsx`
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

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D4, D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Reworking Google Sheets-only publishing (`use-published-state.ts`, `published-state-dialog.tsx`, `pending-bar.tsx`, `publish-dialog.tsx`).
- Touching `conflict-review-dialog.tsx` (`maxCog 7`) or `conflicts.ts` (`maxCog 9`), which are already cleanly structured (`CHO-119` Measurement).
- User-visible UI or copy changes.
