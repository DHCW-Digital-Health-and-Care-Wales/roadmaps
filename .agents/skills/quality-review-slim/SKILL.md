---
name: quality-review-slim
description: Review a diff, branch or PR for maintainability and repository conventions before raising a PR.
---

Review the requested change or area as if you were going to maintain it. With no
target, include everything on this branch and in the working tree since origin/main.
Read every changed line against its base and judge the design against surrounding
code, area guides and binding ADRs.

Skip rules tooling already enforces, but catch evasions and unreasoned suppressions.
Watch for names that understate behaviour or encode temporary state, files grown
past a natural split, and comments, docs or ADRs the change makes false. Flag
unrequested guide-rule additions in delivery PRs as P1; route rule proposals to a
retrospective.

Tell me what works well, what makes the next change harder and what you'd simplify.
Ground each finding in code with its cost, grade it by
`docs/operations/finding-grades-slim.md`, hand off possible bugs and list every unread
part by path and lines (or say none). Account for earlier findings on a repeat review.

Leave the code alone and report in chat unless I request a PR comment with
`--comment`.
