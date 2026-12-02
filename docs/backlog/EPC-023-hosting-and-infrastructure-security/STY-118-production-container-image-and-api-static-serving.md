# STY-118: Production container image and API static serving for editor and public hosts

- **Status**: Needs grilling — waiting on Q1 (hosted `dev` authentication vs ADR-018) and
  Q2 (ASGI server bad-request handling and Cloud Run probe `Host`)
- **Type**: Feature + Docs
- **Area**: API + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: `STY-106` (hard), `STY-109` (hard), `STY-117` (hard)
- **Binding ADRs**: ADR-017, ADR-018 §The API runs the sign-in & §STY-106 amendments,
  ADR-019 §Enforcement & §STY-105 amendments, ADR-020 §Decision & §STY-101 amendments
- **Suggested model**: Opus — security-critical container boundary, CSP/document headers,
  host routing, `verify_app_routes` invariant and ASGI edge behaviour

## Summary

Packages the API and the editor's production build (`VITE_DATA_SOURCE=api`) into one
minimal, non-root container image so a single Cloud Run service can serve both on one origin
(ADR-020), with a public-only mode for the separate public-read host. Adds the strict
document security headers the editor needs when served by the API, preserves ADR-019's
fail-closed startup route verification, hardens the production ASGI server's logging and
request handling, and runs automated container-image security proofs in CI before anything
is deployed to Google Cloud. Deliberately leaves GCP provisioning and Cloud Build triggers
to `STY-119`. Waiting on the owner's answers to Q1 and Q2.

## Scope

- **Container build**: multi-stage Dockerfile building the API-mode editor static bundle and
  installing `apps/api` without `[dependency-groups].dev` and without `apps/api/tools/`,
  running as an unprivileged non-root user, with base images pinned by digest and an update
  cooldown, as ADR-007 pins GitHub Actions.
- **API static serving & host routing (`apps/api`)**: serves the built editor files and
  ADR-020's document headers on the editor host (for non-`/api/v1/*`, `/health`, `/ready`
  paths) while preserving ADR-019's fail-closed `verify_app_routes` startup check so static
  routes can never shadow `/api/v1/*` or bypass route policies; public-only mode (and later
  host-routed mode behind the load balancer) exposes no session or editor routes on the
  public host.
- **Production ASGI server**: enforces ADR-018/STY-090 log allow-listing for server loggers,
  Cloud Run probe `Host` handling, and safe handling of malformed HTTP requests.
- **Image verification in CI**: builds the production image in GitHub Actions and runs the
  ADR-018 / EPC-023 container proofs (`TM-05`).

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

**Given** the built production container image with any Cloud Run marker set (`K_SERVICE`, `CLOUD_RUN_JOB` or `CLOUD_RUN_WORKER_POOL`)
**When** the API starts with `ROADMAPS_LOCAL_MOCK_OIDC_URL` set, or with a non-HTTPS or loopback issuer, or without required Google OIDC settings
**Then** startup fails closed before serving traffic (ADR-018) and logs only allow-listed setting names, never values.

### S5: Production ASGI server logs and probes respect ADR-018 and ADR-020

**Given** the production server running in the container
**When** Cloud Run startup/readiness probes call `/health` and `/ready`, or a client sends a malformed HTTP request
**Then** server loggers emit only allow-listed JSON fields (no raw query strings, headers or tokens)
**And** valid Cloud Run probes succeed against `ROADMAPS_ALLOWED_HOSTS` without wildcard host patterns.

## Tests

- Unit/integration tests in `apps/api/tests/` for static file serving, editor document
  headers, `verify_app_routes` enforcement, public-only mode isolation and host routing.
- CI container-build smoke test running S3 and S4 directly against the built production
  Docker image (`docker build` + `docker run`) so packaging regressions fail before deploy.

## Open questions

- **Q1**: How should hosted `dev` handle sign-in? ADR-018 currently forbids the local mock
  OIDC provider on Cloud Run (`K_SERVICE` set) and excludes `apps/api/tools/mock_oidc` from
  the production image, while also counting real DHCW Google Workspace sign-ins as real
  personal data (which ADR-020 forbids without the load balancer and Cloud Armor).
  - (a) **Keep ADR-018 unchanged — no mock OIDC on Cloud Run anywhere** (recommended) — keeps `TM-05` and immutable `dev` → `pre-prod` → `prod` image digest promotion intact; `dev` validates container startup, migrations, `/health`, `/ready` and static asset/header serving behind GCP IAM (`gcloud run services proxy`), while interactive sign-in is tested locally (`pnpm editor:dev:api`) and in `pre-prod` once the load balancer, Cloud Armor and Phase 1 cyber sign-off are in place (note: grilling must also settle how fake-data `dev` satisfies `settings.py`'s `strict_mode` check for non-empty `ROADMAPS_GOOGLE_*` env vars without weakening `strict_mode` — e.g. non-real dummy placeholder values in `dev` only or `public-only` mode).
  - The owner wants mock sign-in in hosted `dev` (2026-12-02); `STY-119` Q5 settles how,
    including a mock beside the unchanged production image, which keeps digest promotion
    intact.
  - (b) **Separate `dev`-only mock OIDC image/service + explicit ADR-018 amendment** — enables clickable fake-data sign-in in hosted `dev`, but breaks immutable digest promotion from `dev` → `pre-prod` (requiring a separate `dev`-only image repository blocked from promotion), introduces a back-channel IAM/IAP authentication mismatch because `OidcClient` does not send GCP identity tokens to an IAM-gated `mock_oidc` service, and requires amending ADR-018 and `TM-05` in `docs/analysis/identity-threat-model.md`.
- **Q2**: How should we handle uvicorn's fixed plain-text `400` on unparseable HTTP requests
  (bad header line, duplicate `Host`, non-numeric `Content-Length`) and Cloud Run's probe
  `Host` header (`STY-090` review finding)?
  - (a) **Rely on Cloud Run's GFE / HTTPS Load Balancer edge to reject malformed HTTP before it reaches uvicorn, and configure Cloud Run `httpGet` probes with explicit `httpHeaders: [{name: "Host", value: "<allowed-host>"}]` (blocking direct public probe routing at the load balancer in `STY-120`)** (recommended) — keeps uvicorn standard and keeps `ROADMAPS_ALLOWED_HOSTS` strictly limited to the real host(s) without adding container IPs or `*.run.app` once behind the load balancer.
  - (b) **Put a lightweight reverse proxy (e.g. nginx/Caddy) in front of uvicorn inside the container** — normalises malformed HTTP `400` responses with headers inside the container, at the cost of a second process and image surface.

## Decisions

_None yet; recorded when Q1–Q2 are grilled._

## Starting point

- Audited at `f0d61ad` (2026-12-01): `apps/api/src/roadmaps_api/settings.py` enforces
  `strict_mode = environment is Environment.PRODUCTION or on_cloud_run` (checking
  `K_SERVICE`, `CLOUD_RUN_JOB`, `CLOUD_RUN_WORKER_POOL`), which refuses
  `ROADMAPS_LOCAL_MOCK_OIDC_URL` and requires `ROADMAPS_GOOGLE_CLIENT_ID`,
  `ROADMAPS_GOOGLE_CLIENT_SECRET` and `ROADMAPS_GOOGLE_ALLOWED_HD`.
- `apps/api/src/roadmaps_api/authz/routing.py` runs `verify_app_routes(app)` on every
  `create_app()` call and raises `RoutePolicyError` for any `Mount`, `Host`, low-priority
  route, or Starlette `Route` whose `(method, path)` is not in `PUBLIC_ROUTES` (`ADR-019`
  _STY-105 amendments_). Grilling and implementation must either register static-serving
  routes cleanly within that contract or record an explicit `ADR-019` amendment keeping
  `/api/v1/*` unreachable by static handlers.
- `apps/api/src/roadmaps_api/app.py` currently serves API routes only; no Dockerfile or
  static file serving exists yet.

## Out of scope

- Provisioning Cloud Run, Cloud SQL, VPC, Artifact Registry or Cloud Build triggers:
  [STY-119](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md).
- Custom domain, HTTPS Load Balancer, Cloud Armor and Cloud CDN:
  [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md).
- Public read API endpoints themselves:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).
