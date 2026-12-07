# DEF-059: Two repository script tests fail now and then under host load

- **Status**: Won't fix — owner, 2026-12-07 (D1); archived. Found by DEF-045 delivery
- **Severity**: Low — `pnpm repo:test`, and so `pnpm verify:gate`, failed once on a
  change that touches no script; both tests passed when the suite ran again
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — two test waits to diagnose against a loaded host
- **Delivered**: _(add on delivery)_

## Summary

A full gate run of the DEF-045 delivery failed in the repository's own tests, on two
tests of scripts that delivery did not change: one waited for the baseline script's
preview to start and gave up, and one ran past its 60-second budget. The host's load
average was about 25 at the time. Running `pnpm repo:test` again on the same head passed
all 615 tests, and the gate run before it on the same code passed both. An agent meeting
it reruns the suite.

## Reproduce

At commit `39908f0a` on the default branch, observed on a branch based on it whose own
commits change nothing under `scripts/`:

1. Run `pnpm verify:gate --skip-container` on a loaded host (load average about 25).

**Expected**: `pnpm repo:test` passes all 615 tests.
**Actual**: 2 failed, 613 passed:

- `scripts/agent/screenshot-baseline.test.ts` (`stops the preview and removes the copy
when stopped`): `expect.poll` for the preview's PID file did not succeed in its default
  time (`Matcher did not succeed in time`, line 321).
- `scripts/worktree/worktree.test.ts` (`gives concurrent setups distinct slots after a
crashed setup left its lock`): `Test timed out in 60000ms` (line 283); it runs 20 rounds
  of 8 concurrent setups.

## Cause

_Suspected._ Both wait on child processes against a fixed budget: the first on
`expect.poll`'s default timeout, the second on a 60-second test timeout over 160 setup
runs. A loaded host can slow the processes past either. Not reproduced on demand.

## Decisions

- **D1** (owner, 2026-12-07, triage of PR #498): Won't fix — load issue on an overloaded
  host rather than a test fault. Reopen if either test fails in CI or on an unloaded host.
