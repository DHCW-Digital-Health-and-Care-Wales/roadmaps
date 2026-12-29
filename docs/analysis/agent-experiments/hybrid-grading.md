# Can a judge recognise equivalent instructions across different wording?

- Status: Running
- Role: Eval maintainer grading grilling and orchestration recordings
- Impact: A phrase list can miss a question or treat a prohibition as an instruction. A model can make the same mistakes at a higher cost.
- Development: [29 December comparison](runs/2026-12-29-hybrid.md) of 58 recordings, 14 repeats and 12 written controls.
- Estimate: The owner authorised up to 350 Neon Low judge calls. No new delivery trials.
- Reviewed: none

## Hypothesis

The [28 December replay](runs/2026-12-28-grouped.md) exposed errors when
headings interrupted a question and a prohibition looked like a queue assignment.
A judge reading a whole exchange might recognise intent better than scripts
matching individual phrases. A competing explanation is that the rubric itself
leaves the boundary unclear. More examples of the same wording cannot settle that.

## Test

Compare the existing checks with one grouped response per example. Use the
[run protocol](runs/2026-12-29-hybrid.md) to count false positives and false
negatives per claim against independently agreed labels. Track disputes, missing
answers, repeatability and cost. Include both instructions and prohibitions.
Keep tool options, startup timing, branch state and other observable actions
under direct checks.

A tie on the recordings, an increase in either error type, or missing examples
on either side of a decision leaves the case for replacement open. Before
promoting any language check, obtain independent human labels on fresh balanced
examples and meet the [runner's calibration standard](../../../scripts/agent/eval/README.md#calibration).
Any new paid run needs its own approval.

## Outcomes and decisions

2026-12-29. Both graders matched 124 of 126 comparable agreed labels. Keep the
judge experimental. The next useful evidence would be a person distinguishing
engineering choices from product or scope questions and labelling examples of
workers actually being asked to take over a queue. Owner decision pending.
