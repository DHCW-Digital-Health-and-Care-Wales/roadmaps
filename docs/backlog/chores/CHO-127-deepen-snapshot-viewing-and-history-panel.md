# CHO-127: Deepen `RoadmapSnapshotPage`, `SnapshotHistoryPanel` and history panel positioning

- **Status**: Proposed — sub-chore of `CHO-119`: deepen `roadmap-snapshot-page.tsx`, `snapshot-history-panel.tsx` and `use-history-panel-position.ts`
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

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Changing snapshot URLs, history filter semantics, positioning behaviour or visible UI.
