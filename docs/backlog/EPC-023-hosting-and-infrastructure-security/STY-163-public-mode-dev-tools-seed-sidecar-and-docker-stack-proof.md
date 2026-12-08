# STY-163: Public-mode `dev-seed` sidecar, cookie-stripping `dev_ingress` and Docker stack proof

- **Status**: Proposed — split verbatim from `STY-159` after refine-sizing (owner, 2026-12-08);
  ready once `STY-161` lands
- **Type**: Feature
- **Area**: API + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-124](../_archive/EPC-023-hosting-and-infrastructure-security/STY-124-dev-api-mode-hosted-mock-oidc-ingress-proxy-and-tools-image.md)
  (hard),
  [STY-161](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md)
  (hard)
- **Binding ADRs**: ADR-021 §STY-159 amendments, ADR-020 §STY-118 & §STY-157 amendments, ADR-019
  §STY-157 amendments, ADR-018 §EPC-023 amendments, ADR-017 §The public read & §STY-157
  amendments, ADR-015 §STY-157 amendments
- **Suggested model**: Opus — cookie-stripping public `dev_ingress` trust boundary, seed-only
  `dev-seed` sidecar and Docker public stack verification
- **Delivered**: _(PR link in merge history)_

## Summary

Extends the `dev` tools image and local Docker stack proof to support `ROADMAPS_SERVE_MODE=public`
ahead of provisioning `roadmaps-public` in `dev` (`STY-159`): adds `dev-seed`
(`python -m tools.dev_start --seed-only`) with a minimal stdlib `/health` server that never
imports `tools.mock_oidc`, extends `dev_ingress` for `PublicSettings` under `is_hosted_dev` with
an empty `CookieAllowList` and zero `/__dev-oidc/*` or `/_test/*` routes, and proves both editor
and public `dev` stacks locally and in CI via `scripts/container/verify-dev-stack.sh` with zero
GCP dependencies.

## Scope

- `dev` tools image (`apps/api/tools/dev_start.py`, `apps/api/tools/dev_ingress/`): seed-only
  start mode (`dev-seed`, never importing `mock_oidc`, serving minimal stdlib `/health` on port 8001) and public-mode `dev_ingress` with an empty `CookieAllowList` and zero `/__dev-oidc/*` or
  `/_test/*` routes.
- Local Docker & CI stack proof (`scripts/container/verify-dev-stack.sh`,
  `scripts/container/dev_stack_checks.py`): proves both editor and public `dev` stacks end to end
  in Docker.

## Acceptance criteria

### S1: Seed-only sidecar (`dev-seed`) and public-mode `dev_ingress` proven in Docker

**Given** the production image and `dev` tools image
**When** `scripts/container/verify-dev-stack.sh` runs the public `dev` stack (`postgres` +
`dev-seed` + `app` in `ROADMAPS_SERVE_MODE=public` + `ingress`)
**Then** `dev-seed` (`python -m tools.dev_start --seed-only`) bootstraps (including
`roadmaps_site_reader_login`), migrates and deterministically seeds the loopback PostgreSQL
sidecar, strips `ROADMAPS_ADMIN_DATABASE_URL`, never imports `tools.mock_oidc`, and stays alive
serving only `GET /health` (`200`) on port `8001` so Cloud Run's `depends_on` startup sequence
holds
**And** `app` connects as `roadmaps_site_reader_login` with `ROADMAPS_SERVE_MODE=public` and
`ROADMAPS_ENV=dev`, answering `200` on `/ready` and `GET /api/v1/public/dhcw/roadmaps` with Open
Telemetry tracing active (exporting only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set)
**And** `dev_ingress` accepts `PublicSettings` under `is_hosted_dev`, strips all IAP identity
headers and **every** `Cookie` header (empty `CookieAllowList`), forwards no `/__dev-oidc/*` or
`/_test/*` paths (`404`), and preserves `Host` for `TrustedHostMiddleware`.

## Tests

- `apps/api/tests/`: unit tests for `dev_start --seed-only` (proving `mock_oidc` is never
  imported, `ROADMAPS_ADMIN_DATABASE_URL` is stripped and `/health` answers `200`) and public-mode
  `dev_ingress` (empty cookie allow-list, IAP header stripping, `/__dev-oidc/*` and `/_test/*`
  `404`, `Host` preservation).
- `scripts/container/verify-dev-stack.sh`: local and CI Docker proof of both editor and public
  `dev` stacks.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q2 → 2a; originally `STY-159` D1): `dev` public
  hosting runs its own seeded in-memory PostgreSQL sidecar beside the production image in
  `ROADMAPS_SERVE_MODE=public`.
- **D2** (owner, 2026-12-07, grilling R2 #15a, after consulting Opus; originally `STY-159` D4):
  run `dev-seed` as a minimal stdlib `/health` sidecar (never importing `mock_oidc`) with
  cookie-stripping public `dev_ingress`.
- **D3** (owner, 2026-12-08, refine-sizing `1a`): split `STY-159` S1 verbatim into `STY-163` so
  the `dev` tools image changes and Docker public stack proof land and pass CI independently of
  `infra/envs/dev/` Terraform and Cloud Build `deploy-dev` (`STY-159`).

## Starting point

Audited at commit `1fe7ba89`:

- Public-mode OpenTelemetry tracing is already wired in `create_app` (`app.py`); hosted `dev`
  export stays off until `STY-122` configures `OTEL_EXPORTER_OTLP_ENDPOINT`.

## Out of scope

- Bootstrap GCS `policy_check.py`, multi-level IAP `allow_http_options` checks and 7th alert
  (`STY-162`).
- `infra/envs/dev/` `roadmaps-public` Cloud Run service, per-service `containers.json`, live
  two-service `policy-check` declaration and multi-service `deploy-dev` (`STY-159`).
- Hosting a built static `apps/public-site` bundle in `dev` (`STY-159` D2; proven in CI in
  `STY-158`).
