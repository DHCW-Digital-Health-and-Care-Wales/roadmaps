# DEF-052: The `tcp_user_timeout` test fails now and then on rollback during cleanup

- **Status**: Done
- **Severity**: Low — CI's `API: verify` job failed now and then on unrelated changes; a
  route whose connection met `tcp_user_timeout` the same way failed its cleanup too
- **Area**: Infrastructure + CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-017 (_CHO-049 amendments_)
- **Suggested model**: Sonnet — one teardown / SQLAlchemy disconnect-classification
  investigation once reproducibility is confirmed
- **Delivered**: [PR #483](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/483)

## Summary

The API's `tcp_user_timeout` database-wait test failed once in CI during a pull request
that changed only JavaScript dependencies, and passed when the failed job was rerun.
The expected timeout exception was caught, then tearing down the SQLAlchemy connection
failed while attempting a `ROLLBACK` on the broken connection (`another command is already
in progress`). It has been observed once; this record stays open to collect evidence from
future runs and determine whether it is reproducible.

## Reproduce

Observed in CI on PR #411 at head `470b3bb3` (rebased on default-branch commit `b3be1753`;
PR #411 changed only `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`,
`apps/editor/package.json` and `apps/editor/playwright*.config.ts`, with no change under
`apps/api/`):

1. Run `pnpm api:test` (CI job `API: verify`, pytest-xdist on Python 3.15.2).

**Expected**: `tests/test_database_waits.py::test_a_wait_past_its_deadline_fails_within_it[a peer that stops taking data, past tcp_user_timeout]`
raises the expected `OperationalError` inside `pytest.raises` and exits its
`engine.connect()` context cleanly.

**Actual**: `pytest.raises(OperationalError)` caught the error from
`payload_beyond_any_window`, then exiting `with engine.connect() as connection:`
(`apps/api/tests/test_database_waits.py:120`) raised:

```text
FAILED tests/test_database_waits.py::test_a_wait_past_its_deadline_fails_within_it[a peer that stops taking data, past tcp_user_timeout]
sqlalchemy.exc.OperationalError: (psycopg.OperationalError) sending query failed: another command is already in progress
```

Traceback excerpt (worker `[gw0]`, `1 failed, 1179 passed in 37.32s`):

- `apps/api/tests/test_database_waits.py:120` (`with engine.connect() as connection:` `__exit__`)
- `sqlalchemy/engine/base.py:269` (`close`) → `:1304` (`self._transaction.close()`) → `:1184` (`self.engine.dialect.do_rollback(self.connection)`)
- `psycopg/connection.py:314` (`rollback`) → `_connection_base.py:617` (`_rollback_gen`) → `:474` (`self.pgconn.send_query(b"ROLLBACK")`)
- `psycopg_binary/pq/pgconn.pyx:310`: `psycopg.OperationalError: sending query failed: another command is already in progress`
- Captured log: `ERROR sqlalchemy.pool.impl.QueuePool:base.py:1073 Exception during reset or similar` with the same traceback.

### Occurrences

- **2026-12-05 (PR #411, attempt 1)**: Run
  [47455817321](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/actions/runs/47455817321/job/145468924935)
  on `470b3bb3` (base `b3be1753`). Failed 1 of 1180 tests in `API: verify`. Rerunning
  failed jobs (`gh run rerun 47455817321 --failed`, attempt 2) passed with no code change.
- **2026-12-06 (STY-143, local full gate)**: `pnpm api:test` on `2abdff8f` (base
  `a8e2732e`, a migration and repository change touching no connection or wait code),
  host load about 2.4 on 8 cores. Failed 1 of 1428 with the same `ROLLBACK` traceback;
  `pnpm api:test tests/test_database_waits.py` then passed alone (11 of 11), as had the
  full suite at `c31ee287` an hour earlier.
- **2026-12-06 (STY-145, local full gate)**: `pnpm api:test` on `f2053817` (base
  `1e2e6d3f`, a pure merge module and its tests touching no connection or wait code), host
  load about 2–3 on 8 cores. Failed 1 of 1636 with the same `ROLLBACK` traceback;
  `pnpm api:test tests/test_database_waits.py` alone then failed the same case too (1 of
  11), the first failure seen outside a full run; the full suite then passed (1636 of
  1636, coverage 100%).
- **2026-12-06 (STY-146, local full gate)**: `pnpm api:test` on the tree committed as
  `8a5ece58` (base `7676d7e4`, the pure merge module, a pure placements module and their
  tests, touching no connection or wait code), host load about 1–3 on 8 cores. Failed 1 of 1659 with the
  same `ROLLBACK` traceback; `pnpm api:test tests/test_database_waits.py` then passed
  alone (11 of 11), and the full suite then passed (1659 of 1659, coverage 100%).

## Cause

_Verified_ (see Delivery). psycopg's own wait on the socket
(`psycopg/waiting.py`, `wait_poll` and the C `wait_c`) raises
`OperationalError("connection socket closed")` when the kernel's first report on the
socket is an error alone (`POLLERR`, without `POLLIN` or `POLLOUT`), as it can be while
`tcp_user_timeout` ends a connection: the kernel raises the error before it marks the
socket shut. libpq never reads that error, so it still reports the connection open
(`CONNECTION_OK`) with the sent command in progress (`PQTRANS_ACTIVE`).
SQLAlchemy's psycopg dialect deems a connection lost only when psycopg reports it
`closed` or `broken`, so it kept this one and sent `ROLLBACK` on it, which libpq refused.
In 100 runs of the case's sequence, 5 took this path and 95 the one libpq reads
(`consuming input failed: server closed the connection unexpectedly`, `CONNECTION_BAD`).
The cause was not the test's: a route's connection meeting `tcp_user_timeout` the same way
failed its `ROLLBACK` too, and the pool then logged `Exception during reset or similar` at
`ERROR` with a traceback before it discarded the connection.

The original suspicion, kept as written: In `apps/api/tests/test_database_waits.py:120-129`,
`test_a_wait_past_its_deadline_fails_within_it` runs `SELECT 1` (opening a transaction),
freezes `FreezingProxy` (`apps/api/tests/support.py:269`), and catches the expected
`OperationalError` from `payload_beyond_any_window`. On leaving `with engine.connect()`,
SQLAlchemy checked `self._still_open_and_dbapi_connection_is_valid`, treated the DBAPI
connection as still valid, and issued `ROLLBACK`, which libpq rejected because the
aborted command was still in progress. Either SQLAlchemy's psycopg dialect did not
classify the `tcp_user_timeout` failure as a disconnect in that timing window, or psycopg
left `pgconn` busy while still reporting the connection open. Whether this is limited to
the `FreezingProxy` test teardown or can also leave a broken pooled connection
uninvalidated on a live route after `tcp_user_timeout` is unverified.

- `rg -n 'freezing_proxy|tcp_user_timeout' apps/api` — 4 files:
  `apps/api/src/roadmaps_api/database.py:55,64,72,87`,
  `apps/api/tests/support.py:200,269`,
  `apps/api/tests/test_database_waits.py:4,43,97,98,112`,
  `apps/api/tests/test_probes.py:16,110` (`test_probes.py` uses `freezing_proxy` without
  `least_window=True` and tests `/ready`'s thread deadline rather than `tcp_user_timeout`).

## Acceptance criteria

### S1: The `tcp_user_timeout` wait test cleans up cleanly after the peer drops

**Given** a database connection whose peer stops taking data past `tcp_user_timeout`
**When** `test_a_wait_past_its_deadline_fails_within_it` runs under CI load
**Then** the in-flight query fails within the deadline and closing the connection does
not fail with `another command is already in progress`

- [x] S1

## Decisions

- **D1** (owner, 2026-12-05, Dependabot PR #411 follow-up): Keep open in `Needs triage`
  to gather evidence from future CI runs and check whether the flake is reproducible
  before investing in a fix.
- **D2** (owner, 2026-12-07, agent-readiness delivery brief): deliver it now, fixing
  production's disconnect handling at its seam if it is affected, with a deterministic
  regression test.

## Delivery

### Departures

- S1 is held by a deterministic regression at the engine's seam as well as by the
  original case: the original case reaches the racy path in about 5 runs in 100, so it
  cannot show red on demand. The regression replaces psycopg's wait with one that sends
  the command and then raises as psycopg's does (agent, 2026-12-07).
- Review added a guard: the listener leaves a connection already invalidated alone, since
  reading its DBAPI connection would reconnect it, a second connect attempt when the first
  reconnect failed. Its regression came after the code, shown red by removing the guard,
  not test-first (agent, 2026-12-07).

### Contract for dependents

- Every engine `create_database_engine` makes treats an error that leaves its psycopg
  connection with a command in progress (`TransactionStatus.ACTIVE`) as a disconnect:
  SQLAlchemy invalidates that connection, and the pool's others, rather than rolling it
  back (`_end_a_connection_left_mid_command` in `apps/api/src/roadmaps_api/database.py`).
  It reads nothing from a connection already invalidated.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_database_waits.py` (`test_an_error_that_leaves_a_command_in_progress_ends_the_connection`, red before the fix with the reported traceback; `test_a_wait_past_its_deadline_fails_within_it`, and `test_an_error_on_reconnecting_an_invalidated_connection_tries_once` for the review's guard); observed run: 100 runs of the case's sequence after the fix, all 5 on the racy path invalidated, and the file passing 12 runs in a row |
