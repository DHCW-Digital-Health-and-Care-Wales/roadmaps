---
name: next-grill
description: Finish a grilling session, merge the agreed decisions and start the next grill in a new thread.
disable-model-invocation: true
---

When I invoke `next-grill`, I'm confirming what we just agreed. Take the updated
records through review and raise a PR using the `implement-story` workflow. If their PR
is already open, use it, and review anything added since its last review. Don't implement
the decisions. I authorise you to babysit and merge this PR only, following the
workflow's PR watch guide.

Once the reviewed records are on the open PR, launch one new top-level thread to grill me
on the next unsettled item in the same epic or slice, in its own worktree on a new branch
from this PR's branch. Give it the item, the relevant records and any decisions it depends on. Use the
same version of `grilling` we just used. Before its records go through review, it must
wait for this PR to merge and move only its own commits onto the updated base. Link me to
the new thread.

Then see this PR through to a confirmed merge. Tell the new thread when it merges, or if
a decision changes first.

If the order is unclear, ask me which item is next. If none remain, tell me we're
done instead of starting another thread.
