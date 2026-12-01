# CHO-060: A check holds database test setup to the seeding helpers

- **Status**: Won't do — owner, 2026-12-01 (D1); archived
- **Type**: Chore
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — a small source check and its allow-list, once Q1 is answered
- **Delivered**: _(add on delivery)_

## Summary

`CHO-055` cut the raw inserts into the access tables in the database suites from 85
lines to 39, and every line left is the SQL under test: an RLS refusal, a trigger, a
constraint, an invariant the schema suite asserts. Nothing stops the next database test
from setting up its rows in raw SQL again, which is how the 85 accrued; only review and
the guide hold the rule. Done is either a check that fails on a new raw `INSERT INTO` in
`apps/api/tests/integration/` outside a marked allow-list, or Won't do with review and
the guide's line (`apps/api/tests/integration/AGENTS.md`, sharpened by `CHO-056`) as the
only control.

## Measurement

At commit `1a444938`, `git grep -ci 'INSERT INTO' 1a444938 -- apps/api/tests`, which
counts every line naming `INSERT INTO`, constants and comments included, not only
inserts into the access tables:

| Area                                                          | Measurement      | Verdict                                                                                                            |
| ------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `test_schema_and_privileges.py`                               | 34 lines         | Under test: constraint, index and privilege cases                                                                  |
| `test_access_change_sets.py`, `test_rls_isolation.py`         | 9 lines each     | Under test: cross-tenant writes, triggers and RLS refusals, each with a comment saying so                          |
| `test_authorisation.py`, `test_tenancy.py`, `test_seed.py`    | 3, 1 and 3 lines | Under test: the probe table's write paths, and the seeder's sentinel rows (a manual edit it must truncate or keep) |
| `tests/harness.py`, `integration/conftest.py`, `test_logs.py` | 1 line each      | Harness plumbing (`alembic_version`) and a log case's probe row, outside a check's scope                           |

A check would have caught each of the 46 lines of setup inserts `CHO-055` replaced,
written over the suites' history before the factories covered roles, invitations and
ended memberships. No case has recurred since `CHO-055` merged, so the evidence for a
gate is that history, not a fresh incident.

## Acceptance criteria

### S1: A new raw insert in a database test fails a check unless it is marked as under test

- **Given** a database test that sets up a row with a raw `INSERT INTO` statement
- **When** the API's checks run (`pnpm api:lint` or `pnpm api:test`)
- **Then** the check fails and names `tests/seeding.py`, and the same statement under the
  allow-list's marker passes; the check is tested with one passing case and one negative
  probe (`docs/operations/authoring-agent-instructions.md`, _Where it goes_)

## Open questions _(answered: see Decisions)_

- **Q1**: Does a check earn its keep over review and the guide's line?
  - (a) **Won't do (recommended until a case recurs)** — Leave the rule to quality review
    and the guide. Adds nothing to maintain; a regression is caught only if a reviewer
    spots it. (b) as written would also hold an allow-list far past the "Meta code"
    lens's limit of about 10 entries (`.agents/skills/quality-review/SKILL.md`). Reopen
    when a delivery or review finds a new setup insert.
  - (b) **A marker comment and a pytest source scan** — A test under `apps/api/tests/`
    scans `tests/integration/*.py` for `INSERT INTO` and passes only lines whose
    statement sits under a `# raw SQL under test` marker. Costs a marker on about 58
    lines (the table's counts, less `tests/harness.py` and `test_logs.py`), plus handling
    for lines that name `INSERT INTO` without being a setup insert:
    `test_authorisation.py`'s probe constants (lines 65 and 70) and case label (line
    962), and `conftest.py`'s `alembic_version` row.
  - (c) **A ruff rule** — No existing rule matches SQL in string literals, so this means a
    custom plugin, more machinery than (b) for the same catch.

## Decisions

- **D1** (owner, 2026-12-01, backlog chore triage): Q1 (a), Won't do. Keep quality review and `apps/api/tests/integration/AGENTS.md` as the control rather than maintaining a source scan with ~58 allow-list markers. Reopen if a delivery or review finds a new raw setup `INSERT` in `apps/api/tests/integration/`.

## Out of scope

- Raw `SELECT` reads of state (`CHO-058`) and the schema suite's raw change-set openers
  (`CHO-059`).
