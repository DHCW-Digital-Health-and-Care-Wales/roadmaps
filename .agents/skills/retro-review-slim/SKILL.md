---
name: retro-review-slim
description: Review retrospective PRs or agent guidance changes in other PRs.
---

Review the PRs I name, or all open retrospective PRs if I name none. Limit other
PRs to guidance changes. Compare with the default branch and each other.

Trace each proposal to distinct observations. Check counterexamples, alternative
causes, what remains after existing fixes and whether a cheaper check would work.
Could the proposed test refute the hypothesis?

For a behavioural edit, check the experiment record where available. If it claims
a tested effect, verify the comparison used this wording on the right role and
effort. If it's untested, check it says so, is small and reversible, and names the
deliveries to watch and the trigger for a revert. Look for missed guards, grading
errors, chance, hidden costs, exploratory results presented as confirmed and claims
beyond the evidence. Flag any change to authority for my decision.

Use `writing-for-agents-slim` to assess clarity, placement and upkeep. Challenge
unnecessary instructions and preserve specifics that demonstrably help.
Recommend in chat what to test, merge, retain in part, refine, combine or close
for each PR. Explain gaps, overlaps and merge order with reasons tied to the
diff. Leave the PRs untouched.
