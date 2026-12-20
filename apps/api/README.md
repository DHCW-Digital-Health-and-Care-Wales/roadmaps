# DHCW Roadmaps: the API

The service that will replace the Google spreadsheet behind the editor and the public
site: synchronous FastAPI on Python 3.15, over PostgreSQL 18 through SQLAlchemy and
psycopg 3 ([ADR-017](../../docs/adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md)).
It runs locally and in CI; it holds only local data, what `pnpm api:seed` and
`pnpm api:import-sheets` write and the sessions its own sign-in makes, and nothing deployed
calls it.

## Run locally

You need [uv](https://docs.astral.sh/uv/getting-started/installation/) and Docker with
Compose, beside the workspace's Node and pnpm. `pnpm worktree:setup`, or
`uv sync --locked` here, installs the pinned Python and the dependencies. From the
repository's root:

```sh
pnpm api:dev        # the database, migrations, local mock OIDC, then the API with reload (never auto-seeds)
pnpm api:public     # the database, migrations, then the API in public mode, as the site reader, instead of api:dev
pnpm api:db:up      # the database alone, its roles and local logins bootstrapped
pnpm api:migrate    # the database, then the migrations
pnpm api:seed       # migrate, truncate and deterministically seed local data (pass --seed <int> to vary)
pnpm api:seed -- --access-only  # the same, leaving every tenant's lists and roadmaps empty for an import
pnpm api:import-sheets -- …     # the temporary Google Sheets import into the local database (below)
pnpm api:db:down    # stop it, keeping its data
pnpm api:format     # ruff format, and ruff's fixes
pnpm api:lint       # ruff, import-linter, transaction check and permission-literal check
pnpm api:typecheck  # ty
pnpm api:test       # pytest at pyproject.toml's branch coverage floor (with no arguments), up to four workers, each on its own database
pnpm api:openapi    # write openapi.json and openapi-public.json, the contracts; needs no database
pnpm api:openapi:check  # fail if either differs from the code
pnpm api:contract   # api:openapi, then the types and schemas of both (packages/api-types)
pnpm api:jaeger     # the Jaeger every worktree shares, to read the API's traces in
pnpm api:jaeger:stop  # stop it, forgetting its traces
```

`pnpm editor:test:e2e:full-stack` runs the editor's API-mode build against this API, which
`scripts/api.sh e2e` serves from a `roadmaps_e2e` database seeded afresh on each run, or,
with `FULL_STACK_IMAGE=<image>` and `FULL_STACK_DEV_TOOLS_IMAGE=<dev tools image>`,
against a built production image, which `scripts/api.sh e2e-image` serves beside the
mock provider from the `dev` tools image (`apps/editor/README.md`).

Outside a worktree the API listens on <http://127.0.0.1:8000>, the local mock OIDC
provider on <http://127.0.0.1:8001> and its database on `127.0.0.1:15432`; a worktree has
its own ports (`pnpm worktree:info`), `pnpm worktree:teardown` removes its database
and the data in it, and `pnpm worktree:reap` (run on T3 settle) stops idle databases
after 6 hours (keeping data) and reclaims idle slots and databases after 3 days. The
editor's dev server (`pnpm editor:dev`) proxies `/api` to the API,
so the browser sees both on one origin.

| Path                                   | Answers                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `/health`                              | 200 while the process runs                                                                        |
| `/ready`                               | 200 once the database is served, else 503 `service.not_ready`                                     |
| `/api/v1/…`                            | the contract's routes, each named in [`openapi.json`](openapi.json)                               |
| `/api/v1/openapi.json`                 | the live OpenAPI document, locally only                                                           |
| `/api/v1/public/{tenantSlug}/roadmaps` | public mode alone: the tenant's published roadmaps ([`openapi-public.json`](openapi-public.json)) |

`/ready` serves the database when it answers within about two seconds, at the code's
latest revision or one numbered above it, through a login that holds the application's
role and nothing more; its warning names which of the three failed.

### Test accounts

The local and hosted `dev` mock sign-in page offers the seeded people and a
collapsible **Invited test account** form. Use a fictitious address such as `alex@team.example`
and, optionally, a made-up display name. An address shown in the picker keeps
that persona's name, identity and access restrictions. Any other test address
gets a stable identity but grants no membership.
Only local tests can skip the picker by adding `email` to the authorisation URL
returned by the API.

## Traces

The API traces each request with OpenTelemetry. Every request starts its own trace,
whatever trace headers it carries, and the trace's ID is its request ID: in
`X-Request-ID` and in each log line written while serving it, beside the line's
`trace_id` and `span_id`. A request's span is named by its route's template
(`GET /api/v1/tenants/{tenantSlug}/roadmaps`), or by its method alone when no route
matched, with a child span for each database query, which holds the statement's text
with its placeholders and never a value. Spans keep only an allow-list of fields
([`src/roadmaps_api/tracing.py`](src/roadmaps_api/tracing.py)): no query string, header,
client address, exception message or bound value. A successful `/health` or `/ready`
exports none.

To read them, run `pnpm api:jaeger` once on the machine, then `pnpm api:dev`, and open
<http://127.0.0.1:16686>: each worktree's API files its traces under
`roadmaps-api-<slot>` (`roadmaps-api` outside a worktree). `pnpm api:dev` checks once,
as it starts, whether Jaeger answers on `127.0.0.1:4318`, so restart it after starting
Jaeger. Jaeger keeps the latest 10,000 traces in memory and listens on this machine
alone; worktree teardown leaves it running for the other worktrees.

Spans are exported only to `OTEL_EXPORTER_OTLP_ENDPOINT`, the base URL of an OTLP/HTTP
receiver, which `pnpm api:dev` sets to Jaeger's, or uses as you set it; without it,
in any environment, nothing is exported. No other OpenTelemetry variable changes which
requests are traced, their IDs, what a span holds or whether spans are exported; once an
endpoint is set, the SDK's exporter and batch processor still read their own transport
and batching variables (`OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_EXPORTER_OTLP_TIMEOUT`,
`OTEL_BSP_*` and the like), and its HTTP session follows the shell's proxy variables, so
a shell with `HTTP_PROXY` set needs `NO_PROXY=127.0.0.1` to keep Jaeger's traffic on this
machine. The tests export only to an in-memory exporter.

## The contract

[`openapi.json`](openapi.json) is the editor's contract, the API's OpenAPI document in
editor mode, and [`openapi-public.json`](openapi-public.json) the public read's, in public
mode, under the Open Government Licence v3.0; both are committed. Each names every
error code (`ErrorCode`) and the one shape of a refusal (`ErrorResponse`,
`{detail, code, params}`), in place of FastAPI's own for a 422; two refusals are plain
text, a 400 for a `Host` not served and a 413 for an oversize body. `pnpm api:openapi`
builds both from fixed production settings, whatever the environment holds.
[`packages/api-types`](../../packages/api-types/) is generated from them, the public
read's under `@roadmaps/api-types/public`, and CI fails when any drifts. JSON on the wire
is camelCase: request models inherit `ApiRequestModel`, which never binds a field's snake_case name and refuses any key it does not declare,
nested models included, and response models `ApiResponseModel`, which Python builds in
snake_case ([`src/roadmaps_api/wire.py`](src/roadmaps_api/wire.py)). After changing a
route, a model or an error code, run `pnpm api:contract` and commit what it writes.

## The database

[ADR-015](../../docs/adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md)'s
ten no-login roles hold every grant: `roadmaps_owner` owns the database, schema `public`
and every table, view and sequence; five mutually exclusive caller roles hold runtime
grants (`roadmaps_migrator`, which switches to the owner without inheriting it;
`roadmaps_app` for the API; `roadmaps_platform` for platform operator jobs;
`roadmaps_purge` for retention purge jobs; and `roadmaps_site_reader`, which only reads
published roadmaps, for the API in public mode); and four dedicated definer owner roles
(`roadmaps_auth_definer`, `roadmaps_history_definer`, `roadmaps_platform_definer` and
`roadmaps_scratch_definer`, which deletes another person's scratches only where their
edit right has ended) own only their reviewed `SECURITY DEFINER` routines in `public`.
Re-run the bootstrap before migrating to a revision that needs a role it adds, as
`0021_scratch_deletion` needs `roadmaps_scratch_definer`. Each login is a member of
exactly one caller role. [`src/roadmaps_api/bootstrap.sql`](src/roadmaps_api/bootstrap.sql)
makes them and holds no credential: locally `pnpm api:db:up` runs it, after creating the
five logins `roadmaps_migrator_login`, `roadmaps_app_login`, `roadmaps_platform_login`,
`roadmaps_purge_login` and `roadmaps_site_reader_login` (password `roadmaps`), and where the API is hosted
[EPC-023](../../docs/backlog/EPC-023-hosting-and-infrastructure-security/README.md) does,
after creating its own. A non-superuser runner, as Cloud SQL's administrator is, is
granted the owner role with `SET` and without `INHERIT`, so its credential is the owner's.

Migrations are Alembic revisions in `src/roadmaps_api/migrations/versions/`, numbered
`0001_<slug>` in one line. They upgrade only, run as their own step as the migration
login, never at the API's start-up, and grant `roadmaps_app` exactly what each object
needs. To draft one, set `ROADMAPS_MIGRATION_DATABASE_URL` and run
`uv run --locked alembic revision --autogenerate --rev-id NNNN_<slug> -m "<slug>"` from
`apps/api`, where `NNNN` is the next free number, then finish it by hand.

Settings come from environment variables only, which `pnpm api:dev` sets for the slot:
`ROADMAPS_ENV` (`local`, `test`, `dev` or `production`, the default; `dev` is
production's rules but for hosted `dev`, described under _Hosted `dev`_ below),
`ROADMAPS_DATABASE_URL` (`postgresql+psycopg://…`), `ROADMAPS_ALLOWED_HOSTS` (the
`Host` names served, comma-separated, never a wildcard), `ROADMAPS_EDITOR_ORIGIN` (the
editor's bare `scheme://host[:port]` origin with no path, query, fragment, userinfo or
wildcard; under `production` or `dev`, an unset or invalid `ROADMAPS_ENV`, or Cloud Run it must use
`https` and a host in `ROADMAPS_ALLOWED_HOSTS`; `pnpm api:dev` sets it to
`http://localhost:<DEV_PORT>`, so open the editor on `localhost` rather than `127.0.0.1`
for state-changing calls), `ROADMAPS_SERVICE_NAME` (its traces' service, `roadmaps-api` by default),
`ROADMAPS_GOOGLE_CLIENT_ID`, `ROADMAPS_GOOGLE_CLIENT_SECRET` and
`ROADMAPS_GOOGLE_ALLOWED_HD` (Google Workspace OIDC, required in production or `dev`,
when `ROADMAPS_ENV` is unset or invalid, or on Cloud Run, all-or-nothing optional in
`local`/`test`, and refused in hosted `dev`), `ROADMAPS_LOCAL_MOCK_OIDC_URL` (the
mock OIDC provider's `http://` URL on a literal loopback IP, allowed in `local`/`test`
off Cloud Run, where `pnpm api:dev` exports it, required in hosted `dev`, and refused
everywhere else) and
OpenTelemetry's `OTEL_EXPORTER_OTLP_ENDPOINT` (see _Traces_). `ROADMAPS_DATABASE_URL`,
`ROADMAPS_ALLOWED_HOSTS` and `ROADMAPS_EDITOR_ORIGIN` are required: any one missing, or
any setting invalid, stops start-up, naming it, as do `ROADMAPS_MIGRATION_DATABASE_URL`
(read only by `python -m roadmaps_api.migrate`, Alembic's command line when drafting and,
until `EPC-028` item 4 retires it, `roadmaps-import-sheets`)
and `ROADMAPS_PURGE_DATABASE_URL` (read only by the retention purge CLIs
`roadmaps-purge-transactions`, `roadmaps-purge-sessions` and
`roadmaps-purge-invitations`). Every log line is JSON on
stdout; only a local API's lines carry an exception's or another library's message.

## Importing the Google Sheet (temporary)

`roadmaps-import-sheets` (`roadmaps_api.sheets_import`, `STY-164`, `STY-165`) moves the
roadmap Google Sheet into one tenant once, at cut-over, and is removed after it (`EPC-028`
item 4). It reads the live public sheet (`--sheet-id`) or a directory of the sheet's tabs
exported as CSV (`--input-dir`), validates every list entry, roadmap and item, and prints a
summary holding counts, rows and reasons but no cell text; `--report-path <file>` also
writes the JSON quarantine report, each finding with its cell's text, readable by its owner
alone, so keep it outside the checkout. The report records what was validated, for a dry
run or a write (`dryRun`), before anything is written; the exit code, not the report, says
whether the write was made.

- `--dry-run` writes nothing and reaches no database, reading DHCW's sheet when given no
  source; it exits `0` when nothing is quarantined and `1` when anything is.
- A write needs `--sheet-id` or `--input-dir`, so DHCW's sheet never lands in another
  tenant by default, and connects as a migration login from
  `ROADMAPS_MIGRATION_DATABASE_URL`, switching to `roadmaps_owner` under forced row-level
  security. It refuses (exit `4`) a superuser, a `BYPASSRLS` login, a login of another
  role, a session with triggers off, a tenant no slug names and a tenant with any lists
  history, list entry or roadmap.
- With any row quarantined a write writes nothing and exits `1`; fix the sheet from the
  report, or pass `--skip-quarantined` to write what passed (a quarantined roadmap's items
  go with it, and a quarantined item's placement closes up). It then writes one
  transaction: the lists, each roadmap and, for each roadmap `Enabled` `Yes`, its
  publication, as `import` and `publish` change sets of one batch by the system actor
  `sheets-import:<run>`, and exits `0`. Anything the database refuses rolls it all back
  (exit `5`, printing the SQLSTATE alone).

Locally, against the worktree's database:

```sh
pnpm api:seed -- --access-only        # tenants, people and access; dhcw's lists and roadmaps empty
pnpm api:import-sheets -- --tenant-slug dhcw --dry-run --report-path /tmp/dhcw-report.json
pnpm api:import-sheets -- --tenant-slug dhcw --input-dir fixtures/sheets
pnpm api:import-sheets -- --tenant-slug dhcw --sheet-id <id> --skip-quarantined
```

`pnpm api:import-sheets` runs from where pnpm was run, so `--input-dir` and
`--report-path` resolve there, with the slot's migration login; it neither starts nor
migrates the database, which `pnpm api:seed` does. Run `pnpm api:seed -- --access-only`
again to import afresh.

Where the API is hosted, the import runs once per tenant as a one-off Cloud Run Job from the
production image, overriding its command with `roadmaps-import-sheets` and its arguments,
under the migration service account with `ROADMAPS_MIGRATION_DATABASE_URL` set
(`EPC-028` item 4, once `pre-prod` and `prod` have Cloud SQL, `STY-121`). Its change sets
name the run `sheets-import:<CLOUD_RUN_EXECUTION>`, an execution name Cloud Run gives,
refusing any other. Rehearse with `--dry-run --report-path`, fix or accept the quarantined
rows, then write.

## Serving modes and the production image

`ROADMAPS_SERVE_MODE` picks what a process serves (STY-118): `editor`, the default, serves
the sign-in, session and tenant routes, and the editor's built files where it has them;
`public`, the public read's host, serves only `/health`, `/ready` and the public read,
and refuses to start with any `ROADMAPS_` variable set but
`ROADMAPS_ENV`, `ROADMAPS_SERVE_MODE`, `ROADMAPS_DATABASE_URL`, `ROADMAPS_ALLOWED_HOSTS`
and `ROADMAPS_SERVICE_NAME` (`PUBLIC_SETTINGS`), so no editor or sign-in setting reaches
it, and `ROADMAPS_EDITOR_ORIGIN` is required in editor mode alone. Each mode is its own
Cloud Run service from the same image (ADR-020 _STY-118 amendments_).

The root `Dockerfile` builds that image: the API without its dev dependencies or
`apps/api/tools/`, and the editor's API-mode build at `/srv/roadmaps/editor`, which editor
mode serves at `/`, `/favicon.svg`, `/theme-init.js` and `/assets/*` with the editor's
document headers (`roadmaps_api.editor_files`, `middleware.py`). A checkout has no such
directory, so `pnpm api:dev` serves no editor file; on Cloud Run, editor mode refuses to
start without it. `scripts/container/verify-image.sh <image>` proves the image's boundary
with Docker alone, including that `roadmaps-import-sheets --help` runs with no network;
CI's `container-verify` job runs that script, then, each stage's containers
removed before the next, hosted `dev`'s stacks, the migrations from the image with a
browser check of the editor's CSP under production's settings (`scripts/api.sh
image-smoke`), the editor's full-stack suite against the image under `ROADMAPS_ENV=test`
(`scripts/api.sh e2e-image`), and, on a pull request that can change an image, a Trivy
scan (`scripts/container/trivy-scan.sh`), which the dependency audit also runs on `main`
and weekly (CHO-070). `pnpm image:verify` builds the image and runs `verify-image.sh` and
the production smoke with its CSP check locally, on the worktree's
`EDITOR_FULL_STACK_PORT`, published on `127.0.0.1`. The image commands run their
containers on Docker's default bridge, beside the slot's database, which they reach at
its container's address there, read on each run, and publish each port on `127.0.0.1`
alone (CHO-097): they need no host networking. Rootless Docker and rootful Linux run
them; Docker Desktop and a Docker-in-Docker daemon whose published ports reach the
caller should too, though neither has been observed. They fail before migrating when a
port they publish is taken. `scripts/api.sh image-stop` removes the containers they
leave running, failing unless Docker confirms them gone, and `pnpm verify:gate` runs it
before stopping what listens on the suites' ports.

`python -m roadmaps_api.server` listens on `--host` (`127.0.0.1` unless given; the image's
command gives `0.0.0.0`) and `--port` (else Cloud Run's `PORT`, else `8080`), as one h11
worker without WebSockets that drains for 8 s after `SIGTERM`. Cloud Run's `httpGet`
startup probe must name a host in `ROADMAPS_ALLOWED_HOSTS`, since the probe's own `Host`
is refused: `httpHeaders: [{ name: "Host", value: "<allowed host>" }]` on `/ready`, as
`infra/` probes it. Cloud Run honours that header on the startup probe (verified in `dev`,
`STY-126`); were that to change, use a TCP startup probe on the port instead. Its
readiness probe takes no header of ours, so there is no HTTP readiness probe. Never widen
`ROADMAPS_ALLOWED_HOSTS` or add a wildcard for a probe (STY-118 D2).

## Hosted `dev`

The `dev` environment (ADR-021) runs the editor's Cloud Run service, `roadmaps`, and,
from `STY-159`, the public read's, `roadmaps-public` (`ROADMAPS_SERVE_MODE=public`), each
on one instance, from two images beside a PostgreSQL sidecar that starts empty on every
start (STY-124, STY-163, ADR-018 _EPC-023 amendments_). Each container takes
`ROADMAPS_ENV=dev`, which on Cloud Run keeps every production rule but admits the loopback mock as the only sign-in provider: any
`ROADMAPS_GOOGLE_*` or `ROADMAPS_ENTRA_*` variable is refused, and the database and mock
URLs must name a literal loopback IP. Off Cloud Run, `dev` is production. The production
image runs the app, reached at `127.0.0.1:8000`; `dev-tools.Dockerfile` builds the `dev`
tools image, never promoted, whose `python -m tools.dev_start` bootstraps, migrates and
seeds the sidecar, then becomes the mock, reached at `127.0.0.1:8001`. Beside the public
read, `python -m tools.dev_start --seed-only` (`dev-seed`) does the same, then serves
`GET /health` alone on 8001 (`tools.dev_health`), and never imports the mock. The app and
the sidecar on 8001 listen on the instance's interfaces, where Cloud Run's startup probes connect; Cloud Run sends
requests to the ingress's port alone (DEF-048). The tools image's
`python -m tools.dev_ingress` takes Cloud Run's requests on `PORT`. The ingress strips the
identity IAP adds, and every cookie but the API's own auth cookies in editor mode, and
every cookie in public mode (the mock gets none). In editor mode it forwards only the
mock's sign-in page (`/__dev-oidc/authorize` on the editor's origin) to the mock; in
either mode it answers `404` for every other path under `/__dev-oidc` or `/_test`. Build
the tools image from `apps/api` (`docker build --file apps/api/dev-tools.Dockerfile
apps/api`); `scripts/container/verify-dev-stack.sh <production image> <dev tools image>`
runs both stacks with Docker alone, as CI's `container-verify` does.
