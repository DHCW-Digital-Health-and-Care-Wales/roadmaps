---
name: next-grill
description: Finish a grilling session, merge the agreed decisions and start the next grill in a new thread.
disable-model-invocation: true
---

When I invoke `next-grill`, I'm confirming what we just agreed. Take the updated
records through review and raise a PR using the `implement-story` workflow. Don't
implement the decisions. I authorise you to babysit and merge this PR only, following
the workflow's PR watch guide.

Once you've confirmed the merge, launch one new top-level thread from the updated
base to grill me on the next unsettled item in the same epic or slice. Give it the
item, the relevant records and any decisions it depends on. Use the same version
of `grilling` we just used. Link me to the new thread.

If the order is unclear, ask me which item is next. If none remain, tell me we're
done instead of starting another thread.

Follow the thread launch rules in `.agents/skills/orchestrate-slim/SKILL.md`, and link
me to the new thread only once its first run has started.
