# CHO-157: The Repository job finishes well inside its limit

- **Status**: Done — the plays have their own job and follow the same selection locally.
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-007 (CI routing), ADR-016 (the root package's tooling)
- **Delivered**: _(PR link in merge history)_

## Summary

CI's **Repository** job stops at ten minutes, and one test file now takes most of that. Two pull
requests that touch none of its code were cancelled on 31 December 2026 (#941 and #942). No test had
failed, but **CI result** fails with the job, so a pull request waits until a run happens to be quick
enough, as #942's second was. Done means that a pull request fails this job only for something it did.

## Measurement

At `af3b4112f`. The time is that of the `pnpm repo:test` step, from GitHub's record of each run.

<!-- prettier-ignore -->
| Run | `repo:test` | Result |
| --- | --- | --- |
| `main` at `57b15a37c`, before #937 | 316 s | passed |
| #938's branch, without #937 | 260 s | passed |
| #937's branch, two runs | 411 s and 475 s | passed |
| `main` at `af3b4112f`, after both | 480 s | passed |
| #941, one dependency bump | 524 s | cancelled |
| #942, documents only | 518 s | cancelled |
| #942 again, one more record added | 432 s | passed, in 8½ of the 10 minutes |

In #942's run, 52 of the 53 test files had reported about 66 seconds into the step. The other,
`scripts/agent/eval/scenarios.test.ts`, was still running when the job was cancelled seven and a half
minutes later. It plays every scripted answer to every guidance evaluation case, each in a checkout
of its own, and #937 added cases to it. The checkouts are built from a pinned commit
(`base` in `scripts/agent/eval/config.ts`), but the graders also read code and tools from the current checkout.

In run 52988627509 (#942), Repository took 597 seconds, including 491 seconds of tests.
In run 52986384221, it was cancelled after the tests passed in 492 seconds.
At `5523821a0`, 59 local plays averaged 772 ms each. Preparing a checkout took 232 ms,
including 128 ms copying it. Even removing all preparation would save only 30% locally.
The first of those CI runs needed a 36% saving on tests to leave three minutes spare.

## Acceptance criteria

### S1: An unrelated pull request isn't cancelled

**Given** a pull request that changes nothing under `scripts/agent/eval/`
**When** CI runs on it
**Then** the Repository job finishes with at least three minutes of its limit left.

### S2: A change to the evaluation cases still runs every play

**Given** a pull request that changes a file under `scripts/agent/eval/`
**When** CI runs on it
**Then** every play in `scenarios.test.ts` runs, and **CI result** fails if any of them fails.

## Decisions

- **D1** (owner, 2026-12-31, grilling round 1 Q1a) Give the plays a separate job.
  Skip it only for known unrelated pull requests. Extend S2 to every input to the plays.
  Run them all on unknown changes, pushes to `main` and manual runs. A failure or
  cancellation fails **CI result**.
- **D2** (owner, 2026-12-31, grilling round 1 Q2a) Keep Repository at ten minutes.
  Give the plays one runner and 20 minutes as CHO-151 adds cases. Revisit splitting
  by case when runs regularly exceed 12 minutes.
- **D3** (owner, 2026-12-31, grilling round 1 Q3a) Apply the same selection in
  `pnpm verify:gate`. Keep `pnpm repo:test` and `pnpm agent:eval check` complete.

## Delivery

### Departures

None.

### Contract for dependents

The case checkouts use pinned guidance. The run-triage grader imports the current
experiments command and its Markdown helpers. The workflow test follows relative
imports, but a new input read by path needs its own classification check.
The local gate also runs in older checkouts with current CI scripts and a pinned
manifest. There it keeps the original full command.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `build/ci-workflow.test.ts` checks the split. The two Vitest file lists partitioned all 53 files into 52 and one. The Repository job on the delivery PR measures the whole budget. |
| S2, D1 | `build/ci-workflow.test.ts` checks the plays' inputs, the command and the gate's needs. `scripts/ci/classify-changes.test.ts` covers shared tools, unknown paths and full runs. |
| D3 | `scripts/ci/verify-gate.test.ts` exercises a docs change, a new input and a later reversal. `scripts/agent/eval/kits/tooling.test.ts` checks the simulated command. |
