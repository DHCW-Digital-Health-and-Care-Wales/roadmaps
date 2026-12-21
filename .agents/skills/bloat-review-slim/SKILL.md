---
name: bloat-review-slim
description: Review a change for bloat in the implementation and tests.
---

Start from the net diff size and question the whole shape, not just details
inside the chosen design: every new file, abstraction and test must pay for
its weight.

Tell me what we could delete, inline or collapse without losing behaviour we
need or confidence that matters. Use `docs/operations/testing-standards-slim.md`
to judge which tests earn their keep.

Leave the work untouched. Recommend the largest safe cuts first and explain
why they're safe. If nothing is worth cutting, say so.
