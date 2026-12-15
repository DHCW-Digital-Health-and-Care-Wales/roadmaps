# CHO-110: Retire test-only write-hold exports and review session-action tenant scoping

- **Status**: Proposed — deferred from PR #632 post-PR review (finding #10)
- **Type**: Refactor
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-015, ADR-018, ADR-022
- **Suggested model**: Sonnet — removes unused test-only write-hold exports and audits
  tenant-scoping behaviour for post-reconnect actions across roadmap pages
- **Delivered**: _(PR link in merge history)_

## Summary

In `write-hold-context.svelte.ts`, `useWriteHold()` and `useWriteStamp()` have no
production callers and read `scope.current` when called rather than when a write begins
— a subtle tenant-mixing trap if a future caller invokes either after an `await`.
Production writes already bind their starting tenant synchronously via
`useRoadmapWriteScope()`, `useBindReadBackOrHold()` and `useWriteStart()`. Separately,
`roadmaps-page.svelte` wraps "Add a roadmap" in `useSessionAction`, which resumes the
action in whichever tenant is current after reconnect. Done looks like: the test-only
exports are retired (with tests migrated to production write-scope helpers) and
`useSessionAction`'s tenant-scoping contract is verified and enforced where needed.

## Measurement

At commit `abb2df89` (PR #632):

| Area                                                                                                                        | Measurement                                                                                                                                                                                                                                                                   | Verdict                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/editor/src/features/roadmaps/write-hold/write-hold-context.svelte.ts`                                                 | `useWriteHold()` (lines 36–42) and `useWriteStamp()` (lines 49–53) have 0 production callers; both read `scope.current` lazily at call time, unlike `useWriteStart()` (lines 71–79)                                                                                           | Remove `useWriteHold()` and `useWriteStamp()` (or make test-internal / explicitly document synchronous-binding rules if a narrow helper must stay)                                                                                     |
| `apps/editor/src/features/roadmaps/write-hold/write-hold-provider.test.ts` and `roadmap-repository-context.test.ts`         | Sole callers of `useWriteHold()` (both files) and `useWriteStamp()` (`roadmap-repository-context.test.ts` lines 31, 215, 224, 234)                                                                                                                                            | Migrate both suites to the production write-scope helpers (`useWriteHoldController()`, `useWriteStart()`, `useRoadmapWriteScope()` or `useBindReadBackOrHold()`)                                                                       |
| `apps/editor/src/features/roadmaps/pages/roadmaps-page.svelte` and `apps/editor/src/features/auth/session-action.svelte.ts` | `roadmaps-page.svelte` (lines 87–89) wraps `adding = true` in `useSessionAction`; `session-action.svelte.ts` (lines 36–41) checks only `if (alive)` on `carryOn`, and `RoadmapsPage` stays mounted across tenant switches (12 production callers across `features/roadmaps/`) | Verify whether `useSessionAction` (or tenant-scoped callers such as `roadmaps-page.svelte`) should bind the originating tenant slug so reconnecting after a tenant switch does not open the dialog or run the action in another tenant |

## Acceptance criteria

### S1: Unused call-time write-hold exports are retired and tests use production write-scope helpers

**Given** `apps/editor/src/features/roadmaps/write-hold/write-hold-context.svelte.ts`
and its test suites
**When** the chore is delivered
**Then** `useWriteHold()` and `useWriteStamp()` are removed from the public exports of
`write-hold-context.svelte.ts` (or, if any narrow helper must remain, its synchronous
tenant-binding rule is explicit and enforced)
**And** `write-hold-provider.test.ts` and `roadmap-repository-context.test.ts` prove the
same write-hold and tenant-discard behaviour through production helpers
**And** `pnpm knip` and `pnpm editor:test` pass with no unused exports.

### S2: Reconnecting after a tenant switch does not carry a stale tenant's action across tenants

**Given** a person whose session expires on tenant A's roadmaps page who activates "Add a
roadmap" (or another tenant-scoped `useSessionAction` control)
**When** the active tenant switches to tenant B before or during reconnect
**Then** either `useSessionAction` (or the audited tenant-scoped callers under
`features/roadmaps/`) skips the queued `carryOn` because the originating tenant no longer
matches `scope.current`, or a Decisions entry records why a specific caller intentionally
targets the newly active tenant
**And** when the active tenant remains tenant A through reconnect, the queued action
carries on as before (`STY-057`), held by a unit test.

## Decisions

## Out of scope

- Building the multi-tenant organisation switcher UI (owned by `EPC-030`).
- Redesigning `WriteHoldStore` or `ReconnectDialog` user-facing copy or behaviour.
