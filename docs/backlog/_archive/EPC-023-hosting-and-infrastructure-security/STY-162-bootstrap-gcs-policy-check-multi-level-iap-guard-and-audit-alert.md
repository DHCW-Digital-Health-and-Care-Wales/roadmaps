# STY-162: Bootstrap GCS-pinned `policy-check`, multi-level IAP guard and audit alert

- **Status**: Done — live `dev` `infra/bootstrap/` applied and verified (2026-12-08)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md)
  (hard),
  [STY-126](STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard)
- **Binding ADRs**: ADR-021 §STY-119, §STY-126 & §STY-159 amendments, ADR-018 §EPC-023 amendments
- **Suggested model**: Opus — bootstrap GCS integrity boundary, IAM/storage conditions,
  multi-level IAP settings guard, Data Access audit config and guard alert
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/538
  (code, tests and runbook); _(completion and live verification record PR in merge history)_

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
- **D5** (agent, 2026-12-08, review round 1; accepted by owner, 2026-12-08, changing how D3's
  project-level setting is made):
  the pinned provider's `google_iap_settings` (8.12.0) drops `allow_http_options = false` from
  its request as an empty value, so it would never set it. `infra/bootstrap/iap.tf` instead runs
  `gcloud iap settings set` from the operator's apply, with a file holding the project's whole
  IAP settings (`allowHttpOptions: false`), after IAP's audit configuration and the guard alerts
  exist. `dev-infra-apply` still holds no IAP settings write; `policy-check`'s explicit-`false`
  rule is the enforcing check, and Terraform does not read the setting back, so an operator
  re-runs it by replacing the resource.
- **D6** (owner, 2026-12-08, after consulting Opus and reviewing `roles/iap.viewer`): accept
  Google's `TESTING` custom-role support level for the four IAP `getSettings` permissions
  (`iap.projects.getSettings`, `iap.web.getSettings`, `iap.webTypes.getSettings`,
  `iap.webServices.getSettings`) in `roadmapsIapPolicyReader` **for `dev` alone**, as observed
  against `dev` on 2026-12-08. Google documents `TESTING` permissions as _"might see unexpected
  behavior"_ and _"Not recommended for production use"_, so any `pre-prod` or `prod` bootstrap
  (`STY-121`) returns to the owner before applying. Predefined alternatives were rejected for
  `dev`: `roles/iap.viewer` carries `getSettings` without `updateSettings`/`setIamPolicy` but
  omits `getIamPolicy` (so the custom role is still needed) and adds `iap.resources.egressViaIAP`
  (an access permission, not read-only) plus tunnel-group and project reads;
  `roles/iam.securityReviewer` omits `getSettings`; `roles/iap.settingsAdmin` and `roles/iap.admin`
  grant `updateSettings`; and `roles/viewer` grants broad project-wide read. Because `policy-check`
  fails closed on a 403 (`cannot read IAP's settings at <level>`), alerts and blocks `deploy-dev`,
  withdrawal by Google is an availability risk rather than a security one. Any other `TESTING`
  permission, or any missing or `NOT_SUPPORTED` permission (including if any of these four moves
  to `NOT_SUPPORTED`), still stops and returns to the owner.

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

## Delivery

### Departures

- **IAP's project-level setting is made with `gcloud`, not `google_iap_settings`** (agent, D5):
  S2 and S3 name the resource, which the pinned provider cannot make write `false`. No mocked
  test can see what the command sends: `bootstrap.tftest.hcl` asserts the settings it is given,
  and the runbook's check after the apply and `policy-check` hold the live value.
- **The evaluator is fetched through the GCS JSON API with `curl`**, not `gcloud storage cp`
  (agent): `gcloud storage cp` probes the bucket, which a single-object grant refuses
  (`DEF-054`). The pinned step image holds `curl` and `sha256sum`.
- **`dev-runtime`'s grants are judged on every policy `policy-check` reads**, not the project's
  alone (agent): any role granted to it that the bootstrap does not declare fails, watched or
  not, at the project, on each service account, on each service and at each IAP level; it
  holds none of its own by design.
- **The Python tests live in `infra/tests/test_policy_check.py`** (agent, path drift), beside
  the other infra script tests and their shared `support.py`, not
  `infra/bootstrap/policy-check/test_policy_check.py`.
- **Four IAP `getSettings` permissions report `TESTING` custom-role support** (owner, D6):
  all four were accepted into `roadmapsIapPolicyReader` for `dev` alone, retained in the
  role's `includedPermissions` and proven live by `policy-check`; `pre-prod`/`prod` returns to
  the owner before applying.

### Contract for dependents

- `STY-159` declares `roadmaps-public` by adding it to `local.policy_check_services` in
  `infra/bootstrap/policy-check.tf`. Each declared service gets its own `run_service:<name>`
  and `iap_service:<name>` entries in `policy-check`'s expectations, with the same declared
  grants (IAP's service agent as invoker, `dev-app-deployer` as developer and accessor), and
  the `dev` variables file's IAP accessors are admitted on each; `infra/envs/dev/` must grant
  exactly those on the new service. Every declared service must be listed once in `dev`'s
  region, run with IAP on and the invoker check on, and leave IAP's `allow_http_options` unset
  or off at its level. Each `FAIL` line names its service.
- Between the merge that creates `roadmaps-public` and the bootstrap apply that declares it,
  `policy-check` fails closed and alerts, in either order; `STY-159` sequences the two.
- `dev-runtime` holds no grant the bootstrap does not declare, anywhere `policy-check` reads: a
  grant a service needs is declared in the bootstrap first.
- A change to `policy_check.py` reaches `dev` only through an operator's bootstrap apply, which
  uploads it and moves the pinned hash together (runbook, _Re-apply the bootstrap_).
  `expected.json` stays an inline argument under 10,000 characters.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `bootstrap.tftest.hcl` (`infra_apply_runs_on_main_alone_and_policy_check_inline`, `the_buckets_are_never_public_and_the_config_is_read_by_object`); observed run of the step script in the pinned step image: a matching hash ran the evaluator, a mismatch exited 1 before Python                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| S2       | `infra/tests/test_policy_check.py` (`MultiServiceTest`, `IapSettingsTest`, `EvaluateTest`, `GatherTest`); `bootstrap.tftest.hcl` (`audit_logs_cover_what_the_guard_alerts_read`, `iap_answers_no_preflight_unauthenticated_and_a_change_to_its_settings_alerts`, `dev_policy_checker_reads_and_never_administers`, `dev_infra_apply_administers_no_iam_service_account_connection_or_deny_policy`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| S3       | `docs/operations/google-cloud-hosting.md` (_Re-apply the bootstrap_, _Guard alerts and `policy-check`_); live `dev` `infra/bootstrap/` apply (`5 added, 3 changed, 0 destroyed`) and post-apply checks on 2026-12-08: pre-apply IAP read clean; `roadmapsIapPolicyReader` retained all 8 permissions (`getSettings` accepted at `TESTING` per D6); GCS `policy_check.py` SHA-256 matched local; config-bucket IAM conditions isolated `dev-policy-checker` (`policy_check.py`) from `dev-infra-apply` (`dev.tfvars.json` alone); project `allowHttpOptions` read `false`; project `auditConfigs` held `DATA_WRITE` alone for `iap.googleapis.com`; observed `UpdateIapSettings` audit-log `methodName` was `google.cloud.iap.v1.IdentityAwareProxyAdminService.UpdateIapSettings`; live `policy-check-schedule` run succeeded with `/workspace/policy_check.py: OK`, `policy-check: PASS` and zero `cannot read IAP's settings` lines |
