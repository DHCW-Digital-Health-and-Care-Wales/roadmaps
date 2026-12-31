# CHO-157: The Repository job finishes well inside its limit

- **Status**: Needs grilling — the owner chooses how (Q1)
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016 (the root package's tooling)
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
(`base` in `scripts/agent/eval/config.ts`), so what a pull request changes elsewhere can't slow it.

## Acceptance criteria

### S1: An unrelated pull request isn't cancelled

**Given** a pull request that changes nothing under `scripts/agent/eval/`
**When** CI runs on it
**Then** the Repository job finishes with at least three minutes of its limit left.

### S2: A change to the evaluation cases still runs every play

**Given** a pull request that changes a file under `scripts/agent/eval/`
**When** CI runs on it
**Then** every play in `scenarios.test.ts` runs, and **CI result** fails if any of them fails.

## Open questions

- **Q1** (owner): how should the job get its time back?
  - **a** (recommended): give the plays a CI job of their own, run only when something they read
    changes. Every other pull request then saves about seven minutes.
  - **b**: raise the job's limit to 20 minutes. It is one line, but every pull request still waits.
  - **c**: split the plays across parallel runs. Every pull request still pays for them.

## Decisions
