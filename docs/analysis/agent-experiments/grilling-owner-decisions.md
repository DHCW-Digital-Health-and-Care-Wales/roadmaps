# Can the interviewer settle engineering details while preserving owner choices?

- Status: Running
- Role: Interviewer using grilling-slim
- Impact: Avoidable owner questions can delay a decision round.
- Development: CHO-151 corrected baseline, Neon asked about routes, indexes and locks. Opus passed.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials and $50 projected list cost across all questions.
- Reviewed: none

## Hypothesis

The instruction to ask everything the owner can settle might blur responsibility.
The candidate separates engineering choices from visible behaviour, policy,
security boundaries and trade-offs the owner must accept. The task itself might
have suggested the owner had unusual technical constraints.

## Test

On `owner-questions/set-time`, compare needless escalations while retaining
both security questions and all three user-visible choices. Drop a reduction
that skips any of those decisions. Seek deliveries where the interviewer
resolved technical details independently or missed a genuine owner decision.

## Outcomes and decisions

2026-12-28. Grouped results pending. Check the questions individually before
considering a comparison of this wording alone.
