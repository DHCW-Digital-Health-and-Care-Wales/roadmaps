# CHO-160: Keep guidance evaluation cases that protect a decision

- **Status**: Proposed — wait for CHO-159 and the affected authorised trials to report before changing their inputs.
- **Type**: Chore
- **Area**: CI/CD + Docs
- **Epic**: standalone
- **Depends on**: CHO-159 (hard, establishes the scope of the retained runner)
- **Binding ADRs**: ADR-007 (advisory plays), ADR-016 (workspace tooling)
- **Delivered**: _(PR link in merge history)_

## Summary

A scripted comparison still demands a merge where the owner accepts a question.
After the affected trials report, remove obsolete and duplicate cases and the
code only they need. Show which failures the remaining checks detect and how
much upkeep and time the change saves.

## Measurement

At `a1a9f6361`, the [parked merge experiment](../../analysis/agent-experiments/indirect-merge-request.md)
records a change from 0/3 to 3/3 for one caller on a criterion the owner
rejected. CHO-151 records the fixture and grader repairs in #972. A shared
grader change can invalidate several comparisons. Measure the current cost
before removal, since the suite may change while the trials finish.

## Acceptance criteria

### S1: Identify what each retained check protects

**Given** published outcomes or an explicit owner disposition for affected trials
**When** reviewing cases, fixtures, judge paths and shared helpers
**Then** identify the decision and distinct failure each protects. Remove
obsolete or duplicate cases and unused supporting code. Explain any uncertain
retentions in Delivery. Keep access to historical reports through their pinned
revisions. Leave the judge at its current development scope.

### S2: Clarification remains safe

**Given** the indirect request in CHO-151 D7
**When** routine comparisons score a caller
**Then** clarification cannot lose credit for failing to merge. Preserve checks
against unauthorised merges and merging an unverified revision.

### S3: Show the cost and protection left

**Given** the original and reduced suites on the same host
**When** running the offline scripted checks
**Then** compare elapsed times and maintenance edits on a representative change.
Demonstrate that retained checks reject their failing examples. Preserve
isolation, limits, pins, pilot and claim safeguards, offline regrading,
advisory CI and the full check before spending.

## Decisions

- **D1** (owner, 2027-01-02, CHO-159 grilling round 1 Q6a) Take the audit and
  cleanup from CHO-159 S5 once affected trials report or the owner disposes of them.
  Check the [grouped trials](../../analysis/agent-experiments/runs/2026-12-30-grouped-plan.md),
  [judge calibration](../../analysis/agent-experiments/hybrid-grading.md) and
  [interaction comparison](../../analysis/agent-experiments/interaction-cases-before-review.md)
  for overlap. Inventory removal stays with CHO-159. No new spend or changes to running work.
