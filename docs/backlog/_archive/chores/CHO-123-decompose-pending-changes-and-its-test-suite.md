# CHO-123: Decompose `pending-changes.ts` behind its facade and split its test suite along the new seams

- **Status**: Done — decomposed `pending-changes.ts` behind its facade into 7 acyclic internal modules, split `pending-changes.test.ts` into 5 focused suites with 87/87 case parity, and pruned `pending-changes.ts` from `apps/editor/eslint-suppressions.json`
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

- Inherits [CHO-119](../../chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) D5, D6, D7 and D10 (owner, 2026-12-19, grilling).

## Out of scope

- Changing `pending-changes-store.ts` (`424` LOC, `maxCog 9`; already cohesive and clean per `CHO-119` Measurement) or `conflicts.ts` (`maxCog 9`).
- Changing any exported function signature or `RoadmapChanges` contract (log any better seam in `CHO-119`).

## Delivery

### Departures

None.

### Measurements

Baseline at `0e3b9b63fd64d593a1fdd4a22d9b4523e036dfaa`:

| Area                    | Before                                                                 | After                                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending-changes.ts`    | `963` LOC; `recordUserSaveUndos` at `cog 32`, `depth 4` (`29` exports) | `66`-line thin facade preserving all `29` exports (`4` types + `25` functions) over `7` internal modules (`1,071` LOC total, `28`–`272` LOC each; every function `cog ≤ 10`, `depth ≤ 3`) |
| `pending-changes` tests | `1,633` LOC in one file (`69` `it`/`it.each` blocks → `87` cases)      | `1,693` LOC across `5` focused suites (`159`–`405` LOC each) plus a `9`-line shared fixture (`testing/pending-changes-fixtures.ts`); exact `69`-block / `87`-case 1:1 parity              |
| Suppressions            | `1` entry in `apps/editor/eslint-suppressions.json`                    | Pruned (`0` entries for `pending-changes.ts`, `0` new `ALLOWED` entries in `apps/editor/build/lint-exceptions.test.ts`)                                                                   |

### Contract for dependents

- Keep importing from `apps/editor/src/features/roadmaps/editing/pending-changes.ts`. All `29` public exports (`RoadmapValues`, `SinceOpened`, `ReverseEdits`, `ChangedPart`, and all `25` functions) and `RoadmapChanges` contracts remain unchanged (`CHO-119` D10); `pending-changes-store.ts` and `conflicts.ts` are untouched.
- Internal submodules under `apps/editor/src/features/roadmaps/editing/pending-changes/` follow a strict acyclic dependency order (verified by full value, type-only and re-export graph traversal — `0` cycles):
  1. `fields.ts` (`28` LOC) → `domain/` only (`FieldChanges`, `isEmpty`, `pendingValues`, `changedItemFields`).
  2. `edits.ts` (`127` LOC) → `domain/`, `fields.ts` (`editRoadmap`, `editItem`, `undoRoadmap`, `undoItem`, `RoadmapValues`, `SinceOpened`).
  3. `shown.ts` (`169` LOC) → `domain/`, `../../hooks/use-roadmap-lists` (type-only), `fields.ts` (`applyRoadmapChanges`, `applyItemChanges`, `blankItem`, `shownNewItem`).
  4. `reconcile.ts` (`272` LOC) → `domain/`, `fields.ts` (`matchItemChanges`, `matchRemovals`, `reconcileRoadmap`, `reconcileItems`, `pruneOrphanItemEdits`).
  5. `save-undos.ts` (`216` LOC) → `domain/`, `fields.ts`, `shown.ts` (`ReverseEdits`, `recordUserSaveUndos`, internal `mergeReverseEdits`).
  6. `summary.ts` (`162` LOC) → `domain/`, `fields.ts`, `reconcile.ts`, `shown.ts` (`moveTurn`, `newItemTurn`, `pendingNewItems`, `publishesNoItems`, `countChanges`, `changedRoadmapFields`, `hasChoiceChange`, `ChangedPart`, `changedParts`).
  7. `settlement.ts` (`97` LOC) → `domain/`, `fields.ts`, `reconcile.ts`, `save-undos.ts`, `shown.ts` (`settlePublished`, `settleReadBack`, `settleAfterSave`).
  8. `pending-changes.ts` (`66` LOC) → facade re-exporting from `edits.ts`, `reconcile.ts`, `save-undos.ts`, `settlement.ts`, `shown.ts` and `summary.ts`.
- All `ADR-002` layer boundaries hold (`features/roadmaps/` imports only `domain/` and sibling feature types).
- Interface-change candidates logged: none.

### Scenario evidence

- [x] S1 — `pending-changes.ts` is cleanly decomposed behind its existing public facade.
- [x] S2 — `pending-changes.test.ts` is split along the new seams with full case parity.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `pending-changes.ts` (`29/29` exports matched against `0e3b9b63fd`); `pending-changes/{fields,edits,shown,reconcile,save-undos,summary,settlement}.ts` (`0` cycles across value/type/re-export graph, `maxCog ≤ 10`, `maxDepth ≤ 3`); `apps/editor/eslint-suppressions.json` pruned; `apps/editor/build/lint-exceptions.test.ts`, `pnpm editor:lint`, `pnpm editor:typecheck`, `pnpm editor:build`, `pnpm knip`, `pnpm format:check` and `pnpm test:docs`. |
| S2       | `pending-changes-edits.test.ts` (`18`), `pending-changes-item-fields.test.ts` (`19`), `pending-changes-reconcile.test.ts` (`22`), `pending-changes-settlement.test.ts` (`6`), `pending-changes-summary-and-shown.test.ts` (`22`), sharing `testing/pending-changes-fixtures.ts` (`69/69` blocks, `87/87` exact test-title parity against baseline); `vitest related --run` across all touched files and callers.                                           |
