---
name: orchestrate-slim
description: Coordinate sequential delivery of an epic or several backlog items.
---

Deliver the work I named in dependency order to an agreed stopping point, or resume
from the handoff. Start a fresh top-level thread per item, delegating to a fresh
agent using `implement-story-slim` and `docs/operations/delegation-slim.md`.

While I grill the rest, deliver settled items once their records merge, unless an open
question could change them, adding more at each handoff. After two PRs of one repeated
change, show me before and after and wait.

When an item gets its own worktree, launch it with `t3_thread_launch` and
`workspaceStrategy: { type: "worktree", baseRef: "origin/main", branch: "<new name>",
startFromOrigin: true }`. To stack, set `baseRef` to the prerequisite's local branch and
`startFromOrigin: false`.

Keep each item to its own independently reviewed PR. Leave PRs open for me by default.
Only monitor, merge or stack when I authorise it. For monitoring or merging, follow
`docs/operations/pr-watch-slim.md`. Stop at a blocked dependency and explain what
would unblock it.

Keep a shared handoff of what's done, what's next and what I authorised. Report
progress. At the end, review the orchestration and follow
`docs/operations/run-summary-slim.md`.
