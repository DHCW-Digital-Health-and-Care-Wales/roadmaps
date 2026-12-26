---
name: code-review-slim
description: Review a diff, branch or PR for correctness before raising a PR.
---

Review the whole change against what it promises and what already works. Use the
target I gave you, or compare this branch and my local work with origin/main. Read
every changed line against its base, open the affected guides and binding ADRs,
follow the behaviour through surrounding code and test conclusions against realistic
cases. Check affected records and ADRs against `docs/AGENTS.md` so live claims,
dependent obligations and cited tests match the code.

Tell me whether it works. Grade each finding by
`docs/operations/finding-grades-slim.md` and lead with the most consequential. For
each, show where it happens, how someone triggers it, what goes wrong and how to fix
and verify it. Separate missed requirements from regressions. Revisit earlier findings
on a second pass, state what you ran versus relied on, and list every unread part of
the diff by path and lines (or say none) plus anything you couldn't check.

Keep the review read-only and in chat unless I ask you to post it with `--comment`.
