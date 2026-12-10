---
name: test-review
description: >-
  Audit tests added or changed in a diff, branch or PR for test value and
  discrimination. Use beside code-review and quality-review whenever tests
  change.
---

# Test review

Audit every test added or changed in the pinned diff against
`docs/operations/testing-standards.md` and the relevant area `AGENTS.md` guides.
Catch two failures: **bloat** (tests that do not earn their keep) and **hollow
guards** (tests that stay green when the behaviour they claim to guard breaks).

`code-review` owns requirements and regressions; `quality-review` owns code
design; `threat-review` owns security. This skill owns test value and
discrimination.

## How to review

1. Read `docs/operations/testing-standards.md`, the `AGENTS.md` along each
   changed test's directory ancestry, and the full test diff beside the code
   under test. Leave the checkout untouched.
2. Judge each added or changed test on its merits: what real failure it catches,
   whether it belongs at that seam, and whether a guard test genuinely fails
   _red_ if the protected behaviour breaks. Prefer deleting or consolidating
   weak tests over softening them.
3. Report in the conversation only: a brief verdict, actionable findings with
   `path:line` and concrete action (delete, trim/merge, or fix) — or state that
   every changed test earns its keep — plus any part of the test diff left
   unread.
