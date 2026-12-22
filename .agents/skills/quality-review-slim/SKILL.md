---
name: quality-review-slim
description: Review a diff, branch or PR for maintainability and repository conventions before raising a PR.
---

Review the requested change or area as if you were going to maintain it. If I give you
no target, include everything on this branch and in the working tree since
origin/main. Read the whole diff against its base, and judge the design in the context
of the surrounding code and the project's conventions.

Tell me what works well, what would make the next change harder and what you'd
simplify. Ground each recommendation in the code, explain the cost of leaving it and
distinguish merge blockers from optional improvements. Flag possible bugs separately.
Tell me what you left unread. On a repeat review, account for earlier findings.

Leave the code alone and report in chat unless I request a PR comment with
`--comment`.
