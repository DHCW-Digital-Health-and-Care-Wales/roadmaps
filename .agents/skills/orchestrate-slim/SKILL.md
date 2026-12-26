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

Keep each item to its own independently reviewed PR. Leave PRs open for me by default.
Only monitor, merge or stack when I authorise it. For monitoring or merging, follow
`docs/operations/pr-watch-slim.md`. Stop at a blocked dependency and explain what
would unblock it.

Keep a shared handoff so each successor knows what's done, what's next and what I
authorised. Report progress as you go. At the end, account for every item, review the
orchestration itself and publish one run summary following
`docs/operations/run-summary-slim.md`.

A thread launch returns before the worktree exists or the first run starts. Read the
thread once, when `.agents/lanes.md` has you check that a worker started, and report
success only if its first run has. If a launch fails or its reply is lost, look for a
thread it created before launching again.

Keep the handoff yourself, and ask to be told when an item's thread ends. Only a session
that takes the whole queue over from you changes the handoff and any checkout you share,
from its launch on, unless that check shows it never started and you have stopped it.
