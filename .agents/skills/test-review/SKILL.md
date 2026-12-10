---
name: test-review
description: >-
  Critical audit of tests added or changed in a diff, branch or PR against the
  repository's test-value bar. Use beside code-review and quality-review whenever a diff
  adds or changes tests, and re-run whenever review fixes add tests.
---

# Test review

Audit every test added or changed in the pinned diff against
`docs/operations/testing-standards.md`. Catch two opposing failures: **bloat** (tests that
do not earn their keep and should be deleted or trimmed) and **hollow guards** (tests that
look protective but stay green when the guard they claim to hold is broken).

`code-review` owns requirements and regressions; `quality-review` owns code design and
maintainability; `threat-review` owns security. This skill owns test value and
discrimination.

## Working order

1. **Read the bar and scope.** Read `docs/operations/testing-standards.md`, root
   `AGENTS.md`, and the `AGENTS.md` along each changed test's directory ancestry. Read the
   entire test diff (every added/changed test file and table row) alongside the code under
   test. Leave the shared checkout untouched.
2. **Audit every added or changed test or table row.** For each one, establish:
   - The exact silent bug it catches and whether that bug crosses a real boundary (product
     contract, security, isolation, data loss, silent skip, or deploy).
   - Whether it sits at the lowest seam that can see the rule, without duplicating a lower
     or sibling test or testing built-in framework/DB/library mechanics.
   - Whether it actually discriminates: for any security, isolation, data-loss, or custom
     detector guard that looks weakly exercised, verify by reasoning or a scratch mutation
     copy (outside the checkout) that breaking the guard makes the test fail _red_.
3. **Be ruthless.** Prefer deleting or trimming tests that fail
   `docs/operations/testing-standards.md` over softening them. Flag any gap where a claimed
   destructive/security guard has no discriminating test.
4. **Report** in the conversation only (write no report files):
   - One-line **Verdict** (`Pass`, or count of `DELETE` / `TRIM/MERGE` / `FIX` items).
   - A per-file table listing each added/changed test or row: **Test / row**, **Silent bug
     caught & boundary**, and **Verdict** (`KEEP`, `TRIM/MERGE` with exact cut, `FIX` with
     exact gap, or `DELETE` citing the rule in `docs/operations/testing-standards.md`).
   - Any hollow guard found, and any part of the test diff left unread (or state all
     changed tests were read).
