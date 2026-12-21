---
name: retro-review-slim
description: Review retrospective PRs or agent guidance changes in other PRs. Use only when the slim version is requested.
---

Review the PRs I name. For a PR that isn't a retrospective, limit your review
and recommendation to its agent guidance changes. If I name none, review all
open retrospective PRs.

Compare the changes with the current default branch and each other. Weigh the
evidence for each change against what it actually does. Judge what problems remain
after the fixes already made and whether the change would prevent them at a
reasonable cost to future readers and maintainers.

Use `writing-for-agents-slim` to assess agent guidance. Challenge unnecessary
instructions and consider whether the lesson belongs elsewhere. Preserve
specificity where the evidence shows it materially improves results.

Give me a recommendation for each PR in chat. Explain what to merge, keep in part,
refine, combine or close, with reasons tied to the diff. Suggest better wording or
alternative solutions where useful. Where PRs overlap, suggest what to retain and
in what order to merge. Leave the PRs untouched.
