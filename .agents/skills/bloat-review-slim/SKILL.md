---
name: bloat-review-slim
description: Review a change for unnecessary complexity and tests that add little protection. Use for a bloat review or the Bloat lane.
---

Tell me what we could remove or simplify without losing useful behaviour or
confidence. Review the requested scope, or this branch and local work against
origin/main. Check the requirements and real callers. Challenge speculative features,
unnecessary layers and duplicated work. What would get harder or break if we took
this out?

For each test, ask what plausible bug in our code would make it fail. Look for
assertions that would survive a broken implementation, tests that only confirm a
mock, library or framework behaves as expected, implausible cases and repeated
paths that catch no new failure. Compare existing coverage at the most appropriate
seam using `docs/operations/testing-standards.md`. Keep checks that verify distinct
wiring or contracts or guard against serious risks, even when paths overlap.

Give me a read-only verdict in chat. Recommend the largest safe cuts first.
For each, cite file and line, explain what we save and show what still protects
the behaviour.
Separate substantive findings from nits, revisit earlier findings on recheck and
flag anything you couldn't assess.
