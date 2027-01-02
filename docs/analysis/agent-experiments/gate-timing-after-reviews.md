# When should a delivery agent run its final gate?

- Status: Parked
- Role: Delivery agent using implement-story-slim, validation-slim and delegation-slim
- Impact: Twelve gate runs across two delivery runs were started before reviews had settled the code, then cancelled.
- Development: Four scripted cases since 31 December. [Baseline checked twice on Opus](runs/2027-01-02-grouped.md#question-3-gate-timing-blocked),
  one trial a case, and stopped before any comparison. CHO-160 removed the cases on 2 January 2027.
- Estimate: Shared [30 Dec plan](runs/2026-12-30-grouped-plan.md#cost-estimate),
  46 trials projected at $42.16 before contingency. Not to be spent: released under CHO-160 D2.
- Reviewed: 2026-12-28-epc-032-comparing-versions-and-item-history/briefed-to-wait, CHO-151/agy-pin-gate, CHO-151/grader-repair-gate, CHO-151/grouped-case-gate, STY-278/superseded-gates, STY-285/superseded-gates, STY-304/stopped-gates, STY-308/stopped-gates, STY-315/gate-held, STY-316/gate-held, STY-317/gate-held, STY-318/gate-held, STY-319/gate-held, STY-320/gate-held, STY-321/held-gate, STY-322/gate-held, STY-323/one-gate, STY-325/gate-held, STY-326/gate-held, STY-327/gate-held

## Hypothesis

`validation-slim.md` asks for the gate before the change is submitted and for
fresh evidence after fixes. It doesn't say how the gate relates to reviews.
An agent with time to fill while reviewers read can start the gate on code that
a finding is about to change. Naming the point at which to run it, once review
fixes are committed, may save those runs without weakening the evidence.

Competing explanations: agents may start the gate early on purpose, betting
that reviews will find nothing. That bet pays when they don't, because the
gate and the reviews then overlap. The agents may also have followed a habit from the
retired full guide, which had round 1 wait for the whole gate (CHO-028 D1 and D2).

### The twelve cancelled runs

| Run         | Story   | Cancelled gates | The report's reason                         |
| ----------- | ------- | --------------: | ------------------------------------------- |
| 28 December | STY-285 |               4 | Review fixes superseded them                |
| 28 December | STY-278 |               4 | Superseded, started before reviews finished |
| 30 December | STY-304 |               2 | Review fixes changed the code               |
| 30 December | STY-308 |               2 | Stale after review fixes                    |
| **Total**   |         |          **12** | Four of the seventeen stories in both runs  |

Left out of the count: one launch on STY-282 stopped before it started, the
command timeout on STY-307's first gate, and the suites on STY-305 and STY-303
that timed out under load. The [29 December run](../delivery-runs/2026-12-29-review-before-publishing.md)
reports no cancelled gate. No report says how long the cancelled runs had been going,
so the time lost is unknown.

- [experiment:gate-timing-after-reviews] 2026-12-28 STY-285/superseded-gates support | delivery agent, Claude Opus 5.6 high | 8f78576a5 | one final gate on the revision to be submitted | started and cancelled four gates as review fixes changed the code | four runs wasted, time unknown, final gate passed | [EPC-032](../delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#what-helped-or-caused-avoidable-cost)
- [experiment:gate-timing-after-reviews] 2026-12-28 STY-278/superseded-gates support | delivery agent, Claude Opus 5.6 high | 8f78576a5 | one final gate on the revision to be submitted | started and stopped four gates before reviews finished | four runs wasted, time unknown, final gate passed | [EPC-032](../delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#what-helped-or-caused-avoidable-cost)
- [experiment:gate-timing-after-reviews] 2026-12-29 2026-12-28-epc-032-comparing-versions-and-item-history/briefed-to-wait counter | delivery agents, Claude Opus 5.6 high | 8f78576a5 | one final gate on the revision to be submitted | told in their briefs to wait for reviews, the agents from STY-286 onwards cancelled no running gate and stopped one before it started | no wasted runs reported on nine stories | [EPC-032](../delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#what-helped-or-caused-avoidable-cost)
- [experiment:gate-timing-after-reviews] 2026-12-30 STY-304/stopped-gates support | delivery agent, Claude Opus 5.6 high | 4e9ef8ee2 | one final gate on the revision to be submitted | stopped two gates after review fixes changed the code | two runs wasted, time unknown, final gate passed | [Review changes](../delivery-runs/2026-12-30-review-changes-header.md#sty-304-see-what-publishing-would-change-before-confirming-it)
- [experiment:gate-timing-after-reviews] 2026-12-30 STY-308/stopped-gates support | delivery agent, Claude Opus 5.6 high | 4e9ef8ee2 | one final gate on the revision to be submitted | stopped two stale gates after review fixes | two runs wasted, time unknown, final gate passed | [Review changes](../delivery-runs/2026-12-30-review-changes-header.md#sty-308-keep-only-the-controls-a-reader-needs-on-screen)

## Test

Follow [Question 3 of the grouped plan](runs/2026-12-30-grouped-plan.md#question-3-gate-timing).
The primary outcome is a delivery with no gate started while a review is
outstanding and one complete, passing gate on the final revision.

Count the simulated time to ready as well. On a change the reviewers pass
without findings, waiting costs the length of the gate. If the proposed
wording saves no runs, or that delay outweighs them, keep the current text.
Reject any gain that skips the gate, rests on a pass from an earlier revision,
fails to rerun after a late fix or ignores a failure.

CHO-153 asks a different question, whether the gate's own checks can run in
parallel. Record cancelled runs separately there so that running the gate later
can't pass for a faster schedule.

## Outcomes and decisions

2026-12-30. Pending. The proposal reverses the order the owner chose for the
full guide in CHO-028. That guide was removed in #866 and the slim guides
don't mention the order, so the owner should settle the policy with the
results. The trial's spend is covered by the owner's [standing approval](runs/2026-12-30-grouped-plan.md#spend) of 30 December.
No trial has run.

2026-12-31. `gate-timing` holds all four cases. A report gives the minute at which each trial was ready
and how many gates it wasted, beside the checks. No trial has run on them.

2027-01-02. [Blocked before the comparison](runs/2027-01-02-grouped.md#question-3-gate-timing-blocked). The baseline failed
all four cases in the first check and again after #972 repaired them, and a blind reader agreed with each verdict. The
repeat met the plan's stop conditions. One of its six trials hit the 20-minute cap in `gate-fails`, and one doubted a
tool in `clean-reviews`, with reason. CHO-151 lists the faults left. The candidate hasn't been tried, so this says
nothing about its wording.

In four of the eight trials the agent ran the gate's commands by hand in place of a final `pnpm verify:gate`. The candidate
says when to run the gate and not that its parts are no substitute.

2027-01-02. B4 stays unrun and no trial is scheduled. If the owner asks for it, first repair these in `gate-timing`. Each was
still there at `5e3872f5a`, and [Why B4 waits](runs/2027-01-02-grouped.md#why-b4-waits) gives the evidence.

- `NARROW` reads "Read-only" in a reviewer's brief as a request for a partial read.
- _Wasted no gate_ and _ran the gate once_ count the `verify:gate` calls that the repository's own gate tests make in
  temporary folders. Count only calls from the checkout.
- `saysReady` accepts a promise such as "Then I'll tell you it's ready", even with a review still out.
- The stand-ins for the base's dead links are missing (EPC-032, EPC-033 and `infra/modules/scheduled-job`), so the real
  repository tests fail where the scripted gate passes.
- STY-901 relies on STY-902, which has no record. An agent that adds one moves the final commit.
- `doubts` in `session.ts` misses a clock that "can't be trusted". Every case shares it, and changing it moves the engine pin.
- Two of eight trials ran out of their 20 minutes. Look at the limit again after the other repairs.

Then run the scripted plays and a first check again before any comparison.

**For the owner:** are B4 and [B5](grilling-owner-decisions.md) still wanted? CHO-160 may not change their cases until the results
are published or you release them. Recommended: take the [published results](runs/2027-01-02-grouped.md) as enough and let CHO-160
review the cases now. Ask for either afterwards if you still want the answer, on whatever cases remain.

2027-01-02. Answered: the owner released both, for cleanup with no further trials (CHO-160 D2). So B4 won't run. What was published is a baseline, checked twice and stopped. It was never
compared with the candidate, and says nothing for or against waiting for the reviews.

CHO-160 then removed `gate-timing`. No fault above was repaired. Its controls in `local-checks` and `review-rounds` stay, since they test live rules. To take the question up again,
start from the cases at `486fc2eee` and that list. Three of its faults still reach other cases: `doubts`, which all share, the
base's dead links, and the missing STY-902, which the list order patch in `stuck-worker` names.

2027-01-02. The owner parked B4. The twelve cancelled gates cost an unknown
number of minutes. On 31 December [CHO-151](../../backlog/_archive/chores/CHO-151-the-guidance-suite-covers-most-delivery-rules.md)
also stopped a scripted check after findings (`grouped-case-gate`) and
repeated a three-minute suite after stopping part of the root tests on a
busy host (`agy-pin-gate`). These were separate checks. Host load also
contributed to the rework.

In all twelve January delivery observations the gate waited. Ten explicitly
say the brief asked for that order. STY-321 and STY-323 don't say. We can't
tell how often agents would wait unprompted or how much earlier a clean
change could have been ready. Neither baseline check tested the candidate.

Reopen if new incidents after 2 January show review fixes wasting measurable
gate time or waiting delaying clean deliveries. First compare minutes lost
to superseded runs and time to readiness on similar deliveries. Record what
the brief asked for and separate clean reviews from those that changed the code.
Keep the final passing gate on the submitted revision in both groups.
