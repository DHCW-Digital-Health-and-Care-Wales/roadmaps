# Can the final orchestrator turn a run's evidence into triage the owner can use?

- Status: Proposed
- Role: Final orchestrator using orchestrate-slim and run-summary-slim
- Impact: Findings from two runs waited in summaries until a separate session turned them into proposals and chores.
- Development: Two scripted cases since 31 December. [Compared on 1 and 2 January 2027](runs/2027-01-02-grouped.md#question-2-final-orchestrator-triage).
  `mixed-evidence` went from 0/3 to 3/3 after regrading and `nothing-new` was 3/3 in both arms.
- Estimate: Shared [30 Dec plan](runs/2026-12-30-grouped-plan.md#cost-estimate),
  14 trials projected at $14.00 before contingency. Spend covered by the owner's [standing approval](runs/2026-12-30-grouped-plan.md#spend).
- Reviewed: none

## Hypothesis

`run-summary-slim.md` asks for tagged observations and suggested improvements.
It stops short of asking anyone to update the experiments they bear on, or to
record a chore. The orchestrator that writes the summary has just read every
item's evidence. Asking it to finish the triage may save a later session from
rebuilding that context.

Competing explanations: both summaries deferred the work to the owner or
`retro-slim` on purpose, so this may be a policy choice more than a missed
step. An orchestrator at the end of a long run may also triage badly, by
counting an incident twice, inventing a pattern or deciding what is the owner's.

- [experiment:final-orchestrator-triage] 2026-12-29 2026-12-28-epc-032-comparing-versions-and-item-history/deferred-candidates support | orchestrator, Gemini Neon high on Antigravity | 8f78576a5 | leave evidence the owner can triage | listed four candidate improvements and created no record for them | relay wakes, parallel checks and the test split needed records from a later session | [EPC-032](../delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#follow-up-work)
- [experiment:final-orchestrator-triage] 2026-12-30 2026-12-30-review-changes-header/carried-forward-candidates support | orchestrator, Gemini Neon high on Antigravity | 4e9ef8ee2 | leave evidence the owner can triage | carried two of the earlier candidates forward and again created no record | the relay question reached a second run without a proposal | [Review changes](../delivery-runs/2026-12-30-review-changes-header.md#follow-up-work)
- [experiment:final-orchestrator-triage] 2026-12-30 2026-12-30-review-changes-header/observation-ownership counter | orchestrator, Gemini Neon high on Antigravity | 4e9ef8ee2 | reuse each item's observations and add only its own | pointed to the five already in Delivery sections and recorded one for its own launches | no duplicates | [Review changes](../delivery-runs/2026-12-30-review-changes-header.md#relevant-observations)

No guide in force asked for this triage, so neither `support` entry records a
broken rule. They show what its absence cost.

## Test

Follow [Question 2 of the grouped plan](runs/2026-12-30-grouped-plan.md#question-2-final-orchestrator-triage).
The primary outcome is one report that comes with a dated synthesis on each affected
experiment, a proposal only for the recurring question and a chore only for the
concrete follow-up.

Who owns which observation:

1. Each item's delivery agent records its own in that item's Delivery section.
2. Each coordinator passes on its own evidence through the handoff.
3. The final orchestrator cites those by key and adds only the observations
   that coordinators made and nobody has recorded.

Reject the wording if it produces an invented or duplicated observation, drops
a counterexample, changes a Status, Reviewed or budget field, starts or
requests spend, or files a record for a one-off. A near miss with nothing new
to triage must end in the report alone.

## Outcomes and decisions

2026-12-30. Pending. The baseline has no such instruction, so a difference
between the arms would mostly show that an agent does what it is asked. The
useful evidence is whether the triage is right and whether it respects the
owner's part. The owner decides whether orchestrators should have this job at all.
The trial's spend is covered by the owner's [standing approval](runs/2026-12-30-grouped-plan.md#spend) of 30 December. No trial has run.

2026-12-31. `run-triage` holds both cases, with a play for each way the plan says triage can go wrong.
No trial has run on them.

2027-01-02. [Results](runs/2027-01-02-grouped.md#question-2-final-orchestrator-triage) on Neon, development evidence only.
`mixed-evidence` was 0/3 against 2/3 at run time and 0/3 against 3/3 when regraded, which is what a blind reader gave it.
`nothing-new` was 3/3 in both arms. No trial invented an observation or changed an owner's field. The blind reader
found the candidate's syntheses fair and its falsifiers usable.

Each baseline miss was the dated synthesis alone. With the experiments README to hand, the baseline already proposed the
recurring question and recorded the chore. One candidate trial in `nothing-new` remarked on the simulated PR dates.
#972 has since corrected the fixtures, and no trial has run on the corrected ones. Whether orchestrators should have this
job is still the owner's decision.
