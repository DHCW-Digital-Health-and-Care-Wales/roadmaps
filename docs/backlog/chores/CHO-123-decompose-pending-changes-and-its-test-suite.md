# CHO-123: Decompose `pending-changes.ts` behind its facade and split its test suite along the new seams

- **Status**: Proposed — sub-chore of `CHO-119`: PR #705-style facade decomposition of `pending-changes.ts` and seam-matched split of `pending-changes.test.ts`
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Parent**: CHO-119
- **Depends on**: CHO-121
- **Binding ADRs**: ADR-002, ADR-006, ADR-012, ADR-014, ADR-015
- **Suggested model**: Opus — high-churn core editing rules (reconciliation, save-undo rebasing, orphan pruning and read-back settlement) requiring exact behavioural parity
- **Delivered**: _(PR link in merge history)_

## Summary

`apps/editor/src/features/roadmaps/editing/pending-changes.ts` (`963` LOC, `cog 32`, `depth 4`, `24` commits / `8` recent) is the `#2` churn × complexity hotspot in the repository, backed by a monolithic `1,633`-line test file (`pending-changes.test.ts`). Done decomposes `pending-changes.ts` behind its existing public facade into cohesive internal submodules (following PR #705's precedent), splits `pending-changes.test.ts` along the new seams with verified 1:1 case parity, preserves every public export and editing invariant, and prunes `pending-changes.ts` from `apps/editor/eslint-suppressions.json`.

## Measurement

At commit `3ac112410`:

| Area                                                                | Measurement                                                                                        | Verdict                                                                                                                                                                              |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/editor/src/features/roadmaps/editing/pending-changes.ts`      | `963` LOC, `recordUserSaveUndos` (`cog 32`, `depth 4`), `24/8` commits (`score 768`, `#2` hotspot) | Decompose behind thin `pending-changes.ts` facade into cohesive internal submodules (e.g. field/item edits, reconciliation & settlement, save-undo recording, summaries/shown state) |
| `apps/editor/src/features/roadmaps/editing/pending-changes.test.ts` | `1,633` LOC in one file                                                                            | Split into focused per-concern suites matching the decomposed seams, testing through the public facade with verified case parity                                                     |

## Acceptance criteria

### S1: `pending-changes.ts` is cleanly decomposed behind its existing public facade

**Given** `apps/editor/src/features/roadmaps/editing/pending-changes.ts` and its callers
**When** its responsibilities are decomposed into cohesive internal modules behind `pending-changes.ts` (preserving every exported symbol and type signature per `CHO-119` D10, and leaving any genuinely clearer function `> 15` only via a reasoned `ALLOWED` entry in `apps/editor/build/lint-exceptions.test.ts` per `CHO-119` D7)
**Then** `pending-changes.ts` is pruned from `apps/editor/eslint-suppressions.json`, the internal import graph is acyclic (verified in Delivery), and `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs` pass with zero warnings
**And** any worthwhile interface-change candidate found during decomposition is logged in `CHO-119` (`## Interface-change candidates`) and Delivery without changing public interfaces here.

### S2: `pending-changes.test.ts` is split along the new seams with full case parity

**Given** the `1,633`-line `pending-changes.test.ts`
**When** it is split into focused test suites aligned to the decomposed concerns with shared test helpers (`docs/operations/testing-standards.md`), exercising the public facade
**Then** every existing test block and expanded case is preserved (count verified against baseline in Delivery), and all split suites plus `vitest related` for touched files pass with zero regressions.

## Decisions

- Inherits [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Changing `pending-changes-store.ts` (`424` LOC, `maxCog 9`; already cohesive and clean per `CHO-119` Measurement) or `conflicts.ts` (`maxCog 9`).
- Changing any exported function signature or `RoadmapChanges` contract (log any better seam in `CHO-119`).
