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
