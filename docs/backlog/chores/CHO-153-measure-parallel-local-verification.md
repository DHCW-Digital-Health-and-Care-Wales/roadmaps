# CHO-153: Measure whether parallel checks shorten local verification

- **Status**: Proposed — trial bounded concurrency by explicit opt-in (D1). Serial stays the default.
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016
- **Delivered**: _(PR link in merge history)_

## Summary

The last two editor stories in EPC-032 spent about 12½ and 8½ minutes on final
local checks. The faster one ran independent commands together, but the stories
differed. Compare both schedules on the same revision before changing the default.
Keep the checks, their failure reports and the serial option.

## Measurement

At `c6e96798`, the [EPC-032 run](../../analysis/delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#what-helped-or-caused-avoidable-cost)
reports 748 seconds for STY-280 and 506 for STY-290. The latter ran the 17 commands
from the dry run in three groups outside the wrapper. Neither figure isolates
the effect of scheduling. STY-281 also saw two API test runs collide during
database setup in one worktree.

At `61a3ef74`, the [Review changes run](../../analysis/delivery-runs/2026-12-30-review-changes-header.md#what-helped-or-caused-avoidable-cost)
reports timeouts on STY-305 and STY-303 when suites overlapped other work.
Both passed when rerun alone. Include retries in elapsed time. STY-304
and STY-308 each cancelled two gates after review changes. Record those
separately so moving verification later cannot look like a scheduling gain.

## Acceptance criteria

### S1: Compare equivalent work

**Given** an editor change and a change that also selects the API and full stack
**When** each runs repeatedly with serial and bounded parallel scheduling under
`pnpm verify:gate --skip-e2e` on the same host, base and head for each pair
**Then** report elapsed times, resource use, contention and any failures alongside
the plans and recommend whether to retain parallel execution. Separate cold
starts from warm runs. Leave the default unchanged during the trial.

### S2: Preserve the gate's result

**Given** the same selected checks, including a deliberate failure
**When** the checks run concurrently
**Then** the gate reports each stage's outcome, fails the run and respects the
same dependencies and skips as serial execution. Checks sharing a database,
preview ports or build outputs never race. A failed image build precludes its scan.

## Open questions _(answered: see Decisions)_

- **Q1**: Should a delivery be able to use more of the shared host for final checks?
  - (a) Trial bounded concurrency by explicit opt-in (recommended). Other worktrees
    may slow down, so measure that cost before choosing a default.
  - (b) Keep serial execution and defer the trial until the host has spare capacity.

## Decisions

- **D1** (owner, 2026-12-30, triage of the December delivery runs): Q1 (a).
  Trial bounded parallel verification by explicit opt-in and measure what it
  costs other worktrees. The serial default stays unchanged.
