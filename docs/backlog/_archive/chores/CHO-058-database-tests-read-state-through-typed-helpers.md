# CHO-058: Database tests read state through typed helpers

- **Status**: Done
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

- **D1** (owner, 2026-11-28, delivery request): Q1 (a), "the superuser state reads
  only": convert the reads that check rows after the code under test runs to ORM queries,
  adding an ORM-backed helper only where three or more tests read the same state, and
  leave catalog, privilege and RLS reads raw. Delivered on one PR with `CHO-059`.

## Out of scope

- Setup inserts (`CHO-055`, `CHO-060`) and the change-set openers (`CHO-059`).

## Delivery

### Departures

- One helper passed Q1's three-test bar: `harness.count_rows(database, model, *where)`,
  an ORM count over `harness.admin_session()`. Five tests count sessions (four in
  `test_auth.py`, one in `test_purge.py`), and the seed suite's per-table counts use it
  too. Every other converted read is an inline `select`; `test_auth.py`'s session
  activity times go through a local `_activity`, since only one test reads them.
- The conversion went past the Measurement's superuser candidates in one place:
  `test_access_change_sets.py`'s scan of every change summary as text reads, as the
  application's login, what the triggers wrote; no SQL is under test there. It is an ORM
  `select` that casts the JSON values to text.
- `test_seed.py`'s row-for-row reads (the determinism snapshot's `SELECT *` and joins, and
  the `row_to_json` token scan) stay raw, as Q1 (a) keeps them. They now take their table
  names from the models (`ORM_MODELS`, `ALL_SEEDED_MODELS`) rather than from string
  lists, so the counts and the raw reads share one list.
- The session activity checks compare both `last_activity_at` and `idle_expires_at`. The
  raw read before the cross-site requests compared only `last_activity_at`, but no
  request in that step writes either column, so the check is stricter and asserts the
  same thing.
- `_AuthEnv.worker_admin`, and the two purge tests' `worker_admin` fixtures, are gone:
  no read uses them now.

### Contract for dependents

- A database test reads the rows it checks after the code under test runs through an ORM
  `select` over `harness.admin_session()`, or `harness.count_rows` for a count.
- A raw read of a domain table left in `apps/api/tests/integration/` says why in a
  comment: Alembic's version table and the harness's probe table have no model; the seed
  suite's row-for-row reads compare every stored column; `test_access_change_sets.py`'s
  summary counts read inside the transaction the test rolls back; and the row-level
  security reads of memberships run past the ORM's soft-end filter, so the policy alone
  decides. Catalog, role and privilege reads, `set_config` calls and the internal
  routines are the SQL under test or harness plumbing, not state reads.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | Lines naming `SELECT`, at `1a444938` and after: `test_auth.py` 16 to 2 (the routine under test and a fake's statement), `test_seed.py` 31 to 14 (the version table, the four snapshot reads, the `row_to_json` scan and eight `set_config`/`current_setting` calls), `test_purge.py` 3 to 0, `test_access_change_sets.py` 11 to 10. Renaming `AuthSession.last_activity_at` and `PlatformAuditLog.occurred_at` in `models.py` made `pnpm api:typecheck` (`ty check`) fail at `test_auth.py`'s `_activity` and `test_seed.py`'s disable-audit join; the raw reads they replaced would have failed only at run time. The touched suites pass: `pnpm api:test` over `test_auth.py`, `test_seed.py`, `test_purge.py`, `test_access_change_sets.py`, `test_schema_and_privileges.py` and `test_rls_isolation.py`, 56 passed. |
