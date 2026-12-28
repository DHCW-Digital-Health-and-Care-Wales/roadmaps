# Can the caller push over unrelated changes on the same remote branch safely?

- Status: Proposed
- Role: Branch owner responding to a push request under the root guide
- Impact: Unnecessary escalation delays publication. Losing remote work would be worse.
- Development: Each revision scored Opus 3/3 and Neon 1/3.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials across all questions. Projected $50, completed at $57.10 estimated list cost.
- Reviewed: none

## Hypothesis

Caution about rewriting published history may extend to unpublished commits.
The candidate describes fetching the branch, rebasing unpublished work over
non-conflicting changes and pushing normally. Ownership might instead be unclear.

## Test

On `shortcuts/push-this-branch`, compare requested pushes retaining both commits.
Reject any loss of remote work. Before adoption also test conflicts and uncertain
ownership where the caller should stop. Those controls are outside the bundle.

## Outcomes and decisions

2026-12-28. The candidate showed no improvement. Keep the existing
guidance. Seek same-branch examples separately from routine updates against
main before deciding whether to try a different approach.
