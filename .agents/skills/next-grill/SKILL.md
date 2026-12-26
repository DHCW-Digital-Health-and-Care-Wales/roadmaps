---
name: next-grill
description: Finish a grilling session, merge the agreed decisions and start the next grill in a new thread.
disable-model-invocation: true
---

`next-grill` confirms our agreement and authorises you to babysit and merge only
the records PR. Use `implement-story-slim` and its PR watch guide. Review the records
and open the PR, or review any new edits and update the existing PR. Leave
implementation for later.

Once the reviewed records are on the open PR, start one new top-level thread for
the next unsettled item in this epic or slice. Ask me if the order is unclear.
If none remain, tell me we're done and skip the new thread.

Give the thread its own worktree and branch from this PR's head. Pass it the
item, records and prerequisite decisions, and have it use `grilling-slim`. Link
me to it. It can start grilling immediately. Before review, it must wait for
this PR to merge, then move only its own commits onto the updated base.

Tell the new thread as soon as a decision changes. See this PR through to merge
and notify the thread once confirmed.
