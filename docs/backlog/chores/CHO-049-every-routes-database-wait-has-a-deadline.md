# CHO-049: Every route's wait on the database has a deadline

- **Status**: Proposed — grilled on 2026-12-01 (D2); ready for delivery now that 7 database-querying routes are live on `main`
- **Type**: Chore
- **Area**: API + Infrastructure + Docs
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-017 §Operation
- **Suggested model**: Sonnet — engine `connect_args`, a `503 service.unavailable` handler + `api-error.ts` mapping, `ADR-017` update, and tests for dropped network and timeout
- **Delivered**: _(add on delivery)_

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
- **D2** (owner, 2026-12-01, backlog chore triage, Q8a/Q9a/Q10a): promoted from `Placeholder` to `Proposed` without waiting on `EPC-023`'s connector choice.
  - Engine defaults (Q8a): keep `connect_timeout=2s` and `pool_timeout=2s`; add `tcp_user_timeout=10000` (10 s), TCP keepalives (`keepalives=1`, `keepalives_idle=5`, `keepalives_interval=2`, `keepalives_count=3`), and libpq `options` setting `statement_timeout=10s` and `lock_timeout=5s` (with `/ready` keeping its `2s` per-transaction `statement_timeout`).
  - Caller response (Q9a): return `503` with a dedicated `ErrorCode.SERVICE_UNAVAILABLE` (`service.unavailable`, mapped to `{ kind: "unknown", retryable: true }` in `api-error.ts`) for SQLAlchemy `OperationalError` and pool `TimeoutError`, keeping `500 server.internal_error` for real application bugs.
  - `/ready` thread (Q10a): keep `ReadinessService`'s 2-second daemon thread specifically for frozen DB processes whose kernel still ACKs TCP, and document the exact wait matrix in `ADR-017` _Operation_.

## Out of scope

- The hosted database's own connector and its timeouts (EPC-023).
- Applying the short route `statement_timeout` / `lock_timeout` limits to the retention
  purge job (`apps/api/src/roadmaps_api/purge/runner.py`) or migrations (`migrate.py`).
