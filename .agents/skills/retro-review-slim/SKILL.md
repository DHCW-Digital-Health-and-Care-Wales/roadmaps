---
name: retro-review-slim
description: Review retrospective PRs or agent guidance changes in other PRs.
---

Review the PRs I name, or all open retrospective PRs if I name none. Limit other
PRs to guidance changes. Compare with the default branch and each other.

Trace each proposal to distinct observations. Check counterexamples, alternative
causes, what remains after existing fixes and whether a cheaper check would work.
Could the proposed test refute the hypothesis?

For a behavioural edit, use `docs/analysis/agent-experiments/README.md`. Check
the comparison tested this wording on the right role and effort. Look for missed
guards, grading errors, chance, hidden costs and claims beyond the evidence.
Separate exploratory findings from independent confirmation. Flag any change
to authority for my decision.

Use `writing-for-agents-slim` to assess clarity, placement and upkeep. Challenge
unnecessary instructions and preserve specifics that demonstrably help.
Recommend in chat what to test, merge, retain in part, refine, combine or close
for each PR. Explain gaps, overlaps and merge order with reasons tied to the
diff. Leave the PRs untouched.
