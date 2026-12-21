---
name: bloat-review-slim
description: Review a change for bloat in the implementation and tests.
---

Tell me what we could remove or simplify without losing behaviour we need or
confidence that it works. Use `docs/operations/testing-standards-slim.md` to
judge which tests earn their keep.

Leave the work untouched. Recommend the largest safe cuts first and explain
why they're safe. If nothing is worth cutting, say so.
