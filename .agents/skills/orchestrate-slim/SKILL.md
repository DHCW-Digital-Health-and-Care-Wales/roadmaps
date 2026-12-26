---
name: orchestrate-slim
description: Coordinate sequential delivery of an epic or several backlog items.
---

Deliver the work I named in dependency order to an agreed stopping point, or resume
from the handoff. Give each item a fresh top-level thread, delegating to a fresh
agent using `implement-story-slim` and `docs/operations/delegation-slim.md`.

While I grill, deliver items with merged records, adding more at each handoff, except
any an open question could change. After the first two PRs of a repeated change, show me
before and after and wait.

When an item gets its own worktree, launch it with `t3_thread_launch` and
`workspaceStrategy: { type: "worktree", baseRef: "origin/main", branch: "<new name>",
startFromOrigin: true }`. To stack, set `baseRef` to the prerequisite's local branch and
`startFromOrigin: false`.

Keep each item to its own independently reviewed PR. Once its CI has reported,
leave it open for me. Only babysit, merge or stack when I authorise it. For
babysitting or merging, follow `docs/operations/pr-watch-slim.md`. Stop at a blocked
dependency and explain what would unblock it.

Keep a shared handoff of what's done, what's next and what I authorised. Report
progress. At the end, review the orchestration and follow
`docs/operations/run-summary-slim.md`.
