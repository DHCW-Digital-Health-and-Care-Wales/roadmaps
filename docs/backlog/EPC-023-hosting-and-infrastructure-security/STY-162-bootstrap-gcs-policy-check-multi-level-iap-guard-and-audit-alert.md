# STY-162: Bootstrap GCS-pinned `policy-check`, multi-level IAP guard and audit alert

- **Status**: Proposed — split verbatim from `STY-159` after refine-sizing (owner, 2026-12-08);
  ready to start
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md)
  (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard)
- **Binding ADRs**: ADR-021 §STY-119, §STY-126 & §STY-159 amendments, ADR-018 §EPC-023 amendments
- **Suggested model**: Opus — bootstrap GCS integrity boundary, IAM/storage conditions,
  multi-level IAP settings guard, Data Access audit config and guard alert
- **Delivered**: _(PR link in merge history)_

## Summary

Upgrades `dev`'s bootstrap-owned security guardrails ahead of provisioning `roadmaps-public`
(`STY-159`): moves `policy_check.py` from inline `base64gzip` trigger args into a bootstrap-owned
GCS object verified against an inline-pinned `filesha256` (retiring the 10,000-character inline
argument ceiling with a dedicated `dev-policy-checker`-only exact-object condition), makes
`policy-check` multi-service-ready (starting with declared service list `["roadmaps"]` so live
`dev` stays green until `STY-159` adds `"roadmaps-public"`), asserts `dev-runtime` holds zero
unexpected project-level grants, sets and checks IAP `allow_http_options = false` across every
project-owned inheritance level with `iap.googleapis.com` `["DATA_WRITE"]` audit logging and a
7th guard alert on `UpdateIapSettings`, and updates `docs/operations/google-cloud-hosting.md`
with the operator `infra/bootstrap/` re-apply steps.

## Scope

- Bootstrap guardrails (`infra/bootstrap/policy-check.tf`, `policy-check/cloudbuild.yaml`,
  `policy-check/policy_check.py`, `storage.tf`, `service-accounts.tf`, `audit.tf`, `alerts.tf`,
  `tests/bootstrap.tftest.hcl`, `infra/bootstrap/policy-check/test_policy_check.py`):
  bootstrap-owned GCS object + separate `dev-policy-checker`-only `roles/storage.objectViewer`
  condition + inline `filesha256` verification for `policy_check.py`, multi-service-ready
  inventory & per-service IAM/IAP evaluator (initially declaring `["roadmaps"]` for live `dev`),
  `dev-runtime` zero-extra-grants assertion, project-level `google_iap_settings`
  (`allow_http_options = false`), multi-level IAP `allow_http_options` check (project, `iap_web`,
  `iap_web/cloud_run-<region>` and each declared service) with all four `getSettings` permissions
  on `roadmapsIapPolicyReader`, `iap.googleapis.com` `["DATA_WRITE"]` audit logging in `audit.tf`,
  and 7th guard alert on `UpdateIapSettings`.
- Runbook (`docs/operations/google-cloud-hosting.md`): operator `infra/bootstrap/` re-apply steps
  for the GCS `policy_check.py` object, `dev-policy-checker` exact-object condition,
  `getSettings` role update, project-level `google_iap_settings`, `iap.googleapis.com`
  `DATA_WRITE` audit config and 7th alert.

## Acceptance criteria

### S1: Bootstrap-owned GCS `policy_check.py` verified by inline `filesha256`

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

### S2: Multi-service-ready `policy-check`, multi-level IAP `allow_http_options` guard, IAP `DATA_WRITE` audit config and 7th alert

**Given** `policy_check.py`, `infra/bootstrap/policy-check.tf`, `service-accounts.tf`, `audit.tf`
and `alerts.tf`
**When** `policy-check` evaluates `dev` (initially with declared service list `["roadmaps"]`, and
with multi-service lists such as `["roadmaps", "roadmaps-public"]` proven in
`test_policy_check.py` ahead of `STY-159`)
**Then** it verifies:

- exact declared service list in `dev`'s region (failing closed on any extra or missing service in
  any region);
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

### S3: Operator bootstrap runbook and live `infra/bootstrap/` verification

**Given** `docs/operations/google-cloud-hosting.md`
**When** this story delivers
**Then** the runbook documents the operator `infra/bootstrap/` re-apply steps (for the GCS
`policy_check.py` object, `dev-policy-checker` exact-object condition, `getSettings` role update,
project-level `google_iap_settings`, `iap.googleapis.com` `DATA_WRITE` audit config and 7th
alert), confirms custom-role support for all four `getSettings` permissions and the observed
`UpdateIapSettings` audit-log `methodName` against GCP at apply time, and preserves all
public-repo hygiene rules (`build/public-identifiers.test.ts`).

## Tests

- `infra/ci/verify.sh` (Terraform `fmt`/`validate`/mocked `bootstrap.tftest.hcl` +
  `policy_check.py` Python tests covering multi-service declared lists, missing/extra services,
  `dev-runtime` unexpected grants, and all four IAP inheritance levels) and `pnpm repo:test`
  (public identifiers + step-image pins).
- Live `dev` operator bootstrap apply + `policy-check` verification recorded in Delivery.

## Decisions

- **D1** (owner, 2026-12-07, grilling R2 #15d, after discussing Cloud Build inline limits;
  originally `STY-159` D3): move `policy_check.py` from inline `base64gzip` trigger args into a
  Terraform-managed object in the bootstrap-owned config bucket verified against an inline-pinned
  `filesha256` before execution, preserving `ADR-021`'s trust boundary with zero size ceiling for
  the evaluator.
- **D2** (owner, 2026-12-07, grilling R2 #15a, after consulting Opus; originally `STY-159` D4):
  assert IAP `allow_http_options` is off across all project-owned inheritance levels (`project`,
  `iap_web`, `iap_web/cloud_run-<region>`, each service) and add a 7th guard alert on
  `UpdateIapSettings`.
- **D3** (agent, 2026-12-08, Round 1–2 review refinements on D1 and D2; originally `STY-159` D6):
  add a separate `dev-policy-checker`-only `roles/storage.objectViewer` condition on the exact
  `policy_check.py` object (keeping `dev-infra-apply`'s `dev-variables-only` condition untouched);
  set `allow_http_options = false` explicitly at `projects/{project_id}` from operator-applied
  `infra/bootstrap/` (overriding org/folder ancestors without giving `dev-infra-apply` IAP write
  rights); enable `iap.googleapis.com` `["DATA_WRITE"]` audit logs in `audit.tf` and match
  `UpdateIapSettings` without a `logName` clause.
- **D4** (owner, 2026-12-08, refine-sizing `1a`): split verbatim from `STY-159` (`S3`, `S4`
  parameterised starting with `["roadmaps"]` so live `dev` stays green before `roadmaps-public`
  exists, and the bootstrap runbook portion of `S6`) so bootstrap guardrails can ship and be
  operator-applied independently ahead of `STY-159`, with no dependency on `STY-157`/`STY-161`.

## Starting point

Audited at commit `1fe7ba89`:

- `infra/bootstrap/policy-check/policy_check.py` is 9,756 / 10,000 `base64gzip` chars (244 chars
  headroom), resolved by D1's bootstrap GCS object + inline `filesha256` verification.
- `infra/bootstrap/tests/bootstrap.tftest.hcl` asserts `endswith(p, ".getIamPolicy")` on
  `roadmapsIapPolicyReader` and `length(google_monitoring_alert_policy.guard) == 6`; update both
  assertions alongside the `getSettings` permissions and 7th guard alert.
- Verify custom-role support for all four `getSettings` permissions (`iap.projects.getSettings`,
  `iap.web.getSettings`, `iap.webTypes.getSettings`, `iap.webServices.getSettings`) and the exact
  `UpdateIapSettings` audit-log `methodName` against GCP when applying `infra/bootstrap/`.

## Out of scope

- Public-mode `dev-seed` sidecar, cookie-stripping `dev_ingress` and Docker stack proof
  (`STY-163`).
- Provisioning `roadmaps-public`, declaring `["roadmaps", "roadmaps-public"]` in live `dev`, and
  multi-service `deploy-dev` (`STY-159`).
- Custom domain, External HTTPS Load Balancer, Cloud Armor rate limits, Cloud CDN and anonymous
  internet-facing CORS proof (`STY-120` in `pre-prod`).
