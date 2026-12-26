---
name: orchestrate-slim
description: Coordinate sequential delivery of an epic or several backlog items.
---

Work in dependency order to the agreed stopping point, resuming from any handoff.
Give each item a fresh top-level thread that delegates to a fresh agent using
`implement-story-slim` and `docs/operations/delegation-slim.md`.

During grilling, deliver only items with merged records that no open question
could change. Check for newly eligible items at each handoff. After the first
two PRs of a repeated change, show me before and after and wait for my reply.

Launch worktree threads with `t3_thread_launch` and
`workspaceStrategy: { type: "worktree", baseRef: "origin/main", branch: "<new name>",
startFromOrigin: true }`. To stack, use the prerequisite's local branch as
`baseRef` and set `startFromOrigin: false`.

Give each item its own independently reviewed PR. Once CI reports, leave it open.
Only babysit, merge or stack with my authorisation. Follow
`docs/operations/pr-watch-slim.md` to babysit or merge. Stop at a blocked
dependency and explain what would unblock it.

Report progress. Keep a shared handoff of what's done, what's next and what I
authorised. Review the run and follow `docs/operations/run-summary-slim.md`.
