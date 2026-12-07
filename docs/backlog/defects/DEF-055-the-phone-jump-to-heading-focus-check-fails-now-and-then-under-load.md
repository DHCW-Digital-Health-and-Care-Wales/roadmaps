# DEF-055: The phone jump-to-heading focus check fails now and then under load

- **Status**: Needs triage — found by the mechanical-guardrails PR's local gate
- **Severity**: Low — a gate run fails on a test that passes alone; no user-facing fault known
- **Area**: E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — a timing diagnosis in one spec and its helpers
- **Delivered**: _(add on delivery)_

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
