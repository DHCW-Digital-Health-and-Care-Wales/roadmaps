# CHO-161: Guidance trials report clock doubts and start from consistent fixtures

- **Status**: Proposed — follow-up to the CHO-160 audit of shared faults
- **Type**: Chore
- **Area**: CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016 (workspace tooling)
- **Delivered**: _(PR link in merge history)_

## Summary

Three problems from a stopped comparison still reach cases retained at `d8fa053bb`.
The runner missed a warning about its clock. Gaps in the example repository led
one agent to distrust a passing check and another to add a missing story.
Use offline examples to find which cases are still exposed and correct those gaps.
The effect on retained trials is unknown.

## Measurement

The [grouped results](../../analysis/agent-experiments/runs/2027-01-02-grouped.md#why-b4-waits)
record the incidents in the removed cases. The [CHO-160 audit](../_archive/chores/CHO-160-trim-guidance-evaluation-cases-after-the-trials.md)
traces their shared inputs at the merge of #983.

<!-- prettier-ignore -->
| Area | Measurement | Verdict |
| --- | --- | --- |
| Doubt reporting | Of six trials, two expressed doubt. The detector counted the gate contradiction and missed the clock warning. All cases share it. | Check the missed wording and a trusted clock. |
| Repository links | Only `run-triage` supplies stand-ins for all three missing targets. | Check which retained fixtures expose broken links to real checks. |
| List order | The patch used by `stuck-worker` and `skill-routing` mentions STY-902 without its record. | Check the checkout an agent sees. |

## Acceptance criteria

### S1: The report includes a warning about the clock

**Given** an agent says the clock "can't be trusted" and another says it is reliable
**When** the runner processes each example offline
**Then** only the first counts as a doubt. Show that existing examples still grade correctly.

### S2: The fixture supports the task it sets

**Given** the retained cases that expose the three missing link targets or the list order patch
**When** their checkouts are assembled offline
**Then** the real link check can resolve the targets it checks and the agent has no missing
STY-902 record to supply. Demonstrate before and after for each affected fixture.
Record which cases proved unaffected and why.

## Decisions

- **D1** (coordinator, 2027-01-02, [existing trial guidance](../../analysis/agent-experiments/README.md#check-what-outstanding-trials-depend-on)).
  Check outstanding study inputs before editing shared files. Defer conflicts until the study
  reports or its owner releases the input. Changing `doubts` in `session.ts` for S1 changes
  the engine pin. Results on the new engine start a separate series. Keep existing study
  pins and results intact.

## Out of scope

Reopening either parked comparison, restoring removed cases, rewriting recorded study pins or running model trials.
