---
name: merge-it-no-review
description: Raise a PR and babysit it through merge without running the independent review lanes.
disable-model-invocation: true
---

Follow the `merge-it` workflow for the current change, but skip the independent
review lanes, including rechecks. Note in the PR that I waived those reviews.
Keep validation, CI and all other merge requirements in place.

Invoking `merge-it-no-review` authorises you to babysit and merge this PR only.
