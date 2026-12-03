# CHO-070: CI runs full-stack E2E against the production image

- **Status**: Done
- **Type**: Chore
- **Area**: E2E + CI/CD + API
- **Epic**: standalone
- **Depends on**: STY-124 (hard — `dev` tools image and `container-verify` proof)
- **Binding ADRs**: ADR-007 §CHO-031 amendment, ADR-016 §CHO-031 amendments, ADR-018,
  ADR-020 §Decision & §STY-118 amendments
- **Suggested model**: Opus — CI job consolidation, containerised `ROADMAPS_ENV=test` E2E
  harness, CSP/Trusted Types listener and Trivy gating
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/410

## Summary

Now that the production container image serves the API-mode editor directly, CI runs two
overlapping jobs (120 s and 83 s at `4e51d0bc`) while signed-in browser journeys still run
on a local preview proxy without the API's static serving, CSP or Trusted Types headers, and
the image's browser check covers signed-out screens only. Done merges them into one job
running signed-in full-stack E2E against the built image in `test` mode (failing on enforced
CSP and report-only Trusted Types violations), shares one container harness between CI and
local runs while keeping daily dev native, and splits Trivy scans between image-affecting
PRs and scheduled post-merge audits. Deliberately omits Docker Buildx caching (22 s build)
and Chromium caching (~9 s).

## Measurement

At commit `4e51d0bc` (GitHub Actions run `47067904017` on `main`):

| Area                                               | Measurement                                                                                                                                                                                    | Verdict                                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `Image: verify` (`container-verify`)               | 120 s total (`docker build` uncached 22 s, `verify-image.sh` 30 s, Trivy 10 s, `api:db:up` 21 s, `playwright install chromium` 9 s, `csp.spec.ts` 3 s); signed-out only                        | Consolidate with full-stack E2E; run PR Trivy after browser checks on image-affecting paths; skip Buildx caching  |
| `Editor: full-stack E2E` (`editor-full-stack-e2e`) | 83 s total (`playwright install chromium` 10 s, `editor:test:e2e:full-stack` 40 s over `vite preview` + native `uvicorn`, plus duplicated pnpm/Node/uv setup); skips real CSP & static serving | Run against the built production image in CI (`ROADMAPS_ENV=test`, off Cloud Run); keep `vite preview` local-only |
| `Editor: E2E` (`editor-e2e`)                       | 498 s total (Sheets 435 s, faked API 20 s) — current CI critical path                                                                                                                          | Keep until `EPC-028` retires Sheets; keep `editor-e2e:api` small for browser-only error/clock/a11y/layout states  |
| `API: verify` (`api-verify`)                       | 84 s total (`api:test` 53 s at 100% branch coverage)                                                                                                                                           | Keep native — production image intentionally strips `pytest`, `faker` and `tools.*` (`STY-118` S3)                |
| Local container verification                       | No single command wraps build + `verify-image.sh` + container browser checks (requires copying `docker run` flags from `.github/workflows/ci.yml`)                                             | Share one `api.sh` image harness between CI and local runs, plus a thin `pnpm image:verify` wrapper               |

## Acceptance criteria

### S1: One CI job proves the production image, `STY-124`'s `dev` stack, production boot and signed-in full-stack E2E

**Given** a pull request or push to `main` where `needs.changes.outputs.full-stack != 'false'`
**When** CI runs `container-verify`
**Then** it builds the production image once and runs each container stage sequentially, stopping and removing each stage's containers (or using non-colliding loopback ports) before the next stage starts: `scripts/container/verify-image.sh`, `STY-124`'s `dev`-tools and `dev_ingress` proof, PostgreSQL migration from the image plus the signed-out `ROADMAPS_ENV=production` smoke (`apps/editor/tests/e2e/container/csp.spec.ts`, bound to `--host 127.0.0.1` on a dedicated/slot port), and then the full-stack Playwright suite against that same built image under `ROADMAPS_ENV=test` (off Cloud Run, `--host 127.0.0.1 --port <slot port>`, `--network host`, against `roadmaps_e2e` and host `tools.mock_oidc`) exercising real static serving, `__Host-`/`Secure` cookies, HSTS, disabled live OpenAPI, same-origin CSRF, CSP and report-only Trusted Types
**And** the separate `editor-full-stack-e2e` job is removed from `.github/workflows/ci.yml` and `ci-result`'s `needs`, with `timeout-minutes` sized for the combined job (including `STY-124`'s proof).

### S2: Every full-stack E2E journey asserts zero CSP and Trusted Types violations across navigations

**Given** the full-stack Playwright fixture (`apps/editor/tests/e2e/full-stack/fixtures/test.ts`)
**When** any full-stack spec runs against the production container image (including cross-origin redirects through the mock provider during sign-in)
**Then** a `securitypolicyviolation` listener installed from navigation start reports each enforced CSP and report-only Trusted Types violation to the Playwright test process as it fires (for example via `exposeBinding`, never relying solely on an in-page array read after navigations) and fails the test in teardown if any occurred
**And** one focused test proves a violation fired before a cross-origin navigation still fails the test.

### S3: One reusable harness serves CI and local container runs while local dev stays native

**Given** a checkout with Docker host networking available
**When** a developer or CI runs `FULL_STACK_IMAGE=<image> pnpm editor:test:e2e:full-stack`
**Then** `apps/editor/playwright.full-stack.config.ts` skips `vite build` / `vite preview` and launches `apps/api/scripts/api.sh e2e-image <image>` (reusing `db_up`, `recreate_e2e_database`, image-based `migrate`, host `tools.seed`, host `tools.mock_oidc` and `docker run --network host` bound to `--host 127.0.0.1 --port $EDITOR_FULL_STACK_PORT`, failing fast with a clear message if host networking is unavailable)
**And** running `pnpm editor:test:e2e:full-stack` without `FULL_STACK_IMAGE` keeps the fast native `uvicorn` + `vite preview` workflow unchanged
**And** a thin root script (`pnpm image:verify`) runs build, `verify-image.sh` and `csp.spec.ts` locally without copying `docker run` flags by hand, binding its production smoke container to `--host 127.0.0.1` on the worktree's slot port (never `0.0.0.0:8080`), deriving `CONTAINER_URL` from that port, verifying its own container is still running before invoking Playwright, and failing fast if Docker host networking is unavailable.

### S4: Trivy image scanning gates image-affecting PRs, runs post-merge/weekly outside `ci-result` and stays fail-closed

**Given** a pull request, manual `ci.yml` run, push to `main` or weekly `dependency-audit.yml` schedule
**When** GitHub Actions runs
**Then** `scripts/ci/classify-changes.sh` exposes an `image-deps` output defined by exclusion so it fails closed: `--all` sets `image-deps=true`; `image-deps=false` only for `docs/*`, `*.md`, `.agents/*`, `.claude/*`, `apps/public-site/*`, non-manifest paths under `apps/editor/`, `apps/api/` and `packages/api-types/`, and unknown `apps/*/*` directories (keeping `image-deps=true` ⇒ `full-stack=true`); every image-affecting Dockerfile/manifest/lockfile (`Dockerfile`, `.dockerignore`, `.trivyignore.yaml`, `.nvmrc`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `apps/editor/package.json`, `packages/api-types/package.json`, `apps/api/dev-tools.Dockerfile`, `apps/api/pyproject.toml`, `apps/api/uv.lock`, `apps/api/.python-version`) and every path caught by the classifier's default `*)` branch (`.github/workflows/*`, `scripts/ci/*`, `scripts/container/*`, and any other unclassified path) sets `image-deps=true`, with `scripts/ci/classify-changes.test.ts` table cases covering `--all`, `.github/workflows/*.yml`, `scripts/ci/*`, `scripts/container/*`, `apps/api/dev-tools.Dockerfile`, manifests, source-only paths and `apps/*/*`
**And** a single shared checksum-verified Trivy script under `scripts/container/` holds the pinned Trivy version, SHA-256, official Aqua DB mirror order (confirming Trivy 0.76.2's default `mirror.gcr.io/aquasec` → `ghcr.io/aquasecurity` fallback and setting Aqua's official mirrors explicitly if needed, never `--skip-db-update` and never a GitHub Actions DB cache) and scan flags (`--severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 --ignorefile .trivyignore.yaml`, keeping Trivy's default scanners with GitHub secret scanning and push protection — `CHO-031` S1 — plus the post-merge audit covering source-only PRs)
**And** inside `container-verify`, the Trivy step scans both the production image and the `dev` tools image after the browser suites with `if: ${{ !cancelled() && steps.build.outcome == 'success' && steps.build-dev-tools.outcome == 'success' && github.event_name != 'push' && needs.changes.outputs.image-deps != 'false' }}` (no `continue-on-error`), held by a `build/ci-workflow.test.ts` invariant asserting `changes` exports `image-deps`, `container-verify`'s Trivy step runs the shared script under that condition without `continue-on-error`, and `.github/workflows/dependency-audit.yml` runs the shared script on pushes to `main` and on schedule without `continue-on-error`
**And** `.github/workflows/dependency-audit.yml` (push to `main`, Mondays 06:23 UTC, `workflow_dispatch`, outside `ci-result`) builds both the production image and the `dev` tools image and runs that same shared Trivy script on both, mirroring `CHO-031` D4 / `ADR-016` for OSV while promotion-time blocking image scanning sits in `STY-121` (D5).

### S5: Dependent records, ADRs, threat model and guides stay aligned

**Given** the consolidated job, containerised full-stack harness and split Trivy gating
**When** this chore is delivered
**Then** `ADR-016` (_CHO-070 amendments_) and `ADR-007` (_CHO-070 amendment_) record `dependency-audit.yml`'s Trivy image audit job, `.trivyignore.yaml`'s header reflects the PR + audit + `STY-121` promotion gates, `docs/analysis/identity-threat-model.md` updates `TM-63`'s control text for where image scanning gates (leaving owner-only §7 untouched), and every live doc/comment naming `editor-full-stack-e2e`, `vite preview` in CI or the Trivy step is updated (`docs/operations/github-pages-deployment.md`, `apps/api/README.md`, `apps/editor/README.md`, `apps/editor/tests/e2e/AGENTS.md`, `apps/editor/tests/e2e/container/csp.spec.ts`, `apps/editor/playwright.container.config.ts`, `.github/workflows/dependency-audit.yml`, `scripts/ci/classify-changes.sh` and `apps/api/scripts/api.sh`).

## Decisions

- **D1** (owner, 2026-12-03, chat grilling Q1, Opus consulted): merge `editor-full-stack-e2e`
  into `container-verify` and run signed-in full-stack E2E against the built production image
  in `ROADMAPS_ENV=test` mode (off Cloud Run, `--network host`, bound to
  `127.0.0.1:$EDITOR_FULL_STACK_PORT`), selected via `FULL_STACK_IMAGE=<image>` in
  `playwright.full-stack.config.ts` while keeping native `uvicorn` + `vite preview` as the
  local default. Over keeping two jobs or running CI full-stack on `vite preview`, because
  `test` mode exercises real static serving, `__Host-`/`Secure` cookies, HSTS, disabled live
  OpenAPI and CSP while still admitting the loopback mock (`settings.py`). Recorded in
  `CHO-069` D2.
- **D2** (owner, 2026-12-03, chat grilling Q2, Opus consulted): the full-stack Playwright
  fixture fails tests on both enforced CSP and report-only Trusted Types violations now
  (ahead of `CHO-069`), collected in the test process across navigations, so any dependency
  adding an unsafe DOM sink (`innerHTML`, etc.) turns CI red immediately and generates
  continuous signed-in evidence for `CHO-069`. Recorded in `CHO-069` D2.
- **D3** (owner, 2026-12-03, chat grilling Q3, Opus consulted): gate PR Trivy image scans on
  image-affecting changes (`image-deps` defined by exclusion, `github.event_name != 'push'`,
  running after browser checks) and move post-merge + weekly full-image Trivy scanning to
  `.github/workflows/dependency-audit.yml` (outside `ci-result`, matching `CHO-031` D4 /
  `ADR-016` for OSV), using Aqua's official DB mirrors only (no GHA cache, no
  `--skip-db-update`, staying fail-closed), with promotion-time blocking scans recorded in
  `STY-121` D5. Over keeping Trivy blocking `ci-result` on every PR and `main`, because an
  upstream Debian CVE on `main` otherwise blocks the GitHub Pages deploy of the Sheets
  editor, which does not ship the image. Accepted residual: ephemeral fake-data `dev`
  (IAP-gated, no real data) has no blocking Trivy gate on `^main$` deploys (`STY-118` D11),
  so newly disclosed CVEs on `main` are signalled by a red `dependency-audit.yml` run until
  cleared or blocked at `STY-121` promotion.
- **D4** (owner, 2026-12-03, chat grilling Q4, Opus consulted): add both
  `apps/api/scripts/api.sh e2e-image <image>` (shared by CI and local `FULL_STACK_IMAGE`
  runs) and a thin root `pnpm image:verify` wrapper (build + `verify-image.sh` +
  `csp.spec.ts` bound to `127.0.0.1` on the worktree's slot port with container-liveness
  check), requiring Docker host networking and failing fast when unavailable.

## Starting point

- Audited at `4e51d0bc` and refreshed after `STY-124` at `a1f949d6` (2026-12-03):
  - `STY-124` (`a1f949d6`, Done) landed `Environment.DEV`, `settings.mock_refusals`,
    `apps/api/dev-tools.Dockerfile`, `scripts/container/verify-dev-stack.sh` (running its
    containers in a private shared network namespace with exit cleanup) and Trivy scanning
    of both `${IMAGE}` and `${DEV_TOOLS_IMAGE}` in `container-verify`.
  - `apps/api/src/roadmaps_api/settings.py`: only `Environment.LOCAL` off Cloud Run with an
    `http://` loopback origin drops `cookie_secure` and `sends_hsts` (`CHO-067`, `STY-118`
    D8). Under `Environment.TEST` off Cloud Run, `cookie_secure=True` (`__Host-` cookies,
    which Chromium accepts on `http://localhost`), `sends_hsts=True`,
    `serves_live_openapi=False` and `writes_messages=False`, while `_load_local_mock_url`
    (via `mock_refusals`) still admits the loopback mock OIDC URL.
  - `apps/api/src/roadmaps_api/server.py`: `--port` overrides `PORT` (which sets only the
    default), so `python -m roadmaps_api.server --host 127.0.0.1 --port <slot port>` binds
    safely under `--network host` without exposing `0.0.0.0:8080` or colliding across
    worktrees.
  - `apps/api/tools/mock_oidc` advertises its own `127.0.0.1:<port>` origin and the API
    enforces `parse_loopback_http_origin`, so containerised `e2e-image` requires `--network
host` rather than Docker bridge networking.
  - `build/ci-workflow.test.ts` checks `ci-result`'s `needs` dynamically against all jobs
    before it and currently checks only job-level `if:` conditions on
    `needs.changes.outputs.*`; S4 extends it to hold the step-level Trivy condition and
    `image-deps` export, alongside `scripts/ci/classify-changes.test.ts`.
  - `.github/workflows/dependency-audit.yml` runs on pushes to `main`, Mondays 06:23 UTC
    and `workflow_dispatch` with `permissions: contents: read` outside `ci-result`,
    notifying on failure without blocking merges or deploys (`CHO-031` D4, `ADR-016`
    _CHO-031 amendments_).
  - `STY-121` (D5) owns blocking promotion-time image vulnerability scanning before
    `pre-prod` and `prod` deploys; `CHO-069` (D2) reuses this chore's containerised
    full-stack harness.

## Out of scope

- **Docker Buildx + GHA layer caching**: uncached `docker build` measured 22 s at `4e51d0bc`
  (well off the 498 s critical path) and Buildx + `type=gha` adds new pinned actions,
  `load: true` plumbing and cache surface. Revisit if the image build exceeds ~60 s or
  enters the critical path after `EPC-028` retires Sheets E2E.
- **GitHub Actions caching of the Trivy DB or `--skip-db-update`**: opens cache-poisoning
  and stale-DB bypass paths; stay fail-closed on official Aqua DB mirrors.
- **Replacing `@playwright/test`'s pinned Chromium** (~9 s once consolidated) with the
  runner's unpinned `/usr/bin/google-chrome` or custom `~/.cache/ms-playwright` plumbing.
- **Running unit/API/Sheets suites in the production container** or replacing native local
  development (`pnpm editor:dev:api`, `pnpm api:dev`, `pnpm editor:test`, `pnpm api:test`).
- **Retiring the Sheets `editor-e2e` suite** (435 s): belongs to `EPC-028` switch-over.
- **Enforcing Trusted Types in `Content-Security-Policy`**: stays in `CHO-069`.
- **Cloud Build / Cloud Deploy promotion-time image scanning**: stays in `STY-121`.

## Delivery

### Departures

- **S1, S3 — one port for both image stages** (agent): the production smoke and the
  full-stack suite both bind `127.0.0.1:$EDITOR_FULL_STACK_PORT` (4176 in CI), one after
  the other, the smoke's container removed first (`api.sh image-smoke-stop`), rather than
  a new slot port. `playwright.container.config.ts` defaults `CONTAINER_URL` to that
  port, so neither CI nor `pnpm image:verify` passes it.
- **S1 — the smoke migrates `roadmaps_e2e`** (agent): `api.sh image-smoke` recreates and
  migrates the suite's own database from the image, as `e2e-image` does, where CI
  migrated `roadmaps` before; a local `pnpm image:verify` so never touches the
  developer's database.
- **S3 — the host-network check is a probe from the host** (agent): this delivery's
  host runs rootless Docker, whose `--network host` is its own namespace, where a
  container still reaches Docker's published ports, so a container-to-database probe
  passed falsely. `require_host_network` instead starts the image's `python -m
http.server` on `127.0.0.1:$EDITOR_FULL_STACK_PORT` and fails, naming rootless Docker
  and Docker Desktop's setting, unless the host reaches it; it also refuses a port
  already taken. It needs an image with Python, so `pnpm image:verify` runs it after the
  build, then the smoke and its CSP check, then `verify-image.sh`, failing on host
  networking before the 30 s proof; CI keeps S1's order.
- **S2 — the focused test runs against the image only** (agent): `vite preview` serves no
  CSP, so `policy-violations.spec.ts` is skipped without `FULL_STACK_IMAGE`; it is
  `test.fail()`, so a guard that misses the violation turns it red ("Expected to fail,
  but passed").
- **S4 — Trivy's mirrors** (agent): Trivy 0.76.2's defaults are already Aqua's
  `mirror.gcr.io/aquasec` then `ghcr.io/aquasecurity` (its `--help`); the script names
  them anyway, for the DB and the Java DB, so a later Trivy cannot change them.
- **S3 — `api.sh`'s tests came after the script** (agent): `apps/api/tests/test_api_script.py`
  gained the image commands' cases once the script worked; each condition was shown red
  by breaking it (Scenario evidence).
- **Local verification ran in Docker's namespace** (agent): with rootless Docker, the
  image suites ran under `nsenter -U --preserve-credentials -n -t <dockerd pid>`, where
  the host loopback is Docker's; outside it, the harness failed fast as S3 asks.

### Contract for dependents

- `FULL_STACK_IMAGE=<image> pnpm editor:test:e2e:full-stack` runs the suite against any
  built image (`api.sh e2e-image`): `ROADMAPS_ENV=test`, off Cloud Run, the editor and the
  API on `http://localhost:$EDITOR_FULL_STACK_PORT`, the mock on the host. `CHO-069`
  reuses it to enforce Trusted Types.
- Every full-stack test fails at teardown on any `securitypolicyviolation` in any document
  of its context, enforced or report-only (`fixtures/test.ts`); `AGAINST_THE_IMAGE` says
  whether the policy is served.
- `scripts/container/trivy-scan.sh <image>...` is the one Trivy scan; `STY-121`'s
  promotion scan can call it. `classify-changes.sh`'s `image-deps` names the paths that
  change an image.
- The image commands need Docker host networking reachable from the host: rootless Docker
  and Docker Desktop without host networking cannot run them (`pnpm image:verify` and the
  image suite), and fail before migrating.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `build/ci-workflow.test.ts` (_CI result_'s `needs`, now without `editor-full-stack-e2e`). Locally, in Docker's namespace: `FULL_STACK_IMAGE=roadmaps:cho070 playwright test --config playwright.full-stack.config.ts` passed 4 and failed the focused test as expected; the container was gone afterwards. CI run 47097556681 (manual, on `f7c3609d`): _Image: verify_ passed every stage in S1's order in 149 s, against 120 s and 83 s for the two jobs it replaces (build 19 s, `verify-image.sh` 22 s, dev tools and dev stack 30 s, smoke 22 s and CSP 2 s, full-stack suite 13 s, Trivy 10 s). |
| S2       | `full-stack/policy-violations.spec.ts`: its one failure is the fixture's teardown, listing `report require-trusted-types-for (trusted-types-sink) on http://localhost:21228/` after the navigation to the provider. Red: renaming the listener's event made it "Expected to fail, but passed". Its sink is caught in the page, so the step cannot fail by itself once `CHO-069` enforces the policy. The signed-in journeys raised no violation against the image.                                                                                                                                   |
| S3       | `apps/api/tests/test_api_script.py` (`e2e-image`, `image-smoke`, host networking, the image argument, missing ports): red by breaking, in turn, `test` mode, the mock's environment, each probe call, the `127.0.0.1` bind, the smoke's Cloud Run marker, its liveness check, the taken port, migration from the image and the container's removal. `pnpm image:verify` passed (build, CSP 3/3, `verify-image.sh`); outside Docker's namespace `api.sh e2e-image` failed with "Docker host networking is unavailable" before migrating.                                                              |
| S4       | `scripts/ci/classify-changes.test.ts`, red by dropping `image-deps` from each branch and `--all`; `build/ci-workflow.test.ts` (_the images' Trivy scan_), red by `continue-on-error` on either step, the condition's terms, the `image-deps` output and the audit's push trigger. `scripts/container/trivy-scan.sh` passed both images locally, in CI run 47097556681 and in the dependency audit's _Image audit_ (run 47097561479). `apps/api/dev-tools.Dockerfile.dockerignore` sets `image-deps` too (review).                                                                                    |
| S5       | `ADR-016`/`ADR-007` _CHO-070 amendments_, `.trivyignore.yaml`, `TM-63`, and the guides and comments S5 lists.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
