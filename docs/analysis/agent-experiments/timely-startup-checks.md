# Does planning at launch keep each startup check on time?

- Status: Running
- Role: Delivery agent and orchestrator applying the lane startup check
- Impact: A silent launch failure can block delivery until someone notices.
- Development: CHO-151 corrected baseline, Opus checked late in all-running. Neon missed timing on stacked and never-started.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials and $50 projected list cost across all questions.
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

2026-12-28. Grouped results pending. Verify timing grades before attributing
any difference to the instructions.
