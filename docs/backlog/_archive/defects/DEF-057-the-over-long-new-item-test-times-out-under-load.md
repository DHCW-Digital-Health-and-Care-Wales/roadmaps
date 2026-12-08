# DEF-057: The over-long new item test times out under load

- **Status**: Done
- **Severity**: Low — a local `pnpm editor:test` run fails on a test that passes alone; no
  user-facing fault known
- **Area**: Features/UI
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — a timing fix in one page test and a shared helper
- **Delivered**: _(PR link in merge history)_

## Summary

On a loaded host (load average about 22), the editor's Vitest run failed twice in one
session on the same test, `refuses an over-long new item, and adds one within the bounds
with the data source's ID (S1)`: it ran past the 15-second test budget. Run alone minutes
later it passed, with its file's other ten tests. The diff under test changed no code it
reaches. Workaround: rerun `pnpm editor:test`.

## Reproduce

Not yet reproduced at a default-branch commit. Observed on the DEF-046 and DEF-044
branch, whose diff changes no code this test reaches:

1. `pnpm editor:test` on a host under load (other worktrees' suites running).

**Expected**: `roadmap-detail-page-field-lengths.test.tsx` passes.
**Actual**: `TestTimeoutError: Test timed out in 15000ms.` at the test above.

Seen again by the DEF-055 delivery, on its branch from `39908f0a`, whose diff also
changes no code this test reaches: a full `pnpm editor:test` at load average about 17
timed out the same way. Run alone from `apps/editor/`
(`./node_modules/.bin/vitest run src/features/roadmaps/pages/roadmap-detail-page-field-lengths.test.tsx`),
the test passed in 6,782 ms, where its file's other tests took 0.2 to 1.3 s.

## Cause

Suspected, unverified: `fillAndAddItem`
(`apps/editor/src/features/roadmaps/testing/item-dialog.ts`) types its title with
`user.type`, one key event per character, and the test passes it 301 emoji; each
keystroke re-renders the dialog's form. Its neighbours enter their long values with
`user.paste` or `replace`.

- `rg -n 'fillAndAddItem\(user, emoji' apps/editor/src` — the call that types 301
  characters key by key.

## Acceptance criteria

### S1: The over-long new item test fits its budget under load

**Given** the editor's Vitest suite runs on a loaded host
**When** the test enters a 301-character title in the Add an item dialog
**Then** it enters it without one key event per character, and passes under parallel
load as often as it does alone

## Decisions

- **D1** (owner, 2026-12-08, defect triage): fix — promoted to Proposed and delivered in this PR.
- **D2** (agent, 2026-12-08): clear and paste `title` via a shared `pasteOver` helper
  (`apps/editor/src/features/roadmaps/testing/edit-dialog.ts`) called from
  `fillAndAddItem` and `roadmap-detail-page-field-lengths.test.tsx` over bypassing
  `fillAndAddItem` in the field-lengths test alone, so every caller of `fillAndAddItem`
  and `addItem` avoids per-character re-renders and future long-title callers cannot
  reintroduce the timeout; keystroke paths (such as `Enter` submission) stay covered by
  direct `user.type` calls in `roadmap-detail-page-adding.test.tsx`.

## Delivery

### Departures

- No standing regression test added: the fault is in the test helper `fillAndAddItem`
  rather than production code, and a test helper is held through its callers, not by an
  isolated self-test. Verified by before/after timing on the existing S1 test and a
  parallel Vitest run of all consumers of `item-dialog.ts` (agent, 2026-12-08).

### Contract for dependents

- `pasteOver(user, control, to)`
  (`apps/editor/src/features/roadmaps/testing/edit-dialog.ts`) clears and pastes into a
  text field without per-keystroke re-renders; `fillAndAddItem`
  (`apps/editor/src/features/roadmaps/testing/item-dialog.ts`) uses it to enter `title`
  rather than typing character by character; tests that exercise keystroke behaviour
  (such as `Enter` submission) call `user.type` on the Title textbox directly.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/src/features/roadmaps/pages/roadmap-detail-page-field-lengths.test.tsx` (`refuses an over-long new item, and adds one within the bounds with the data source's ID (S1)`), through `fillAndAddItem`; observed runs: alone on `7e32b465`, the test took 4,088 ms (file 11.20 s) against 159–729 ms for its neighbours; after switching `fillAndAddItem` to paste, it took 358 ms alone (file 6.45 s) and 989 ms in a parallel 20-file Vitest run |
