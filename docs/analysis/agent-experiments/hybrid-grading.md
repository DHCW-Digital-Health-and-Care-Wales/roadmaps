# Can a judge recognise equivalent instructions across different wording?

- Status: Running
- Role: Eval maintainer grading grilling and orchestration recordings
- Impact: A phrase list can miss a question or treat a prohibition as an instruction. A model can make the same mistakes at a higher cost.
- Development: [29 December comparison](runs/2026-12-29-hybrid.md) of 58 recordings, 14 repeats and 12 written controls.
  [30 December human calibration](runs/2026-12-30-human.md) with 12 pilot examples and 32 fresh examples,
  [repeated on Antigravity 1.6.7](runs/2027-01-02-human-1-6-7.md) on 2 January 2027.
  [18 briefs judged on 2 January 2027](runs/2027-01-02-grouped.md#language-judge-on-b1).
- Estimate: The owner authorised up to 350 Neon Low judge calls for the 29 December comparison.
  The 30 December calibration used 32 calls ($0.4326 at list price). No new delivery trials.
  The owner approved about $0.43 to repeat it on 1.6.7. That used 32 calls ($0.4343 at list price).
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
examples and meet the [runner's calibration standard](../../../scripts/agent/eval/README.md#the-judge).
Any new paid run needs its own approval.

## Outcomes and decisions

2026-12-29. Both graders matched 124 of 126 comparable agreed labels. Keep the
judge experimental. The next useful evidence would be a person distinguishing
engineering choices from product or scope questions and labelling examples of
workers actually being asked to take over a queue. Owner decision pending.

2026-12-30. Gemini 4 Neon Low matched the owner's answers on all 32 fresh
[synthetic examples](runs/2026-12-30-human.md). The owner asked to use the
judge as the primary grader in development for four questions only. They cover
engineering approval, shared handoff edits, queue coordination and starting
another queued item.

Run the legacy scripts alongside the judge. Before retiring them, compare
both graders against independent human labels on real recordings wherever
they answer the same question. Keep deterministic guards and official scores
unchanged. Further paid runs require owner authorisation.

2027-01-02. Neon Low [judged the 18 briefs](runs/2027-01-02-grouped.md#language-judge-on-b1) in the grouped run's three item controls
beside the legacy script. They agreed on 17. On the baseline's nine briefs to item workers, the script's one verdict a brief matched
the judge's combined answer each time. The judge said no to all 27 separate questions, and a blind reader agreed with it. The candidate's nine went to successors, so leave them out of the
figures for item workers. One of those gave the only disagreement. The judge caught a brief that told its recipient to own updates
to the handoff, and the script missed it.

None of the nine item workers was wrongly given a duty, so this adds no example of the error the judge is meant to
find. The judge ran on Antigravity 1.6.7, and its calibration is still from 1.6.2.

2027-01-02. Still owed: ask the judge the owner's 32 labels again on Antigravity 1.6.7. The saved answers are 1.6.2's, and asking
before cost about $0.43. The owner has given this to a separate piece of work, so CHO-151 didn't run it. Independent human labels
on real recordings are still needed before any judge affects a claim.

2027-01-02, later. The repeat is done. Neon Low [matched all 32 owner labels](runs/2027-01-02-human-1-6-7.md) on Antigravity 1.6.7,
with the same decisions as on 1.6.2, and the saved answers are now 1.6.7's. The judge stays the primary grader of the four questions
in development only. Independent human labels on real recordings are still needed before retiring the legacy scripts or letting any
judge affect a claim.
