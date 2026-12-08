# STY-159: Scale-to-zero `dev` public-read service

- **Status**: Proposed — grilled in rounds 1–2 with Opus (2026-12-07); ready once `STY-157` lands
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + API + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md)
  (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-157](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md)
  (hard)
- **Binding ADRs**: ADR-021 §STY-159 amendments, ADR-020 §STY-118 & §STY-157 amendments, ADR-019
  §STY-157 amendments, ADR-018 §EPC-023 amendments, ADR-017 §The public read & §STY-157
  amendments, ADR-015 §STY-157 amendments
- **Suggested model**: Opus — multi-service `dev` Terraform, IAP-gated Cloud Run security
  boundaries, bootstrap-verified `policy-check`, multi-level IAP settings checks and Cloud Build
  SLSA deploy updates
- **Delivered**: _(PR link in merge history)_

## Summary

Adds a second IAP-gated, scale-to-zero (`0..1`) ephemeral Cloud Run service (`roadmaps-public`) to
`dev` running the production image in `ROADMAPS_SERVE_MODE=public` with its own deterministically
seeded in-memory PostgreSQL sidecar (`dev-seed` minimal `/health`, no mock OIDC), connecting as
`roadmaps_site_reader_login` and fronted by a cookie-stripping public-mode `dev_ingress`. Moves
`policy_check.py` to a bootstrap-owned GCS object verified against an inline-pinned `filesha256`
(retiring the 10,000-character inline arg ceiling), extends `policy-check` and `deploy-dev` across
both `dev` services, checks IAP `allow_http_options` off at every project-owned inheritance level
with a 7th guard alert on `UpdateIapSettings`, and updates the hosting runbook. Keeps `dev` to the
public-read API alone (no static public-site bundle in `dev`; CI proves the API-built site in
`STY-158`).

## Scope

- `dev` tools image (`apps/api/tools/dev_start.py`, `apps/api/tools/dev_ingress/`,
  `scripts/container/verify-dev-stack.sh`): seed-only start mode (`dev-seed`, never importing
  `mock_oidc`, serving minimal stdlib `/health` on port 8001), public-mode `dev_ingress` with an
  empty `CookieAllowList` and zero `/__dev-oidc` routes, and local Docker stack proof covering both
  editor and public stacks.
- Bootstrap guardrails (`infra/bootstrap/policy-check.tf`, `policy-check/cloudbuild.yaml`,
  `policy-check/policy_check.py`, `storage.tf`, `service-accounts.tf`, `audit.tf`, `alerts.tf`,
  `tests/bootstrap.tftest.hcl`): bootstrap-owned GCS object + separate `dev-policy-checker`-only
  `roles/storage.objectViewer` condition + inline `filesha256` verification for `policy_check.py`,
  multi-service inventory & per-service IAM/IAP expectations (`roadmaps` and `roadmaps-public`),
  `dev-runtime` zero-extra-grants assertion, multi-level IAP `allow_http_options` check (project,
  `iap_web`, `iap_web/cloud_run-<region>` and each service) with `getSettings` permissions on
  `roadmapsIapPolicyReader`, `iap.googleapis.com` `DATA_WRITE`-only audit logging in `audit.tf`,
  and 7th guard alert on `UpdateIapSettings`.
- `dev` environment & pipeline (`infra/cloudbuild/pipeline.json`, `infra/envs/dev/service.tf`,
  `access.tf`, `containers.json`, `locals.tf`, `outputs.tf`, `infra/cloudbuild/scripts/deploy_dev.py`,
  `docs/operations/google-cloud-hosting.md`): second `0..1` IAP-gated service `roadmaps-public`
  sharing `dev-runtime` SA, per-service `containers.json` keeping the 4-container index layout,
  multi-service SLSA-verified deploy and IAP smoke checks, and operator bootstrap/runbook updates.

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

### S2: Second IAP-gated scale-to-zero `dev` Cloud Run service (`roadmaps-public`)

**Given** `infra/envs/dev/`
**When** Terraform plans and applies `infra/envs/dev/`
**Then** `roadmaps-public` is provisioned alongside `roadmaps` in `europe-west2` with
`iap_enabled = true`, `invoker_iam_disabled = false`, `scaling { min_instance_count = 0, max_instance_count = 1 }`,
`EXECUTION_ENVIRONMENT_GEN2`, shared `dev-runtime` SA, in-memory `pgdata` sidecar, 4 containers in
the same index order (`postgres`, `dev-seed`, `app`, `ingress` via per-service `containers.json`
so `ignore_changes` indices hold), `ROADMAPS_SERVE_MODE=public`, `ROADMAPS_ALLOWED_HOSTS` pinned
to `roadmaps-public`'s exact `run.app` host, and identical authoritative IAM bindings (`roles/run.invoker`
to IAP service agent alone, `roles/run.developer` to `dev-app-deployer`, `roles/iap.httpsResourceAccessor`
to `var.iap_members` + `dev-app-deployer`).

### S3: Bootstrap-owned GCS `policy_check.py` verified by inline `filesha256`

**Given** `infra/bootstrap/storage.tf`, `policy-check.tf` and `policy-check/cloudbuild.yaml`
**When** an operator applies `infra/bootstrap/` and `policy-check` runs
**Then** Terraform uploads `policy_check.py` to the bootstrap-owned config bucket, adds a
separate `roles/storage.objectViewer` binding for `dev-policy-checker` alone conditioned strictly
on the exact `policy_check.py` object (leaving the existing `dev-variables-only` condition on
`dev.tfvars.json` unchanged so `dev-infra-apply` can read no other config object), pins
`filesha256("${path.module}/policy-check/policy_check.py")` inline in the trigger's short bash
step, and verifies `sha256sum -c` before executing Python — failing closed on any hash mismatch
(the inline hash, not bucket ACLs alone, is the integrity control) and retiring the
10,000-character inline argument ceiling for the evaluator (`bootstrap.tftest.hcl` verifies the
inline step, pinned hash, `expected.json` inline arg size `<= 10,000`, `dev-policy-checker`'s
exact-object condition and that `dev-infra-apply` remains pinned to `dev.tfvars.json` alone).

### S4: Multi-service `policy-check`, multi-level IAP `allow_http_options` guard, IAP `DATA_WRITE` audit config and 7th alert

**Given** `policy_check.py`, `infra/bootstrap/policy-check.tf`, `service-accounts.tf`, `audit.tf`
and `alerts.tf`
**When** `policy-check` evaluates `dev`
**Then** it verifies:

- exact declared service list `["roadmaps", "roadmaps-public"]` in `dev`'s region (failing closed
  on any extra or missing service in any region);
- per-service `invokerIamDisabled == false`, `iapEnabled == true`, loopback-only `DATABASE_URL`,
  zero `ROADMAPS_(GOOGLE|ENTRA)_*` env vars, and per-service IAM/IAP bindings;
- `dev-runtime` SA holds zero unexpected project-level grants;
- IAP `access_settings.cors_settings.allow_http_options` across every project-owned inheritance
  level (`project`, `iap_web`, `iap_web/cloud_run-<region>` and each declared service), backed by
  all four minimal `getSettings` permissions on `roadmapsIapPolicyReader`
  (`iap.projects.getSettings`, `iap.web.getSettings`, `iap.webTypes.getSettings`,
  `iap.webServices.getSettings`): `infra/bootstrap/` sets `allow_http_options = false` explicitly
  at `projects/{project_id}` via `google_iap_settings` (operator-applied, overriding any org or
  folder ancestor without granting `dev-infra-apply` any IAP settings write right), and
  `policy-check` asserts explicit `false` at project level and unset or `false` at every lower
  level;
  **And** `infra/bootstrap/audit.tf` enables `iap.googleapis.com` with log-type set exactly
  `["DATA_WRITE"]` (excluding `ADMIN_READ` and `DATA_READ` so developer IAP accesses with emails
  are not logged), feeding a 7th log-match guard alert in `infra/bootstrap/alerts.tf` matching
  `serviceName` and `methodName` (`UpdateIapSettings`) with no `logName` clause (resilient to any
  GCP log-type change), with `bootstrap.tftest.hcl` asserting the exact `["DATA_WRITE"]` audit
  config, `getSettings` permissions, project-level `google_iap_settings` and 7 alerts.

### S5: Multi-service SLSA-verified `deploy-dev` and IAP smoke checks

**Given** a `^main$` commit passing `infra-apply`, `policy-check`, `build-prod` and
`build-dev-tools`
**When** `deploy-dev` (`deploy_dev.py`) runs
**Then** it verifies the SLSA v1.0 provenance of both images once, updates both `roadmaps` and
`roadmaps-public` from the same verified image digests (using per-service `containers.json`), and
runs IAP smoke checks against both services:

- for `roadmaps`: existing editor smoke checks;
- for `roadmaps-public`: unauthenticated `GET /api/v1/public/dhcw/roadmaps` refused (`302`/`401`/`403`),
  IAP-authenticated `GET /ready` (`200`), `GET /api/v1/public/dhcw/roadmaps` (`200` with
  `Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=300` and OGL `Link` header),
  and `404` on `/`, `/api/v1/auth/providers`, `/__dev-oidc/authorize` and `/_test/*`.

### S6: Runbook, operator bootstrap apply and `dev` calibration

**Given** `docs/operations/google-cloud-hosting.md`
**When** this story delivers
**Then** the runbook documents the operator `infra/bootstrap/` re-apply steps (for the GCS
`policy_check.py` object, `getSettings` role update and 7th alert), `roadmaps-public` memory/probe
calibration (including `dev-seed`'s memory floor), the partial-deploy note (a mid-run failure in
`dev` can temporarily leave `roadmaps` and `roadmaps-public` on different digests until the next
run), and preserves all public-repo hygiene rules (`build/public-identifiers.test.ts`).

## Tests

- `apps/api/tests/`: unit tests for `dev_start --seed-only` (proving `mock_oidc` is never imported)
  and public-mode `dev_ingress` (empty cookie allow-list, header stripping, `/__dev-oidc` `404`).
- `scripts/container/verify-dev-stack.sh`: local Docker proof of both editor and public `dev`
  stacks.
- `infra/ci/verify.sh` (Terraform `fmt`/`validate`/mocked `bootstrap.tftest.hcl` & `dev` tests +
  `policy_check.py` & `deploy_dev.py` Python tests) and `pnpm repo:test` (public identifiers +
  step-image pins).
- Live `dev` operator verification (post-merge bootstrap apply + push deploy) recorded in Delivery.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q2 → 2a): `dev` public hosting uses a separate
  IAP-gated `0..1` scale-to-zero Cloud Run service with its own seeded in-memory PostgreSQL
  sidecar, over sharing `dev`'s editor service or adding Cloud SQL to `dev`.
- **D2** (owner, 2026-12-07, grilling R1 #10a, after consulting Opus): keep `dev` Cloud Run to the
  public-read API service only (no static `apps/public-site` hosted in `dev`); prove the API-built
  public site in CI (`STY-158`), dropping `STY-159`'s conditional dependency on `STY-158`.
- **D3** (owner, 2026-12-07, grilling R2 #15d, after discussing Cloud Build inline limits): move
  `policy_check.py` from inline `base64gzip` trigger args into a Terraform-managed object in the
  bootstrap-owned config bucket verified against an inline-pinned `filesha256` before execution,
  preserving `ADR-021`'s trust boundary with zero size ceiling for the evaluator.
- **D4** (owner, 2026-12-07, grilling R2 #15a, after consulting Opus): assert IAP
  `allow_http_options` is off across all project-owned inheritance levels (`project`, `iap_web`,
  `iap_web/cloud_run-<region>`, each service), add a 7th guard alert on `UpdateIapSettings`, and
  run `dev-seed` as a minimal stdlib `/health` sidecar (never importing `mock_oidc`) with
  cookie-stripping public `dev_ingress`.
- **D5** (owner, 2026-12-07, grilling R2 #16a, after consulting Opus): name the second service
  `roadmaps-public` sharing `dev-runtime` SA (asserting zero extra project grants in
  `policy-check`), use per-service `containers.json`, deploy & IAP-smoke-check both services from
  one verified image digest in `deploy-dev`, and amend `ADR-021`.
- **D6** (agent, 2026-12-08, Round 1–2 review refinements on D3 and D4): add a separate
  `dev-policy-checker`-only `roles/storage.objectViewer` condition on the exact `policy_check.py`
  object (keeping `dev-infra-apply`'s `dev-variables-only` condition untouched); set
  `allow_http_options = false` explicitly at `projects/{project_id}` from operator-applied
  `infra/bootstrap/` (overriding org/folder ancestors without giving `dev-infra-apply` IAP write
  rights); enable `iap.googleapis.com` `["DATA_WRITE"]` audit logs in `audit.tf` and match
  `UpdateIapSettings` without a `logName` clause.

## Starting point

Audited at commit `1fe7ba89`:

- `infra/bootstrap/policy-check/policy_check.py` is 9,756 / 10,000 `base64gzip` chars (244 chars
  headroom), resolved by D3's bootstrap GCS object + inline `filesha256` verification.
- `infra/bootstrap/tests/bootstrap.tftest.hcl` asserts `endswith(p, ".getIamPolicy")` on
  `roadmapsIapPolicyReader` and `length(google_monitoring_alert_policy.guard) == 6`; update both
  assertions alongside the `getSettings` permissions and 7th guard alert.
- Verify custom-role support for all four `getSettings` permissions (`iap.projects.getSettings`,
  `iap.web.getSettings`, `iap.webTypes.getSettings`, `iap.webServices.getSettings`) and the exact
  `UpdateIapSettings` audit-log `methodName` against GCP when applying `infra/bootstrap/`.
- Public-mode OpenTelemetry tracing is already wired in `create_app` (`app.py`); hosted `dev`
  export stays off until `STY-122` configures `OTEL_EXPORTER_OTLP_ENDPOINT`.

## Out of scope

- Hosting a built static `apps/public-site` bundle in `dev` (D2; proven in CI in `STY-158`).
- Custom domain, External HTTPS Load Balancer, Cloud Armor rate limits, Cloud CDN and anonymous
  internet-facing CORS proof (`STY-120` in `pre-prod`).
- Hosted OpenTelemetry export destination and sampling (`STY-122`).
