---
name: code-review-slim
description: Review a change for correctness. Use only when the slim version is requested.
---

Review the whole change against what it promises and what already works. Use the
target I gave you, or compare this branch and my local work with origin/main. Read
every changed file against its base, follow the behaviour through the surrounding code
and test your conclusions against realistic cases. Judge defensive checks against real
trust boundaries, separating untrusted external input from artifacts already validated
at build time or an outer boundary.

Tell me whether it works. Lead with the most consequential findings. For each, show me
where it happens, how someone would trigger it, what goes wrong and how to fix and
verify it. Separate missed requirements from regressions. Revisit earlier findings on
a second pass, state what you ran versus relied on and be explicit about anything you
left unread or couldn't check.

Keep the review read-only and in chat unless I ask you to post it with `--comment`.
