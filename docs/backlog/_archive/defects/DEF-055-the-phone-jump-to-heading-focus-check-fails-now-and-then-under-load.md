# DEF-055: The phone jump-to-heading focus check fails now and then under load

- **Status**: Done
- **Severity**: Low — a gate run fails on a test that passes alone; no user-facing fault known
- **Area**: E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — a timing diagnosis in one spec and its helpers
- **Delivered**: _(PR link in merge history)_

## Summary

In a full local run of the editor's E2E suite on a loaded host (load average about 13),
the phone case of the control row's S7 test failed once: after choosing _Later_ in the
Jump to menu, the _Later_ heading was not focused within 5 seconds. The same test passed
nine times out of nine run alone (`--repeat-each=3`, phone, iPad and desktop) minutes
later. A second full run, after a rebase onto `ffd75a7b` and with the host's load
average about 5, failed the same way, while the spec file alone passed 19 of 19: the
suite's own parallel workers seem load enough. Workaround: rerun the gate's E2E command.

## Reproduce

Not yet reproduced at a default-branch commit. Observed on the branch head after
`ceaf03e5`, whose diff changes no editor source or spec this test reaches:

1. `pnpm editor:test:e2e` on a host under load (other worktrees' suites running).

**Expected**: `control-row.spec.ts:430` passes on a phone.
**Actual**: `expect(getByRole('main').getByRole('heading', { name: 'Later', level: 2 })).toBeFocused()`
fails, received `inactive`, timeout 5000 ms.

## Cause

Suspected, unverified: on a phone the heading is reached through the Jump to menu
(`jumpTo(page).click()`, then the menu item), and focus moves to the heading only once the
menu's closing transition ends; under load that can outlast the 5-second expectation,
or the focus move can race the menu returning focus to its trigger. Only the phone branch
goes through the menu; the wider widths click a placement link.

- `rg -n 'jumpTo\(page\)' apps/editor/tests/e2e` — the sites that open the menu, to check
  which wait for it to close before asserting focus.

## Acceptance criteria

### S1: The phone case holds its heading's focus under load

**Given** the editor's E2E suite runs on a loaded host
**When** the S7 phone case chooses _Later_ from the Jump to menu
**Then** it asserts focus only once the menu has closed, and passes in a stress run
(`--repeat-each` under parallel load) as often as it does alone

## Decisions

- **D1** (owner, 2026-12-07, triage): Ready, for delivery now.

## Delivery

### Departures

- The suspected cause was wrong, and the fix lands where the verified one is. Production
  holds the jump until the menu has closed, and the closing menu leaves focus on the
  heading: with the closing held, focus stays on the chosen item until the menu goes,
  then sits on the heading and stays there. The test misses its choice instead: it clicks
  _Later_ while the menu still zooms in, Playwright finds the item not stable and retries
  with a forced scroll of the page, and the menu, hung from the strip pinned at the top,
  then catches up with its trigger between press and release. The release lands off the
  item (Playwright's call log: not stable, then Base UI's backdrop intercepting pointer
  events), so nothing is chosen, the menu stays open and no jump is made (agent,
  2026-12-07).
- The fix waits for the opening as well as the closing, through one opening helper,
  `openMenu`, that every menu helper builds on (`openAccountMenu` included). It covers
  every choice by pointer from a menu opened in the roadmap's header: "Jump to" in
  `control-row.spec.ts` (S7's phone case and the Welsh unplaced jump),
  `placement-navigation.spec.ts` (its helper, moved to the shared fixtures) and
  `accessibility.spec.ts`; the stuck strip's More in `roadmap-items-compact.spec.ts` and
  API mode's `read-only-roadmap.spec.ts`; and More in `refreshRoadmap` and
  `openEditRoadmapDialogFromMore`. Left on purpose (agent, 2026-12-07):
  - sites that open such a menu only to read or escape it, which choose nothing, so
    cannot miss;
  - `choosePublishedState`'s More, which runs with the header in the page's flow, where
    page and menu scroll together (a comment there says so);
  - an item's Move menu (`chooseFromMenu`, `move`), anchored to its card in the page's
    flow, so page and menu scroll together.
- No standing regression: the fault was the test's driving, not the product's. The red
  was shown in a scratch spec, deleted, as Scenario evidence records (agent, 2026-12-07).

### Contract for dependents

- Open a menu to choose from it by pointer with `openMenu(trigger)`
  (`apps/editor/tests/e2e/fixtures/menus.ts`): it returns the menu once focus is inside
  and its zoom has ended. Choose from "Jump to" with `jumpFromMenu(page, target,
language)` (`apps/editor/tests/e2e/fixtures/roadmap-page.ts`), which returns once the
  menu has gone, focus on the target's heading.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/editor/tests/e2e/control-row.spec.ts` (`keeps the heading jumped to and each control tabbed to clear of the strip and the foot bar on a phone (S7)`), through `jumpFromMenu`; observed runs: a scratch spec of S7's phone steps, the menu's opening stretched to 3 s and the window's `scroll` dispatched as the press starts (the frame a loaded runner lands between press and release), failed every run with the defect's `Received: inactive` when choosing as before and passed every run through `jumpFromMenu`; under parallel `--repeat-each` load the phone steps missed the heading now and then before the fix, and S7 passed every run after it, as it does alone (counts in the PR) |
