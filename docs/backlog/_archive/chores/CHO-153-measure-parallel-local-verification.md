# CHO-153: Measure whether parallel checks shorten local verification

- **Status**: Done — `pnpm verify:gate --parallel` measured. Serial stays the default (D1).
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

At `c6e96798`, the [EPC-032 run](../../../analysis/delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#what-helped-or-caused-avoidable-cost)
reports 748 seconds for STY-280 and 506 for STY-290. The latter ran the 17 commands
from the dry run in three groups outside the wrapper. Neither figure isolates
the effect of scheduling. STY-281 also saw two API test runs collide during
database setup in one worktree.

At `61a3ef74`, the [Review changes run](../../../analysis/delivery-runs/2026-12-30-review-changes-header.md#what-helped-or-caused-avoidable-cost)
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
- **D2** (agent, 2027-01-02): `--parallel` runs two whole stages at once. A third, or
  commands split out of a stage, would put more test suites side by side, and two
  already fill the measured host.

## Delivery

### Recommendation

Don't retain `--parallel` on this evidence. It saved at most four and a half minutes in
a controlled pair, and four of its seven gates failed where all seven serial ones
passed. Every failure that was rerun alone then passed, but someone has to read it
first, and other worktrees wait longer meanwhile.

The editor's unit tests take most of either plan and already use every CPU, so little
is left to overlap. A machine with eight or more threads might gain on the full plan,
where the API and full-stack stages could run beside the editor's. Nothing here
measures that. CHO-162 puts the choice to the owner, and the option stays until then.

### Results

Measured on 2027-01-02 on an i5-3320M with two cores, four threads and 7 GB of memory.
Every run compared the same two commits with the same base, `386ae6e1` plus this
chore's scheduler. Times are minutes and seconds, and include the retries.

- **Editor plan**, one editor source file: root, repository, editor.
- **Full plan**, that file and the API's `sessions.py`: root, repository, editor, api,
  full-stack against freshly built images.

<!-- prettier-ignore -->
| Plan | Start | Serial | Parallel | Parallel failures |
| --- | --- | --- | --- | --- |
| Editor | Cold, pair 1 | 31:33 | 22:01 | root |
| Editor | Cold, pair 2 | 22:40 | 21:14 | none |
| Editor | Warm, pair 1 | 16:45 | 16:23 | none |
| Editor | Warm, pair 2 | 16:53 | 16:18 | none |
| Full | Cold | 37:15 | 32:48 | root |
| Full | Warm, pair 1 | 30:19 | 29:29 (27:33 before retries) | editor |
| Full | Warm, pair 2 | 29:22 | 27:09 (25:16 before retries) | editor, full-stack |

Discount the editor plan's first cold pair. Its serial run came first, straight after a
trial run that had filled 4 GB of swap, and spent 11% of its time waiting for the disk.
No other run reached 4%.

<!-- prettier-ignore -->
| Mean of the runs | Editor, serial | Editor, parallel | Full, serial | Full, parallel |
| --- | --- | --- | --- | --- |
| CPU busy | 76% | 80% | 73% | 93% |
| Time some task waited for a CPU | 17% | 19% | 21% | 47% |
| Load, mean (highest) | 4.6 (9.6) | 4.7 (6.8) | 4.5 (9.3) | 8.3 (15.4) |
| Least memory available in any run | 2.2 GB | 2.2 GB | 2.2 GB | 2.0 GB |
| Most swap in use in any run | 4.0 GB | 3.3 GB | 1.9 GB | 4.0 GB |
| Disk written per run | 0.3 GB | 0.1 GB | 2.2 GB | 2.6 GB |
| A sibling's type check, mean (slowest) | 6.9 s (25.4 s) | 6.7 s (8.3 s) | 6.5 s (10.8 s) | 11.4 s (24.1 s) |

The last row times a small type check in another worktree once a minute. It takes
3.1 s on the idle host.

The failures were all timeouts:

- `scripts/experiments/experiments.test.ts` ran over its 5 s limit, twice.
- `apps/editor/build/react-compiler-coverage.test.ts` ran over its 60 s limit, twice.
- `saving-and-publishing-roadmap.spec.ts` lost a dialog after a menu click, once (DEF-060).

The limits of the method:

- `knip` can't run on this CPU, which lacks AVX2. Both schedules ran it, let its crash
  (exit 132) pass and went on with the stage. CI checks it.
- Node's heap was set to 4 GB, without which the editor's ESLint runs out of memory.
- Cold cleared the checkout's lint, TypeScript and build caches, removed its database
  container and built the images without Docker's layer cache. Dependencies stayed
  installed.
- Other agents used the host lightly throughout.
- A failed suite's test files ran again alone, followed by the commands its stage had
  skipped. The root failure in the first cold editor pair was not rerun. The same test's
  rerun took 1 s in the cold full run.
- The unused trial run, a serial full plan on `386ae6e1`, took 47:23 beside this chore's
  own test runs. It failed on the compiler coverage limit and DEF-060, so a serial gate
  can fail here too when the host is busy.
- No measured gate was cancelled or moved.

### Departures

- **S1**: the benchmark let `knip`'s crash pass, where the gate itself would have ended
  the repository stage there and left six of its checks unmeasured (agent).

### Contract for dependents

A new stage that shares a database, port, build output or image with another must say so
in `shares` in `scripts/ci/verify-gate.sh`. Stages sharing a name run one at a time, in
the order listed, which is also how the image scan waits for the build.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | observed runs: _Results_ |
| S2, same checks and outcomes | `scripts/ci/verify-gate.test.ts` (`runs every stage's commands with --parallel…`) |
| S2, failure | `scripts/ci/verify-gate.test.ts` (`stops a stage at its first failure…`, on both schedules), and the four failed gates in _Results_ |
| S2, shared resources | `scripts/ci/verify-gate.test.ts` (`never runs two stages that share…`) |
| S2, failed image build | `scripts/ci/verify-gate.test.ts` (`scans no image once the full-stack stage has failed…`, on both schedules) |

### Agent experiments

- [experiment:gate-timing-after-reviews] 2027-01-02 CHO-153/gate-after-reviews counter | delivery agent, Claude Opus 5.6 high | 386ae6e1 | one final gate on the revision to be submitted | held the gate back until the last review had reported, while three rounds of fixes changed the script | no gate cancelled or wasted | CHO-153 Delivery
- Routine totals for timely-startup-checks: 10 reviewer launches, 5 read at about three minutes and running, 5 reported before their check
