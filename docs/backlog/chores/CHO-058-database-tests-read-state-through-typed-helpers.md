# CHO-058: Database tests read state through typed helpers

- **Status**: Needs grilling — decide which reads move to ORM queries or helpers and
  which stay raw
- **Type**: Refactor
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — a classification of reads, then a mechanical conversion
- **Delivered**: _(add on delivery)_

## Summary

`CHO-055` moved database test setup to the seed factories, but the reads that check state
afterwards are still raw SQL on the superuser connection, such as
`worker_admin.execute("SELECT count(*) FROM public.sessions").fetchone() == (0,)`. Each
one repeats a table name and a tuple shape that a column rename breaks only at run time,
and tests copy the pattern from each other. Done is each read of state that is not
itself under test going through an ORM `select` over `harness.admin_session()` or a
small helper in `tests/seeding.py` or `tests/harness.py`, and each read that stays raw
saying why, as the setup inserts do.

## Measurement

At commit `1a444938`, `git grep -c SELECT 1a444938 -- apps/api/tests/integration`, a
rough count of lines naming `SELECT`; classifying each hit is the first step of the
chore:

| Area                                                                                                              | Measurement                | Verdict                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test_auth.py`                                                                                                    | 16 lines                   | 14 are state reads on `worker_admin` (session, person and identity counts; a session's activity times), the clearest candidates                            |
| `test_seed.py`                                                                                                    | 31 lines                   | Mixed: row-for-row comparisons (`row_to_json`, ordered `SELECT *`) belong in SQL; per-table counts and lookups could be ORM queries                        |
| `test_schema_and_privileges.py`                                                                                   | 65 lines                   | Mostly catalog reads and privilege probes, the SQL under test; few candidates                                                                              |
| `test_access_change_sets.py`, `test_rls_isolation.py`, `test_authorisation.py`, `test_tenancy.py`                 | 11, 7, 9 and 5 lines       | Mostly RLS reads as the login under test, `set_config` calls, probe constants and the internal routines, under test; a few superuser counts are candidates |
| `test_bootstrap.py`, `test_migrations.py`, `test_purge.py`, `test_tracing.py`, `test_readiness.py`, `conftest.py` | 10, 6, 3, 3, 1 and 1 lines | Catalog, role and harness reads, under test or plumbing                                                                                                    |

## Acceptance criteria

### S1: A state read in a database test survives a column rename at type-check time

- **Given** a database test that checks a table's rows after the code under test runs,
  and does not test SQL itself
- **When** it reads them
- **Then** it reads through an ORM query, inline or in a helper named for the state it
  checks, so `pnpm api:typecheck` fails on a renamed column, and each raw read left
  carries a comment saying what SQL it tests

## Open questions

- **Q1**: How far should the conversion go?
  - (a) **The superuser state reads only (recommended)** — Convert the reads that check
    rows after the code under test runs (most of `test_auth.py`'s, the counts in
    `test_seed.py`) to ORM queries, adding an ORM-backed helper only where three or more
    tests read the same state. Leaves catalog, privilege and RLS reads raw, as they are
    the subject.
  - (b) **Every read outside the schema suite** — Converts RLS reads too, so they run
    through the ORM as the application does. More churn, and it hides the exact SQL a
    policy is tested against.

## Decisions

## Out of scope

- Setup inserts (`CHO-055`, `CHO-060`) and the change-set openers (`CHO-059`).
