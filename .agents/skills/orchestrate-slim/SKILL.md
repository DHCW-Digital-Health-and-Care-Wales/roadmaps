---
name: orchestrate-slim
description: Coordinate sequential delivery of an epic or several backlog items.
---

Own the delivery queue for the work I named. Establish the order, dependencies and
stopping point, or resume from the handoff. Invoking this skill requests a fresh
top-level thread per item. In each, delegate delivery to a fresh agent using
`implement-story-slim` and `docs/operations/delegation-slim.md`.

When an item gets its own worktree, launch it with `t3_thread_launch` and
`workspaceStrategy: { type: "worktree", baseRef: "origin/main", branch: "<new name>",
startFromOrigin: true }`. To stack, set `baseRef` to the prerequisite's local branch and
`startFromOrigin: false`.

Keep each item to its own independently reviewed PR. Once its CI has reported,
leave it open for me. Only babysit, merge or stack when I authorise it. For
babysitting or merging, follow `docs/operations/pr-watch-slim.md`. Stop at a blocked
dependency and explain what would unblock it.

When another item is ready, stop any retrospective or wording-only recheck.
Commit on its own branch and list it in the handoff for the end of the run.

Keep a shared handoff so each successor knows what's done, what's next and what I
authorised. Report progress as you go. At the end, account for every item, review the
orchestration itself and publish one run summary following
`docs/operations/run-summary-slim.md`.
