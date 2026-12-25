# DEF-074: Self-unassignment freshness check drops a re-read that finishes within the same millisecond

- **Status**: Done — 2026-12-25; found by CHO-116 PR #705 CI (`Editor: verify`)
- **Severity**: Low — causes intermittent unit-test failures in CI and can discard a fresh post-unassignment re-read if the client clock stays on the same millisecond or steps backward
- **Area**: Features/UI
- **Epic**: EPC-027-editor-roadmap-editing-on-the-api
- **Depends on**: none
- **Binding ADRs**: none
- **Delivered**: _(PR link in merge history)_

## Summary

After a Product Lead or Tenant Admin unassigns themselves from a roadmap, the editor re-reads the tenant's assignments and roadmaps list and checks whether those reads brought fresh data before deciding whether editing access ended. Because that freshness check compares millisecond wall-clock timestamps instead of a monotonic update counter, a re-read that lands in the same millisecond as the previous read (or across a backward clock step) is treated as stale and ignored. This surfaced as an intermittent failure in CI's editor unit suite on an unrelated PR (`PR #705`, run `50477529807`), where the test expected the person to be told they left and instead received an unconfirmed-write problem. Rerunning the job passed without changes.

## Reproduce

At commit `72fbaf57ec114af4f588e1feaa6ce48e40e0d4ef` on `main`:

1. Hold `Date.now()` constant for a run of `apps/editor/src/features/assignments/use-lead-write.test.tsx` (matching a fast runner where `setup()`'s initial `setQueryData` and the mocked `invalidateQueries` callback execute within the same 1 ms tick), e.g. via a temporary preload setting `Date.now = () => 1766142000000`.
2. Run `cd apps/editor && NODE_OPTIONS="--require <preload>" ./node_modules/.bin/vitest run src/features/assignments/use-lead-write.test.tsx --retry=0`.

**Expected**: All 24 tests pass; the test `"says the person left, keeping their pending edits and taking editing away, when the leads read after an unconfirmed unassignment no longer name them (D6)"` records `[{ kind: "left", discarded: false }]`.

**Actual**: 1 of 24 tests fails at `use-lead-write.test.tsx:251`: `expected [ { kind: 'problem', problem: { kind: 'unconfirmed' } } ] to deeply equal [ { kind: 'left', discarded: false } ]`.

## Cause

Verified in `apps/editor/src/features/assignments/use-lead-write.ts` (`readAgainFresh`, lines `131–155`):

- Before awaiting `readAgain(deps, bound)`, `readAgainFresh` captures `beforeAssignments = client.getQueryState(assignmentsKey)?.dataUpdatedAt ?? 0` and `beforeList = client.getQueryState(listKey)?.dataUpdatedAt ?? 0`.
- After `readAgain(deps, bound)`, it accepts the updated cache entries only when `assignmentsState.dataUpdatedAt > beforeAssignments` and `listState.dataUpdatedAt > beforeList` (strictly greater on millisecond `Date.now()`).
- Later tests in `use-lead-write.test.tsx` (`lines 622`, `687`, and `741`) worked around this by passing `{ updatedAt: Date.now() + 10 }` to `setQueryData`, while the earlier test at `line 242` calls `queryClient.setQueryData(assignments, ...)` without a synthetic `updatedAt` and fails whenever both calls land in the same millisecond.
- Using TanStack Query's monotonic `dataUpdateCount` (as `cachedRoadmapListRevision` in `apps/editor/src/features/roadmaps/hooks/roadmap-queries.ts` does) removes wall-clock sensitivity from both production code and tests.

Search for every `dataUpdatedAt` site across `apps/editor/src`:

- `rg -n 'dataUpdatedAt' apps/editor/src` — `21` files matched (`18` non-test files and `3` test files):
  - `apps/editor/src/features/assignments/use-lead-write.ts` (`readAgainFresh`, lines `136,137,147,151`) — **affected** (strict `>` comparison on `dataUpdatedAt` across `invalidateQueries`).
  - `apps/editor/src/features/roadmaps/editing/use-controller-save.ts:126` and `apps/editor/src/features/roadmaps/write-hold/read-back.ts:55,101` — use `>= since` (not strict `>`, so they do not drop same-millisecond updates).
  - `apps/editor/src/features/members/use-member-roadmaps.ts:82,85,91,96,102`, `apps/editor/src/features/members/use-member-directory.ts:66`, `apps/editor/src/features/roadmaps/hooks/use-roadmap-leads.ts:98`, `apps/editor/src/features/roadmaps/hooks/use-roadmap-snapshots.ts:64`, `apps/editor/src/features/roadmaps/hooks/use-roadmaps-with-leads.ts:89`, `apps/editor/src/features/auth/components/membership-roadmaps.tsx:62,65`, `apps/editor/src/features/roadmaps/pages/roadmap-detail-page.tsx:101,373`, `apps/editor/src/features/roadmaps/pages/roadmap-snapshot-page.tsx:197,201,237,238`, `apps/editor/src/features/roadmaps/components/snapshot-history-panel.tsx:94` — pass `dataUpdatedAt` as a change-signal token to `useSessionCheck` / `useEffect` / `moved-mark` (separate concern; not a strict `>` freshness gate inside one async call).
  - `apps/editor/src/features/roadmaps/hooks/use-match-roadmap.ts:37`, `apps/editor/src/features/roadmaps/hooks/use-publish-roadmap-changes.ts:188`, `apps/editor/src/features/roadmaps/hooks/roadmap-queries.ts:190` — preserve `dataUpdatedAt` on local cache writes.
  - `apps/editor/src/features/auth/use-session-check.ts:18`, `apps/editor/src/features/roadmaps/components/history-panel-view.ts:30,32,34`, `apps/editor/src/features/roadmaps/editing/moved-mark.ts:68` — docblock/comment references only.
  - `apps/editor/src/features/roadmaps/editing/moved-mark.test.ts:66,216,219`, `apps/editor/src/features/roadmaps/hooks/roadmap-queries.test.ts:231,260,275,344,366`, `apps/editor/src/features/roadmaps/editing/held-state.test.ts:413,419` — test files.

## Acceptance criteria

### S1: Same-millisecond re-reads after self-unassignment are recognised as fresh

**Given** a signed-in Product Lead or Tenant Admin with cached roadmap assignments and roadmaps list data updated at timestamp `T`
**When** the person unassigns themselves and the follow-up `invalidateQueries` re-read updates the cached assignments and/or roadmaps list within the same millisecond `T` (same `Date.now()`)
**Then** `readAgainFresh` returns the newly updated `assignments` and `roadmap` entries (by comparing monotonic `dataUpdateCount` rather than `dataUpdatedAt`)
**And** `use-lead-write.test.tsx` passes deterministically under a frozen `Date.now()`, without needing synthetic `updatedAt: Date.now() + 10` offsets.

## Decisions

- **D1** (owner, 2026-12-25, chat): fix now.

## Delivery

`readAgainFresh` now tells a fresh read by each entry's update count. Only its comparison
changed: a read that fails, or that no page makes, still counts as no fresh read.

What a person could have seen, had their device's clock stood still or, more likely,
stepped back (as when it corrects itself) between the two reads:

- Their own unassignment went through but its answer was lost: they were told it couldn't be
  confirmed, though the leads just read no longer named them.
- They left a roadmap they may still edit, as a Product Lead made a Tenant Admin since signing
  in: their pending edits were cleared from the page and it turned view only, though the
  roadmap just read said they may edit it. Edits already synced to the server
  stayed there; one not yet synced was lost.
- They left a roadmap they may no longer edit, as a Tenant Admin whose role was taken away
  since signing in: their pending edits were kept, though they could no longer save them.

### Departures

None.

### Scenario evidence

| Scenario | Held by                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/editor/src/features/assignments/use-lead-write.test.tsx`: every test runs on a stopped clock, with no synthetic `updatedAt`; five fail on the old code |
