# STY-118: Production container image and API static serving for editor and public hosts

- **Status**: Done — production image, serving modes, static editor serving with header
  tiers, production server and the image's CI proofs delivered
- **Type**: Feature + Docs
- **Area**: API + Editor + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: `STY-106` (hard), `STY-109` (hard), `STY-117` (hard),
  [STY-123](STY-123-runtime-sign-in-provider-discovery.md) (hard)
- **Binding ADRs**: ADR-017, ADR-018 §The API runs the sign-in & §STY-106 amendments,
  ADR-019 §Enforcement & §STY-105 & §STY-118 amendments, ADR-020 §Decision & §STY-101 &
  §STY-118 amendments
- **Suggested model**: Opus — security-critical container boundary, CSP/document headers,
  serving modes, `verify_app_routes` invariant and ASGI edge behaviour
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/400

## Summary

Packages the API and the editor's production build (`VITE_DATA_SOURCE=api`, with runtime
sign-in provider discovery already delivered by `STY-123`) into one minimal, non-root
container image so a single Cloud Run service can serve both on one origin (ADR-020), with
a public-only mode for the separate public-read host so one immutable image serves `dev`,
`pre-prod` and `prod`. Adds the strict document security headers the editor needs when
served by the API, preserves ADR-019's fail-closed startup route verification, pins the
production ASGI server's logging and request handling, and runs automated container-image
security and browser CSP proofs in CI. Deliberately leaves `dev` API mode/tools, GCP
provisioning and Cloud Build triggers to `STY-124`–`STY-126`.

## Scope

- **Container build (D7)**: root multi-stage `Dockerfile` and allow-list `.dockerignore`
  building the API-mode editor static bundle (`node:26-slim`, installing the pinned
  `pnpm@12.18.0` from `package.json`'s `packageManager`, `VITE_DATA_SOURCE=api`,
  `VITE_BASE_PATH=/`, `ARG GITHUB_SHA`) and installing `apps/api` without
  `[dependency-groups].dev` (`uv sync --locked --no-dev --no-editable --compile-bytecode`,
  `UV_PYTHON_DOWNLOADS=never`) and without `apps/api/tools/`, running as an unprivileged
  non-root user in a `WORKDIR` that does not contain `apps/api/`, with all base images pinned
  by `@sha256:` digest and a 7-day Dependabot cooldown. Exec-form `CMD` starts
  `python -m roadmaps_api.server --host 0.0.0.0` (with `--port` defaulting to `$PORT` or
  `8080`, no restrictive `ENTRYPOINT`) so Cloud Run ingress uses `$PORT`, `STY-125`'s `dev`
  sidecar overrides `command = ["python", "-m", "roadmaps_api.server"]` with
  `args = ["--host", "127.0.0.1", "--port", "8000"]`, and Cloud Run Jobs run migrations,
  purges and operator CLIs from the same image.
- **API serving modes, static serving & headers (D3, D4, D8, D9)**:
  - `ROADMAPS_SERVE_MODE=editor|public` (default `editor`, failing closed on an invalid
    value or missing `ROADMAPS_EDITOR_ORIGIN`), typed as distinct settings per mode with a
    shared `sends_hsts` property; `public` mode registers only `/health` and `/ready` (and
    later `EPC-028`'s public-read router), omits `/api/v1/auth/*` (including `STY-123`'s
    `GET /api/v1/auth/providers`), mounts no static files, and refuses
    `ROADMAPS_EDITOR_ORIGIN`, `ROADMAPS_GOOGLE_*` and `ROADMAPS_LOCAL_MOCK_OIDC_URL`.
  - In `editor` mode with a static directory (`create_app(..., static_dir=...)`, fixed image
    path required on Cloud Run, unset for local `pnpm api:dev`), registers explicit
    `GET`/`HEAD` Starlette `Route`s in `STATIC_ROUTES` (`/`, `/favicon.svg`, `/theme-init.js`;
    `/index.html` returns `404`) and one reviewed `StaticFiles` `Mount` at `/assets`
    (`html=False`, `follow_symlink=False`, `packages is None`,
    `all_directories == [static_dir / "assets"]`, no sub-routes) under ADR-019 _STY-118
    amendments_, logging templates in `access_log.py`.
  - Four-tier response header & caching matrix in `middleware.py`, selected at
    `http.response.start` by matched endpoint object identity (`scope["endpoint"]` — the
    registered static endpoint callables and the single `/assets` `StaticFiles` instance) on
    `200`/`304` only (all other statuses including `404`, `405` and `206`, and every
    `APIRoute`, fall back to strict API headers), under ADR-020 _STY-118 amendments_.
- **Editor CSP readiness (D6)**:
  - Moves `index.html`'s inline dark-mode script to `apps/editor/public/theme-init.js`, sets
    `build.assetsInlineLimit: 0` in `vite.config.ts`, and wraps the editor in Base UI
    `<CSPProvider disableStyleElements>`. (Runtime provider discovery and deleting
    `VITE_AUTH_PROVIDER` moved to `STY-123` per D12.)
- **Production ASGI server (D2, D7)**: adds `--host` (default `127.0.0.1`) and `--port`
  (default `$PORT` or `8080`) to `roadmaps_api.server`, explicitly pins `http="h11"`,
  `ws="none"`, `lifespan="on"`, `workers=1` and `timeout_graceful_shutdown` < 10 s, enforces
  ADR-018/STY-090 log allow-listing, and documents Cloud Run `httpGet` probe `Host`
  configuration (and its TCP fallback).
- **Image verification in CI & threat-model currency (D11)**: shared DB- and browser-free
  verification script running the ADR-018 / EPC-023 container proofs (`TM-05`, used by both
  GitHub Actions and `STY-125`'s Cloud Build `build-prod`), plus a GitHub Actions
  `container-verify` job wired into `ci-result` running checksum-verified `trivy image`,
  Postgres `migrate` + `/ready` `200` from the built image, and a Playwright CSP/Trusted
  Types check against the running container. Delivery updates
  `docs/analysis/identity-threat-model.md` (`TM-39`'s control text/proofs for the reviewed
  `/assets` mount and `STATIC_ROUTES`, plus `TM-05` and `TM-20` proofs, leaving owner-only
  §7 untouched).

## Acceptance criteria

### S1: Editor and API served from one origin with strict document headers

**Given** the production container runs in editor mode with a configured `ROADMAPS_EDITOR_ORIGIN` and `ROADMAPS_ALLOWED_HOSTS`
**When** a browser requests `/` or a static editor asset on the editor host
**Then** the service returns the built API-mode editor with ADR-020's document headers (strict CSP with no inline script and report-only Trusted Types, `frame-ancestors 'none'`, HSTS, `Cross-Origin-Opener-Policy`, `Referrer-Policy` and `Permissions-Policy`)
**And** `/api/v1/*`, `/health` and `/ready` reach the API with its own strict API headers and no CORS headers
**And** ADR-019's `verify_app_routes` startup check remains enforced so static serving cannot shadow `/api/v1/*` or admit unclassified routes.

### S2: Public-only mode isolates the public host from editor and session routes

**Given** the same container image starts in public-only mode
**When** a caller requests any editor static asset, `/api/v1/auth/*`, `/api/v1/me` or any authenticated tenant route
**Then** the service refuses or returns `404` with no session cookie handling and no editor files served.

### S3: Production image excludes dev dependencies and local tools and runs non-root

**Given** the built production container image
**When** the CI image verification runs inside that image
**Then** the container executes as a non-root UID
**And** `import faker`, `import tools.seed` and `import tools.mock_oidc` all fail with `ModuleNotFoundError`.

### S4: Production image fails closed against mock, loopback or non-HTTPS OIDC on Cloud Run

**Given** the built production container image with any Cloud Run marker set (`K_SERVICE`, `CLOUD_RUN_JOB` or `CLOUD_RUN_WORKER_POOL`) and `ROADMAPS_ENV` other than `dev` (whose rules `STY-119` S7 sets)
**When** the API starts with `ROADMAPS_LOCAL_MOCK_OIDC_URL` set, or with a non-HTTPS or loopback issuer, or without required Google OIDC settings
**Then** startup fails closed before serving traffic (ADR-018) and logs only allow-listed setting names, never values.

### S5: Production ASGI server logs and probes respect ADR-018 and ADR-020

**Given** the production server running in the container
**When** Cloud Run startup/readiness probes call `/health` and `/ready`, or a client sends a malformed HTTP request
**Then** server loggers emit only allow-listed JSON fields (no raw query strings, headers or tokens)
**And** valid Cloud Run probes succeed against `ROADMAPS_ALLOWED_HOSTS` without wildcard host patterns.

### S6: Editor discovers enabled sign-in providers from the API at runtime (D5, D10)

**Given** the immutable API-mode editor bundle served by the API (or in local API dev)
**When** a person visits the sign-in page
**Then** the editor reads enabled providers from `GET /api/v1/auth/providers` (in deterministic order, alongside the startup session check) and renders one sign-in button per enabled provider without any build-time `VITE_AUTH_PROVIDER` setting
**And** if the providers request fails or returns an empty list, a signed-in person is unaffected (never shown `session-check-failed`) and the sign-in card shows a retryable unavailable notice in English and Welsh
**And** re-sign-in from an expired session (`connect()`) uses the expired session's provider if still enabled or navigates to `/sign-in`, and `RefusalCard` offers the enabled provider button(s).

## Tests

- **API unit/integration (`apps/api/tests/`)**: serving modes and typed mode settings
  (including `public` mode refusing editor/OIDC settings and returning `404` with API
  headers on `/`, `/assets/*`, `/api/v1/auth/*` — including `STY-123`'s
  `/api/v1/auth/providers` — and `/api/v1/me` while `/health` and `/ready` answer),
  `STATIC_ROUTES` and `/assets` `StaticFiles` `Mount` verification in `verify_app_routes`
  (refusing `router.frontend()`, `html=True`, `follow_symlink=True`, `packages` set, wrong
  `directory` / `all_directories`, sub-routes, or any second mount), four-tier header
  selection by matched endpoint object identity (`scope["endpoint"]`) through the real
  FastAPI app (including `200`/`304` vs `404`/`405`/`206` fallback, proving an `APIRoute`
  response and an unmatched `404` never receive document/asset headers, and `sends_hsts`),
  `access_log.py` template naming for static routes, and `test_server.py` (strict-mode
  malformed HTTP warning has no `message` field, plus `--host`/`--port`/`PORT` handling).
- **Editor unit/component (`apps/editor/`)**: `theme-init.js` pre-paint behaviour and
  `dist/` root file allow-list check (every root file outside `assets/` is on
  `STATIC_ROUTES` or deliberately excluded).
- **Shared container proof script (DB- and browser-free, called by GitHub Actions and
  `STY-125`'s Cloud Build `build-prod`)**: S3 (non-root UID, `ModuleNotFoundError` on
  `faker`/`tools.seed`/`tools.mock_oidc`), S4 (in `editor` mode — `ROADMAPS_SERVE_MODE`
  unset or `editor` — Cloud Run markers fail closed with allow-listed setting names,
  `TM-05`), the `STY-125` explicit `command` + `args` sidecar override
  (`python -m roadmaps_api.server --host 127.0.0.1 --port 8000`), `editor`-mode HTTP checks
  (`/`, `/favicon.svg`, `/theme-init.js`, `/index.html` `404`, `/assets/*.{js,css,svg,woff2}`
  MIME types and immutable cache headers, `/health` `200`, `/ready` `503` + API headers,
  `Host` allow-list `400`, malformed HTTP JSON log check), and `public`-mode `404` isolation.
- **GitHub Actions `container-verify` only (wired into `ci-result`, not Cloud Build)**:
  checksum-verified `trivy image` (`HIGH,CRITICAL`, `--ignore-unfixed`, dated
  `.trivyignore.yaml`), Postgres bootstrap via `pnpm api:db:up` + `python -m roadmaps_api.migrate`
  _from the built production image_ + `/ready` `200` on the running container (`--network host`),
  and a dedicated Playwright check against the container under strict `production` settings
  registering a `securitypolicyviolation` listener via `page.addInitScript` and asserting
  signed-out light/dark boot, `theme-init.js` pre-paint, `/me` `401`, `/auth/providers`,
  all asset loads and zero CSP or Trusted Types violations (signed-in screens are trialled
  in `dev` (`STY-126`) and `pre-prod` (`STY-122`) ahead of `CHO-069`).
- **Threat model**: on delivery, update `docs/analysis/identity-threat-model.md` (`TM-39`
  for the reviewed `/assets` mount and `STATIC_ROUTES`, plus `TM-05` and `TM-20` proofs;
  owner-only §7 untouched).

## Decisions

- **D1** (owner, 2026-12-02, Q1): hosted `dev` has mock sign-in, from a `dev`-only image
  running beside this story's unchanged production image, which keeps digest promotion
  intact (`STY-119` D7, ADR-018 _EPC-023 amendments_); this image still excludes
  `apps/api/tools/` (S3).
- **D2** (owner, 2026-12-02, grilling R1 Q1 / prior Q2, Opus consulted): keep standard
  `uvicorn` alone (explicitly pinning `http="h11"`, `ws="none"`, `lifespan="on"`,
  `workers=1`, `timeout_graceful_shutdown` < 10 s); rely on Cloud Run GFE / HTTPS Load
  Balancer for malformed HTTP `400`, configure Cloud Run `httpGet` probes with explicit
  `httpHeaders: [{name: "Host", value: "<allowed-host>"}]` (`STY-120` blocks public routing
  to `/health` and `/ready`; `STY-119`'s `dev` `app` probe passes its host header), and test
  strict-mode malformed-request warnings emit no `message` field. Because Cloud Run's
  container-contract docs do not explicitly state `httpHeaders` `Host` override or edge
  malformed-HTTP filtering, `STY-119`'s `dev` bootstrap verifies both live; if Cloud Run
  does not honour a `Host` override on `httpGet` probes, fall back to a TCP startup probe
  and omit the HTTP readiness probe (verifying the fallback revision becomes ready and
  serves traffic; never widen `ROADMAPS_ALLOWED_HOSTS` or add a wildcard). Refines S5.
- **D3** (owner, 2026-12-02, grilling R1 Q2, Opus consulted): add
  `ROADMAPS_SERVE_MODE=editor|public` (default `editor`, failing closed on an invalid value
  or missing `ROADMAPS_EDITOR_ORIGIN`) with distinct typed `Settings` per mode; pass the
  static directory via a fixed image path / `create_app(..., static_dir=...)` (requiring
  `index.html` on Cloud Run in `editor` mode, unused in `public` mode and local `api:dev`).
  `public` mode registers only `/health` and `/ready`, refuses `ROADMAPS_EDITOR_ORIGIN`,
  `ROADMAPS_GOOGLE_*` and `ROADMAPS_LOCAL_MOCK_OIDC_URL`, and returns `404` with API
  headers on `/`, `/assets/*`, `/api/v1/auth/*` and `/api/v1/me`; S4's requirement to fail
  closed without `ROADMAPS_GOOGLE_*` applies to `editor` mode (unset or `editor`), which is
  how the proof script runs S4. Keep two Cloud Run services behind the load balancer and
  defer in-process dual-host routing. Refines S2 and scopes S4.
- **D4** (owner, 2026-12-02, grilling R1 Q3, Opus consulted): serve the editor through
  explicit `GET`/`HEAD` Starlette `Route`s in a separate `STATIC_ROUTES` allow-list (`/`,
  `/favicon.svg`, `/theme-init.js`; `/index.html` returns `404`) plus one reviewed `Mount`
  at `/assets` whose app is `type(...) is StaticFiles` with `html=False`,
  `follow_symlink=False`, `packages is None`, `all_directories == [static_dir / "assets"]`
  and no sub-routes (recorded as `ADR-019` _STY-118 amendments_, keeping FastAPI's
  `router.frontend()` refused); `access_log.py` records templates (`/assets/{path:path}`,
  etc.), and CI smoke-tests `.js`/`.css`/`.svg`/`.woff2` MIME types in the slim image.
  Refines S1.
- **D5** (owner, 2026-12-02, grilling R1 Q4, Opus consulted): add public
  `GET /api/v1/auth/providers` (in `PUBLIC_ROUTES` and OpenAPI, omitted in `public` mode)
  and delete build-time `VITE_AUTH_PROVIDER` across `apps/editor` and live docs naming it
  (fetching alongside `GET /api/v1/me`) so the exact same immutable bundle serves `dev`
  (`local_mock`) and `pre-prod`/`prod` (`google`). Adds S6.
- **D6** (owner, 2026-12-02, grilling R1 Q5, Opus consulted): move `index.html`'s inline
  dark-mode script to `apps/editor/public/theme-init.js`, set `build.assetsInlineLimit: 0`
  in `vite.config.ts`, wrap the app in Base UI `<CSPProvider disableStyleElements>`, and
  serve `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'`
  (adding `style-src-attr 'unsafe-inline'` only if Playwright catches a real violation) plus
  `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'`. Refines S1.
- **D7** (owner, 2026-12-02, grilling R1 Q6, Opus consulted): root multi-stage `Dockerfile`
  (`node:26-slim` installing `pnpm@12.18.0` explicitly from `package.json`'s `packageManager`
  since Node 25+ dropped Corepack, `VITE_DATA_SOURCE=api`, `VITE_BASE_PATH=/`,
  `ARG GITHUB_SHA`, copying `packages/api-types` and `scripts/worktree/dev-ports.ts`;
  `python:3.15-slim` + `uv` with `uv sync --locked --no-dev --no-editable --compile-bytecode`
  and `UV_PYTHON_DOWNLOADS=never` -> same `python:3.15-slim` non-root `USER`, `WORKDIR` not
  containing `apps/api/`); allow-list `.dockerignore`; Dependabot `docker` on `/` (7-day
  cooldown, major/minor ignores); `server.py` keeps `--host` default `127.0.0.1` and adds
  `--port` defaulting to `$PORT` or `8080`, with `CMD ["python", "-m", "roadmaps_api.server", "--host", "0.0.0.0"]`
  and no restrictive `ENTRYPOINT` (so container overrides such as `STY-119`'s `app` sidecar
  pass `command = ["python", "-m", "roadmaps_api.server"]` alongside `args`).
- **D8** (owner, 2026-12-02, grilling R2 Q7, Opus consulted; endpoint-identity mechanism
  verified against FastAPI 0.165 in review): four-tier response header & cache matrix in
  `middleware.py`, selected at `http.response.start` by matched endpoint object identity
  (`scope["endpoint"]` — the registered static endpoint callables and the single `/assets`
  `StaticFiles` instance — because FastAPI's `APIRouter.app` omits `scope["route"]` for
  Starlette `Route` and `Mount`) on `200`/`304` only (all other statuses including
  `404`/`405`/`206`, and every `APIRoute`, fall back to API headers): every response gets
  `nosniff`, `CORP: same-origin`, `Referrer-Policy: no-referrer`, `X-Request-ID`, and
  `Strict-Transport-Security: max-age=31536000` (from one named `sends_hsts` property on
  both mode settings types, omitted only on local plain-HTTP loopback; no
  `includeSubDomains` or `preload` until `STY-120`); `/` gets `Cache-Control: no-store`,
  D6's CSP + report-only Trusted Types, `COOP: same-origin`,
  `Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()`;
  `/assets/*` gets `Cache-Control: public, max-age=31536000, immutable` (`ADR-020`
  _STY-118 amendments_) + `default-src 'none'` CSP; `/favicon.svg` and `/theme-init.js`
  get `Cache-Control: public, no-cache` + `default-src 'none'` CSP. Refines S1.
- **D9** (owner, 2026-12-02, grilling R2 Q8, Opus consulted): send
  `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'` without a
  `report-to` endpoint (avoiding an unauthenticated public `POST` route before `STY-120`'s
  Cloud Armor limits); use the Playwright container check (`page.addInitScript`
  `securitypolicyviolation` listener) plus signed-in `dev` (`STY-119`) and `pre-prod`
  (`STY-122`) checks as the trial, with
  [CHO-069](../../chores/CHO-069-enforce-trusted-types-after-pre-prod-trial.md) tracking the
  switch to enforcing once signed-in trials run clean.
- **D10** (owner, 2026-12-02, grilling R2 Q9, Opus consulted): derive
  `GET /api/v1/auth/providers` directly from `list(build_provider_configs(settings))`
  (returning provider IDs only — `google` then `local_mock` — never URLs or client IDs),
  keeping `STY-106` D8's optional OIDC in `local`/`test`; keep provider fetch failure (and
  empty `[]`) out of `AuthState` (retryable notice on the sign-in card in `en`/`cy` via
  `copywriter`, never `session-check-failed`), and update `signIn(provider, returnPath?)`
  across `SignInCard` (one button per enabled provider), `connect()` (reuses expired
  session's provider if enabled, else navigates to `/sign-in`), `RefusalCard` and
  `safeAuthorizationUrl(url, provider)`. Refines S6.
- **D11** (owner, 2026-12-02, grilling R2 Q10, Opus consulted): keep the shared verification
  script DB- and browser-free for fast Cloud Build `build-prod` (`STY-119`), and in GitHub
  Actions `container-verify` (on `ubuntu-latest`, wired into `ci-result`, triggered when
  `classify-changes.sh` marks `editor` or `api`, which already covers `packages/api-types`,
  `Dockerfile`, `.dockerignore` and root lockfiles via its fail-closed default)
  additionally run checksum-verified `trivy image` (`HIGH,CRITICAL`, `--ignore-unfixed`,
  dated `.trivyignore.yaml`), Postgres bootstrap via `pnpm api:db:up` +
  `python -m roadmaps_api.migrate` from the built image + `/ready` `200` (`--network host`),
  and the dedicated Playwright container CSP/Trusted Types check under strict `production`
  settings.
- **D12** (owner, 2026-12-02): split `S6` (`D5`, `D10` — `GET /api/v1/auth/providers` and
  deleting `VITE_AUTH_PROVIDER` across the editor) out into prerequisite story
  [STY-123](STY-123-runtime-sign-in-provider-discovery.md), so `STY-118` depends on
  `STY-123` and delivers `S1`–`S5` only (`public` mode still omits `/api/v1/auth/providers`
  under `S2`). Also notes that `STY-119` was superseded (`STY-119` D33) into `STY-124`
  (`dev` API mode/tools, carrying `STY-119` S7 referenced by S4), `STY-125`
  (Terraform/Cloud Build/CI) and `STY-126` (live `dev` bootstrap and D2's live probe
  verification).

## Starting point

- Audited at `b37a4611` (2026-12-02):
  - `apps/api/src/roadmaps_api/settings.py` enforces
    `strict_mode = environment is Environment.PRODUCTION or on_cloud_run` (checking
    `K_SERVICE`, `CLOUD_RUN_JOB`, `CLOUD_RUN_WORKER_POOL`), refusing
    `ROADMAPS_LOCAL_MOCK_OIDC_URL` and requiring `ROADMAPS_EDITOR_ORIGIN` plus
    `ROADMAPS_GOOGLE_*`; `Environment` holds `local`, `test` and `production` (`dev` is
    added by `STY-124` S1, and `sends_hsts` covers it automatically once added).
  - `apps/api/src/roadmaps_api/authz/routing.py` runs `verify_app_routes(app)` on every
    `create_app()` call and rejects any `Mount`, `Host`, low-priority route or Starlette
    `Route` outside `PUBLIC_ROUTES` / `LOCAL_OPENAPI_ROUTES` (`ADR-019` _STY-105
    amendments_). FastAPI 0.165's `APIRouter.app` overrides Starlette's `Router.app` and
    sets `scope["route"]` only for `APIRoute` (leaving `scope.get("route") is None` for
    plain Starlette `Route` and `Mount`), while setting `scope["endpoint"]` to the static
    endpoint callable or `StaticFiles` instance before dispatch. Starlette 1.10's
    `StaticFiles` accepts `html=False, follow_symlink=False` (returning `FileResponse`,
    which handles `206` Range requests).
  - `apps/api/src/roadmaps_api/middleware.py` sets `SECURITY_HEADERS` unconditionally on
    every response at `http.response.start`, while `route_template` currently runs in
    `finally`; `access_log.py` returns `unmatched` for mounted apps.
  - `apps/api/src/roadmaps_api/server.py` currently requires `--port` and hardcodes
    `host="127.0.0.1"` (`uvicorn 0.54` over `h11 0.16`, supporting `http="h11"`,
    `ws="none"`, `lifespan="on"`, `workers=1`, `timeout_graceful_shutdown`).
  - `apps/editor/index.html` contains an inline dark-mode `<script>`,
    `apps/editor/src/assets/dhcw/dhcw-icon-white.svg` (2,825 bytes) is inlined as a `data:`
    URI by Vite 8's default 4 KiB threshold, `@base-ui/react` 1.9 exports
    `<CSPProvider disableStyleElements>`, `apps/editor/src/app/router.tsx` uses hash history
    (`createHashHistory()`, ADR-004), and `apps/editor/vite.config.ts` imports
    `scripts/worktree/dev-ports.ts`.
  - Node 26 (`.nvmrc`) no longer bundles Corepack, so the Dockerfile installs
    `pnpm@12.18.0` explicitly; `apps/api/pyproject.toml` requires Python `3.15.*` and
    `uv >=0.13.4,<0.14` (supporting `uv sync --locked --no-dev --no-editable --compile-bytecode`).
  - `build/ci-workflow.test.ts` fails if any new CI job is missing from `ci-result`'s
    `needs:`.

## Out of scope

- Runtime sign-in provider discovery (`GET /api/v1/auth/providers` and deleting
  `VITE_AUTH_PROVIDER`):
  [STY-123](STY-123-runtime-sign-in-provider-discovery.md) (prerequisite).
- Switching Trusted Types from `report-only` to enforcing after `pre-prod` runs clean:
  [CHO-069](../../chores/CHO-069-enforce-trusted-types-after-pre-prod-trial.md).
- Adding `ROADMAPS_ENV=dev`, hosted mock OIDC, `dev_ingress` proxy and the `dev` tools
  image:
  [STY-124](../../EPC-023-hosting-and-infrastructure-security/STY-124-dev-api-mode-hosted-mock-oidc-ingress-proxy-and-tools-image.md).
- Provisioning Cloud Run, Artifact Registry, Terraform modules, Cloud Build triggers and
  live `dev` bootstrap:
  [STY-125](../../EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md),
  [STY-126](../../EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md).
- Custom domain, HTTPS Load Balancer, Cloud Armor, HSTS `includeSubDomains`/`preload` and
  Cloud CDN:
  [STY-120](../../EPC-023-hosting-and-infrastructure-security/STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md).
- Public read API endpoints themselves:
  [EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Delivery

### Departures

- **Settings types** (agent, D3): `Settings` holds what both modes share, with
  `EditorSettings` (the editor origin, sign-in providers, cookies, live OpenAPI) and
  `PublicSettings` beneath it; `load_settings` returns either. Public mode refuses every
  `ROADMAPS_` variable present, even empty, outside `PUBLIC_SETTINGS` (the five both
  modes read), an allow-list rather than a list of editor settings, so a later sign-in
  setting cannot reach it unnamed (review).
- **The image's editor directory** (agent, D3): the fixed path is
  `roadmaps_api.app.EDITOR_STATIC_DIR` (`/srv/roadmaps/editor`). Where it has no
  `index.html`, editor mode serves no editor file, or on Cloud Run refuses to start,
  logging `app.no_editor_files`. `verify_app_routes` reads the directory from
  `app.state.static_dir`, as it reads `serves_live_openapi`, and matches the mount by
  its effective path format, `/assets/{path}`.
- **Root files** (agent, D4): `/favicon.svg` and `/theme-init.js` are served whole
  (`FileResponse`), so only `/assets/*` answers `304` (`StaticFiles`); the root files'
  `Cache-Control: public, no-cache` revalidates to a `200`. The static routes declare
  `GET`, to which Starlette adds `HEAD`.
- **HSTS in public mode** (agent, D8): with no editor origin to read the scheme from,
  `PublicSettings.sends_hsts` leaves HSTS out only on a developer's own machine;
  `EditorSettings.sends_hsts` is `cookie_secure`.
- **Graceful shutdown** (agent, D2): 8 s, inside Cloud Run's 10.
- **CI condition** (agent, D11): `container-verify` runs on the `full-stack` output,
  which `classify-changes.sh` sets exactly when the editor or the API can be affected,
  since `build/ci-workflow.test.ts` holds every app job to one output's explicit false.
- **The image's scan** (agent, D11): Trivy 0.76.2 (0.77.0 was under a week old). The
  first scan found pip's vendored msgpack, setuptools and urllib3 in the base image's pip
  and ensurepip, which the runtime image now deletes (the API's own urllib3 is 2.8.0),
  and `libzstd1` CVE-2026-124851, fixed by Debian after the pinned `python:3.15-slim`
  digest: `.trivyignore.yaml` lets it pass until 2027-01-15, two weeks past the next
  monthly digest refresh, for `libzstd1` alone (`purls`).
- **Base UI's style elements** (agent, D6): the editor uses neither part that renders one
  (scroll area, select), but `globals.css` carries their one rule, so
  `disableStyleElements` stays safe when one is added.
- **The editor's root files** (agent, review): the record's _Tests_ named an editor unit
  check that `dist/`'s root holds only what `STATIC_ROUTES` serves. It is held instead by
  the image proof, which reads the built `dist/` in the image against
  `roadmaps_api.editor_files`' own list; a unit test in TypeScript could only copy that
  Python list or parse its source.
- **The image's build backend** (agent, review): the `uv` stage is 0.13.10, inside
  `apps/api/pyproject.toml`'s `uv_build` range, so uv builds the API's wheel with its own
  backend; the project's `uv sync` runs `--offline`, which fails the build if a backend
  would be fetched (shown with uv 0.13.4). The environment's world-writable `.lock`, uv's,
  is deleted, and the proof checks that nothing under `/opt/roadmaps` or `/srv/roadmaps` is
  writable by the API's user and that the image has no pip.
- **A red scan blocks main** (agent, review): D11 puts the Trivy scan in CI result, which
  `deploy` needs, so a newly published fixable HIGH or CRITICAL finding in the image, or
  an unreachable vulnerability database, stops every editor or API pull request and the
  Sheets editor's deploy from `main` until a pull request fixes it or adds a dated entry
  to `.trivyignore.yaml`, as that file says. The `libzstd1` entry runs to 2027-01-15, past
  the next monthly digest refresh.
- **Test order** (agent): the API's settings, static-serving, public-mode, route
  verification and server tests were written first and observed failing, though only at
  collection (`ImportError` on `EditorSettings`), not per case; the review fixes to the
  access line's route and public mode's allow-list were observed failing first. The editor's
  `theme-init.test.ts` was observed failing against the inline script; each other new
  test was shown failing by breaking the condition it holds (below).
- **Local runs of the browser check** (agent): this host's Docker daemon has no host
  network, so the container ran with `-p 127.0.0.1:<port>:8080`; CI runs it with
  `--network host`, beside the migrated database.

### Contract for dependents

- **The image** (`STY-124`, `STY-125`, `STY-126`): the root `Dockerfile`, built from the
  root with `--build-arg GITHUB_SHA`; UID 10001; `WORKDIR /srv/roadmaps`; the API's
  virtual environment at `/opt/roadmaps/venv` on `PATH`; no pip. Its command is
  `python -m roadmaps_api.server --host 0.0.0.0` (port: `--port`, else `PORT`, else
  8080); a sidecar passes `command = ["python", "-m", "roadmaps_api.server"]` and
  `args = ["--host", "127.0.0.1", "--port", "8000"]`; jobs run
  `python -m roadmaps_api.migrate` or `roadmaps-purge-*`.
- **The proof** (`STY-125`'s `build-prod`): `scripts/container/verify-image.sh <image>`
  needs only bash, `timeout` and Docker, and runs its HTTP checks
  (`scripts/container/http_checks.py`) with the image's own Python over the container's
  loopback, whatever the network.
- **Serving modes** (`STY-120`, EPC-028): `ROADMAPS_SERVE_MODE=editor|public`; EPC-028's
  public read router joins the probes in `create_app`'s public branch. A new setting only
  the editor or the sign-in reads goes on `EditorSettings`; one both modes read also joins
  `PUBLIC_SETTINGS`, or public mode refuses it.
- **`dev`** (`STY-124`): a new `Environment.DEV` takes HSTS and `__Host-` cookies from
  the existing rules; the proof's S4 loop names the environments other than `dev`.
- **Probes** (`STY-125`, `STY-126`): `httpGet` probes pass
  `httpHeaders: [{ name: "Host", value: "<allowed host>" }]`, else the TCP fallback
  (`apps/api/README.md`, _Serving modes and the production image_).
- **Trusted Types** (`CHO-069`): `DOCUMENT_HEADERS` in `middleware.py` holds the
  report-only header; `apps/editor/tests/e2e/container/csp.spec.ts` records every
  violation, enforced or reported.

### Scenario evidence

| Scenario                        | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 (static serving and headers) | `apps/api/tests/test_editor_files.py`: each editor file by `GET` and `HEAD` with its MIME type and tier, an asset's `304`, the API's headers on `/index.html`, a missing asset, `/assets/`, a path out of it, a `POST` to `/`, a range, an API route, a probe, an unknown path, a refused `Host`, an encoded `..` and a symlink out of `assets/`; no editor file without a static directory; HSTS left out on local plain-HTTP loopback; access-line templates, and `unmatched` for a request refused before routing; the factory serving the image's files, none without them, refusing on Cloud Run without them, none in public mode. `apps/api/tests/test_headers.py` with `RESPONSE_HEADERS` (`Referrer-Policy`, HSTS) on every API answer |
| S1 (route verification)         | `apps/api/tests/test_route_policies.py`: `ILLICIT_STATIC` (a route for `/index.html`, a `POST` to a static path, a second mount, a mount elsewhere or at the root, `html`, symlinks, packages, another directory, a `StaticFiles` subclass, another app, a mount with routes) and `WITHOUT_STATIC_DIR` (each static route and the mount refused without a directory); the standing `ILLICIT_ROUTES` unchanged                                                                                                                                                                                                                                                                                                                                   |
| S1 (editor CSP readiness)       | `apps/editor/src/components/theme/theme-init.test.ts` (dark from storage, light otherwise, no error with storage blocked, the first script in `<head>`, blocking, no inline script left), observed failing against the inline script; a renamed key and a rethrow in `theme-init.js` each turned a case red. `vite build` of API mode: no `data:` URI in any asset                                                                                                                                                                                                                                                                                                                                                                              |
| S1 (browser)                    | `apps/editor/tests/e2e/container/csp.spec.ts` against the built image: light and dark boots with zero CSP or Trusted Types violations, the theme applied before `<body>`, `/me` `401`, `/auth/providers`, no failed load; a third case proves the listener sees an enforced inline-script refusal and a reported Trusted Types sink. 3 of 3 runs passed; the pre-paint assertion failed while its observer watched too late (`null`), before the fix                                                                                                                                                                                                                                                                                            |
| S1, S2, S3, S4, S5 (image)      | `scripts/container/verify-image.sh` on the built image: passed every check, leaving no container behind; red on a derived image running as root (`the image runs as root`) and on one with an extra root file (`the editor's root files are [...]`), again leaving none                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| S2                              | `apps/api/tests/test_public_mode.py`: `404` with the API's headers and no cookie on the editor's files, `/api/v1/auth/*` (providers, sign-in, callback, sign-out), `/api/v1/me`, a tenant route and the live OpenAPI; probes answer; only `/health` and `/ready` registered; no static directory taken. `apps/api/tests/test_settings.py`: public mode refuses each editor and sign-in setting and an unknown `ROADMAPS_` one, set or empty, and takes each setting it shares                                                                                                                                                                                                                                                                   |
| S3                              | `scripts/container/verify-image.sh` (UID 10001; `ModuleNotFoundError` on `faker`, `tools.seed`, `tools.mock_oidc`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| S4                              | `scripts/container/verify-image.sh` (each Cloud Run marker; `production`, `local`, `test` and unset; `ROADMAPS_SERVE_MODE` unset and `editor`; loopback and HTTPS mock URLs; each empty Google setting: exit 1, `settings.invalid` naming it, no planted value); `apps/api/tests/test_settings.py` (unknown or empty serve mode)                                                                                                                                                                                                                                                                                                                                                                                                                |
| S5                              | `apps/api/tests/test_server.py`: the production server's malformed requests leave uvicorn lines with no `message`; `--host`/`--port`/`PORT` table; uvicorn pinned to h11, no WebSockets, lifespan on, one worker, an 8 s drain. `verify-image.sh`: the image's log lines are JSON with no uvicorn message and no planted value; `Host` outside the allow-list `400`; the sidecar listens on `127.0.0.1:8000` alone                                                                                                                                                                                                                                                                                                                              |
| Trivy (D11)                     | Trivy 0.76.2 on the image: exit 0 with `.trivyignore.yaml`; before pip's removal, five HIGH findings in pip's vendored packages and one in `libzstd1`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| CI job (D11)                    | `actionlint` 1.7.12 clean; `build/ci-workflow.test.ts` (`container-verify` in `ci-result`'s `needs`, its condition an explicit false); the job's run on the PR is its evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
