---
name: refine-sizing-slim
description: Assess backlog item sizes and propose independent splits.
---

Use the `Sizing refiner` lane (`.agents/lanes.md`).

Tell me whether each item fits comfortably in one delivery session and whether a
reviewer could read the whole diff. Compare the likely changes with actual deliveries
in `docs/analysis/delivery-runs/` and their merged diffs.

Where splitting would pay off, propose independently deliverable pieces and show how
they cover the original requirements. Explain the trade-off and wait for my approval.
Then update the backlog under `docs/AGENTS.md`, preserving agreed scenarios and
recording the decision.
