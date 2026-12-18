# CHO-116: Decompose the scratch-sync state machine and its test suite

- **Status**: Done
- **Type**: Chore + Refactor
- **Area**: Domain + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-226 (Done); deliver after the active drafting and publishing slice settles (`STY-186`, `STY-198`, `STY-227`, `STY-187`, `STY-217`) so the refactor covers the settled Save/Publish surface rather than a moving target
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, ADR-018 §The editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — critical concurrency, auth-expiry resume, and save-settlement state machine requiring behaviour-preserving decomposition
- **Delivered**: _(PR link in merge history)_

## Summary

`STY-226` (PR #689) delivered the single-writer scratch sync, recovery, Discard, Save (`D9`) and Publish-with-changes (`D16`) controller with thorough controlled-async coverage, but its centre of gravity landed inside one 1,875-line factory closure (`createScratchSyncController`) holding 29 mutable closure variables and 61 nested functions, backed by one 2,409-line test file (`scratch-sync-controller.test.ts`). Because this state machine owns private scratch version serialisation, stale-tab conflict holds (`1A3`), unreadable recovery (`1A6`), `401` same-person resume boundaries and lifecycle detach guards (`D15`), its size and shared mutable closure state raise maintenance and regression risk for every future change. Done decomposes the controller into small, well-bounded, cohesive modules (separating explicit state/transitions, hydration/Refresh/conflict handling, auto-sync/Discard execution, and Save/Publish orchestration while keeping a clean public facade and external store contract), decomposes its test suite into focused, maintainable per-concern test files with shared helpers (`docs/operations/testing-standards.md`), and preserves 100% of existing behaviour and invariants with zero user-facing changes.

## Measurement

At commit `24b713dbce` (merge of `STY-226`, PR #689 — re-measure on current `main` before refactoring, as `STY-186`–`STY-217` will touch the Save/Publish surface):

| Area                                                                                         | Measurement                                                                                                                                                                                                                                                                                                                                                        | Verdict                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.ts`                       | 1,875 lines in one `createScratchSyncController` closure with 29 mutable `let` variables (`:222–256`) and 61 nested functions spanning queue pumping, hydration/Refresh, auto-sync `PUT`/`DELETE`, confirmed/unreadable Discard, Save/Publish (`D9`/`D16`), `POST /tags` rewrite handling, `uncertainSave` recovery, and `401`/`403`/`404`/`409` state transitions | Decompose into cohesive internal modules behind the existing controller facade (explicit state object/transitions, queue/lifecycle shell, hydration/Refresh/conflict runner, sync/Discard runner, Save/Publish runner), keeping pure transitions in `scratch-sync-policy.ts` (or sibling pure modules) |
| `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts`                  | 2,409 lines (65 tests across S1, S2 and S3 in a single file)                                                                                                                                                                                                                                                                                                       | Split into focused test files mirroring the decomposed concerns (e.g. hydration & Refresh, auto-sync & Discard, Save/Publish & tag resolution, recovery holds & auth/detach lifecycle) with shared fixture helpers and zero loss of invariant coverage                                                 |
| `apps/editor/src/features/roadmaps/editing/scratch-sync-policy.ts` & `.test.ts`              | 376 prod lines + 233 test lines                                                                                                                                                                                                                                                                                                                                    | Review alongside the controller split; consolidate pure transition/decision helpers cleanly without over-fragmenting or duplicating logic                                                                                                                                                              |
| `apps/editor/src/features/roadmaps/editing/scratch-sync-registry.ts` & `unsynced-changes.ts` | 198 + 341 prod lines (343 + 494 test lines)                                                                                                                                                                                                                                                                                                                        | Inspect for clarity, naming, duplication and boundary cleanliness; refactor only where measured friction exists                                                                                                                                                                                        |

## Acceptance criteria

### S1: The scratch-sync state machine is cleanly decomposed without changing runtime behaviour

**Given** the live scratch-sync controller and its sibling editing/domain modules on `main`
**When** `scratch-sync-controller.ts` (and related helpers where warranted) is decomposed into focused, single-responsibility modules with explicit state/transition boundaries and clear ownership
**Then** the public controller/registry contracts, snapshot shape, `ADR-002` layer boundaries, single-flight FIFO ordering, stale-tab conflict holds (`1A3`), unreadable recovery (`1A6`), `401` same-person resume boundary, Save/Publish tag resolution and undo rebasing, and `D15` detach-before-discard / generation guards remain completely unchanged
**And** every module has a clear responsibility, readable function sizes, no dead exports (`pnpm knip` clean), and passes `pnpm editor:typecheck`, `pnpm editor:lint` (0 warnings), `pnpm editor:build`, `pnpm format:check`, and `pnpm test:docs`

### S2: The scratch-sync test suite is decomposed, readable and retains full invariant coverage

**Given** the 2,409-line `scratch-sync-controller.test.ts` and sibling scratch-sync test files
**When** the tests are split into focused files aligned to the state machine's concerns with clean shared fixtures per `docs/operations/testing-standards.md`
**Then** every existing S1/S2/S3 invariant, edge case and regression proof remains covered at its lowest seam without test bloat or weakened assertions
**And** all editor unit/component tests and CI's full Playwright E2E suites pass with zero regressions

## Decisions

- **D1** (owner, 2026-12-18, post-`STY-226` review): file this `Proposed` refactoring chore after PR #689 landed at `+8,005` lines (`1,875` lines in `scratch-sync-controller.ts`, `2,409` lines in `scratch-sync-controller.test.ts`), and schedule it at the end of the drafting-and-publishing orchestration run so it refactors the settled state machine once `STY-186`–`STY-217` are in place rather than churning mid-slice.
- **D2** (agent, 2026-12-18, [CHO-119](CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md)): `CHO-119` introduces `sonarjs/cognitive-complexity ≤ 15` and `max-depth ≤ 4` across the workspace's ESLint configs. If `CHO-119` delivers first, it leaves scoped `CHO-116` inline disables on `scratch-sync-controller.ts` alone, which `CHO-116`'s decomposition must remove while meeting both limits; if `CHO-116` delivers first, keep its decomposed modules within `sonarjs/cognitive-complexity ≤ 15` and `max-depth ≤ 4` so `CHO-119` does not revisit them.

## Out of scope

- User-facing behaviour, copy, UI or API wire-contract changes.
- Rewriting unrelated editing modules (`pending-changes.ts`, `RoadmapView`, etc.) beyond clean boundary adjustments directly required by decomposing the scratch-sync state machine.

## Delivery

### Departures

None.

### Measurements

The baseline is the settled slice through `STY-219` at `f8b73da5f`.

| Area                                             | Before                                                                       | After                                                                                                                                                                       |
| ------------------------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Controller                                       | 2,291 lines; 32 factory `let`s and 70 named arrows (100 including callbacks) | 79-line facade; no factory `let`s, one named arrow (12 including callbacks) and four object methods. The 13 internal modules total 2,459 lines, each at most 576.           |
| Controller tests                                 | 3,769 lines in one file, 107 cases                                           | 3,865 lines across nine suites, 347–572 lines each, plus a 109-line harness. The same 95 `it`/`it.each` blocks expand to the same 107 cases.                                |
| Policy (source / tests)                          | 574 / 496 lines                                                              | 588 / 496. Both publication commands share a guard at enqueue and execution. The unpublish notice type lives with the notice, removing the policy's dependency on the hook. |
| Registry and `unsynced-changes` (source / tests) | 277 / 416 and 341 / 494 lines                                                | Unchanged. Tenant ownership and pure delta calculation already have separate, tested boundaries.                                                                            |

### Contract for dependents

Keep using `scratch-sync-controller.ts` and the registry. The factory, methods,
external-store snapshot and options are unchanged. Under `editing/scratch-sync/`,
`contract` defines the public types. `state` owns tracked versions, tags,
reconciliation, snapshots and resets. `lifecycle` attaches to the pending store
and handles resume. `commands` checks and queues Save, Discard and publication;
`queue` and `pump` serialise work. `run` guards answers by
generation and write-hold stamp. `hydration`, `writes`, `save`, `settlement`
and `publication` handle their respective operations; `presence` orders confirmed
list-cache updates. No new domain dependency, user-facing change or change to
what the editor writes.

### Scenario evidence

- [x] S1 — Controller and registry contracts preserved.
- [x] S2 — Controller tests split without losing coverage.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `scratch-sync-{hydration,writes,auth,lifecycle}.test.ts` exercise FIFO coalescing and supersession, stale and unreadable holds, same-person resume, access loss and detach. `held-state.test.ts` and `scratch-sync-registry.test.ts` cover the discard and registry boundaries.                                                  |
| S1       | `scratch-sync-{tags,save,save-recovery,publication,snapshot-and-presence}.test.ts` cover tag re-PUTs, rebased undos, replay provenance, deferred and uncertain settlement, publication from idle without scratch writes and confirmed presence. A traversal of the facade's imports found no cycle, including type-only imports. |
| S2       | The nine suites exercise the facade through `testing/scratch-sync-harness.ts` and the existing controlled repository. A comparison with the baseline matched every test block and expanded case, including repeated cases, allowing for whitespace and two titles narrowed to the assertions about detach and unpublish.         |
