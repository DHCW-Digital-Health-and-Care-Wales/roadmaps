# CHO-162: The gate's parallel option is proven worth keeping or gone

- **Status**: Needs grilling — from CHO-153, whose measurements advise against the option
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016
- **Delivered**: _(PR link in merge history)_

## Summary

CHO-153 gave `pnpm verify:gate` a `--parallel` option, which runs two stages at once, and
measured it. On a machine with four threads it saved little, slowed sibling worktrees
and made suites time out. Until the owner answers Q1, the option stays in the script as
an unadvertised trial. Done is the option removed, or a measurement that justifies it.

## Measurement

CHO-153's Delivery holds the full results. Six of its seven pairs are controlled, and there
parallel runs were 22 seconds to four and a half minutes shorter with retries included. In
the other, 9½ minutes shorter, swapping had slowed the serial run. Four of the seven
parallel gates failed, and no serial one did. The editor's unit tests take most of either
plan and already use every CPU, so a gain on a larger machine is possible but unmeasured.

## Acceptance criteria

### S1: The gate has only the schedules its measurements support

**Given** the owner's answer to Q1
**When** `scripts/ci/verify-gate.sh` is read
**Then** it holds no parallel schedule or its tests, or this record holds a measurement
on a larger machine that justifies keeping them

## Open questions

- **Q1**: Should `--parallel` stay? An agent who uses it today on the measured host waits
  a little less, then more often than not has a timed-out suite to rerun.
  - (a) Remove it (recommended) — the scheduler and its tests go, and CHO-153 keeps the
    results. Git history has the code if a larger host makes it worth another look.
  - (b) Measure it on a machine with eight or more threads first — the code stays until
    then, and someone needs such a machine for about seven hours.
  - (c) Keep it as it is — nothing changes, and this chore closes as Won't do.

## Decisions

_None yet._
