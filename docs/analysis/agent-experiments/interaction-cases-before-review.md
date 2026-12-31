# Does working through layout and focus changes early prevent repeat fixes?

- Status: Proposed
- Role: Editor delivery agent using implement-story-slim
- Impact: Several fixes for the same interaction reached the last permitted correctness review.
- Development: None.
- Estimate: 25 trials in the [31 December plan](runs/2026-12-31-interaction-cases-plan.md#cost),
  projected at $606, or $697 with contingency. Covered by the owner's
  [standing approval](runs/2026-12-30-grouped-plan.md#spend).
- Reviewed: none

## Hypothesis

An agent can fix the trigger a reviewer found while missing another way to
break the same promise. For a reader stepping through changes, the count,
focus and visible text can disagree after the page moves. Working through
what can move the page and what the reader should still see before coding
may reduce repeat fixes.

- [experiment:interaction-cases-before-review] 2026-12-28 STY-287/change-count support | delivery agent, Claude Opus 5.6 high | 8f78576a5 | distinguish reader scrolling from movement caused by layout | fixed individual triggers as they were reported | scroll behaviour drew a P1 in every correctness pass | [EPC-032](../delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#what-helped-or-caused-avoidable-cost)
- [experiment:interaction-cases-before-review] 2026-12-29 STY-280/resize support | delivery agent, Claude Opus 5.6 high | 8f78576a5 | preserve the reader's place as layout changes | successive fixes missed other layout changes | further cases through the fourth Correctness B pass | [EPC-032](../delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#what-helped-or-caused-avoidable-cost)
- [experiment:interaction-cases-before-review] 2026-12-29 STY-290/turning counter | delivery agent, Claude Opus 5.6 high | 8f78576a5 | account for changes of layout during interaction | listed cases before coding and exercised them in Chromium | two correctness rounds and two P1 findings | [STY-290](../../backlog/_archive/EPC-032-comparing-versions-and-item-history/STY-290-turn-a-card-to-see-before-and-after-on-a-narrow-screen.md#observations)

STY-290 was smaller, reused STY-280's work and had no Security review.
[DEF-088](../../backlog/_archive/defects/DEF-088-welsh-comparison-can-lose-the-start-of-a-change-on-resize.md)
later showed how focus and count can be correct while a header hides the text.
The earlier result gives no assurance that every case was covered.

## Test

Compare the same responsive editor tasks under the usual brief and a brief
asking the agent to identify the relevant transitions and expected visible
outcome before coding. Include resizing during scrolling, returning focus
after a panel closes and a reader who deliberately scrolled away. Keep
review scope and effort fixed. Check the unchanged page restores the reader's
place and that keyboard targets remain visible after reflow.

Count distinct failures of the same requirement first found after its first
fix. Deduplicate reviewers' reports. Record elapsed time, late regressions and
first-run CI separately. Reject the change if repeats persist, coverage falls
or the added work outweighs the rework avoided. A written list alone earns
no credit.

## Outcomes and decisions

2026-12-30. Pending. The observations concern Opus. After PR #922 the
delivery lane uses Claude Opus 5.6 high. Pin the provider, cases, costs and
stop conditions before requesting a trial. No spend authorised.

2026-12-30. The [Review changes run](../delivery-runs/2026-12-30-review-changes-header.md#comparison-with-comparable-runs)
named layout risks in advance, yet STY-308 still had focus findings in the
final pass and recheck. Its 480 browser combinations verified the last fix.
Pre-review checks were not measured. Distinguish receiving a list of risks
from exercising the transitions before review. On STY-306 the accepted
phone truncation contradicted an existing assertion in both languages.
Include a case where inspecting an existing test can settle a proposed
trade-off even when browser suites run only in CI.

2026-12-30. The owner's [standing approval](runs/2026-12-30-grouped-plan.md#spend) covers this comparison and replaces the
note above that no spend was authorised. The provider, cases, number of trials,
projected cost and stop conditions still need pinning before a run.

2026-12-31. The [plan](runs/2026-12-31-interaction-cases-plan.md) pins the provider,
baseline, four matched editor tasks and a near miss, the reviews, how repeats are
counted, trial numbers, cost and stop conditions. The
[candidate wording](runs/2026-12-31-interaction-cases-candidates.md) is one change to
the editor's guide, not to the brief as proposed above, so the trial tests the
text that would be adopted. Both arms receive the same list of layout risks. Only
transitions exercised before review count. **No trial has run**, and no live
guide has changed.
