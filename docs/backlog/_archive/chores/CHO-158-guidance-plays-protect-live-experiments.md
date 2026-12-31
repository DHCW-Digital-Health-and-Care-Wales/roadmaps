# CHO-158: Guidance plays protect live experiments

- **Status**: Done — live experiments require the plays and delivery omits them.
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-007 (CI routing), ADR-016 (the root package's tooling)
- **Delivered**: _(PR link in merge history)_

## Summary

A broken grader can waste model calls and distort an experiment. It can also hold
up a product deployment, even when the product checks pass. Keep the framework
tests in delivery, report the scripted plays separately and require them to pass
before a live experiment spends anything.

## Measurement

At `990d1f3b9`, the split introduced in #948 leaves Repository with time to spare.
On that PR's run 52997838007, Repository took 152 seconds and Guidance plays took
475 seconds. The latter still gates every deployment. The command that starts
a live experiment has no such prerequisite.

## Acceptance criteria

### S1: Product checks stand alone

**Given** any change, including one to the evaluation suite
**When** CI and the local delivery gate run
**Then** they retain the framework tests and omit the full scripted plays.
**And** a play failure cannot hold back CI result or deployment.

### S2: Changes to the plays get independent feedback

**Given** a pull request changing the evaluation suite or its inputs
**When** the advisory workflow runs
**Then** it runs all scripted plays without model access and reports failures.

### S3: Paid work waits for passing plays

**Given** an authorised new or resumed experiment or a judge needing a model call
**When** the complete scripted check fails or cannot run
**Then** no model call starts.
**And** a narrow selection or prior approval cannot bypass the check.

### S4: Offline work stays independent

**Given** a report, coverage count or cached judgement
**When** no model call is needed
**Then** it needs no play run. The explicit full and focused scripted checks remain available.

## Decisions

- **D1** (owner, 2026-12-31, chat after #948) Move the full plays out of delivery
  and into a separate advisory workflow on evaluation changes. Keep ordinary framework
  tests in CI. This replaces CHO-157 S2 and D1 and the local selection in D3.
- **D2** (owner, 2026-12-31, same chat) Require the full plays to pass before spending
  on real evaluation runs. Retain the explicit scripted check.

## Delivery

### Departures

None.

### Contract for dependents

The advisory workflow follows the suite, the current graders' imports and the
tools that run them. Add new inputs read by path to its filter. A live run checks
all plays locally even if a pull request had no advisory result.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `build/ci-workflow.test.ts` checks CI result and the root test selection. `scripts/ci/verify-gate.test.ts` checks full and delta runs. |
| S2 | `build/ci-workflow.test.ts` follows the graders' imports and checks the separate command and warning. |
| S3 | `scripts/agent/eval/eval.test.ts` simulates failed and interrupted plays before a narrow run, a resume and both judge commands. It checks the baseline, focus guard, queue order, changed pins and concurrent calls. |
| S4 | `scripts/agent/eval/semantic.test.ts` checks cached judgements. `eval.test.ts` checks offline dispatch. The focused check still runs with `pnpm agent:eval check skill-routing`. |
