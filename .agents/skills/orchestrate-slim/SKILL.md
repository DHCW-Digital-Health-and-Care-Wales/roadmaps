---
name: orchestrate-slim
description: Coordinate sequential delivery of an epic or several backlog items.
---

Own the delivery queue for the work I named. Establish the order, dependencies and
stopping point, or resume from the handoff. Invoking this skill requests a fresh
top-level thread per item. In each, delegate delivery to a fresh agent using
`implement-story-slim` and `docs/operations/delegation-slim.md`.

For a new or stacked worktree, look up `t3_thread_launch` in
`docs/operations/t3-tools.md`.

Keep each item to its own independently reviewed PR. Once its CI has reported,
leave it open for me. Only babysit, merge or stack when I authorise it. For
babysitting or merging, follow `docs/operations/pr-watch-slim.md`. Stop at a blocked
dependency and explain what would unblock it.

Keep a shared handoff so each successor knows what's done, what's next and what I
authorised. Report progress as you go. At the end, account for every item, review the
orchestration itself and publish one run summary following
`docs/operations/run-summary-slim.md`.

A thread launch returns before the worktree exists or the first run starts. Read the
thread once, when `.agents/lanes.md` has you check that a worker started, and report
success only if its first run has. If a launch fails or its reply is lost, look for a
thread it created before launching again.

Keep the handoff yourself. On every `t3_thread_launch`, including retries, set
`notifyOnCompletion: true` to request a wake when the first run ends. For a thread
resumed with `t3_thread_send`, arrange separately to check its result.

Only a session that takes the whole queue over from you changes the handoff
and any checkout you share, from its launch on, unless the startup check shows
it never started and you have stopped it.
