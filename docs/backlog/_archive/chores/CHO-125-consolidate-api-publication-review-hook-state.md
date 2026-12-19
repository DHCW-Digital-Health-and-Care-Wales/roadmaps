# CHO-125: Consolidate API publication review hook state transitions behind unchanged hook seams

- **Status**: Done — consolidated all three API publication hooks (`useSnapshotPublicationReview`, `useUnpublishRoadmap`, `usePublishSnapshot`) onto explicit pure `useReducer` state machines with cohesive shared helpers (`publication-dialog-scope.ts`, `settle-publication-write.ts`, `publish-snapshot-write.ts`), preserving public seams and `100%` React Compiler coverage, and pruned `use-snapshot-publication-review.ts` from `apps/editor/eslint-suppressions.json`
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

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Touching Google Sheets `use-published-state.ts` (excluded per `CHO-119` D4).
- Changing `SnapshotPublicationReviewState`, `UnpublishRoadmapState` or `PublishSnapshotState` public interfaces (log any better seam in `CHO-119`).

## Delivery

### Departures

- At `origin/main` (`321574715`), the three hooks held `27` `useState` calls (`13` in `use-snapshot-publication-review.ts`, `8` in `use-unpublish-roadmap.ts`, `6` in `use-publish-snapshot.ts`), slightly below the `30` counted at `3ac112410`; all `27` were consolidated into `3` explicit `useReducer` state machines (one per hook).

### Contract for dependents

- Public exports and signatures remain unchanged (`CHO-119` D10):
  - `SnapshotPublishNoticeOutcome`, `SnapshotPublicationReviewState` and `useSnapshotPublicationReview` (`use-snapshot-publication-review.ts`);
  - `UnpublishRoadmapState` and `useUnpublishRoadmap` (`use-unpublish-roadmap.ts`);
  - `PublishSnapshotState` and `usePublishSnapshot` (`use-publish-snapshot.ts`).
- Shared publication mechanics are separated into three single-concept modules:
  - `publication-dialog-scope.ts`: `PublicationDialogSettlement` (`"close" | "keep-open" | "expired"`), `PublicationControllerScope`, `isSameControllerScope`, `ScopedPublicationNotice` and pure `retainPublicationNotice`;
  - `settle-publication-write.ts`: `SettledPublicationWrite` and `createPublicationSettler` (cache patching under server-timestamp precedence via `patchListed`, write settlement, read-back `WriteHold` and shared failure tail);
  - `publish-snapshot-write.ts`: `executePublishSnapshotWrite` (shared `POST …/publish` execution and outcome routing for `useSnapshotPublicationReview` and `usePublishSnapshot`).
- Every hook keeps its own strictly pure reducer and idempotent render-time reconciliation function (`reviewReducer`/`reconcileReviewState`, `unpublishReducer`/`reconcileUnpublishState`, `publishSnapshotReducer`/`reconcilePublishSnapshotState`), pre-evaluating `noticeLetGo` in render and preserving dialog closing-animation state (`trigger`, `asked`, `expectedPublishedSnapshotId`), start-bound tenant/person `RoadmapWriteScope` (`scope.letGo()`), same-session `403` forbidden-notice retention, `3R3` expired-session recheck without auto-submit, `3W1`/`3W4`/already-published conflict handling, `3R2` unreadable snapshot guard, `3W2` lost-answer write holds, and server-timestamp publication precedence (`D6`).
- Cognitive complexity across all six edited/added production modules is well within the `15` cap (with zero new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7):
  - `publication-dialog-scope.ts`: `maxCog 3`
  - `settle-publication-write.ts`: `maxCog 2`
  - `publish-snapshot-write.ts`: `maxCog 2`
  - `use-snapshot-publication-review.ts`: `maxCog 12` (down from `21`; pruned from `apps/editor/eslint-suppressions.json`)
  - `use-unpublish-roadmap.ts`: `maxCog 8` (down from `13`)
  - `use-publish-snapshot.ts`: `maxCog 6` (down from `10`)
- Internal dependency graph across the eight API publication editing modules is acyclic (verified across value, type-only and re-export edges) and respects `ADR-002` layer boundaries:
  1. Leaves (no edges into the cluster): `publication-dialog-scope.ts`, `settle-publication-write.ts`, `use-publication-recheck.ts`.
  2. `publish-snapshot-write.ts` → `publication-dialog-scope.ts`, `settle-publication-write.ts`.
  3. `use-snapshot-private-edits.ts` → `use-publication-recheck.ts`.
  4. `use-snapshot-publication-review.ts` → `publication-dialog-scope.ts`, `publish-snapshot-write.ts`, `use-publication-recheck.ts`, `use-snapshot-private-edits.ts`.
  5. `use-unpublish-roadmap.ts` → `publication-dialog-scope.ts`, `settle-publication-write.ts`, `use-publication-recheck.ts`.
  6. `use-publish-snapshot.ts` → `publication-dialog-scope.ts`, `publish-snapshot-write.ts`.
- All baseline test cases stayed intact without splitting, and two targeted `ADR-018`/`ADR-019` person- and permission-isolation tests were added to both `use-snapshot-publication-review.test.tsx` (`14 → 16`) and `use-unpublish-roadmap.test.tsx` (`10 → 12`) following Round 1 security review (`61` focused hook/page tests total, plus `1,693` tests across `105` files in `vitest related`).
- Google Sheets `use-published-state.ts` was untouched (`CHO-119` D4).
- Interface-change candidates logged: none.

### Scenario evidence

- [x] S1 — All three API publication hooks consolidate internal state transitions without changing public seams.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/eslint-suppressions.json` (`use-snapshot-publication-review.ts` pruned); `apps/editor/build/lint-exceptions.test.ts` (`allows only the listed exceptions`); `apps/editor/build/react-compiler-coverage.test.ts` (`compiles every non-test editor source file with zero bailouts`); observed static checks (`pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check`, `pnpm test:docs`) and acyclic import-graph check. |
| S1       | `apps/editor/src/features/roadmaps/editing/use-snapshot-publication-review.test.tsx` (`16/16`), `use-unpublish-roadmap.test.tsx` (`12/12`), `use-publish-snapshot.test.tsx` (`5/5`), `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page.test.tsx` (`18/18`), `roadmap-snapshot-page-publishing.test.tsx` (`10/10`), and `vitest related` across `105` test files (`1,693/1,693`).                                                                                 |
