# STY-124: `dev` API mode, hosted mock OIDC, IAP-stripping ingress proxy and `dev` tools image

- **Status**: Proposed — split from `STY-119` (`S7`, `D7`, `D9`, `D11`, `D19`, `D20`,
  `D24`, `D29`) by owner decision on 2026-12-02
- **Type**: Feature + Docs
- **Area**: API + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: [STY-118](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md) (hard)
- **Binding ADRs**: ADR-018 §EPC-023 amendments, ADR-017 §EPC-023 amendments, ADR-015,
  ADR-020
- **Suggested model**: Opus — `dev`-only mock OIDC boundary, discovery origin pinning,
  IAP header/cookie-stripping ASGI proxy and production-vs-tools image separation

## Summary

Builds the application and container pieces that make the ephemeral `dev` environment work
without weakening `STY-118`'s production image: `ROADMAPS_ENV=dev` on Cloud Run (admitting
only a loopback database and loopback mock while refusing Google/Entra settings), hosted
mode for `tools.mock_oidc`, the `tools.dev_start` bootstrap/migrate/seed entrypoint, the
`tools.dev_ingress` ASGI proxy that strips IAP identity headers and non-auth cookies, and
the separate `dev`-only tools container image. Proves all of it locally and in GitHub
Actions CI with zero GCP dependencies; Terraform, Cloud Build and live GCP provisioning
follow in `STY-125` and `STY-126`.

## Scope

- **`ROADMAPS_ENV=dev` and discovery origin pinning (`apps/api/src/`)** (`STY-119` D24):
  - `settings.py` gains `Environment.DEV = "dev"` and a single derived
    `Settings.admits_mock` predicate (true only for `local`/`test` off Cloud Run, or
    `dev` on Cloud Run), shared across `settings.py`, `identity/providers.py`,
    `tools/mock_oidc`, `tools/bootstrap_database.py` and `tools/seed/guards.py` (removing
    `local_db.py`'s optional `reject_cloud_run` flag). Under `dev` on Cloud Run, every
    production rule holds (`writes_messages=False`, `serves_live_openapi=False`,
    `cookie_secure=True` with `__Host-` cookies, `sends_hsts=True`, `https://`
    `EDITOR_ORIGIN` in `ALLOWED_HOSTS`), Google/Entra client settings are refused, and
    `ROADMAPS_DATABASE_URL` and `ROADMAPS_LOCAL_MOCK_OIDC_URL` must be literal loopback
    IPs. Off Cloud Run, `ROADMAPS_ENV=dev` applies full production rules.
  - `ProviderConfig` pins expected origins for authorization, token and JWKS endpoints and
    `jwks._fetch_discovery` enforces them in every environment (mock origin locally; mock
    origin for token/JWKS and `ROADMAPS_EDITOR_ORIGIN/__dev-oidc` for authorization in
    `dev`).
- **Hosted mock OIDC, `dev_start` and `dev_ingress` (`apps/api/tools/`)** (`STY-119` D11,
  D19, D20, D24, D29):
  - `tools/mock_oidc` gains `hosted=True` mode (`create_mock_oidc_app(..., hosted=True)`)
    for `ROADMAPS_ENV=dev`: binds `127.0.0.1`, exposes `GET /health` for startup probing,
    advertises `authorization_endpoint` on `<editor origin>/__dev-oidc/authorize` and sets
    the picker `<form action>` to `/__dev-oidc/authorize`, accepts only
    `<editor origin>/api/v1/auth/callback/local_mock` as `redirect_uri`, sends
    `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and
    `Content-Security-Policy: default-src 'none'; form-action 'self'; frame-ancestors 'none'`,
    and leaves `/_test/*` routes and `GET /authorize?persona=...` unregistered.
  - `tools.dev_start` runs `bootstrap_database`, `roadmaps_api.migrate` and `tools.seed`
    using `local_db`'s guards, then `os.execvp`s `tools.mock_oidc` on `127.0.0.1:8001` in
    `hosted=True` mode.
  - `apps/api/tools/dev_ingress/` small Python/Starlette ASGI reverse proxy (`uvicorn`
    with `access_log=False` + `httpx2`, listening on port `8080`): streams bodies, drops
    hop-by-hop headers, never follows redirects (`Location` unchanged), preserves `Host`,
    `Origin` and `Sec-Fetch-Site`; routes only `GET`/`POST /__dev-oidc/authorize` to
    `127.0.0.1:8001/authorize`, returns `404` for everything else under `/__dev-oidc/*`
    (discovery, `/token`, `/jwks`, `/_test/*`) and root `/_test/*`, forwards everything
    else to `127.0.0.1:8000`, strips IAP's identity headers
    (`X-Goog-Authenticated-User-Email`, `X-Goog-Authenticated-User-Id`,
    `x-goog-iap-jwt-assertion` and `x-serverless-authorization`), and forwards only the
    API's own auth cookies imported from `Settings` (`__Host-session` and `__Host-tx-*`),
    dropping `GCP_IAP_UID` and every other cookie.
- **`dev` tools container image & CI proof** (`STY-119` D7, D19, D21):
  - Separate `dev`-only Dockerfile (leaving `STY-118`'s root production `Dockerfile`
    untouched, pinning base images by `@sha256:` digest with 7-day Dependabot cooldown,
    non-root `USER`, never promoted) packaging `apps/api/tools/` (`dev_start`,
    `dev_ingress`, `mock_oidc`, `seed`, `bootstrap_database`).
  - CI proof building the `dev` tools image alongside `STY-118`'s production image,
    verifying `dev_start` + `dev_ingress` + `app` against local PostgreSQL and confirming
    the production image still excludes `tools.mock_oidc`, `tools.seed` and `faker`.

## Acceptance criteria

### S1: The mock, the seeder and the bootstrap tool stay inside `dev` (`STY-119` S7)

**Given** the production image and the API's settings
**When** the API starts with a Cloud Run marker and `ROADMAPS_ENV` set to anything but
`dev`, or with `ROADMAPS_ENV=dev` and any Google or Entra client setting, a mock or
database URL that is not a literal loopback IP, or mock endpoints off the mock's origin
or sign-in page off the editor's origin
**Then** startup fails closed, naming only the refused settings
**And** with `ROADMAPS_ENV=dev` and no Cloud Run marker, every production rule still
applies
**And** the seeder and the bootstrap tool refuse any non-loopback host, any non-superuser
login, and a Cloud Run marker without `ROADMAPS_ENV=dev`, and the mock refuses a Cloud Run
marker without `ROADMAPS_ENV=dev`
**And** hosted, the mock refuses any `redirect_uri` but the editor's own callback, the
ingress answers `404` for the mock's discovery, `/token`, `/jwks` and `/_test/*` under its
prefix and at the root, and neither the app nor the mock receives IAP's identity headers
or any cookie but the API's own auth cookies
**And** the production image still fails `import tools.mock_oidc`, `import tools.seed` and
`import faker` (`STY-118` S3).

### S2: The `dev` tools image runs `dev_start` and `dev_ingress` beside the unchanged production image (`STY-119` D7, D19, D20, D29)

**Given** the built `dev` tools image and the unchanged `STY-118` production image running
beside a local PostgreSQL 18 instance, with a Cloud Run marker (e.g. `K_SERVICE`) set
beside `ROADMAPS_ENV=dev` on `dev-oidc`, `app` and `ingress` (matching hosted `dev` so
`Settings.admits_mock` admits the loopback mock and `ingress` resolves the same hosted
`Settings` without weakening S1's off-Cloud-Run production rule)
**When** `tools.dev_start` boots, migrates, seeds and execs hosted `tools.mock_oidc`, and
`tools.dev_ingress` fronts the production container (`ROADMAPS_ENV=dev`, loopback DB and
mock)
**Then** `dev-oidc` answers `200` on `GET /health` after seeding, `app` answers `200` on
`GET /ready`, and the container runs as a non-root UID
**And** requests through `dev_ingress` with IAP headers and extra cookies reach `app` and
`mock_oidc` stripped to the API's own auth cookies only, a sign-in start redirects to
`<origin>/__dev-oidc/authorize` returning `200` with hosted security headers, and
`/__dev-oidc/.well-known/openid-configuration`, `/__dev-oidc/token`, `/__dev-oidc/jwks`,
`/__dev-oidc/_test/*` and `/_test/*` all return `404`.

## Tests

- **`apps/api/tests/` for S1**: `Settings.admits_mock` and `dev` settings rules (on and
  off Cloud Run, `sends_hsts`, refusing Google/Entra settings and non-loopback DB/mock
  URLs), `ProviderConfig` endpoint-origin pinning in `jwks._fetch_discovery`,
  `bootstrap_database` and `seed` guards (refusing Cloud Run markers unless `dev`),
  `mock_oidc` `hosted=True` mode (`/health`, unregistered `/_test/*` and `?persona=`,
  `redirect_uri`, picker `<form action>`, response headers), `tools.dev_start`, and
  `tools.dev_ingress` (IAP header stripping, cookie allow-list imported from `Settings`,
  body streaming, redirect pass-through, `404` routes).
- **Container & CI proof for S2**: build the `dev` tools image in GitHub Actions
  (`container-verify`, wired into `ci-result`), verify non-root UID, run `dev_start` +
  `dev_ingress` + `STY-118`'s production image against local Postgres with `ROADMAPS_ENV=dev`
  and a Cloud Run marker (e.g. `K_SERVICE`) set on `dev-oidc`, `app` and `ingress`,
  asserting `/health`, `/ready`, IAP header/cookie stripping, `/__dev-oidc/authorize`
  sign-in redirect and `404`s on blocked mock paths, and re-verify `STY-118` S3 on the
  production image.

## Decisions

- **D1** (owner, 2026-12-02, from archived `STY-119` D7, D9, D19): `dev` runs
  `STY-118`'s unchanged production image beside a PostgreSQL sidecar and a separate
  `dev`-only tools image (`dev-oidc` running `tools.dev_start` -> `os.execvp`
  `tools.mock_oidc` on `127.0.0.1:8001`, and `ingress` running `tools.dev_ingress` on
  port `8080`), never promoted; owner accepted `RR-10` in `identity-threat-model.md`.
- **D2** (owner, 2026-12-02, from archived `STY-119` D11, D20, D29): `dev_ingress` is a
  small Python/Starlette ASGI reverse proxy (`uvicorn` with `access_log=False` + `httpx2`)
  under `apps/api/tools/dev_ingress/`, importing `Settings` directly for the cookie
  allow-list and using prefix `/__dev-oidc` (collision-free against tenant slug regex
  `^[a-z0-9]+(?:-[a-z0-9]+)*$`).
- **D3** (owner, 2026-12-02, from archived `STY-119` D24): single `Settings.admits_mock`
  predicate shared by `settings.py`, `providers.py`, `mock_oidc`, `bootstrap_database.py`
  and `seed/guards.py` (removing `local_db.py`'s `reject_cloud_run` flag);
  `ProviderConfig` pins endpoint origins enforced by `jwks._fetch_discovery` in every
  environment; `create_mock_oidc_app(..., hosted=True)` leaves `/_test/*` and
  `GET /authorize?persona=...` unregistered.
- **D4** (owner, 2026-12-02, archived `STY-119` D33): split `STY-119` into three
  agent-sized stories (`STY-124` Python/container `dev` mode & tools, `STY-125`
  Terraform/Cloud Build/CI & runbook, `STY-126` live GCP bootstrap, SLSA key pinning &
  verification).

## Starting point

- Audited at `b37a4611` (2026-12-02, inherited from archived `STY-119`):
  - `apps/api/src/roadmaps_api/settings.py` sets `strict_mode` whenever `ROADMAPS_ENV` is
    `production` or a Cloud Run marker is set, requiring `ROADMAPS_GOOGLE_*` and refusing
    `ROADMAPS_LOCAL_MOCK_OIDC_URL` (`parse_loopback_http_origin`); `Environment` holds
    `local`, `test` and `production` (`sends_hsts` from `STY-118` covers `dev` once
    added).
  - `apps/api/tools/mock_oidc/app.py` advertises `authorization_endpoint` at its own base
    URL, so today browser and API must reach it at the same loopback origin.
  - `apps/api/tools/seed/guards.py` holds `STY-093` D14's five guards;
    `apps/api/tools/bootstrap_database.py` currently calls `validated_local_admin_url`
    without `reject_cloud_run=True` (D3 unifies both onto `Settings.admits_mock`).
  - `apps/api/tools/local_db.py` and `apps/api/scripts/api.sh` run the local bootstrap,
    migrate and seed sequence `tools.dev_start` reuses.
  - Tenant/roadmap slugs match `^[a-z0-9]+(?:-[a-z0-9]+)*$`
    (`apps/api/src/roadmaps_api/models.py:62`), so `/__dev-oidc` cannot collide.

## Out of scope

- Terraform modules, Cloud Build trigger/pipeline configs, Terraform CI checks and hosting
  runbook updates:
  [STY-125](STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md).
- Live `dev` GCP bootstrap, SLSA verifying-key pinning and live IAP/browser proofs:
  [STY-126](STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md).
