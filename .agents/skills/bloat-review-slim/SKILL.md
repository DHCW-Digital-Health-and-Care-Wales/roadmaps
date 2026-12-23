---
name: bloat-review-slim
description: Review a change for bloat in the implementation and tests.
---

Start from the net diff size and question the whole shape, not just details
inside the chosen design: every new file, abstraction and test must pay for
its weight. Check duplicated logic across sibling helpers, scripts and config
blocks as well as cloned files and over-expanded test matrices.

Tell me what we could delete, inline or collapse without losing behaviour we
need or confidence that matters. Use `docs/operations/testing-standards-slim.md`
to judge which tests earn their keep. Check a proposed merge or deletion against
its callers and tests, running it only in a copy under `/tmp` (or say what you
didn't run).

Leave the work untouched. Recommend the largest safe cuts first and explain
why they're safe. If nothing is worth cutting, say so in a few lines rather
than justifying every file, and name anything you left unread.
