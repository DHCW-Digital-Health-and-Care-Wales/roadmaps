---
name: refine-sizing
description: >-
  Size and optionally split backlog entries so each fits one delivery context window
  without compaction and a full-diff review. Use for "refine <target> sizing" (e.g.
  story, chore, defect, slice or epic sizing) or checking whether backlog work should
  be split.
---

# Refine sizing

Check whether each target backlog entry fits comfortably inside one delivery agent's
context window (avoiding compaction) and produces a diff reviewers can read whole.

- **Calibrate from recent runs**: read enough recent reports in
  `docs/analysis/delivery-runs/` (and check their merged commits' diff sizes) to see
  both clean and over-sized deliveries — zero compactions and zero unread diff parts
  versus items that ran too large.
- **Assess and propose splits**: inspect the target record(s) and the code they touch,
  report whether each entry is sized well or should be split with the supporting
  evidence, weighing compaction and review risk against per-item overhead, and propose
  independently deliverable splits that preserve every requirement.
- **Confirm before editing**: wait for the owner's go-ahead before editing backlog
  records, then apply approved changes under `docs/AGENTS.md` and
  `docs/backlog/_templates/` (moving a grilled record's scenarios verbatim and
  recording the split in Decisions).
