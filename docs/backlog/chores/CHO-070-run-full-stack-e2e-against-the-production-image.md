# CHO-070: CI runs full-stack E2E against the production image

- **Status**: Proposed — owner settled Q1–Q4 (2026-12-03); depends on STY-124
- **Type**: Chore
- **Area**: E2E + CI/CD + API
- **Epic**: standalone
- **Depends on**: STY-124 (hard — `dev` tools image and `container-verify` proof)
- **Binding ADRs**: ADR-016 §CHO-031 amendments, ADR-018, ADR-020 §Decision & §STY-118
  amendments
- **Suggested model**: Opus — CI job consolidation, containerised `ROADMAPS_ENV=test` E2E
  harness, CSP/Trusted Types listener and Trivy gating

## Summary

Now that `STY-118` serves the API-mode editor from the production container image, CI
duplicates toolchain setup across two jobs (`editor-full-stack-e2e` and `container-verify`)
while leaving a gap between them: signed-in full-stack journeys run on `vite preview`
without the API's static serving, CSP or Trusted Types headers, and the container check
covers signed-out screens only. Done consolidates them into one job that proves the built
image end to end (including signed-in full-stack E2E in `test` mode failing on enforced CSP
and report-only Trusted Types violations), shares one container harness between CI and
local runs while keeping local dev native, and splits Trivy image scanning between
image-affecting PRs and scheduled post-merge audits. Deliberately omits Docker Buildx
caching (22 s build) and Chromium caching (~9 s).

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
**Then** it builds the production image once, runs `scripts/container/verify-image.sh`, runs `STY-124`'s `dev`-tools and `dev_ingress` proof, migrates PostgreSQL from the image and runs the signed-out `ROADMAPS_ENV=production` smoke (`apps/editor/tests/e2e/container/csp.spec.ts`), then runs the full-stack Playwright suite against that same built image under `ROADMAPS_ENV=test` (off Cloud Run, `--host 127.0.0.1 --port <slot port>`, `--network host`, against `roadmaps_e2e` and host `tools.mock_oidc`) exercising real static serving, `__Host-`/`Secure` cookies, HSTS, disabled live OpenAPI, same-origin CSRF, CSP and report-only Trusted Types
**And** the separate `editor-full-stack-e2e` job is removed from `.github/workflows/ci.yml` and `ci-result`'s `needs`, with `timeout-minutes` sized for the combined job (including `STY-124`'s proof).

### S2: Every full-stack E2E journey asserts zero CSP and Trusted Types violations

**Given** the full-stack Playwright fixture (`apps/editor/tests/e2e/full-stack/fixtures/test.ts`)
**When** any full-stack spec runs against the production container image
**Then** a `securitypolicyviolation` listener installed from navigation start records both enforced CSP and report-only Trusted Types violations and fails the test if any occur.

### S3: One reusable harness serves CI and local container runs while local dev stays native

**Given** a checkout with Docker host networking available
**When** a developer or CI runs `FULL_STACK_IMAGE=<image> pnpm editor:test:e2e:full-stack`
**Then** `apps/editor/playwright.full-stack.config.ts` skips `vite build` / `vite preview` and launches `apps/api/scripts/api.sh e2e-image <image>` (reusing `db_up`, `recreate_e2e_database`, image-based `migrate`, host `tools.seed`, host `tools.mock_oidc` and `docker run --network host` bound to `127.0.0.1:$EDITOR_FULL_STACK_PORT`, failing fast with a clear message if host networking is unavailable)
**And** running `pnpm editor:test:e2e:full-stack` without `FULL_STACK_IMAGE` keeps the fast native `uvicorn` + `vite preview` workflow unchanged
**And** a thin root script (`pnpm image:verify`) runs build, `verify-image.sh` and `csp.spec.ts` locally without copying `docker run` flags by hand (failing fast if Docker host networking is unavailable).

### S4: Trivy image scanning gates image-affecting PRs, runs post-merge/weekly outside `ci-result` and never hides functional failures

**Given** a pull request, manual `ci.yml` run, push to `main` or weekly `dependency-audit.yml` schedule
**When** GitHub Actions runs
**Then** `scripts/ci/classify-changes.sh` exposes a fail-closed `image-deps` output (true on `--all`, `Dockerfile`, `.dockerignore`, `.trivyignore.yaml`, `.nvmrc`, workspace/editor/api/api-types manifests and lockfiles, `apps/api/.python-version`, and unclassified root files)
**And** inside `container-verify`, the Trivy image scan runs only when `github.event_name != 'push'` and `needs.changes.outputs.image-deps != 'false'`, after the browser suites with `if: ${{ !cancelled() && steps.build.outcome == 'success' && github.event_name != 'push' && needs.changes.outputs.image-deps != 'false' }}` so an upstream OS CVE never masks functional test results or blocks `main`'s GitHub Pages deploy of the Sheets editor
**And** `.github/workflows/dependency-audit.yml` (push to `main`, Mondays 06:23 UTC, `workflow_dispatch`, outside `ci-result`) builds the production image and runs the same checksum-verified Trivy scan (`--severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 --ignorefile .trivyignore.yaml`), mirroring `CHO-031` D4 / `ADR-016` for OSV while promotion-time image vulnerability scanning stays with `STY-121`
**And** both workflows harden Trivy vulnerability DB retrieval against transient registry outages (mirror fallback or cached DB).

### S5: Dependent records and guides stay aligned

**Given** the consolidated job and containerised full-stack harness
**When** this chore is delivered
**Then** `docs/backlog/chores/CHO-069-enforce-trusted-types-after-pre-prod-trial.md` is updated to reuse the containerised full-stack harness (shrinking `CHO-069` to `dev`/`pre-prod` trials and header enforcement), `docs/operations/github-pages-deployment.md` is updated for the consolidated CI job graph and Trivy split, `apps/editor/tests/e2e/AGENTS.md` documents CI container execution, the `FULL_STACK_IMAGE` switch and the CSP/Trusted Types fixture, `apps/editor/tests/e2e/container/csp.spec.ts`'s top comment reflects signed-in coverage, and `apps/api/scripts/api.sh`'s header documents `e2e-image`.

## Decisions

- **D1** (owner, 2026-12-03, chat grilling Q1, Opus consulted): merge `editor-full-stack-e2e`
  into `container-verify` and run signed-in full-stack E2E against the built production image
  in `ROADMAPS_ENV=test` mode (off Cloud Run, `--network host`, bound to
  `127.0.0.1:$EDITOR_FULL_STACK_PORT`), selected via `FULL_STACK_IMAGE=<image>` in
  `playwright.full-stack.config.ts` while keeping native `uvicorn` + `vite preview` as the
  local default. Over keeping two jobs or running CI full-stack on `vite preview`, because
  `test` mode exercises real static serving, `__Host-`/`Secure` cookies, HSTS, disabled live
  OpenAPI and CSP while still admitting the loopback mock (`settings.py`).
- **D2** (owner, 2026-12-03, chat grilling Q2, Opus consulted): the full-stack Playwright
  fixture fails tests on both enforced CSP and report-only Trusted Types violations now
  (ahead of `CHO-069`), so any dependency adding an unsafe DOM sink (`innerHTML`, etc.) turns
  CI red immediately and generates continuous signed-in evidence for `CHO-069`.
- **D3** (owner, 2026-12-03, chat grilling Q3, Opus consulted): gate PR Trivy image scans on
  image-affecting changes (`image-deps` output, `github.event_name != 'push'`, running after
  browser checks) and move post-merge + weekly full-image Trivy scanning to
  `.github/workflows/dependency-audit.yml` (outside `ci-result`, matching `CHO-031` D4 /
  `ADR-016` for OSV), with Trivy DB-availability resilience, leaving promotion-time scanning
  to `STY-121`. Over keeping Trivy blocking `ci-result` on every PR and `main`, because an
  upstream Debian CVE on `main` otherwise blocks the GitHub Pages deploy of the Sheets
  editor, which does not ship the image.
- **D4** (owner, 2026-12-03, chat grilling Q4, Opus consulted): add both
  `apps/api/scripts/api.sh e2e-image <image>` (shared by CI and local `FULL_STACK_IMAGE`
  runs) and a thin root `pnpm image:verify` wrapper (build + `verify-image.sh` +
  `csp.spec.ts`), requiring Docker host networking and failing fast when unavailable.

## Starting point

- Audited at `4e51d0bc` (2026-12-03):
  - `apps/api/src/roadmaps_api/settings.py`: only `Environment.LOCAL` off Cloud Run with an
    `http://` loopback origin drops `cookie_secure` and `sends_hsts` (`CHO-067`, `STY-118`
    D8). Under `Environment.TEST` off Cloud Run, `cookie_secure=True` (`__Host-` cookies,
    which Chromium accepts on `http://localhost`), `sends_hsts=True`,
    `serves_live_openapi=False` and `writes_messages=False`, while `_load_local_mock_url`
    (and `STY-124`'s `Settings.admits_mock`) still admits the loopback mock OIDC URL.
  - `apps/api/src/roadmaps_api/server.py`: `--port` overrides `PORT` (which sets only the
    default), so `python -m roadmaps_api.server --host 127.0.0.1 --port <slot port>` binds
    safely under `--network host` without exposing `0.0.0.0:8080` or colliding across
    worktrees.
  - `apps/api/tools/mock_oidc` advertises its own `127.0.0.1:<port>` origin and the API
    enforces `parse_loopback_http_origin`, so containerised `e2e-image` requires `--network
host` rather than Docker bridge networking.
  - `build/ci-workflow.test.ts` checks `ci-result`'s `needs` dynamically against all jobs
    before it and checks **job-level** `if:` conditions on `needs.changes.outputs.*` against
    `^needs\.changes\.outputs\.[\w-]+ != 'false'$`, so removing `editor-full-stack-e2e` and
    using a step-level `if:` for Trivy inside `container-verify` fit existing invariants;
    `scripts/ci/classify-changes.test.ts` holds classifier path coverage.
  - `.github/workflows/dependency-audit.yml` runs on pushes to `main`, Mondays 06:23 UTC
    and `workflow_dispatch` with `permissions: contents: read` outside `ci-result`,
    notifying on failure without blocking merges or deploys (`CHO-031` D4, `ADR-016`
    _CHO-031 amendments_).
  - `STY-121` owns promotion-time image vulnerability scanning and SBOM attestation checks
    before `pre-prod` and `prod` deploys.

## Out of scope

- **Docker Buildx + GHA layer caching**: uncached `docker build` measured 22 s at `4e51d0bc`
  (well off the 498 s critical path) and Buildx + `type=gha` adds new pinned actions,
  `load: true` plumbing and cache surface. Revisit if the image build exceeds ~60 s or
  enters the critical path after `EPC-028` retires Sheets E2E.
- **Replacing `@playwright/test`'s pinned Chromium** (~9 s once consolidated) with the
  runner's unpinned `/usr/bin/google-chrome` or custom `~/.cache/ms-playwright` plumbing.
- **Running unit/API/Sheets suites in the production container** or replacing native local
  development (`pnpm editor:dev:api`, `pnpm api:dev`, `pnpm editor:test`, `pnpm api:test`).
- **Retiring the Sheets `editor-e2e` suite** (435 s): belongs to `EPC-028` switch-over.
- **Enforcing Trusted Types in `Content-Security-Policy`**: stays in `CHO-069`.
- **Cloud Build / Cloud Deploy promotion-time image scanning**: stays in `STY-121`.
