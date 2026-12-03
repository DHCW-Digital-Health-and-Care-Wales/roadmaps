# STY-124: `dev` API mode, hosted mock OIDC, IAP-stripping ingress proxy and `dev` tools image

- **Status**: Done — `ROADMAPS_ENV=dev`, endpoint pinning, the hosted mock, `dev_start`,
  `dev_ingress` and the `dev` tools image delivered, with their proofs in CI; split from
  `STY-119` (`S7`, `D7`, `D9`, `D11`, `D19`, `D20`, `D24`, `D29`) by owner decision on
  2026-12-02
- **Type**: Feature + Docs
- **Area**: API + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: [STY-118](STY-118-production-container-image-and-api-static-serving.md) (hard)
- **Binding ADRs**: ADR-018 §EPC-023 amendments, ADR-017 §EPC-023 amendments, ADR-015,
  ADR-020
- **Suggested model**: Opus — `dev`-only mock OIDC boundary, discovery origin pinning,
  IAP header/cookie-stripping ASGI proxy and production-vs-tools image separation
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/404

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
  [STY-125](../../EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md).
- Live `dev` GCP bootstrap, SLSA verifying-key pinning and live IAP/browser proofs:
  [STY-126](../../EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md).

## Delivery

### Departures

- **Sign-in endpoints are checked at discovery, not at start-up** (agent, S1): the API
  fetches a provider's discovery document only when a sign-in starts, so a mock whose
  token or JWKS endpoint is off the mock's origin, or whose sign-in page is off the
  editor's `/__dev-oidc/authorize`, fails that sign-in closed (`discovery_invalid_endpoints`)
  rather than the process's start. What start-up can check, it does: hosted `dev` refuses
  a mock URL that is not a literal loopback IP, any Google setting and a database off
  loopback. Each `ProviderConfig` carries an `EndpointPin` per endpoint (an origin, and in
  hosted `dev` the sign-in page's exact path), Google's on its three published origins.
- **No Entra setting exists yet** (agent, S1): hosted `dev` refuses every variable whose
  name starts `ROADMAPS_GOOGLE_` or `ROADMAPS_ENTRA_` (`SIGN_IN_CLIENT_PREFIXES`), set or
  empty, so EPC-028's Entra settings are refused there when they arrive.
- **Hosted `dev` requires the mock** (agent, D3): with no other provider admitted, a
  hosted `dev` without `ROADMAPS_LOCAL_MOCK_OIDC_URL` refuses to start rather than serve a
  sign-in with no provider. Its database URL must also be query-free, as the seeder's has
  been, and `PGHOSTADDR` and `PGSERVICE` are refused there and by the seeder's and
  bootstrap tool's guard, since libpq could take another address from a query or from
  them (review).
- **The mock's URL is a literal loopback IP everywhere** (agent, review): the mock
  advertises its endpoints on `127.0.0.1`, where the API now pins them, so a
  `http://localhost:…` mock URL, which `parse_loopback_http_origin` used to admit locally,
  is refused at start-up rather than failing every sign-in; that function is gone.
- **One guard for the tools** (agent, D3): `settings.mock_refusals(environ)` names what
  `admits_mock` refuses, for the mock, the seeder, the bootstrap tool and `dev_start`; the
  bootstrap tool, which ignored Cloud Run markers before, now refuses `local` or `test` on
  Cloud Run as the seeder did. `tools.local_db.loopback_host` moved to
  `settings.database_loopback_ip`, which hosted `dev`'s database check shares, and
  `validated_local_admin_url` is now `validated_admin_url`, the seeder's own alias gone,
  since it admits hosted `dev` too.
- **The mock's logs** (agent): the mock server, local or hosted, now writes the API's JSON
  lines without messages and no access line, since a sign-in's query string is not one to
  write; locally it wrote only uvicorn's warnings before.
- **`dev_start`'s migration login and exec** (agent, D1): it derives the migration URL
  from the admin URL with the bootstrap's fixed local password, so `dev-oidc` needs only
  `ROADMAPS_ADMIN_DATABASE_URL` and `ROADMAPS_EDITOR_ORIGIN`. It replaces itself with
  `os.execve` (D1 says `os.execvp`) on `sys.executable` with an explicit environment, so
  the admin URL is not passed on to the mock; the seed's summary, which holds invitation
  tokens, is never written. Like the seeder, it also runs on a developer's machine, where
  it execs the local mock.
- **The `dev` tools image's files** (agent, D1): `apps/api/dev-tools.Dockerfile`, built
  from `apps/api` with its own allow-list (`dev-tools.Dockerfile.dockerignore`), installs
  the runtime dependencies and a new `dev-tools` dependency group (faker, httpx2), which
  the `dev` group includes, and only the tools hosted `dev` runs, at
  `/srv/roadmaps-dev/tools` on `PYTHONPATH`. Its default command is `tools.dev_start`.
- **The ingress's methods** (agent, D2): it forwards `GET`, `HEAD`, `POST`, `PUT`,
  `PATCH`, `DELETE` and `OPTIONS`; Starlette answers `405` for any other. An unreachable
  upstream answers `502`, and a `PORT` that is not a port is refused by name.
- **What the ingress strips** (agent, review): IAP's identity headers by prefix
  (`X-Goog-Authenticated-*`, `X-Goog-IAP-*`, the family Google documents) and by name (`X-Serverless-Authorization`,
  IAP's own token to Cloud Run, and `Authorization`), so a header IAP adds later under
  those prefixes is dropped too. The mock, which reads no cookie, gets none, the API's own
  included. A request-target that is not a path (`%2F@host/…`), or one httpx2 cannot send
  (holding `#`), answers `404`, and the upstream URL is built from the fixed origin with
  the target as its path, so no target can change the upstream's host. It adds none of
  httpx2's own `Accept`, `Accept-Encoding` or `User-Agent`, so an upstream never answers in
  an encoding the caller did not accept, and silences httpx2's per-request log line.
- **The stack's proof** (agent, S2): `scripts/container/verify-dev-stack.sh` runs the
  stock `postgres:18` that `apps/api/db/Dockerfile` pins (read from that file, so
  Dependabot's refresh reaches it) and every container in its network namespace, as one
  Cloud Run instance shares a loopback. Header and cookie stripping is proven by a second
  ingress in front of an echo of each request in place of the app and the mock, since
  neither echoes what it receives. CI's Trivy step scans the tools image too.
- **Test order** (agent): the settings, provider, tool-guard and hosted-mock tests were
  written first and observed failing per case (22, 3, 5 and 12 red) before their code; the
  `dev_start` and ingress tests first failed only at collection (`ModuleNotFoundError`).
  The mock's log configuration was tested in the same step as its code, and the
  subprocess run of `python -m tools.dev_start` and the malformed-URL pin case were added
  for coverage after the code. The review fixes' tests failed first: the request-target
  cases (3 red), the `localhost` mock URL and the libpq variables (5 red), then the
  widened IAP prefix, a `#` target, httpx2's own headers and a non-ASCII `PORT` (6 red).

### Contract for dependents

- **Hosted `dev`'s containers** (`STY-125`'s Terraform, `STY-126`): every container takes
  `ROADMAPS_ENV=dev` with Cloud Run's own `K_SERVICE` and `ROADMAPS_EDITOR_ORIGIN` (the
  service's HTTPS origin).
  - `dev-oidc`: the tools image's default command (`python -m tools.dev_start`), with
    `ROADMAPS_ADMIN_DATABASE_URL` (the sidecar's superuser on `127.0.0.1:5432`); startup
    probe `GET 127.0.0.1:8001/health`.
  - `app`: the production image with STY-118's sidecar command (`--host 127.0.0.1`,
    `--port 8000`), `ROADMAPS_DATABASE_URL` as `roadmaps_app_login` (password `roadmaps`) on
    `127.0.0.1:5432`, `ROADMAPS_ALLOWED_HOSTS` holding the origin's host and
    `ROADMAPS_LOCAL_MOCK_OIDC_URL=http://127.0.0.1:8001`; no Google setting.
  - `ingress`: the tools image with `python -m tools.dev_ingress` and the app's own
    settings, on `PORT` (8080), whose cookie allow-list it reads from them.
- **The proof** (`STY-125`'s `build-dev-tools`): `scripts/container/verify-dev-stack.sh`,
  given the production and the tools images, needs only bash and Docker, and runs its
  checks (`scripts/container/dev_stack_checks.py`) with the tools image's Python.
- **The sign-in page's path**: `roadmaps_api.identity.providers.DEV_OIDC_AUTHORIZE_PATH`
  (`/__dev-oidc/authorize`), which the API pins, the mock advertises and the ingress
  forwards; `STY-125`'s post-deploy check asserts the same redirect and `404`s as
  `dev_stack_checks.py`'s `ingress` check.

### Scenario evidence

| Scenario               | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 (settings)          | `apps/api/tests/test_settings.py`: `ADMITS_MOCK` (each environment on and off Cloud Run), `MOCK_REFUSALS` (what the tools name), hosted `dev` keeping every production rule, `dev` off Cloud Run taking production's, `DEV_BAD` (each Google or Entra setting, a database off loopback, named `localhost` or with a query, each bad or missing mock URL, an `http` or unlisted editor origin), cookies and HSTS                                                                                                                                                           |
| S1 (providers)         | `apps/api/tests/test_identity.py`: `PINS` (Google, the local mock, the hosted mock), `PIN_CASES` (origin, default port, prefix host, userinfo, scheme, port, path, dot segments, malformed), discovery failing closed on each endpoint off its pin, hosted `dev` admitting the mock's issuer and refusing Google, `dev` off Cloud Run refusing the mock                                                                                                                                                                                                                   |
| S1 (tools' guards)     | `apps/api/tests/test_local_db.py`, `apps/api/tests/test_seed.py`, `apps/api/tests/integration/test_bootstrap.py` (hosted `dev` admitted, a Cloud Run marker outside it refused); `apps/api/tests/test_dev_start.py` (each refusal before the database is touched)                                                                                                                                                                                                                                                                                                         |
| S1 (hosted mock)       | `apps/api/tests/test_mock_oidc.py`: sign-in page on the editor's origin, picker posting to `/__dev-oidc/authorize`, the hosted headers, every other `redirect_uri` refused on `GET`, `POST` and cancel, no `?persona=` shortcut, `/_test/*` `404`, the server running hosted in `dev` with no access line, and refusing without an HTTPS editor origin                                                                                                                                                                                                                    |
| S1 (ingress)           | `apps/api/tests/test_dev_ingress.py`: IAP's headers and every other cookie stripped on the way to the app and the mock, `Host`, `Origin` and `Sec-Fetch-Site` kept, hop-by-hop headers dropped both ways, `Set-Cookie` kept whole, redirects unfollowed, bodies streamed, each blocked path `404` (encoded ones included), `502`, the cookie allow-list from `Settings`, hosted `dev` alone and a bad `PORT` refused, a request-target that is not a path `404` with the upstream's host fixed, IAP's prefixed headers and `Authorization` dropped, no cookie to the mock |
| S1 (production image)  | `scripts/container/verify-image.sh`: unchanged S3 (`ModuleNotFoundError` on `faker`, `tools.seed`, `tools.mock_oidc`) and S4 checks, plus `dev` on Cloud Run refusing a Google setting and `dev` off it refusing the mock: passed every check                                                                                                                                                                                                                                                                                                                             |
| S2                     | `scripts/container/verify-dev-stack.sh` on the two built images: UID 10001, the tools present and `pytest` absent; `/health` after `dev_start.ready`, `/ready`, the sign-in start's redirect and the page's `200` with the hosted headers, eight `404`s (a `%2F@` request-target among them), and stripping at both upstreams: passed every check in 23 s on the final code. With IAP-header stripping removed from the ingress, it failed naming the five headers it sends                                                                                               |
| `dev_start` (D1)       | `apps/api/tests/test_dev_start.py`: bootstrap, migrate as the migration login, seed, then exec the mock without the admin URL; a failed step stops before the mock; `python -m tools.dev_start` runs `main`                                                                                                                                                                                                                                                                                                                                                               |
| Trivy and CI (D1, D19) | Trivy 0.76.2 on the tools image: exit 0, no HIGH or CRITICAL finding. `actionlint` 1.7.12 clean; the `container-verify` job's run on the PR is its evidence                                                                                                                                                                                                                                                                                                                                                                                                               |
