# CHO-049: Every route's wait on the database has a deadline

- **Status**: Done
- **Type**: Chore
- **Area**: API + Infrastructure + Docs
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](../../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-017 §Operation
- **Suggested model**: Sonnet — engine `connect_args`, a `503 service.unavailable` handler + `api-error.ts` mapping, `ADR-017` update, and tests for dropped network and timeout
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/383

## Summary

Only `/ready` caps how long it waits on PostgreSQL; the seven API routes now querying the
database can hang indefinitely on a dropped network path, a slow query or a lock wait,
pinning synchronous worker threads. Done: the API's database engine bounds dropped
connections, statement time and lock waits for every route, returns `503
service.unavailable` on database timeouts or connection loss, keeps `/ready`'s thread for
frozen database processes, and documents every wait in `ADR-017`.

## Measurement

At commit `20542ccb` (`main`):

| Area                                                      | Measurement                                                                                                                                | Verdict                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `apps/api/src/roadmaps_api/database.py`                   | Sets `pool_timeout=2`, `connect_timeout=2`, `pool_pre_ping=True`; no keepalive, `tcp_user_timeout`, `statement_timeout`, or `lock_timeout` | Open pooled connections wait without a deadline    |
| `apps/api/src/roadmaps_api/routes/auth.py`, `roadmaps.py` | 7 database-querying routes live (`STY-106`, `STY-116`)                                                                                     | Promotion trigger ("first route that queries") met |
| `apps/api/src/roadmaps_api/purge/runner.py:57`            | Retention purge job calls `create_database_engine` for one bulk delete per run                                                             | Must not inherit short route statement/lock caps   |
| `apps/api/src/roadmaps_api/services/readiness.py`         | Runs `/ready` in a daemon thread with `2s` timeout and `2s` per-transaction `statement_timeout`                                            | Only `/ready` bounds a frozen DB process           |
| `apps/api/src/roadmaps_api/middleware.py`, `errors.py`    | Unhandled `SQLAlchemyError` falls through to `500 server.internal_error`                                                                   | DB outages indistinguishable from app bugs         |
| Runtime driver (`apps/api`)                               | `psycopg 3.3.9` / `libpq 18.6` (`180006`)                                                                                                  | Supports `tcp_user_timeout`, keepalives, `options` |

## Acceptance criteria

### S1: Every connection bounds dropped networks, slow queries and lock waits natively

**Given** the SQLAlchemy engine built by `create_database_engine` in `apps/api/src/roadmaps_api/database.py`
**When** any API route opens or reuses a database connection
**Then** `connect_timeout` (`2s`) and `pool_timeout` (`2s`) remain in place
**And** `connect_args` configures libpq `tcp_user_timeout=10000` (10 s) with TCP keepalives (`keepalives=1`, `keepalives_idle=5`, `keepalives_interval=2`, `keepalives_count=3`) and PostgreSQL session defaults `statement_timeout=10s` and `lock_timeout=5s` (via libpq `options`)
**And** `/ready` keeps its tighter `2s` per-transaction `statement_timeout`, while the retention purge job (`apps/api/src/roadmaps_api/purge/runner.py`) uses an engine configuration without the short route `statement_timeout`/`lock_timeout` caps (keeping `connect_timeout`, `tcp_user_timeout` and keepalives) so a large retention delete is not aborted mid-batch
**And** automated tests prove a query exceeding `statement_timeout` or `lock_timeout` fails within the configured limit, and a dropped-peer connection (a peer that stops acknowledging, distinct from STY-090's kernel-ACKing freezing proxy) fails within the configured limit

### S2: Database timeouts and connection losses answer `503 service.unavailable`

**Given** a regular `/api/v1/*` route whose database wait raises a SQLAlchemy `OperationalError` or pool `TimeoutError`
**When** the request fails
**Then** the API logs the failure cleanly (no secrets/parameters) and responds with HTTP `503` and `{ "code": "service.unavailable", "detail": ..., "params": {} }`
**And** `pnpm api:contract` updates `apps/api/openapi.json` and `packages/api-types`
**And** `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` maps `service.unavailable` to `{ kind: "unknown", retryable: true }`
**And** genuine unhandled Python bugs still answer `500 server.internal_error`

### S3: `/ready` keeps its thread for frozen processes and `ADR-017` documents the wait matrix

**Given** `ReadinessService` in `apps/api/src/roadmaps_api/services/readiness.py`
**When** the database process freezes while its OS kernel still acknowledges TCP packets
**Then** `/ready` still answers `503 service.not_ready` within about two seconds via its daemon thread, and no other route copies the daemon-thread pattern
**And** `ADR-017` _Operation_ records every wait a query can meet, what bounds it, and that only `/ready`'s thread bounds a frozen DB process whose kernel still ACKs TCP

## Decisions

- **D1** (owner, 2026-11-24, STY-101 grilling round 1, STY-101 D14): `/ready` keeps its
  thread for now and the pattern is copied nowhere; the general timeout is this chore.
- **D2** (owner, 2026-12-01, backlog chore triage, Q8a/Q9a/Q10a): promoted from
  `Placeholder` to `Proposed` without waiting on `EPC-023`. Q8a: native engine deadlines
  as set out in S1; Q9a: `503 service.unavailable` (mapped retryable in `api-error.ts`)
  for `OperationalError` and pool `TimeoutError` (S2); Q10a: only `/ready` keeps its
  2-second daemon thread for frozen DB processes, with the wait matrix in `ADR-017` (S3).
- **D3** (agent, 2026-12-01, Round 1 review): `purge/runner.py` keeps `connect_timeout`,
  `tcp_user_timeout` and keepalives, without S1's short route `statement_timeout` and
  `lock_timeout`, so a large retention delete is not aborted and stuck retrying; separate
  batch-job timeout caps can be added later if needed (Out of scope).

## Out of scope

- The hosted database's own connector and its timeouts (EPC-023).
- Applying the short route `statement_timeout` / `lock_timeout` limits to the retention
  purge job (`apps/api/src/roadmaps_api/purge/runner.py`) or migrations (`migrate.py`).

## Delivery

### Departures

- **The dropped peer stops taking data rather than acknowledging it** (agent, routine):
  no unprivileged test can stop a local kernel acknowledging TCP (this host refuses user
  namespaces and runs Docker rootless, whose port forwarder acknowledges for the
  container). The test's peer, `FreezingProxy(least_window=True)` in
  `apps/api/tests/support.py`, freezes with the least receive buffer the kernel allows,
  so it advertises a zero window and the client's write stays unsent. `tcp_user_timeout`
  bounds untransmitted data as it bounds unacknowledged data (tcp(7)), and the
  connection fails with `ETIMEDOUT` (`Connection timed out`) at the limit; STY-090's
  freezing proxy takes what the client sends, so its client is left waiting on an
  answer, which only `/ready`'s thread bounds. The wait for an answer from a peer that has
  gone, which keepalives end, has no behavioural test for the same reason: its socket
  options are asserted instead.
- **The deadline tests run on shortened limits** (agent, routine): each wait fails at a
  500 ms limit given through `Deadlines`, so the run stays quick; a route's own limits are
  held by one wiring test per engine (the socket's `TCP_USER_TIMEOUT` and keepalive
  options, and `SHOW statement_timeout` / `lock_timeout`) and by a real route meeting a
  held lock at its 5 s `lock_timeout`.
- **`FreezingProxy` moved to `apps/api/tests/support.py` and freezes by reading nothing
  more** (agent, routine): `test_probes.py` and the new suite share it, through
  `freezing_proxy`; frozen, it stops
  reading instead of reading and holding, which is what a frozen process does, and
  `/ready`'s small query still fits the kernel's buffer, so its test is unchanged.
- **No lint gate for the daemon-thread pattern** (agent, routine): S3's "no other route
  copies the daemon-thread pattern" is stated in `ADR-017` and held today by the
  only `threading.Thread` under `apps/api/src/` being `services/readiness.py`'s (grep
  below); a banned-API rule would need a `noqa` on every test thread.

### Contract for dependents

- `create_database_engine(url, deadlines)` takes a `Deadlines` (`database.py`): a route's
  engine `ROUTE_DEADLINES` (the default), a scheduled job's `JOB_DEADLINES` (network
  deadlines only). A new CLI job that runs a long bulk statement takes `JOB_DEADLINES`.
- A route's SQLAlchemy `OperationalError` or pool `TimeoutError` answers `503
service.unavailable` and logs `database.unavailable`; a service need not catch either.
  Every other database error stays `500 server.internal_error`.
- `ErrorCode.SERVICE_UNAVAILABLE` (`service.unavailable`) is in the OpenAPI document and
  `@roadmaps/api-types`; the editor maps it to a retryable `unknown`.
- The wait matrix is `ADR-017` _CHO-049 amendments_.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_database_waits.py`: `test_a_wait_past_its_deadline_fails_within_it` (a statement past `statement_timeout`, `57014`; a lock wait past `lock_timeout`, `55P03`; a peer that stops taking data past `tcp_user_timeout`, each within the limit), which hung with no deadlines set; `test_every_engine_bounds_the_network_and_only_a_route_s_its_statements_and_locks` (the API's engine `10s`/`5s`, the purge runner's `0`/`0`, both `TCP_USER_TIMEOUT` 10000 and keepalives 5/2/3), red (`[0, 1, 7200, 75, 9]`, libpq's defaults) before the engine took its deadlines; `/ready` keeps its 2 s transaction limit (`test_probes.py`, unchanged)                                                                                                                                                                                                                                                                       |
| S2       | `test_a_route_s_failed_database_wait_answers_503_and_logs_no_value` (a refused connection, a refused login with a planted password, a statement cancelled with a planted parameter, an exhausted pool: 503 `service.unavailable` with one `database.unavailable` line and neither planted value, under log rules that write no message, as production's; which environments write messages is `test_logs.py`'s), red (500) before the handler; `test_a_database_error_that_is_a_bug_stays_a_500` (a refused value answers 500 `server.internal_error`); `test_a_route_meeting_a_held_lock_answers_503_within_lock_timeout` (`GET /api/v1/me` meeting a locked `sessions` table answers 503 between 5 s and the margin, `sqlstate` `55P03`); `/test/boom` stays 500 (`test_errors.py`); `api-error.test.ts` maps `service.unavailable` to retryable `unknown`; `pnpm api:contract` regenerated `openapi.json` and `@roadmaps/api-types` |
| S3       | `test_ready_gives_up_on_a_pooled_connection_whose_database_stops_answering` (`test_probes.py`): `/ready` answers 503 `service.not_ready` within its deadline through a frozen proxy; `rg -n "threading.Thread" apps/api/src` finds only `services/readiness.py`; `ADR-017` _CHO-049 amendments_ records the wait matrix                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
