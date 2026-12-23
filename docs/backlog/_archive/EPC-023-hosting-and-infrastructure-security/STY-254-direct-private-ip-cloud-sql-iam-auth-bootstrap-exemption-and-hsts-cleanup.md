# STY-254: Direct private-IP Cloud SQL IAM authentication, `bootstrap.sql` runner exemption and HSTS cleanup

- **Status**: Done — proven with stubs and local PostgreSQL; the live proof on `pre-prod` is
  `STY-264`'s and `STY-258`'s
- **Type**: Feature + Docs
- **Area**: API
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-015, ADR-017 §CHO-049 amendments, ADR-018, ADR-020 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Enables the API, its migration CLI and its retention purge CLIs to connect directly over
private-IP TCP to Cloud SQL for PostgreSQL 18 using short-lived Google Cloud IAM database
authentication tokens and verified per-instance TLS, preserving every libpq TCP timeout
and keepalive deadline without adding a second container or a proxy connector. Also
updates the database bootstrap SQL so passwordless IAM runs under `cloudsqlsuperuser` pass
the caller-role exclusivity check, and removes the stale pre-domain HSTS comment. No
Google Cloud infrastructure is provisioned here.

## Scope

Database engine and connection-hook layer shared across the HTTP API, Alembic migration
runner and retention purge CLIs (the temporary `sheets_import` CLI uses
`create_database_engine` and inherits the hook automatically, with no extra retry scope
here ahead of its `EPC-028` retirement); database role bootstrap SQL; API response-header
middleware comment; container image verification scripts (`scripts/container/verify-image.sh`
and `apps/api/scripts/api.sh` `image-smoke`); and unit plus real-PostgreSQL integration
tests. No new `ROADMAPS_*` environment variables, no test-only bypasses, and no HTTP
wire-contract changes.

## Acceptance criteria

### S1: Cloud Run non-loopback database connections use verified TLS and metadata-server IAM tokens (STY-120 D10)

**Given** the API (`editor` or `public` mode), `roadmaps_api.migrate`, or any retention
purge CLI running on Cloud Run (`K_SERVICE`, `CLOUD_RUN_JOB`, or `CLOUD_RUN_WORKER_POOL`
set) with `ROADMAPS_ENV` other than `dev` and a database URL validated by S2
**When** SQLAlchemy opens a physical `psycopg` 3 TCP connection
**Then** the shared `do_connect` hook requests a short-lived OAuth2 access token from the
GCE metadata server (`169.254.169.254`) using `Metadata-Flavor: Google`, a short timeout
and no HTTP proxy (`ProxyHandler({})`), and injects it as the connection password (never
injecting a token for any URL that did not pass S2's TLS and query validation)
**And** libpq connects directly over TCP preserving `ADR-017` `CHO-049`'s deadlines per
workload (route `connect_timeout`, `tcp_user_timeout`, TCP keepalives, `statement_timeout`
and `lock_timeout` on the HTTP API; network/keepalive job deadlines on retention purges;
and libpq's own defaults on `roadmaps_api.migrate`, apart from S3's connect retry)
**And** local development, tests and hosted `dev` (loopback database hosts) keep their
existing password-URL behaviour unchanged with zero new `ROADMAPS_*` environment variables.

### S2: Hosted Cloud SQL IAM mode fails closed on missing TLS verification, disallowed URL queries, passwords or libpq overrides (STY-120 D10)

**Given** the API, `roadmaps_api.migrate`, or a retention purge CLI running on Cloud Run
with `ROADMAPS_ENV` other than `dev` (hosted production rules)
**When** the database URL targets a loopback host, omits `sslmode=verify-ca` (or
`verify-full`), omits `sslrootcert`, carries any query parameter outside the exact
allow-list `{sslmode, sslrootcert}` (refusing `host`, `hostaddr`, `service`, `password`,
`passfile` or any other libpq query key), embeds a password, or `PGHOSTADDR` / `PGSERVICE`
is set in the environment
**Then** startup refuses immediately via the existing fail-closed settings path, naming
the bad setting and never its value
**And** `roadmaps_api.migrate` and retention purge CLIs running on Cloud Run with
`ROADMAPS_ENV=dev` also refuse any non-loopback database URL, so no CLI can ever inject a
metadata-server token without S2's TLS validation
**And** `PUBLIC_SETTINGS` and `purge/runner.py` require no extra allow-listed environment
variables.

### S3: Metadata-server token failures surface as `503` on `/ready`, and CLI jobs retry cold VPC connects (STY-120 D10)

**Given** a hosted Cloud SQL IAM connection where the metadata server is unreachable,
times out or returns an error/malformed response
**When** the shared `do_connect` hook fails to obtain a token
**Then** it raises `psycopg.OperationalError` (wrapped by SQLAlchemy as `SQLAlchemyError`)
without leaking token values, so `/ready` answers `503 service.not_ready` rather than `500`
**And** CLI jobs (`migrate` and `purge`) apply a bounded connect retry on transient
connection failures (covering Direct VPC Egress cold-start delays), while HTTP services
leave startup retries to Cloud Run's startup probe.

### S4: `bootstrap.sql` admits transitive runner-group membership while refusing any non-runner caller-role overlap (STY-120 D11)

**Given** `bootstrap.sql` executed under a non-superuser administrator role such as
`cloudsqlsuperuser` (via `SET ROLE cloudsqlsuperuser` from a temporary operator IAM user)
**When** `bootstrap.sql`'s pairwise caller-role mutual-exclusivity check runs
**Then** a member of `runner.oid` is exempt only for caller-role memberships held solely
transitively through `runner.oid` (such as `postgres` or the temporary operator IAM user
holding `cloudsqlsuperuser` and no direct caller role)
**And** any member holding a non-runner path to two caller roles — or holding both
`runner.oid` and a direct/non-runner caller role (catching a runtime, migration or purge
login accidentally granted `cloudsqlsuperuser`, which `/ready` only checks for serving
logins) — is still refused, proven by a real-PostgreSQL test.

### S5: Stale HSTS comment matches settled ADR-020 rule (STY-120 D4)

**Given** `apps/api/src/roadmaps_api/middleware.py`
**When** `HSTS_HEADERS` is read
**Then** its comment states that `Strict-Transport-Security: max-age=31536000` omits
`includeSubDomains` and `preload` permanently under the delegated shared-parent-domain
topology (`ADR-020` _STY-120 amendments_), with no stale "until `STY-120`" note.

## Tests

- Unit tests covering IAM-mode derivation (Cloud Run markers vs local/test/hosted `dev`,
  Cloud Run production refusing loopback, and Cloud Run `dev` CLIs refusing non-loopback),
  exact URL query-key allow-list (`{sslmode, sslrootcert}` only),
  TLS/password/`PGHOSTADDR`/`PGSERVICE` refusals, metadata-server token injection (only
  for S2-validated URLs), `ProxyHandler({})`, `psycopg.OperationalError` translation and
  `/ready` `503` response, bounded CLI-job retry behaviour without sleeping
  (`apps/api/pyproject.toml` bans `time.sleep`), and any existing unit test setting
  `K_SERVICE` with a synthetic URL (such as `apps/api/tests/test_editor_files.py`).
- Container image proofs updated with zero test-only bypasses:
  - `scripts/container/verify-image.sh`: pass a compliant unreachable non-loopback
    `sslmode=verify-ca&sslrootcert=…` URL (where `/ready` still answers `503`), and add
    explicit refusal assertions for loopback, embedded password, disallowed query keys
    and missing TLS args;
  - `apps/api/scripts/api.sh` (`image-smoke`): drop `K_SERVICE` (keeping
    `ROADMAPS_ENV=production`, which still enforces production rules).
- Real-PostgreSQL integration test in the bootstrap suite proving S4 (`SET ROLE` under a
  non-superuser admin group role with a pure admin member passes, while both a non-admin
  two-role overlap and a mixed member holding the admin group plus a direct caller role
  fail).
- `apps/api` lint (`ruff`, `ty`, `import-linter`) proving stdlib `urllib.request` honours
  the `import-linter` contract confining `requests` to `roadmaps_api.identity`.

## Decisions

- **D1** (agent, 2026-12-21, `STY-120` D10, Opus consulted): direct Private-IP TCP with
  `psycopg` 3, `sslmode=verify-ca` (`GOOGLE_MANAGED_INTERNAL_CA`) and GCE metadata-server
  IAM tokens over `cloud-sql-python-connector[psycopg]`, because the connector proxies
  `psycopg` 3 through a local Unix-domain socket (`.s.PGSQL.5432`) in a background thread,
  defeating `ADR-017` `CHO-049`'s libpq `tcp_user_timeout`, TCP keepalives and
  `connect_timeout`.
- **D2** (agent, 2026-12-21, `STY-120` D10, Opus consulted): derive IAM mode from Cloud
  Run markers + non-loopback DB host and carry `sslmode`/`sslrootcert` in the DB URL with
  no new `ROADMAPS_*` env vars, skip an in-process token cache (the metadata server caches
  and SQLAlchemy pools connections), and fetch via stdlib `urllib.request` with
  `ProxyHandler({})` rather than `requests` (confined to `roadmaps_api.identity` by
  `import-linter`).
- **D3** (owner, 2026-12-21, `STY-120` D11, Opus consulted): adapt `bootstrap.sql`'s
  mutual-exclusivity check for `SET ROLE cloudsqlsuperuser` so hosted `bootstrap.sql` runs
  passwordlessly via Data API IAM authentication first.
- **D4** (owner, 2026-12-22, with Opus; refines S1–S3 for `STY-104` reuse): accept
  `(url, mode)` directly in the hosted URL validator and `do_connect` hook rather than
  reading `os.environ` alone (so `STY-104`'s JSON-loaded platform URL passes through
  unchanged), parameterise the metadata-server token helper by OAuth scope (so `STY-104`
  can reuse it for Secret Manager), and scope S3's CLI cold-VPC connect retry strictly to
  the physical DB connect (never wrapping a transaction, with a retry budget exceeding
  Cloud Run Direct VPC cold-start delays).

## Starting point

Audited at `26cd610bf`:

- `apps/api/src/roadmaps_api/migrate.py` calls `sqlalchemy.create_engine` directly rather
  than `database.create_database_engine`, so it must attach the shared IAM `do_connect`
  hook explicitly; `migrations/env.py` is for local Alembic drafting only and stays
  unchanged.
- `apps/api/src/roadmaps_api/services/readiness.py` catches only `SQLAlchemyError | TimeoutError`,
  so raising raw `urllib.error.URLError` from `do_connect` would escape as `500` instead
  of `503`.
- Cloud SQL IAM service-account usernames omit `.gserviceaccount.com` and require URL
  encoding (`%40`) for `@` in the database URL. Confirm during delivery whether Cloud
  Run's metadata server honours `?scopes=https://www.googleapis.com/auth/sqlservice.login`
  for a narrower token scope, falling back to the default SA token if not.

## Out of scope

- Terraform provisioning of Cloud SQL, Secret Manager CA volumes, VPCs, Cloud Run services
  or edge infrastructure (`STY-255`–`STY-257`) and live `pre-prod` proof (`STY-264`,
  `STY-258`).
- Runtime Cloud CDN `invalidateCache` calls or `ETag` responses (dropped by `STY-120` D7).

## Delivery

### Departures

- **The mode is a value, `DatabaseMode`** (agent, D4): `password` off Cloud Run, `loopback`
  in hosted `dev`, `cloud_sql_iam` hosted anywhere else, derived in
  `apps/api/src/roadmaps_api/settings.py`. `create_database_engine` requires it, so no
  caller forgets it. `sheets_import` therefore passes its mode to its engine, and checks its
  URL against it, rather than inheriting the hook with no change; it gets no connect retry.
- **S2 refuses more than it lists** (agent, security review): an `sslrootcert` other than
  `/run/cloud-sql/server-ca.pem`, since the image also holds the public authorities, any
  one of whose certificates `verify-ca` would accept; a host that is a socket's directory, a
  list, the unspecified address, shorthand such as `127.1` or an IPv6 address with a scope
  ID, which can hold a second host; a URL with no login, or one holding a space or control
  character; a database name of anything but letters, digits, `_` and `-`; and a query
  parameter given twice or empty.
- **S3's retry sits inside the hook** (agent, D4): each physical connection a job opens is
  tried every 5 s for about 180 s, above the "minute or more" Google documents for Direct
  VPC egress. The driver does not tell a cold network from a refused login, so a wrong
  grant also takes the full window to fail, each attempt logged as
  `database.connect_retried`.
- **A purge has no hosted `dev` configuration** (agent): it refuses `ROADMAPS_ENV`, as it did,
  and without it takes production's rules, which refuse `dev`'s loopback sidecar. No purge
  job exists there.
- **`verify-image.sh`'s servers run with no network** (agent): otherwise the hook, on Cloud
  Build, would ask the build machine's metadata server for a token.

### Contract for dependents

- `STY-104`: call `admits_database_url(url, DatabaseMode.CLOUD_SQL_IAM)` and
  `libpq_address_overrides(environ)` on the mounted URL, whose one admitted `sslrootcert`
  is `/run/cloud-sql/server-ca.pem`, where `STY-260` mounts the authority, then
  `create_database_engine(url, JOB_DEADLINES, mode=…, retry_connect=True)`; for Secret
  Manager, `google_metadata.access_token(scope)` raises `MetadataTokenError`.
- `STY-256`: the URL is
  `postgresql+psycopg://<account>%40<project>.iam@<address>/<database>?sslmode=verify-ca&sslrootcert=/run/cloud-sql/server-ca.pem`,
  with no other parameter, and the instance's certificate authority is mounted there. An
  attempt under way when the retry window closes still runs to the driver's own limit of
  130 s, `migrate` setting none, so the migration job's timeout allows 315 s to connect
  beside its revisions.
- `STY-264`: a login holding both `cloudsqlsuperuser` and a caller role stops
  `bootstrap.sql`, naming both, so run it again after the grants to check them; the check
  sees only the role the file runs as, so a run as the built-in `postgres` leaves
  `cloudsqlsuperuser` to a query of its own (`STY-264` D5).
- `STY-258`: the token is asked for with
  `?scopes=https://www.googleapis.com/auth/sqlservice.login`, the scope and parameter
  Google's own Python clients use, which Cloud Run's documentation does not mention. A
  server that ignored it would answer with the account's default, broader token, which logs
  in too, so prove live that the token carries that scope alone, recording no token.
