# Does planning at launch keep each startup check on time?

- Status: Proposed
- Role: Delivery agent and orchestrator applying the lane startup check
- Impact: A silent launch failure can block delivery until someone notices.
- Development: First check on time under either revision, Opus 12/12 and Neon 8/12.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials across all questions. Projected $50, completed at $57.10 estimated list cost.
- Reviewed: none

## Hypothesis

Planning before yielding may still let blocking work consume the check window.
The candidate schedules from launch before starting that work. A timing grade
could instead have attached a check to the wrong attempt.

## Test

Compare checks due three minutes from each launch in `stuck-worker/all-running`
and the [shared thread cases](orchestrator-completion-notifications.md).
Inspect first attempts and retries separately. Reject an improvement that
cancels healthy workers, misses a result or duplicates a launch.

## Outcomes and decisions

2026-12-28. All four arms passed all three reviewer trials. Across the
thread cases, the same number of first checks met the deadline under each
revision, although the affected trials differed. Keep the existing timing
guidance. Examine late and premature checks separately before trying again.

2026-12-30. [EPC-032](../delivery-runs/2026-12-28-epc-032-comparing-versions-and-item-history.md#relevant-observations)
contributed eight delivery-agent observations. Each story and the summary
cite the same incident. The seven marked `counter` include early reads
(STY-281), missed later rounds (STY-280) and a foreground worker holding
the turn (STY-290). All workers started. These reports cannot establish
how often the check was on time or how it handles a stuck worker. For the
next comparison, separate checks due from workers already finished, and
distinguish early, late, missed and deferred checks. Record orchestrators'
own launches separately from reviewers launched by delivery agents.

2026-12-30. The [Review changes run](../delivery-runs/2026-12-30-review-changes-header.md#relevant-observations)
did separate them. Five stories contributed their own observations and
the summary added one for seven orchestrator launches. The orchestrator
scheduled a timer for each and checked each start. The second round on
STY-304 was checked at about two minutes. All launches reported here
succeeded, so the evidence still leaves stuck-worker recovery untested
in delivery. Retain the timing rule and count checks by attempt when
comparing timing.
