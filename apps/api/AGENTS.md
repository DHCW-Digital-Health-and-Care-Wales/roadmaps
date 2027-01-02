# AGENTS.md — the API

Rules for work under `apps/api/`, beside the root `AGENTS.md`. Paths are from the
repository root.

## What this is

A synchronous FastAPI service over PostgreSQL, through SQLAlchemy and psycopg (ADR-017).
The editor reaches it on its own origin: its dev server proxies `/api` here (ADR-020).
Contract routes live under `/api/v1`; the platform's probes, `/health` and `/ready`, at
the root, unversioned (ADR-017's amendments).

## Layering (ADR-017)

- A route calls a service; a service or `authz` calls repositories. Routes stay thin and
  synchronous (`def`).
- `/ready` is the worked example (`apps/api/src/roadmaps_api/routes/probes.py`, with its
  service and repository under `services/` and `repositories/` beside it), its service
  given to the route as a dependency.

## Route policies (ADR-019)

- Build every router with `route_class=PolicyAPIRoute` and give each route one policy,
  first among its dependencies: `public()`, `signed_in()`, `tenant_member()` or
  `tenant_permission(Permission.…)` (`apps/api/src/roadmaps_api/authz/policies.py`).
  `create_app` refuses to start on a route `verify_app_routes` cannot admit
  (`apps/api/src/roadmaps_api/authz/routing.py`).
- Add each new route to `CALL_SPECS` (`apps/api/tests/integration/test_authorisation.py`),
  which the authorisation sweeps run from, and a new `public()` route to a reviewed
  allow-list in `apps/api/src/roadmaps_api/authz/routing.py`: `PUBLIC_READ_ROUTES` for one
  that public mode alone serves, else `PUBLIC_ROUTES`, which both modes admit.

## The database (ADR-015, ADR-017)

- The API connects as a login of `roadmaps_app`, or, serving in public mode, of the
  read-only `roadmaps_site_reader`; migrations connect as a login of `roadmaps_migrator`,
  which switches to `roadmaps_owner`, the owner of schema objects except
  `SECURITY DEFINER` routines (owned by dedicated definer roles, ADR-015).
  `apps/api/src/roadmaps_api/bootstrap.sql` makes the database roles:
  `apps/api/tools/bootstrap_database.py` runs it locally and in hosted `dev`, and an
  operator on Cloud SQL (`docs/operations/google-cloud-hosting.md`, _Set up the database_).
- A schema change is a revision in `apps/api/src/roadmaps_api/migrations/versions/`,
  numbered next in the line (`NNNN_<slug>.py`, its revision ID the file's name), drafted
  by autogenerate and finished by hand (`[tool.alembic]` in `apps/api/pyproject.toml`).
  It upgrades only, stays compatible with the version before it, which serves while a
  deploy migrates, and grants `roadmaps_app` exactly what each object it creates needs,
  routines included. Give each tenant-owned table forced row-level security with
  `ddl.force_row_level_security` and `ddl.create_tenant_policy`
  (`apps/api/src/roadmaps_api/migrations/ddl.py`); `alembic_version` is the one table
  without it.
- The engine bounds each database wait on its own (a statement, a lock wait, a stalled
  network path), not a request as a whole (ADR-017). A route needs no thread or timeout
  of its own, and a service catches neither `OperationalError` nor the pool's
  `TimeoutError`, which answer `503 service.unavailable`; a CLI job whose bulk statement
  may run long builds its engine with `JOB_DEADLINES`
  (`apps/api/src/roadmaps_api/database.py`).
- A test that reaches the database follows `apps/api/tests/integration/AGENTS.md`.

## The contract (ADR-017)

- JSON on the wire is camelCase. Every model a request reaches, nested ones included,
  inherits `ApiRequestModel`, and a response's inherits `ApiResponseModel`
  (`apps/api/src/roadmaps_api/wire.py`). A plain query parameter takes
  `Annotated[Model, Query()]` or an explicit `alias`, and `ApiError.params` keys are
  camelCase.
- Declare each route's response via its return annotation (`-> ResponseModel`) and build
  `ApiResponseModel`s with explicit keyword constructors rather than `model_validate`,
  `from_attributes` or `response_model=`; carry bilingual text across services as
  `LocalisedText` (`apps/api/src/roadmaps_api/localised_text.py`) and map it at the route
  with `localised()` or `optional_localised()` (`apps/api/src/roadmaps_api/wire.py`).
- For recursive shapes in `ApiRequestModel`, use discriminated unions (never
  undiscriminated recursive unions), and add an explicit depth validator if a recursive
  request model is ever introduced (ADR-020).
- Bound every collection in `ApiRequestModel`, nested collection type arguments included,
  using concrete builtins (`list`, `dict`, `set`, `frozenset`, variadic `tuple` — not
  `Sequence` or `Mapping`): set `Field(max_length=…)` on every `list`, pair `FailFast()`
  with `Field(max_length=…)` on every `dict`, `set`, `frozenset` and variadic `tuple`, and
  bound every `dict` key with `Annotated[str, StringConstraints(max_length=…)]` (ADR-020).
- `apps/api/openapi.json`, `apps/api/openapi-public.json`,
  `packages/api-types/src/generated/` and `packages/api-types/src/public/generated/` are
  generated and committed, never edited by hand. After a change to a route, a wire model
  or `ErrorCode`, run `pnpm api:contract`, which needs no database, and commit what it
  writes. CI fails on drift: `pnpm api:openapi:check` for the documents,
  `pnpm api-types:check` for the generated source.

## Errors and responses

- Refuse with `ApiError(ErrorCode.…)` (`apps/api/src/roadmaps_api/errors.py`). Add each
  new code to `ErrorCode` with its status and detail, and map it in
  `apps/editor/src/infrastructure/roadmaps-api/api-error.ts`, which fails the editor's
  typecheck until it does (ADR-017 _Errors_).
- Never put a submitted value, an exception's text, a traceback or the unknown key an
  `extra_forbidden` error names in a response (`apps/api/src/roadmaps_api/middleware.py`
  answers an unexpected error). A 422 lists only each error's `loc` and `type`, and its
  `loc` may still hold a caller-chosen segment such as a dictionary key: ADR-020's
  amendments on a 422's `loc` trimming, string segment truncation and error cap set that
  pass-through and its bounds (`validation_error` in
  `apps/api/src/roadmaps_api/errors.py`).
- Send no CORS header in editor mode; public mode's are `RequestContext`'s alone
  (`apps/api/src/roadmaps_api/middleware.py`, ADR-020's amendments).

## Logs (ADR-018 _Records and retention_)

- Log a constant event name with allow-listed `extra` fields
  (`ALLOWED_EXTRA_FIELDS` in `apps/api/src/roadmaps_api/logs.py`, which drops anything
  else). Add a field to the allow-list only when it is an ID, a code, a type, a name or
  a number, never a value a caller or person supplied.
- Name a request in a log line by its route template (or `unmatched`) and a defined HTTP
  method, never as the caller sent them (`apps/api/src/roadmaps_api/access_log.py`).
- Log exceptions with `logger.exception` or `exc_info` rather than formatting them into
  the message. Never set a database function's SQLSTATE, constraint name or other
  diagnostic field from a data value, since the log writes them.

## Settings

- Read API settings from environment variables only
  (`apps/api/src/roadmaps_api/settings.py`), never a `.env` file; give each of the
  API's own the `ROADMAPS_` prefix. Hosted platform operator jobs are the sole exception:
  they read a mounted config file and refuse `ROADMAPS_*` (ADR-019). Fail closed on an
  invalid or missing required value, naming the setting and never its value; an unset
  `ROADMAPS_ENV` takes production rules.

## Commands and checks

- The `api:` scripts need the environment `uv sync --locked` makes in `apps/api`
  (`pnpm worktree:setup` runs it); `pnpm api:dev`, `pnpm api:migrate` and
  `pnpm api:test` start and bootstrap the slot's database themselves, in Docker, and
  `pnpm api:dev` migrates it first.
- Query the slot's running database (`pnpm api:db:up` starts it) from the root with
  `docker compose --project-name <project> exec -T db psql --username=roadmaps --dbname=roadmaps --command='…'`,
  its project being `API_DB_PROJECT` in `.env.worktree`, or `roadmaps-api` in a main
  checkout without that file. `roadmaps` is the superuser, so row-level security does not
  apply; there is no `postgres` role.
- Run Python through uv from `apps/api` (`uv run --locked …`); add a dependency with
  `uv add`, which resolves only releases a week old.
- Test seams, lowest first (`docs/operations/testing-standards-slim.md`): a pure helper,
  custom Pydantic validator or pure authorisation guard (no DB or HTTP), a repository or
  service, FastAPI's `TestClient` (`apps/api/tests/support.py`) for route wiring, then
  the real uvicorn server (`apps/api/tests/test_server.py`) only for server-level
  behaviour such as its own logging.
- Mark genuinely unreachable defensive branches in `src/roadmaps_api` with
  `# pragma: no cover` and a short reason rather than manufacturing mock tests.
- Send a non-`GET` `TestClient` call `SAME_ORIGIN_HEADERS`, or `SAME_ORIGIN_JSON_HEADERS`
  for a route with a body (`apps/api/tests/support.py`) (ADR-020), plus
  `X-Roadmaps-Person-Id` when signed in (ADR-018). Sign a test in by overriding
  `get_current_principal` in `app.dependency_overrides` with `make_principal`.
