# CHO-125: Consolidate API publication review hook state transitions behind unchanged hook seams

- **Status**: Proposed — sub-chore of `CHO-119`: replace scattered `useState` flags across `useSnapshotPublicationReview`, `useUnpublishRoadmap` and `usePublishSnapshot` with cohesive state transitions
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-015, ADR-018, ADR-019
- **Suggested model**: Opus — three API-mode publication dialog hooks holding `30` `useState` calls with tenant write-hold, concurrency conflict and stale-read invariants
- **Delivered**: _(PR link in merge history)_

## Summary

Three sibling API-mode publication hooks introduced across `STY-187` and `STY-218` accumulate `30` independent `useState` calls (`use-snapshot-publication-review.ts` has `14` states and `cog 21`; `use-unpublish-roadmap.ts` has `9` states at `415` LOC; `use-publish-snapshot.ts` has `7` states at `280` LOC) managing parallel dialog open/confirm/conflict/recheck/expired/notice transitions. Done consolidates their internal state transitions (e.g. explicit `useReducer` / pure transition helpers and shared modal-settlement patterns where genuinely cohesive) behind each hook's unchanged public interface, preserves React Compiler coverage, and prunes `use-snapshot-publication-review.ts` from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                           | Measurement                                                                                          | Verdict                                                                                                                              |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.ts` | `useSnapshotPublicationReview` (`cog 21`, `541` LOC, `14` `useState` calls)                          | Consolidate dialog/conflict/recheck/notice state into explicit reducer/transitions behind unchanged `SnapshotPublicationReviewState` |
| `apps/editor/src/features/roadmaps/editing/use-unpublish-roadmap.ts`           | `415` LOC, `maxCog 13`, `9` `useState` calls (intelligently selected sub-15 target per `CHO-119` D6) | Consolidate scattered dialog/notice/write state transitions behind unchanged `UnpublishRoadmapState`                                 |
| `apps/editor/src/features/roadmaps/editing/use-publish-snapshot.ts`            | `280` LOC, `maxCog 10`, `7` `useState` calls (intelligently selected sub-15 target per `CHO-119` D6) | Consolidate scattered dialog/notice/write state transitions behind unchanged `PublishSnapshotState`                                  |

## Acceptance criteria

### S1: All three API publication hooks consolidate internal state transitions without changing public seams

**Given** `use-snapshot-publication-review.ts`, `use-unpublish-roadmap.ts` and `use-publish-snapshot.ts`
**When** each hook's scattered `useState` variables and async transition branches are consolidated into explicit pure transition helpers or `useReducer` state machines (sharing common mechanics only where deletion would duplicate real logic — no shallow wrapper per `codebase-design`; leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** `use-snapshot-publication-review.ts` is pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic, and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** `build/react-compiler-coverage.test.ts` passes with `100%` coverage (no `useMemo`/`useCallback`, no hookless `use*`), every exported hook return shape and tenant write-hold / auth-scope / conflict / stale-latest invariant remains unchanged, and focused suites (`use-snapshot-publication-review`, `use-unpublish-roadmap`, `use-publish-snapshot`, `roadmap-snapshot-page` and `vitest related` for touched files) pass with zero regressions
**And** any worthwhile interface-change candidate is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here (`CHO-119` D10).

## Decisions

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Touching Google Sheets `use-published-state.ts` (excluded per `CHO-119` D4).
- Changing `SnapshotPublicationReviewState`, `UnpublishRoadmapState` or `PublishSnapshotState` public interfaces (log any better seam in `CHO-119`).
