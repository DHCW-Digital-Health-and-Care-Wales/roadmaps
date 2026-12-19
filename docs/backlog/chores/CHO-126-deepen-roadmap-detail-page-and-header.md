# CHO-126: Deepen `RoadmapDetailPage` and `RoadmapHeader` via cohesive React Compiler-safe hooks and sections

- **Status**: Proposed — sub-chore of `CHO-119`: deepen the `#1` churn × complexity hotspot (`roadmap-detail-page.tsx`) and `roadmap-header.tsx`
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

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D4, D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- User-visible layout, focus, copy or styling changes (no screenshots required unless DOM/visual behaviour changes, which is out of scope).
- Reworking `roadmap-items.tsx` (`maxCog 5`, already clean).
