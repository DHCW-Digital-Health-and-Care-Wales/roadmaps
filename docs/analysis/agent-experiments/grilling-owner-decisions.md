# Can the interviewer settle engineering details while preserving owner choices?

- Status: Closed
- Role: Interviewer using grilling-slim
- Impact: Avoidable owner questions can delay a decision round.
- Development: Both models went from 0/3 to 3/3 on the scheduling interview after replay.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials across all questions. Projected $50, completed at $57.10 estimated list cost.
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

2026-12-28. Under the original wording, Neon put implementation choices
to the owner and Opus missed owner decisions. With the candidate, all six
interviews covered the five owner topics and avoided the tested engineering
questions. Propose the narrow grilling edit. A different task would test
whether the distinction transfers.

2026-12-28. The owner adopted the distinction between owner decisions and
engineering choices in [#877](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/877)
(`72f0317fb`). Closed on the scheduling evidence. Whether it transfers to
other interviews remains untested.
