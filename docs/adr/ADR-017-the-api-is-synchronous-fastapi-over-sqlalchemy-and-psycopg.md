# ADR-017: The API is synchronous FastAPI on Python 3.15, over SQLAlchemy and psycopg 3

- Status: Accepted (owner, 2026-11-21, EPC-022 monorepo grilling)
- Date: 2026-11-21 (last amended 2026-12-25)

## Binding rules

_Synced through: STY-221 amendments, STY-254 amendments, DEF-065 amendments, STY-272 amendments, Pre-launch migration amendments; sections below are authoritative on conflict._

- **Runtime and layering**: Python 3.15 FastAPI, sync `def` routes, SQLAlchemy
  2.1/psycopg 3 (`lazy="raise"`). Layers `route→service→authz→repository` (`authz`
  reaches `SessionAuthenticator` via `app.state`); only services commit/roll back;
  `after_begin` sets tenant/person (`set_config`), unset when absent.
- **Schema and claims**: `text` `CHECK` enums, UTC `timestamptz`, FK `ondelete`,
  `uuidv7()`/validated client keys; public `text` columns catalog- and model-bounded
  (no exemptions; text arrays refused; `jsonb`/`json`/`bytea` unchecked, bound new);
  oversize/NUL/surrogate sign-in `sub`/`email` refuse login, `name` drops.
- **Wire contract**: camelCase via `ApiRequestModel` (forbids extra/`snake_case` keys:
  `422 extra_forbidden`, omitted from `loc`) and `ApiResponseModel`; bilingual
  `{en, cy}` (`cy` nullable; optional response keys required). Committed
  `openapi.json`/`openapi-public.json` (CI-checked) generate `@roadmaps/api-types`
  (`/public`) TS/`zod/mini`, editor-imported in `src/infrastructure/**` only.
- **Errors and conflicts**: `{detail, code, params}` refusals (`HTTPException` banned;
  validation omits input), except Starlette plain-text `400`/`413`; exhaustive
  `ErrorCode` map, status fallbacks. `23505` classifies via `diag.constraint_name`
  (same/cross-tenant ID collisions: `409 request.idempotency_conflict`);
  `family.conflict`/`roadmap.conflict` return server values only;
  `roadmap.choice_not_listed`: `{fields, items}`; unreadable stored scratches answer
  `409 scratch.unreadable` (`params: {}`) across `GET /scratch`, `POST /save` and
  `POST /save-and-publish`, logging `roadmap_scratch.unreadable` with parsed `roadmap_id`.
- **Database waits**: engine deadlines bound route waits except frozen DB processes
  (unbounded on routes; only `/ready`'s thread bounds them, `503 service.not_ready`);
  failed waits: `503 service.unavailable`. Jobs drop statement/lock limits; migrations
  keep libpq defaults; TCP limits hold on hosted Cloud SQL via direct Private-IP TCP with
  `psycopg` 3, `sslmode=verify-ca` and metadata-server IAM tokens (no Unix-socket proxy
  connector; `STY-120` D10), whose fetch adds about 2 s to a new connection's 2 s.
- **Idempotent writes**: change-set routes require `UUID` `Idempotency-Key`
  (`<key>:<scope>` shares hash); `'lists'`/`'access'` bind `"op"`/path ID.
  `POST /roadmaps` takes client `UUID7` `id`, replays `201` (retired-row visibility).
  Invitation create/reissue omit `email` from `request_hash`, resolve server `uuidv7()`
  via `change_summaries`, check create `email` (`409`/`404`).
- **Convergent no-ops**: `PATCH`, publish/unpublish, active `POST /tags`, zero-write
  `POST /save` (and already-published `/save-and-publish`) roll back, no change set
  (`200`); `POST /save` deletes scratch by `version` (retry
  `409 scratch.version_conflict`).
- **HTTP surface**: `/api/v1` contract routes; root `/health`/`/ready` (no `*z`).
  Same-origin editor API (no CORS) serves hosted editor, omits prod `/docs`/OpenAPI;
  non-public `no-store`; all send `nosniff`, CSP, same-origin policy and body limit.
- **Public read**: keyless `/api/v1/public/{tenantSlug}/roadmaps` (`*` CORS,
  credential-free), publications/lists in one `REPEATABLE READ READ ONLY` tx: natural
  keys (no UUIDv7s), `COLLATE "C"`, bilingual OGL v3.0/`Link`, `max-age=300` (no `ETag`,
  closed `STY-120` D7), `404 request.not_found` on unknown/malformed slugs (malformed
  pre-DB), empty `200` `roadmaps: []`.
- **Migrations and roles**: upgrade-only `0001_<slug>` Alembic runs as `roadmaps_owner`
  before serving (backward-compatible once production data exists; explicit grants, CI checks). `bootstrap.sql`
  (pre-migration; re-run for `STY-166`) revokes `PUBLIC` `TEMPORARY`/routine `EXECUTE`;
  10 no-login roles (owner, 5 exclusive callers, 4 definers incl.
  `roadmaps_scratch_definer`). `/ready` checks revision, least-privilege role
  (`roadmaps_app`/`roadmaps_site_reader`).
- **Tests and operation**: app-role PG 18 template-clone tests (`<=4` xdist workers,
  test-only superuser `TRUNCATE`); Ruff (`S`/banned-API), pinned `ty`; fail-closed
  settings, JSON logs (exception/third-party text dev-only; uvicorn `WARNING`+
  elsewhere), OTel (no test/CI export), bilingual seeder (local/`dev` sidecar,
  loopback/superuser guards), CLI jobs.

## Context

ADR-015 binds the database: PostgreSQL 18, forced row-level security keyed on a tenant
and a person set per transaction, history written only by the commit function and the
redaction procedure, keys from `uuidv7()` or supplied by the client, and tests as the
application's own role. This ADR binds the service that writes to it, `apps/api`
(ADR-016). The scale is dozens of roadmaps and a handful of editors per tenant. The
editor reaches the API only through the roadmap repository (ADR-002), parses what it
receives with `zod/mini`, and chooses copy from `AppError.kind` (ADR-002, ADR-008).

## Decision

### Runtime and project

- **Python 3.15 and FastAPI** (Python 3.15 and PostgreSQL 18 fixed by the owner on
  2026-11-20, ADR-015), one uv project in `apps/api`.
- **psycopg 3 under synchronous SQLAlchemy 2.1:** routes are plain `def`, run in
  FastAPI's thread pool. Models are typed `Mapped[]`; queries are `select()`
  statements.
- **Relationships are `lazy="raise"`:** every load is explicit, so nothing relies on
  lazy loading and a later move to async is mechanical.

### Layering

- **Route → service → repository.** Routes are thin and raise domain errors. Services
  hold the logic and end transactions. Repositories hold every query and never end a
  transaction; a tenant-owned table's repository is built with the session and the
  tenant, a shared table's with the session alone. "Ending a transaction" means a SQL
  commit or rollback, not ADR-015's commit function, which services call through
  repositories.
- **ADR-015's atomic operations stay one transaction:** "Save and publish" writes both
  change sets before the service commits once. "Save all" across roadmaps may commit one
  transaction per roadmap, which ADR-015 leaves to the editing-model epic.
- **Enforced** by import-linter's `layers` contract, plus one check that fails a route
  or repository that commits or rolls back. Both run in the API's lint.

### Tenant and person

- **A session `after_begin` listener** applies the request's tenant and person with
  `set_config(…, true)` and bound parameters at the start of every transaction the
  session begins, so a service that ends one transaction and starts another keeps both.
- **Either may be absent:** the sign-in lookup has neither, a person's memberships are
  read before a tenant is chosen, and the public read has a tenant and no person. An
  absent value is left unset, so policies that need it fail closed. ADR-015's tests
  prove neither setting outlives its transaction.

### Schema conventions

- One naming convention for every constraint and index; enums stored as text with a
  CHECK, never native enum types; `timestamptz`, with sessions in UTC; every foreign key
  states its `ondelete`; keys from `uuidv7()` server defaults or supplied by the client
  and validated (ADR-015).

### Errors

- **Every refusal is `{detail, code, params}`**, with a stable `code`
  (`roadmap.short_name_taken`). FastAPI's own 404, 405 and 422 are wrapped in the same
  envelope; `HTTPException` is banned by ruff's banned-API rule.
- **The OpenAPI document enumerates every code.** The editor's API adapter maps each
  code to an `AppError` kind, with the params its copy needs, in one table typed
  `Record<ApiErrorCode, …>`: a code the API adds breaks the editor's build until it is
  mapped. Copy stays keyed by `AppError.kind`, and several codes may share one; ADR-002
  and ADR-008 stand unchanged.

### The contract with the editor

- **The OpenAPI document is committed**, and CI fails when it drifts from the code.
- **Hey API's openapi-ts generates the types and `zod/mini` schemas** into
  `packages/api-types`. Only the editor's `infrastructure/` imports it; `domain/`,
  `features/` and `components/` never do (ADR-002).

### The public read

- **Public, read-only endpoints with no key** serve each tenant's current publications
  and its list of roadmaps, never drafts, scratch, people or history. The tenant comes
  from its public address (ADR-015 Option 5) and no person is set.
- **Cross-origin reads are open (`*`) on those endpoints only;** they take no
  credentials. The editor's endpoints keep a strict allow-list.
- **Published roadmap data is licensed under the Open Government Licence v3.0**, stated
  on the public site and in the API's documentation.
- Abuse is met by caching and rate limiting where the API is hosted.

### Migrations

- **Alembic, sequential.** Migrations run as their own step before a version serves,
  locally by a command, never at start-up: the runtime role has no DDL rights
  (ADR-015).

### Tests

- **A real PostgreSQL 18:** the migrations build a template database once; each pytest
  worker clones its own; tests connect as the application's role; between tests a
  separate superuser connection empties the tables with `TRUNCATE … CASCADE`. That
  connection exists only in the test harness.

### Tooling

- **Ruff formats and lints with as many rules as are sensible from the start,** its
  security (`S`) and banned-API rules among them; every rule left out is listed with
  its reason beside the selection. No bandit.
- **ty, pinned to an exact version** and bumped deliberately; pyright strict is the
  fallback if a ty release blocks work (evaluation: EPC-022 _Findings_).

### Operation

- **Settings fail closed:** an unset environment gets production rules.
- **JSON logs on stdout;** `/health` answers for the process, `/ready` for the database.
- **OpenTelemetry from the start,** sending local traces to an optional Jaeger
  container; tests and CI export nothing.
- **Local running:** the API runs natively through uv; PostgreSQL 18 runs in Compose,
  one container per worktree slot.
- **A deterministic seeder** fills a local database with plausible fake data, in English
  and Welsh, the same on every run; it starts right after the migrations and grows with
  each schema story.
- **Scheduled jobs are CLI commands** an external scheduler calls (scratch expiry,
  ADR-015 Option 29); no scheduler runs inside the API.

### Rejected

- **Async SQLAlchemy, or asyncpg:** concurrency this scale does not need, at the cost of
  async fixtures and no lazy loading; `lazy="raise"` keeps the door open.
- **One transaction per request:** it would rule out the per-roadmap transactions
  ADR-015 leaves open for "Save all".
- **A savepoint rolled back per test:** wrong where services commit and where ADR-015's
  proofs need two connections. **Tests as a superuser:** the row-level security and
  immutability proofs would prove nothing. **A clone per test:** slower for no gain.
- **Native enum types:** adding or renaming a value needs a careful migration.
- **Migrating at start-up:** races between instances, and needs DDL rights at runtime.
- **RFC 9457 problem details:** more to map for one client that wants a code.
- **`AppError` carrying the API's code:** API vocabulary would reach the UI, and the
  catalogue would follow the API instead of what leads need to read.
- **Hand-written `zod/mini` schemas:** code to keep in step with the generated types.
- **mypy:** slower, and ty met the same bar.
- **An API key for the public read:** a secret to rotate for data that is public.
- **An in-process scheduler:** every instance would run it, and scale-to-zero hosting
  misses runs.

### ADR-020 amendments

- **The editor's endpoints send no CORS headers**, replacing _The public read_'s strict
  allow-list: the editor and the API share one origin (ADR-020).
- **The API serves the editor's built files and sets their document headers** in hosted
  environments, before and after the load balancer fronts the same service (ADR-020).
- **Every response that is not public** carries `Cache-Control: no-store`; every
  response carries `nosniff`, `Content-Security-Policy: default-src 'none';
frame-ancestors 'none'` and a same-origin resource policy; requests
  have a body limit; validation errors leave out the submitted input; production has no
  `/docs` or live OpenAPI route (ADR-020).
- Everything else here stands.

### STY-090 amendments

From the owner's STY-090 grilling (2026-11-23, STY-090 D2, D8, D19 and D24); the rest of
_Operation_ stands.

- **Contract routes live under `/api/v1`.** The version names the contract the editor
  and, later, the public read rely on. How long an old version is served beside a new
  one is not decided here.
- **The probes are `/health` and `/ready` at the root,** unversioned and outside
  `/api`. The platform calls them, not a client, so they never move with the contract.
  No probe path ends in `z`, since Cloud Run reserves some such paths.
- **OpenTelemetry follows the skeleton** in STY-100, not in STY-090 itself. Until then
  each log line and response carries a generated request ID, which STY-100 makes the
  trace ID.

### STY-091 amendments

From the owner's STY-091 grilling and its review questions (2026-11-24, STY-091 D3 to
D14, D17, D24 to D27 and D29); the rest of _Migrations_, _Tests_ and _Operation_ stands.
STY-091 records the agent's decisions that build on them.

- **A bootstrap outside Alembic creates ADR-015's roles.** One idempotent SQL file, with
  no credential, makes three no-login roles: the owner, which owns the database and so
  `public`; the migration role, which switches to the owner; and the application's
  role. Each login is a member of exactly one of the last two. The file revokes
  `TEMPORARY` on the database and the owner's default `EXECUTE` on routines from
  `PUBLIC`. Locally and in CI a runner creates two password logins first; where the API
  is hosted, EPC-023 creates the logins and runs the same file.
- **Migrations upgrade only,** numbered `0001_<slug>` in one line, in the package, each
  run as the owner role and reviewed by hand, with autogenerate only drafting. A check
  fails two heads, a gap or a repeat in the numbers, and another fails models that
  differ from the migrations. Each revision grants the application's role what it needs;
  there is no default grant.
- **Every revision stays compatible with the version before it,** since that version
  serves while a deploy migrates: `/ready` is ready at the code's latest revision or at
  one numbered above it, and not ready behind it, at another slug, at a value of another
  form, or with no revision or several.
- **`/ready` serves only a login that holds the application's role and nothing more:**
  no `SUPERUSER`, `BYPASSRLS`, `CREATEROLE`, `CREATEDB` or `REPLICATION`, membership of
  no role outside a closed list STY-091 names, no object owned, and no `CREATE` or
  `TEMPORARY` on the database or `CREATE` on any schema.
- **The test workers** are pytest-xdist's, as many as the machine has cores and at most
  four, each on its own clone of the template.
- **The seeder follows the first schema story,** which creates `tenants`, rather than
  the migrations alone; the rest of _Operation_'s seeder stands.

### STY-101 amendments

From the owner's STY-101 grilling (2026-11-24, STY-101 D2, D7 and D10); the rest of
_Errors_ and _Operation_ stands.

- **Two refusals are not the envelope**: Starlette's middleware answers a `Host` the
  allow-list does not name with a 400 and a body over the limit with a 413, each in its
  own plain text (ADR-020's _STY-101 amendments_). Neither has a code, so the editor's
  API adapter maps the two by their status.
- **JSON logs write an exception's or a third party's message only on a developer's
  own machine**, as ADR-018's _STY-101 amendments_ bound it; elsewhere uvicorn's
  loggers write from warning up, since their information lines would hold no text.

### STY-092 amendments

From the owner's STY-092 grilling and review questions (2026-11-24, STY-092 D1 to D6, D9,
D11, D13, D17 and D18); the rest of _Errors_ and _The contract with the editor_ stands.
STY-092 records the agent's decisions that build on them.

- **JSON on the wire is camelCase everywhere** (request bodies, response bodies, query
  params and error `params`), through two Pydantic bases: `ApiRequestModel`
  (`alias_generator=to_camel`, `serialize_by_alias=True`, `validate_by_alias=True`,
  `validate_by_name=False`, which never binds `snake_case` keys on inbound JSON bodies or
  `Annotated[Model, Query()]` query models: required fields answer 422 `missing` at their
  camelCase alias; what becomes of an unknown key, a `snake_case` one among them, is in
  _CHO-047 amendments_) and `ApiResponseModel` (`validate_by_name=True`, so Python builds
  responses in `snake_case` while serialising `camelCase`). Every model reachable from a
  request, nested models included, inherits `ApiRequestModel`; plain function query
  parameters use `Annotated[Model, Query()]` or an explicit `alias`.
- **OpenAPI exposes `ErrorCode` and `ErrorResponse`** (`{detail, code, params}`) in
  `components.schemas` and strips FastAPI's built-in `HTTPValidationError` and
  `ValidationError` (pointing generated 422 response refs to `ErrorResponse`), served
  identically at local `/api/v1/openapi.json` and committed at `apps/api/openapi.json`
  (exported offline without a database).
- **`packages/api-types` (`@roadmaps/api-types`) commits raw TypeScript** under
  `packages/api-types/src/generated/` with no build step: erasable union types
  (`enums: false`) and `zod/mini` schemas (`compatibilityVersion: "mini"`) only, with no
  generated fetch SDK. Generated TypeScript is ignored by Prettier and ESLint and
  typechecked under `tsconfig.base.json`.
- **The import boundary covers all of `apps/editor/src/` except `src/infrastructure/**`**,
  forbidding `@roadmaps/api-types` in `app/`, `routes/`, `i18n/` and `lib/` as well as
  `domain/`, `features/` and `components/`.
- **Error responses fall back by HTTP status** when not a valid envelope or carrying an
  unrecognised `ErrorCode` (`401` → `unauthenticated`, `403` → `forbidden`, `404` →
  `not-found`, `429` → `rate-limited`, `5xx` → retryable `unknown`, plain-text `400`/`413`
  → non-retryable `unknown`, other malformed or unknown `4xx` → `invalid-response`),
  keeping edge refusals and rolling deploys usable without adding speculative
  `AppErrorKind`s. STY-092 records the edge-case refinements built on this (D20).

### CHO-047 amendments

From the owner's answer to CHO-047's delivery question (2026-11-25, CHO-047 D4); the
rest of _STY-092 amendments_ stands.

- **`ApiRequestModel` forbids extra keys** from CHO-047, ahead of the first request-body
  or query-model story it was to wait for. A key a request model does not declare, a
  field's `snake_case` name among them, is refused with a 422 (`extra_forbidden`),
  whose `loc` never holds that key.

### STY-103 amendments

From the owner's STY-103 grilling (2026-11-26, STY-103 D6 and D7), refining _STY-091
amendments_; the rest of _STY-091 amendments_ stands.

- **Eight no-login roles in `bootstrap.sql` and four local logins**: `bootstrap.sql`
  makes `roadmaps_owner`, four mutually exclusive caller roles (`roadmaps_migrator`,
  `roadmaps_app`, `roadmaps_platform`, `roadmaps_purge`) and three dedicated definer owner
  roles (`roadmaps_auth_definer`, `roadmaps_history_definer`, `roadmaps_platform_definer`,
  each held only by `roadmaps_owner` with `SET` and without `INHERIT` beside the
  non-superuser runner's creator grant, owning routines only in `public`). Each login is a
  member of exactly one caller role; locally and in CI, `tools/bootstrap_database.py`
  creates four password logins, one per caller role, and `EPC-023` creates the matching
  IAM logins where hosted.

### STY-105 amendments

From STY-105's route authorisation (2026-11-27), which ADR-019 binds; recorded here at
the owner's request in the review of PR 346 (2026-11-28). The rest of _Layering_ stands.

- **`authz` is a layer between services and repositories** in import order, not a
  call chain: routes and services import from `roadmaps_api.authz`, which imports
  repositories and never a service or a route. It holds each route's declared policy,
  the principal and tenant dependencies, the permission catalogue and the same-origin
  and media-type guards (ADR-019, ADR-020). Routes declare their policy from it,
  services take its principal and permission types, and it reads memberships and role
  permissions through repositories. The one service it reaches, the session service
  that authenticates a request, it reaches at run time through the
  `SessionAuthenticator` protocol that `app.py` wires into `app.state`, not an import.
- **Enforced** by the same import-linter `layers` contract, which lists
  `roadmaps_api.authz` between `services` and `repositories`
  (`apps/api/pyproject.toml`).

### STY-116 amendments

From the owner's STY-116 grilling (2026-11-30, STY-116 D4); the rest of
_STY-092 amendments_ stands.

- **Bilingual content on the wire is a `{ en, cy }` object, `cy` nullable.** Response
  models share one `LocalisedTextResponse(ApiResponseModel)` (`en: str`, `cy: str | None`)
  so optional bilingual fields are nullable as a whole (`LocalisedTextResponse | None`),
  making Welsh-without-English states unrepresentable on the wire while database tables
  keep `ADR-015`'s split `_en`/`_cy` columns. Optional response fields stay required keys
  (`X | None` with no default) so keys are never omitted. Future request bodies taking
  bilingual text define an `ApiRequestModel` twin. `/api/v1/me`'s membership `name`,
  which first shipped as flat `nameEn`/`nameCy`, follows it too
  ([CHO-063](../backlog/_archive/chores/CHO-063-align-me-membership-name-to-localised-text-object.md)).

### CHO-049 amendments

From CHO-049 D1 (owner, STY-101 grilling, 2026-11-24), D2 (owner, backlog chore triage,
2026-12-01) and its acceptance criteria, with D3 (agent, Round 1 review) for the purge
job; refining _Operation_ and _Errors_, the rest of both stands.

- **Each wait a query can meet has a deadline but one**, set on the engine
  (`create_database_engine` in `apps/api/src/roadmaps_api/database.py`), not by a thread
  per route. `apps/api/tests/integration/test_database_waits.py` holds the statement, lock and
  stalled-peer deadlines and each engine's statement, lock, `tcp_user_timeout` and
  keepalive settings. Each limit bounds one wait, not a request, which may wait several
  times:

  | Wait                                                                   | What bounds it                                                                | A route's limit                   |
  | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------- |
  | A connection from the pool                                             | SQLAlchemy's `pool_timeout`                                                   | 2 s                               |
  | A new connection (refused, or a host that never answers)               | libpq's `connect_timeout`                                                     | 2 s                               |
  | Data sent that the peer stops acknowledging or taking (a dropped path) | libpq's `tcp_user_timeout`, which the kernel enforces                         | 10 s                              |
  | An answer awaited on a connection whose peer has gone                  | libpq's TCP keepalives (`KEEPALIVES`), ended by `tcp_user_timeout`            | about 10 s                        |
  | A statement running                                                    | PostgreSQL's `statement_timeout`, a session default sent in libpq's `options` | 10 s; `/ready`'s transaction, 2 s |
  | A lock                                                                 | PostgreSQL's `lock_timeout`, a session default sent in libpq's `options`      | 5 s                               |
  | A database process frozen while its kernel still acknowledges TCP      | Nothing on a route's connection: only `/ready`'s own thread bounds it         | `/ready` answers in about 2 s     |

- **Only `/ready` runs its check in a thread of its own**, which answers 503 with
  `service.not_ready` at its deadline whatever the connection does; no other route copies
  it. A route's connection to a frozen process waits until that connection ends.
- **A scheduled job keeps the network's deadlines and not a route's statement and lock
  limits**: the retention purge's bulk delete runs to its end rather than being cut short
  mid-batch and retried (CHO-049 D3). Migrations keep libpq's defaults; the hosted
  database's own connector and its timeouts are EPC-023's, and the TCP rows hold only on
  a TCP connection, not on a Unix-domain socket.
- **A route whose wait fails answers 503 with `service.unavailable`**: SQLAlchemy's
  `OperationalError` (a deadline met, a connection refused or lost) and the pool's
  `TimeoutError` are logged as `database.unavailable` by their codes and names, and the
  editor maps the code to a retryable `unknown`. Any other database error, and any other
  unhandled exception, stays `500 server.internal_error`.

### EPC-023 amendments

- **The seeder also fills `dev`'s ephemeral database** (owner, 2026-12-02, `STY-119` D7):
  amends _Operation_'s "fills a local database". In the `dev` environment (ADR-021) it
  seeds an in-memory PostgreSQL sidecar on every start, from a `dev`-only image; its
  loopback-host and superuser guards stand, and since no Cloud SQL login is a superuser,
  it cannot reach a Cloud SQL database (ADR-018 _EPC-023 amendments_).

### STY-128 amendments

From the owner's grilling of `STY-128` (2026-12-04, grilling R1 #9a–#10a and R2 #4a, #6a,
after consulting Opus, with `ADR-019` replay visibility from Round 1 security review);
refining _Errors_, _The contract with the editor_ and `ADR-015` _History_ ("returns the
first result"):

- **`Idempotency-Key` header, client `UUID7` keys and replay responses**: state-changing
  routes that open an `ADR-015` change set require an `Idempotency-Key` header validated as
  a `UUID` (allowing multi-scope writes to derive collision-free secondary keys such as
  `<key>:access`) and compute `request_hash` over canonical JSON of the normalized request
  body. `POST /api/v1/tenants/{tenantSlug}/roadmaps` also takes a client-supplied `UUID7`
  `id` in its body and `LocalisedTextRequest` `{ en, cy }` for `title`, returning
  `201 Created` (`RoadmapResponse`, with no `Location` header) on both initial creation and
  an exact replay (reading the roadmap's current `(tenant_id, id)` row, subject to
  `ADR-019`'s retired-roadmap visibility check so a retired row returns `404` when the
  caller holds neither `roadmaps:edit-any` nor an active lead assignment while holding
  `roadmaps:edit`).
- **`409` conflict mapping via `diag.constraint_name` and SQLSTATE `23505`**:
  unique/idempotency violations (`23505`) are classified by `psycopg` `diag.constraint_name`
  (never by exception text), mapping `uq_roadmaps_tenant_id_slug` to
  `roadmap.short_name_taken` and mapping `Idempotency-Key` mismatches, `roadmaps.id` reuse
  (`open_roadmap_change_set`'s `23505` guard with no constraint name, which refuses an id
  any tenant holds before the chosen family and category are checked) and a `pk_roadmaps`
  collision with another tenant's creation racing it uniformly to
  `request.idempotency_conflict` so same-tenant and cross-tenant `id` collisions are
  indistinguishable from each other, whatever else the request holds.

### STY-130 and STY-132 amendments

From the owner's approval (2026-12-05) of the amendment notes `STY-130` and `STY-132`
raised in delivery (`STY-130` D2 and D5, grilling Q1a and Q9a; `STY-132` D2 and D3,
grilling Q4a, Q5A-a and Q5B-a, after consulting Opus); refining _Schema conventions_,
_Errors_, _STY-128 amendments_ and `ADR-015` _History_ ("returns the first result"). The
rest of each stands.

- **Every new `text` column carries an explicit length bound** (_Schema conventions_;
  `STY-130` D2, D5): each `public` `text` column has a `CHECK` constraint bounding it by
  `char_length(col) <= N` or `length(col) <= N`, a finite value list, or an anchored
  regular expression with no unbounded quantifier, alone or behind `col IS NULL OR`, as
  `apps/api/tests/text_bounds.py` recognises them. `test_every_text_column_is_bounded`
  (`apps/api/tests/integration/test_schema_and_privileges.py`) enforces the rule from
  PostgreSQL's catalog. The 35 pre-existing non-list columns were exempt, on a legacy
  allow-list, until
  [CHO-076](../backlog/_archive/chores/CHO-076-bound-remaining-text-columns-in-postgresql.md)
  bounded them (_CHO-076 amendments_). The test reads only `text`, `varchar` of no length
  and text arrays (refusing any text array). Every other variable-length type passes it
  (`jsonb`, `json` and `bytea` among them), and the existing `jsonb` columns carry no size
  bound in the database. A story adding such a column bounds it itself, at the wire and in
  the database, which no check enforces.
- **A tenant-wide scope's `request_hash` binds its operation and path entity**
  (_STY-128 amendments_; `STY-132` D3, Q5A-a): a change set opened under the route's own
  `Idempotency-Key` in a scope that shares one tenant-wide slot (`scope_id IS NULL`:
  `'lists'` and `'access'`) hashes an operation tag (`"op"`) and any path entity ID (such
  as `familyId`) beside the normalised request body. Those scopes' open routines compare no
  row, and several operations share one change-set kind, so without the tag and ID a key
  could replay across operations or rows. A `'roadmap'` change set's open compares its
  `scope_id` and `kind` instead. A second scope opened under a derived `<key>:<scope>` key
  reuses the primary write's hash, as
  `POST /roadmaps`'s `'access'` change set does; no client can send that key, since the
  header must be a `UUID`. Held for families by
  `apps/api/src/roadmaps_api/services/families.py` and
  `apps/api/tests/integration/test_family_writes.py`
  (`test_a_key_replays_only_on_the_family_it_changed`,
  `test_a_reused_key_or_id_is_refused_alike_and_nothing_is_kept`).
- **A convergent no-op `PATCH`, `POST /publish` or `POST /unpublish` answers `200 OK`
  with no change set** (`ADR-015` _STY-130 and STY-132 amendments_; `STY-132` D3,
  Q5B-a; broadened by `STY-141` D3, R1 Q6a): it rolls back without committing an empty
  change set, so a later retry with its key is judged afresh against the current row. A
  roadmap state route checks it under the roadmap's lock, after the open, whose move of
  `roadmaps.revision` the rollback undoes.
- **Family conflicts answer the server's values only** (_Errors_, _STY-128 amendments_;
  `STY-132` D2, D3, Q4a): a per-field conflict answers `409 family.conflict` with
  `params = { conflicts: [{ field, current }] }`, the stored value alone. It never echoes
  the submitted `base` or `value`, extending to this `409` `ADR-020`'s rule that a
  validation error carries no submitted input. Unique violations are still classified by
  `psycopg` `diag.constraint_name`
  (`apps/api/src/roadmaps_api/services/unique_violations.py`, `answering_conflicts`). So a
  family `id` that any tenant's family already holds answers
  `409 request.idempotency_conflict`, alike for the same tenant and another.

### CHO-076 amendments

From the owner's decision (`CHO-076` D1, `STY-130` grilling Q1a and Q9a) to bound the
columns _STY-130 and STY-132 amendments_ left exempt; the rest of that amendment stands.

- **No `text` column is exempt** (_Schema conventions_): the 35 pre-existing non-list
  columns carry `char_length` bounds, declared in `apps/api/src/roadmaps_api/models.py`
  with `_max_length`, and `test_every_text_column_is_bounded` holds every `public` text
  column with no allow-list. `test_the_models_bound_text_lengths_as_the_migrations_do`
  (`apps/api/tests/integration/test_migrations.py`) holds the models' bounds to the
  database's, since the drift check compares no `CHECK` constraints (`DEF-045`).
- **Sign-in claims meet the columns before the database** (`CHO-076` S3): an ID token's
  `sub` or `email` that `identities` cannot hold (past its bound in code points, or
  holding a NUL or an unpaired surrogate) refuses the sign-in as `invalid_sub` or
  `invalid_email`, and such a `name` is treated as no name, so the stored name stays
  (`_verified_identity` in `apps/api/src/roadmaps_api/identity/client.py`).

### STY-143 to STY-150 amendments

From the owner's grilling of `STY-143`–`STY-150` (2026-12-06, rounds 1–3, with Opus;
`STY-144` D4, `STY-147` D4–D5, `STY-148` D3–D4). Where these bullets extend
_STY-130 and STY-132 amendments_ above, they hold; the rest stands.

- **Convergent no-ops extend to `POST /tags` and `POST /save`** (`STY-144` D4, `STY-147`
  D4–D5, `STY-148` D4): matching an existing active tag on `POST /tags` (via SQL
  `lower(btrim(name_en))` under the `'lists'` lock) and a `POST /save` (or
  `POST /save-and-publish` on an already-published latest snapshot) whose merge produces
  zero effective writes roll back without committing an empty change set and answer
  `200 OK`; a convergent `POST /save` deletes the scratch conditionally by `version` after
  rollback, so a subsequent retry with the same key is judged afresh and answers
  `409 scratch.version_conflict`.
- **Server-values-only `409 roadmap.conflict` and unified `roadmap.choice_not_listed`**
  (`STY-147` D4): `POST /save` and `POST /save-and-publish` extend `family.conflict`'s
  no-echo rule to `409 roadmap.conflict` (returning server current values/items only,
  never submitted `base`/`value`), and both `POST /roadmaps` and `POST /save` share one
  `409 roadmap.choice_not_listed` `params` shape (`{ fields, items }`).

### STY-157 amendments

From the owner's grilling of `STY-157`–`STY-159` (2026-12-07, rounds 1–2, after consulting
Opus; `STY-157` D2–D7; delivered across `STY-157` and `STY-161` after `refine-sizing`,
2026-12-08). Where these bullets refine _The public read_, _The contract with the
editor_ and _STY-091_ / _STY-103 amendments_ above, they hold; the rest stands.

- **Bulk public read endpoint in `REPEATABLE READ READ ONLY` with natural keys only**
  (_The public read_; `STY-157` D2, D7): `ROADMAPS_SERVE_MODE=public` serves a single bulk
  endpoint `GET /api/v1/public/{tenantSlug}/roadmaps` (leaving `/{roadmapSlug}` free for
  future single-product consumers), resolving the tenant slug in a short lookup transaction
  and reading publications, pinned `schema_version = 2` snapshots and live lists in one
  `REPEATABLE READ READ ONLY` transaction. Responses omit all internal UUIDv7s (identifying
  records by `tenant.slug`, `roadmap.slug`, `category.key` and `organisation.code`), carry
  bilingual OGL v3.0 attribution (`licence.name` and `licence.url` as `LocalisedTextResponse`
  linking both English and Welsh National Archives URLs, plus `Link: <…>; rel="license"`),
  sort tags and organisations deterministically under `COLLATE "C"`, answer
  `404 request.not_found` for both unknown and malformed slugs (rejecting malformed slugs
  before touching PostgreSQL), and answer `200` with `roadmaps: []` for a known tenant with
  zero publications.
- **Split public OpenAPI document and `@roadmaps/api-types/public` subpath** (_The contract
  with the editor_, _STY-092 amendments_; `STY-157` D5): `export_openapi.py` exports
  `apps/api/openapi.json` from `create_app(EditorSettings)` and `apps/api/openapi-public.json`
  (carrying OGL v3.0 `info.license`) from `create_app(PublicSettings)`, and `packages/api-types`
  exposes generated public types and `zod/mini` schemas under `@roadmaps/api-types/public` so
  editor and public schemas stay isolated.
- **Nine no-login roles, five caller roles, mode-aware `/ready` and public caching**
  (_STY-091_, _STY-103 amendments_; `STY-157` D3, D6): refining _STY-103 amendments_'s eight
  no-login roles, four caller roles and four local logins, `bootstrap.sql` adds
  `roadmaps_site_reader` as a fifth mutually exclusive caller role (and
  `tools/bootstrap_database.py` creates its local password login
  `roadmaps_site_reader_login`). `/ready` checks `roadmaps_site_reader` in
  `ROADMAPS_SERVE_MODE=public` and `roadmaps_app` in `editor` mode. Public `200` responses
  send `Cache-Control: public, max-age=300` (a 5-minute public cache window)
  without `ETag`/`304` (deferred to `STY-120`'s CDN).

### STY-110 amendments

From the owner's `STY-110` grilling (2026-12-10, R1 #5a and R3 #3a, with Opus; `STY-110`
D11 and `ADR-018` _STY-110 amendments_). Where this refines _STY-128 amendments_ and
_STY-130 and STY-132 amendments_'s `request_hash` rule for invitations, it holds; the
rest stands.

- **Email-free `request_hash` and `change_summaries` replay on invitation writes**:
  because `change_sets.request_hash` is immutable and never purged while `invitations`
  rows are purged after 90 days (`ADR-018`), `POST /api/v1/tenants/{tenantSlug}/invitations`
  and `POST …/invitations/{invitationId}/reissue` omit `email` from `request_hash`
  (hashing `{ op: "invitation.create", provider, roleId }` and
  `{ op: "invitation.reissue", sourceId }`), generate `id` server-side via `uuidv7()`,
  resolve the created invitation's `entity_id` through `change_summaries` on replay, and
  (on create) compare the stored row's `email` against the normalised request email
  (answering `409 request.idempotency_conflict` on mismatch and `404 request.not_found`
  once the row has been purged).

### STY-166 amendments

From the owner's grilling of `STY-166` (2026-12-10, round 1 #1a, after consulting Opus;
`STY-166` D2). Where this bullet refines _STY-091_, _STY-103_ and _STY-157 amendments_
above, it holds; the rest stands.

- **Ten no-login roles, four definer owner roles** (_STY-103_, _STY-157 amendments_;
  `STY-166` D2): refining _STY-157 amendments_'s nine no-login roles, `bootstrap.sql` and
  `roles.py` add a fourth dedicated no-login definer owner role
  `roadmaps_scratch_definer` (for cross-person scratch deletion, `ADR-015` _STY-166
  amendments_; five mutually exclusive caller roles, four definer owner roles, one owner,
  and five local logins unchanged). Re-running `bootstrap.sql` before the `STY-166`
  migration runs is a hosted deploy precondition (`EPC-023`).

### STY-221 amendments

From the owner's `STY-183` grilling and `STY-221` split (2026-12-13 and 2026-12-16,
`STY-221` D1, `STY-183` D3). Where this bullet refines _Errors_ and _STY-143 to STY-150
amendments_ above, it holds; the rest stands.

- **`409 scratch.unreadable` across scratch read and save routes** (_Errors_, _STY-143 to
  STY-150 amendments_; `STY-183` D3): `GET …/scratch`, `POST …/save` and
  `POST …/save-and-publish` share one stored-scratch reader (`read_stored_scratch` in
  `apps/api/src/roadmaps_api/services/roadmap_scratches.py`) and refuse an unreadable
  stored row (wrong `schema_version` or invalid `payload`) with `409 scratch.unreadable`
  (`params: {}`, exhaustively mapped in `apps/editor/src/infrastructure/roadmaps-api/api-error.ts`)
  rather than `409 scratch.version_conflict`. Unreadable rows log
  `roadmap_scratch.unreadable` with `tenant_id`, `person_id`, `roadmap_id` (added to
  `logs.py`'s `ALLOWED_EXTRA_FIELDS` for parsed row UUIDs alone, never raw path text) and
  `reason`, never payload text.

### STY-120 amendments

From the owner's `STY-120` grilling (2026-12-21 Rounds 1–2, with Opus; `STY-120` D7, D10,
split into `STY-254`–`STY-258`). Where this refines _CHO-049 amendments_ and closes
_STY-157 amendments_'s `ETag` deferral, it holds; the rest stands.

- **Direct Private-IP TCP IAM auth preserves `CHO-049` deadlines** (D10): on Cloud Run
  with a non-loopback database host, the API, `migrate` and `purge` connect directly over
  private-IP TCP using `psycopg` 3 with `sslmode=verify-ca` (`GOOGLE_MANAGED_INTERNAL_CA`)
  and short-lived GCE metadata-server OAuth2 tokens in one shared SQLAlchemy `do_connect`
  hook, rejecting `cloud-sql-python-connector[psycopg]` whose local Unix-domain socket
  proxy thread defeats `tcp_user_timeout`, TCP keepalives and `connect_timeout`.
- **No `ETag`/`304` on the public read** (D7): closes _STY-157 amendments_'s deferral;
  Cloud CDN serves `Cache-Control: public, max-age=300` with `serve_while_stale = 0` and
  query strings excluded from the cache key (`ADR-020` _STY-120 amendments_).

### STY-254 amendments

Found in the review of `STY-254`, recorded by `CHO-144`. It refines the new-connection row
of _CHO-049 amendments_'s table; the rest stands.

- **A new Cloud SQL IAM connection may take about 4 s, not 2 s**: before libpq's
  `connect_timeout` starts, the `do_connect` hook fetches a token from the metadata server,
  which has 2 s of its own (`TIMEOUT_SECONDS` in
  `apps/api/src/roadmaps_api/google_metadata.py`). A connection already in the pool fetches
  none, and `/ready` still answers at its own thread's deadline.

### DEF-065 amendments

From `DEF-065` D1. Where this bullet refines _STY-157 amendments_ above, it holds; the rest
stands.

- **The public read identifies an organisation by `organisation.key`**, immutable as
  `category.key` is, in place of `organisation.code`, which stays in the answer as a label.

### STY-272 amendments

From `DEF-065` D2–D4, built in `STY-272`. Where these bullets refine the migration rule and
_DEF-065 amendments_ above, they hold; the rest stands.

- **One revision is not compatible with the version before it** (owner's waiver, `DEF-065`
  D4): `0027_bilingual_organisations` drops `organisations.code` and renames `short_name` in
  one step, not by expanding and later contracting. No production service or data exists yet,
  and hosted `dev` holds fake data only. The version before it fails its organisation reads
  once the revision commits, and a deploy cannot roll back past it. The waiver covers that
  revision alone.
- **An organisation's `abbreviation` and `shortName` are `{en, cy}`** in the tenant API and
  the public read, `abbreviation` being `null` when there is none. `code` is gone from both.

### Pre-launch migration amendments

From the owner's answer that API mode holds no production data yet (2026-12-25), accepted by
merging the pull request that added this section. It widens the waiver in _STY-272
amendments_ above, given for one revision alone, to every revision until that data exists.
Where these bullets refine _STY-091 amendments_, they hold; the rest stands.

- **Until API mode holds production data, a revision need not stay compatible with the
  version before it,** nor convert the values it replaces. A change takes its final shape
  in one step, not by expanding and later contracting. The version before it may fail while
  a deploy migrates, and the deploy cannot roll back past such a revision, so its docstring
  says that it breaks compatibility.
- **A merged revision still never changes, and each runs on a database that holds rows:**
  developers' databases are already at an earlier one, and `pre-prod`'s will be from
  `STY-258`'s first migration.
- **`STY-122` ends this** before it creates the `dhcw` tenant, the first data that must last.
  From then on every revision is compatible with the version before it.

## Consequences

- Every route, service and repository is synchronous; moving to async touches each of
  them, mechanically.
- ty's 0.0.x releases can change rules; a bump is a deliberate change with its fixes.
- `docs/operations/replacing-google-sheets.md` changes with the adapter: its responses
  are parsed by the generated schemas, not hand-written ones.
- Follow-on work: EPC-022 delivered STY-090 (the API skeleton), STY-100 (tracing),
  STY-091 (migrations, the tenant listener and the test harness) and STY-092 (the OpenAPI
  contract and `packages/api-types`); STY-093 (the seeder) moved to EPC-024. The public
  endpoints and the licence statement arrive with the public read in EPC-028.
