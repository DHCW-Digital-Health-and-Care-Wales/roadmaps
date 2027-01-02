# Delivery run: Guidance replays and evaluation cleanup

- Run key: 2027-01-02-guidance-replays
- Captured at (UTC): 2027-01-02 17:29
- Started / stopped (UTC): 2027-01-02 10:48:15 to 17:27:01, about 399 minutes from first launch to last merge. Excludes [planning](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/976) and writing this report.
- Workflow revision: `386ae6e1b` at launch. CHO-159 changed the retrospective and evidence guidance at `5e3872f5a`. CHO-160 started at `486fc2eee`.
- Scope and policy: One coordinator, three successive item threads in fresh worktrees. Each started from main after the previous merge. The owner approved each merge separately. Leave other active studies and their inputs alone.
- Outcome: All three chores merged. The owner parked [gate timing](../agent-experiments/gate-timing-after-reviews.md) and [settled decisions](../agent-experiments/grilling-owner-decisions.md). Neither candidate was tried.
- Coverage: Item handoffs, PRs, check times, merge trees and the [separate grouped results](../agent-experiments/runs/2027-01-02-grouped.md). Stage times overlap. Active human time, model tokens and delivery cost are unknown. This queue launched no model trials, historical replays or judge calls.

## Items

The coordinator and item threads used Codex Astra high. Each used Claude Opus 5.6 high for delivery,
Correctness A and Quality, Codex Astra high for Correctness B and Gemini Neon high on Antigravity
for Bloat. Only the replay risk change called for Security (Claude Fable 5.2 high).
Finding counts below include overlapping reports from different reviewers and exclude nits.

At each approved head ten checks passed, including CI result and advisory guidance plays, and ten
were skipped. No CI or bot finding was observed. No review bot report was visible at readiness.
Each final revision included edits after the review limit, so escapes after a full independent pass
on that exact revision are unknown. The coordinator checked each merge tree against the approved
changes and current base. No PR fix workers were used. No human rescue was observed across the
three items, excluding owner decisions, changes of scope and PR review. Each item fed this one
retrospective. Separate retrospective times and item compactions are unknown.

### CHO-159 · Test guidance against real deliveries

- [#978](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/978) · `f643f76bd` merged as `5e3872f5a`. A historical replay can reach private data and live services. The owner must hear the risks and accept the remaining exposure for that replay. Spend and live actions need their own authority.
- Timing: 188 minutes, 10:48 to 13:56. Initial delivery took about 22 minutes including about 7 in review. The revision took another 10 including 6 in review. Gates took 66 and 60 seconds. The initial delivery also ran offline plays in 265 seconds. CI took about 10 and 8 minutes respectively.
- Reviews: 13 tasks. A, B and Quality each ran twice and Bloat once, then A, B and Security each ran twice on the new scope. Addressed 3 P1, 12 P2 and 17 P3 reports, none declined.
- Rework and recovery: The owner challenged the requirement for an isolated environment. One scope update replaced it with the warning and decision above, rebased over [#977](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/977). No separate fix push. Final wording changed after review.
- Retro: The exhaustive rule inventory is gone. Keep the manual replay and reversible proposal route provisionally. The [worked example](../../backlog/_archive/chores/CHO-159-test-agent-guidance-against-real-deliveries.md) is fictional. It demonstrates the warning format. It establishes neither host safety nor an effect on delivery.

### CHO-151 · Verify evaluation safeguards

- [#981](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/981) · `886e7c10e` merged as `486fc2eee`. Pilots now require a valid date and evidence. Estimates separate models and case sizes.
- Timing: 53 minutes, 13:57 to 14:50. About 37 minutes from launch to the first PR including about 26 in review. Gates took 143 and 63 seconds. A 516-second run of offline plays overlapped first-round review. Final CI took 10 minutes.
- Reviews: 10 tasks. A ran three times, B four, Quality twice and Bloat once. Addressed 3 P1, 10 P2 and 10 P3 reports. Declined one P3 to keep the estimator separate.
- Rework and recovery: After review the coordinator found small estimates shown as $0 and missing bills indistinguishable from zero. One fix push added coverage. Direct examples on the new revision showed $0.43, less than one cent and unknown as distinct results.
- Retro: The defect was in the calculation's presentation. The new tests cover it directly. No further instruction proposed. Pilot work stays parked. The separate judge calibration and interaction work were outside this queue.

### CHO-160 · Trim the guidance suite

- [#983](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/983) · `05d579e7e` merged as `d8fa053bb`. The owner released the two stopped comparisons for cleanup during the audit. Eight cases went, leaving 66. Twelve wording variations moved to direct tests.
- Timing: 156 minutes, 14:51 to 17:27. About 66 minutes to the first PR including two review rounds of about 7 and 2 minutes. Gates took 166 and 40 seconds. Final CI took 8 minutes.
- Reviews: Eight tasks, two each for A, B, Quality and Bloat. Seven P2 and ten P3 reports addressed, one in part. Kept the distinction between judge consumers and cases in the suite. Restored the check for a reason given only in chat after the review limit.
- Rework and recovery: Rebased over #982. One documentation fix push after the coordinator flagged an attribution error. The owner had released cases for audit. The delivery team chose which coverage to give up.
- Retro: The [audit](../../backlog/_archive/chores/CHO-160-trim-guidance-evaluation-cases-after-the-trials.md) records the losses, including checks for a final fresh review, focused reruns, handling a failed gate and applying settled choices. Three known limitations still reach retained cases, involving clock doubts, dead links and a missing story.

## Learnings and next evaluation

- About 200 of 399 minutes elapsed between the last check and merge across the three PRs (119, 2 and 79 minutes). Only #981 had approval before checks finished. These intervals include notification and decision time. They cannot measure active review effort or savings from faster checks.
- The offline suite took 418 and 413 seconds before cleanup and 327 seconds once afterwards on the same host. That suggests about a fifth less elapsed time. Changing a merge method still touched seven places instead of eight. A review wording example now takes one table line. All 13 deliberately broken safeguards were caught. Those checks exercise the graders. Better agent decisions remain unproven.
- Keep separate readiness messages from item threads. The coordinator used PR updates to track readiness and checked CI before merging. Approval for #981 arrived before the final handoff. All three handoffs informed this report.
- Follow-up work: CHO-161 tracks the three shared limitations for offline checks. No further guidance edit proposed. The cost display and attribution were corrected in their PRs. The two parked records retain the nine known faults and what would justify reopening. This report leaves other experiments unchanged.
- Next comparison: Across the next three retrospectives, check whether one queue produces one evidence-based proposal where warranted, with a counterexample and a way to revert. Revisit CHO-159 if proposals lack those, incidents disappear or routine totals double-count them. For a disputed judgement, first compare the original decision with a similar delivery. A fresh historical replay needs its own risk decision. Reserve a controlled comparison for a repeatable question with a trustworthy grade.

### Relevant observations

- Routine totals for timely-startup-checks: 3 item thread launches, 3 checked at about three minutes and already started, 0 missed, 0 unknown. No incidents included. Reviewer launches are separate. CHO-159 counted four, and startup outcomes for the other 27 are unknown here.
