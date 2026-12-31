# STY-312: `pre-prod` guard rails, bounded `terraform apply`, budget alerts and `prod` initial bootstrap

- **Status**: In progress — S1–S3, S5 runbook and S6 offline code, Terraform and tests
  delivered on `feat/sty-312-pre-prod-guard-rails-bounded-apply`; S4–S6 live `pre-prod`
  and `prod` bootstrap/proofs await `STY-261` and an isolated operator session
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard),
  [STY-255](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  [STY-258](../_archive/EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) (hard),
  `STY-261` (hard for the live half)
- **Binding ADRs**: ADR-021, ADR-018 §EPC-023 amendments, ADR-019 §Platform operators,
  ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Adds `pre-prod`'s automated `policy-check` (6-hour schedule, zero org-policy waivers,
per-backend IAP checks using GA `roles/iap.viewer`), the first version of the reusable
`security-alerts` module (IAM, DNS, IAP, approval/trigger and Cloud SQL backup/PITR
alerts), bounded `terraform apply` identities (`pre-prod-infra-apply` and `prod-infra-apply`
without `restoreBackup` or secret-IAM admin), budget alerts, and `prod`'s initial
`infra/bootstrap-env/` apply and bounded `infra/dns/` re-apply. Promotion lives in
`STY-265`, editor egress in `STY-314`, and the pre-real-data access review in `STY-313`.

## Scope

Generalising `policy_check.py` into shared plus environment-specific checks wired into
`infra/bootstrap-env/` (with zero `waived_org_policies`), extracting the reusable
`infra/modules/security-alerts/` module (extended by `STY-268`), moving
`iap.googleapis.com`, its `DATA_WRITE` audit config, and the `google-client-secret` /
`platform-operator-output` secret containers and IAM bindings into `infra/bootstrap-env/`
(using `removed { destroy = false }`), declaring bounded `infra-apply` SAs and custom
roles, enabling missing bootstrap APIs (`cloudbuild`, `pubsub`, `monitoring`), adding
budget alerts, updating `docs/operations/google-cloud-hosting.md` and
`docs/analysis/identity-threat-model.md` (`TM-63`), and running live isolated-host
verification on `pre-prod` and `prod`.

## Acceptance criteria

### S1: Shared fail-closed `policy-check` runs every 6 hours in `infra/bootstrap-env/` with zero waivers and GA `roles/iap.viewer` (D1, D2, D3)

**Given** `infra/bootstrap/policy-check/policy_check.py` refactored into shared checks plus
environment-specific profiles (`dev` loopback/sidecar checks kept separate from
`pre-prod`/`prod` single-container edge checks) and `infra/bootstrap-env/`
**When** `pnpm infra:verify` runs and `infra/bootstrap-env/` is applied
**Then** `infra/bootstrap-env/` enables `cloudbuild.googleapis.com`,
`pubsub.googleapis.com` and `monitoring.googleapis.com`, uploads `policy_check.py` to the
config bucket with inline `filesha256` verification (matching `dev`), and runs
`policy-check-schedule` every **6 hours** (matching `STY-268` S3's 23.5-hour absence-alert
window) under `<env>-policy-checker` holding `roles/iam.securityReviewer`, predefined GA
**`roles/iap.viewer`** (settling `STY-121` D7 with zero `TESTING` custom-role permissions;
`policy-check` asserts `roles/iap.viewer`'s exact permission set so any later addition by
Google fails closed), `roles/cloudbuild.builds.viewer`, `roles/run.viewer`,
`roles/orgpolicy.policyViewer`, `roles/compute.viewer` (for backend-service, URL-map and
Cloud Armor inspection where `securityReviewer` lacks read access), `roles/pubsub.viewer`
(for topic IAM inspection) and `roles/logging.logWriter`
**And** `policy-check` takes **zero `waived_org_policies`** (`STY-121` D6), enforces every
constraint in `infra/org-policies.json` for `var.environment`, forbids user-managed service
account keys, compares **complete Cloud Build trigger definitions** (including
`approvalConfig.approvalRequired`, since `cloudbuild.builds.create` covers trigger edits),
carries `policy_check.py`'s full watched-permission allow-list (`actAs`, `getAccessToken`,
`getOpenIdToken`, `signBlob`, `signJwt`, `implicitDelegation`,
`serviceAccountKeys.create`, `run.routes.invoke`, `iap.webServiceVersions.accessViaIAP`,
plus Cloud SQL backup-exfiltration permissions `cloudsql.backupRuns.get`,
`cloudsql.instances.clone` and `cloudsql.instances.export`) across project **and
per-service-account** IAM policies for every deployer, checker, `infra-apply` and workload
SA (admitting S3's time-limited `getAccessToken` impersonation binding **only** for the
declared operator member with a maximum **2-hour (`7200s`)** expiry, refusing any longer
or permanent binding), and asserts exact `roles/pubsub.publisher` bindings on
`promote-check-start` and `promote-deploy-wake` once `STY-265` declares them
**And** `policy-check` supports an explicit **`app_deployed` mode**:

- **`app_deployed = false`** (used for `prod`'s initial bootstrap in S4 until `STY-121`
  stands up `prod`'s application stack): expected Cloud Run services, jobs and load-balancer
  backends are empty, failing closed on any unexpected Cloud Run service, Cloud Build
  trigger or backend service;
- **`app_deployed = true`** (used in `pre-prod` now and in `prod` from `STY-121`): asserts
  single-container Cloud Run services (`ROADMAPS_ENV` unset or `production`, no
  `ROADMAPS_LOCAL_MOCK_OIDC_URL`, `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER`,
  `default_uri_disabled = true`, no unexpected Cloud Run invokers including inherited
  project grants) and checks IAP via a **per-backend set** (`iap_backends`, e.g.
  `["editor", "public-read"]`, `["editor"]` or `[]`) plus an explicit expected invocation
  mode when a backend has IAP off (never assuming `invoker_iam_disabled = true`, preserving
  `STY-310` Path B and staged retirement):
  - `deny` backend always has IAP **off** and remains the URL map's default backend;
  - every backend in `iap_backends` has `iap.enabled == true`, empty `iap.oauth2ClientId`
    (Google's managed client), Cloud CDN **off**, Cloud Run invoker check **on** with the
    exact project IAP service agent alone, and exact listed IAP accessors with zero
    unexpected accessors at project, `iap_web`, compute or backend level;
  - Cloud Armor policies are attached to all three backends (`editor`, `public-read`,
    `deny`);
  - full minimal IAP settings at project, `iap_web`, compute and backend levels assert
    `allowHttpOptions = false` and **no `gcipSettings`** external-identity override.

### S2: First version of `infra/modules/security-alerts/` protects `pre-prod` and `prod` with permanent IAP logging and backup/PITR alerts (D1, D2)

**Given** the reusable `infra/modules/security-alerts/` Terraform module instantiated in
`infra/bootstrap-env/` for both `pre-prod` and `prod` (avoiding throwaway alerts; `STY-268`
adds the wider sign-in, operator, PAM and missed-run rules to this same module)
**When** `pnpm infra:verify` runs
**Then** `iap.googleapis.com` enablement, its `DATA_WRITE` audit configuration (moved from
`infra/envs/pre-prod/edge.tf` in the same change using `removed { destroy = false }`) and
IAP tamper alerts stay **permanently enabled** in both `pre-prod` and `prod` regardless of
`iap_backends` (so turning IAP off never disables the log or alert that catches tampering)
**And** the module declares split log-matched guard alerts (private notification channel
addresses, zero addresses in committed files) covering:

- project IAM (`SetIamPolicy`), **service-account IAM (`iam.googleapis.com`
  `SetIamPolicy`)**, **Pub/Sub topic IAM (`pubsub.googleapis.com` `SetIamPolicy`)**,
  custom-role updates (`UpdateRole`) and service-account key creation/upload;
- Cloud DNS zone and record-set changes;
- Cloud Build trigger edits/deletions (including approval-setting changes) and failed
  `policy-check` runs;
- IAP tampering (`UpdateIapSettings`, backend-service `iap.enabled` updates, IAP backend
  `SetIamPolicy`, and `iap.googleapis.com` `DisableService`);
- Cloud SQL backup, exfiltration and recovery tampering (failed automated backups, deleted
  backups, `restoreBackup`, `instances.clone`, `instances.export`, unexpected Cloud SQL
  instance creation, and PITR disabled).

### S3: Bounded `infra-apply` SAs separate `pre-prod` and `prod` and eliminate standing `secretmanager.admin` and `restoreBackup` (D4)

**Given** `infra/bootstrap-env/` and `infra/envs/pre-prod/`
**When** `pnpm infra:verify` runs and documented state moves complete
**Then** `infra/bootstrap-env/` owns the `google-client-secret` and
`platform-operator-output` secret containers and their authoritative reader/writer IAM
bindings (moved from `infra/envs/pre-prod/secrets.tf` and `infra/modules/platform-operator/`
via `removed { destroy = false }`, never storing any secret value in state) so the
environment apply identity holds zero `secretmanager.secrets.setIamPolicy` or
`versions.access` on either secret
**And** `infra/bootstrap-env/` declares two environment-specific apply identities:

- **`pre-prod-infra-apply`** holding:
  - a custom Cloud SQL Terraform role **excluding** `cloudsql.instances.restoreBackup`,
    `cloudsql.backupRuns.delete` and `cloudsql.instances.delete` (preserving `STY-269` step
    7's zero-standing-`restoreBackup` invariant);
  - a custom Secret Manager role scoped to `platform-config` and `cloud-sql-server-ca`
    alone (`secretmanager.versions.add`, `get`, `destroy`, `access` plus `secrets.get` for
    clean drift detection; zero access to `google-client-secret` or
    `platform-operator-output`);
  - `roles/iam.serviceAccountUser` on the workload accounts it attaches (`editor-runtime`,
    `public-runtime`, `migrate`, `platform`, `purge`, `output-cleanup`, `scheduler`) and
    zero `roles/logging.admin` (`STY-267` D8);
  - `roles/storage.objectAdmin` on `$PROJECT_ID-pre-prod-state` and read-only on
    `$PROJECT_ID-config/pre-prod.tfvars.json` alone (**zero** access to
    `$PROJECT_ID-bootstrap-state`, preventing any read or mutation of `bootstrap/` state);
  - interim `roles/resourcemanager.projectIamAdmin` (with an advisory IAM `hasOnly([...])`
    allow-list condition naming at most 10 constant predefined roles and zero custom roles
    while `roleAdmin` is held) and `roles/iam.roleAdmin` **only** until `STY-268` moves the
    remaining IAM and custom-role resources into `infra/bootstrap-env/` — explicitly
    documenting here and in `TM-63` that airtight `restoreBackup` and secret-IAM bounds
    take full effect once `STY-268` drops those interim roles;
- **`prod-infra-apply`** holding **zero** `projectIamAdmin` and **zero** `roleAdmin` from
  day 1 (scoped solely to `roles/dns.admin`, `roles/orgpolicy.policyViewer`,
  `roles/serviceusage.serviceUsageConsumer`, and GCS object mutations conditioned strictly
  to the **`dns/` prefix** of `$PROJECT_ID-bootstrap-state` — with separate scoped list
  permission and **zero** read or write access to `bootstrap/` state — for bounded
  `infra/dns/` re-applies until `STY-121` adds `prod`'s application resources after
  `STY-268`'s PAM boundary is live);

**And** `infra/bootstrap-env/` declares a custom impersonation role holding
`iam.serviceAccounts.getAccessToken` alone (narrower than
`roles/iam.serviceAccountTokenCreator`, which also permits signing), granted only via
time-limited conditional bindings (moved into PAM in `STY-268`) from an isolated `STY-121`
D2 host against a clean `main` commit with a reviewed saved plan
**And** the runbook sets both `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` and
`CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT` (so `infra/scripts/effective-org-policy.sh`'s
`gcloud` call impersonates too), names each state bucket's readers/writers, and
`docs/analysis/identity-threat-model.md` `TM-63` records the owner-accepted residual risk
that `pre-prod-infra-apply` can technically bypass the promotion gate and indirectly read
`google-client-secret` via `run.admin` + `actAs` on `editor-runtime` (bounded by
isolated-host JIT/PAM, reviewed saved plans on `main` and alerts), alongside the owner's
temporary standing `projectIamAdmin` in `pre-prod` until `STY-269`.

### S4: `prod`'s initial `infra/bootstrap-env/` apply and bounded `infra/dns/` re-apply succeed (D1, D4)

**Given** `prod`'s delegated Cloud DNS zone and state bucket from `STY-240`
**When** the operator runs the isolated-host `prod` bootstrap session
**Then** `infra/bootstrap-env/` imports `prod`'s existing `$PROJECT_ID-bootstrap-state`
bucket without disturbing prefix `dns`, enables the required APIs, provisions `prod`'s
`policy-check` in **`app_deployed = false`** bootstrap-only mode, S2 security alerts
(covering IAM, SA IAM, DNS, IAP and backup/exfiltration/recovery tampering), and
`prod-infra-apply` (zero `projectIamAdmin`/`roleAdmin`, zero `bootstrap/` state access),
and proves a clean bounded `terraform plan` of `infra/dns/` under `prod-infra-apply` plus
a live refused read of `bootstrap/default.tfstate` (striking `prod` in _Changes made by
hand_ once imported).

### S5: Budget alerts active in `pre-prod` and `prod` (D5)

**Given** `pre-prod` and `prod`
**When** budget alerts are configured (amounts and billing IDs strictly private, never in
committed files)
**Then** a minimal project-level custom role holding `billing.resourcebudgets.write` is
tried first (avoiding `roles/owner` or `roles/editor`); if DHCW's billing hierarchy refuses
project-level budget creation, the operator records the out-of-band DHCW billing-team
budget request and confirmation privately and documents the step in the runbook.

### S6: Live isolated-host proof and unit/Terraform tests pass (D1–D5)

**Given** `STY-121` D2 host isolation enforced as an **entry gate** before live work starts
**When** `pnpm infra:verify`, `pnpm repo:test`, `pnpm test:docs` and the live `pre-prod`
and `prod` checks run
**Then** Python unit tests (`infra/tests/test_policy_check.py`) and mocked `terraform test`
suites prove zero waived policies, `app_deployed = false` vs `true` modes (refusing
unexpected resources in both), per-backend IAP checks, GA `roles/iap.viewer` exact
permission-set assertion, `gcipSettings` refusal, `deny` backend **IAP-on** refusal,
watched-permission project and per-SA IAM checks (including `getOpenIdToken`, Cloud SQL
backup-exfiltration permissions and <=2h bounded-expiry declared impersonation), full
trigger-definition diffing, custom Cloud SQL role excluding `restoreBackup`/deletes,
secret boundary isolation, advisory `hasOnly([...])` condition on `pre-prod-infra-apply`,
zero `projectIamAdmin`/`roleAdmin` on `prod-infra-apply`, zero `bootstrap/` state prefix
access for either `<env>-infra-apply` SA, and impersonation role bounds
**And** live `policy-check` passes in both `pre-prod` (`app_deployed = true`) and `prod`
(`app_deployed = false`), a synthetic IAM/DNS alert check confirms delivery, and
before/after inventories confirm zero lingering temporary grants.

## Tests

- Direct-data Python unit tests in `infra/tests/test_policy_check.py` covering shared and
  `pre-prod`/`prod` checks (`app_deployed` modes, per-backend IAP, `roles/iap.viewer`
  permission set, `gcipSettings`, `deny` backend IAP-on refusal, watched project/SA IAM +
  bounded impersonation, Pub/Sub topic publishers, trigger `approvalRequired`, zero
  waivers).
- Mocked `terraform test` suites in `infra/bootstrap-env/tests/`,
  `infra/modules/security-alerts/tests/` and `infra/envs/pre-prod/tests/`.
- Live isolated-host verification on `pre-prod` and `prod` (S4–S6).

## Decisions

- **D1** (owner, 2026-12-30, `STY-265` grilling R1 #12, with Opus): split `pre-prod` guard
  rails, `policy-check`, first version of `security-alerts`, bounded `infra-apply`, budget
  alerts and `prod`'s initial `infra/bootstrap-env/` + bounded `infra/dns/` out of `STY-265`
  here, ahead of `STY-266`, `STY-265` and `STY-268`. Host isolation (`STY-121` D2) is an
  entry gate for live work here.
- **D2** (owner, 2026-12-30, `STY-265` grilling R2 #2 & #3, with Opus): settle `STY-121` D7
  by granting `policy-check` Google's predefined GA `roles/iap.viewer` (zero `TESTING`
  custom roles); model IAP as a per-backend set (`iap_backends`) plus explicit invocation
  mode when off (never assuming `invoker_iam_disabled = true`, respecting `STY-310` Path
  B); keep `iap.googleapis.com`, `DATA_WRITE` audit logging and IAP tamper alerts
  permanently on in both `pre-prod` and `prod`.
- **D3** (agent, 2026-12-30, with Opus & Fable): check full minimal IAP settings (forbidding
  `gcipSettings`), `deny` backend IAP-off/default, Google-managed OAuth client, CDN-off on
  IAP backends, Cloud Armor on all three backends, full Cloud Build trigger definitions
  (`approvalRequired`), `roles/iap.viewer`'s exact permission set, project + per-SA watched
  IAM (admitting bounded-expiry declared impersonation), Pub/Sub topic publishers, and
  explicit `app_deployed = false` mode for `prod`'s initial bootstrap; add SA/Pub/Sub
  `SetIamPolicy` and Cloud SQL backup-failure/delete/PITR-disabled alerts here and in
  `STY-268`.
- **D4** (owner, 2026-12-30, `STY-265` grilling R1 #9, with Opus): bound `terraform apply`
  via dedicated `<env>-infra-apply` SAs impersonated through a custom
  `iam.serviceAccounts.getAccessToken` role (moved into `STY-268` PAM), using a custom
  Cloud SQL role without `restoreBackup`/deletes and moving `google-client-secret` and
  `platform-operator-output` shells/IAM into `infra/bootstrap-env/` (`prod-infra-apply`
  never holds `projectIamAdmin`/`roleAdmin`; `pre-prod-infra-apply`'s interim
  `projectIamAdmin`/`roleAdmin` drops in `STY-268`, completing airtight isolation); accept
  in `TM-63` the residual risk that `pre-prod-infra-apply` can bypass promotion and
  indirectly read `google-client-secret` via `run.admin` + `editor-runtime` `actAs`.
- **D5** (owner, 2026-12-30, `STY-265` grilling R1 #12, with Opus): try a minimal
  project-level custom role with `billing.resourcebudgets.write` for budget alerts before
  falling back to an out-of-band DHCW billing-team step.

## Starting point

Audited at `8083a6fed`:

- `gcloud iam roles describe roles/iap.viewer` confirms `stage: GA` with 10 permissions:
  the five `iap.*.getSettings` permissions (`projects`, `web`, `webTypes`, `webServices`,
  `webServiceVersions`) plus `iap.resources.egressViaIAP`, `iap.tunnelDestGroups.get`,
  `iap.tunnelDestGroups.list`, `resourcemanager.projects.get` and
  `resourcemanager.projects.list` — S1 asserts this exact set so any later addition by
  Google surfaces immediately.
- `infra/envs/pre-prod/edge.tf` currently owns `google_project_service.iap` and
  `google_project_iam_audit_config.iap`; moving them to `infra/bootstrap-env/` requires
  `removed { destroy = false }` in `edge.tf` and Terraform imports in `bootstrap-env` so
  neither stack destroys them.
- `infra/scripts/effective-org-policy.sh` calls `gcloud org-policies describe` directly
  when `gcloud` is present, so operator impersonation requires both
  `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` and `CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT`.
- `infra/bootstrap-env/apis.tf` does not yet enable `cloudbuild.googleapis.com`,
  `pubsub.googleapis.com` or `monitoring.googleapis.com`.

## Out of scope

- `pre-prod` promotion pipeline and owner approval (`STY-265`).
- Wider sign-in, operator, PAM and missed-run alerts plus PAM entitlements (`STY-268`).
- Pre-real-data access review, `google-client-secret` rotation and rolling `CHO-147`
  audit-log reconciliation (`STY-313`).
- Editor outbound egress via Private Google Access (`STY-314`).
- Strict allow-listing of all non-service-account project IAM bindings (`CHO-115`).

## Delivery

- **Code, Terraform, tests and runbook (`feat/sty-312-pre-prod-guard-rails-bounded-apply`)**:
  - S1: Refactored `infra/bootstrap/policy-check/policy_check.py` into shared checks plus
    `dev` and `edge` (`pre-prod`/`prod`) profiles and wired 6-hourly `policy-check-schedule`
    into `infra/bootstrap-env/` (`cloudbuild`, `pubsub`, `monitoring` and permanent `iap`
    APIs; zero `waived_org_policies`; GA `roles/iap.viewer` exact 10-permission assertion;
    `app_deployed = false|true` modes; per-backend `iap_backends` + explicit
    `non_iap_invocation_mode`; minimal IAP settings refusing `gcipSettings` and
    external-identity overrides; `deny` backend IAP-off/default; Cloud Armor on all three
    backends; complete Cloud Build trigger definition diffing including `approvalRequired`;
    project and per-SA watched IAM including Cloud SQL backup-exfiltration permissions and
    `<= 2h` declared `getAccessToken` impersonation; Pub/Sub topic publisher checks).
  - S2: Added reusable `infra/modules/security-alerts/` (11 split log-matched guard alerts
    with private email notification channels) instantiated in `infra/bootstrap-env/` for
    both `pre-prod` and `prod`, and moved `iap.googleapis.com` and its `DATA_WRITE` audit
    config out of `infra/envs/pre-prod/edge.tf` via `removed { destroy = false }`.
  - S3 & S5 docs: Moved all four empty secret shells (`cloud-sql-server-ca`,
    `google-client-secret`, `platform-config`, `platform-operator-output`), the
    authoritative confidential-secret IAM bindings, `roadmapsPlatformOutputReader` and the
    `platform`/`purge` service accounts into `infra/bootstrap-env/` (using a `moved` block
    for `cloud-sql-server-ca`'s reader binding plus `removed { destroy = false }` in
    `infra/envs/pre-prod/` and `infra/modules/platform-operator/`); declared bounded
    `pre-prod-infra-apply` (custom Cloud SQL role excluding `restoreBackup`/deletes/
    exfiltration, conditional custom Secret Manager role scoped to `platform-config` and
    `cloud-sql-server-ca` holding `secrets.get`/`getIamPolicy`/`setIamPolicy` and
    `versions.access`/`add`/`destroy`/`get`/`list` for version updates and reader bindings
    with zero `secrets.create`/`update`, 7 workload `serviceAccountUser` bindings, interim
    advisory `hasOnly(['roles/cloudsql.instanceUser'])` `projectIamAdmin` + `roleAdmin`
    until `STY-268`, zero `bootstrap-state` access), `prod-infra-apply` (zero
    `projectIamAdmin`/`roleAdmin`, `dns/` prefix state + list-only `roadmapsDnsStateLister`),
    and `roadmapsInfraApplyImpersonator` (`iam.serviceAccounts.getAccessToken` alone);
    updated `docs/operations/google-cloud-hosting.md` (both
    `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` and `CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT`,
    state/config bucket matrix, state moves including the `hashicorp/google` 8.12.0
    `google_logging_project_bucket_config` importer workaround, and S5 budget-alert steps)
    and `docs/analysis/identity-threat-model.md` (`TM-63`).
  - S6 offline verification: Direct-data Python unit tests in
    `infra/tests/test_policy_check.py` and mocked `terraform test` suites in
    `infra/modules/security-alerts/tests/`, `infra/bootstrap-env/tests/`,
    `infra/envs/pre-prod/tests/` and `infra/modules/platform-operator/tests/`.
- **Remaining before closing (`Done`)**: live isolated-host `pre-prod` state moves and
  applies (**prefer finishing `STY-261` before merging this PR**; if merged ahead of
  `STY-261`, run the documented _Move IAP, secret shells and operational accounts into
  `infra/bootstrap-env/`_ import sequence and supply `alert_emails` plus Stage 5's 8-job
  `expected_jobs` before applying `infra/bootstrap-env/` from `main`), `prod` initial
  `infra/bootstrap-env/` apply and bounded `infra/dns/` + refused-read proof (S4), live
  budget alerts (S5), live `policy-check`
  (confirming real `triggers.get` shape, conditional SA `getIamPolicy` v3 read-back with
  `?options.requestedPolicyVersion=3` and empty POST body, and IAP `:iapSettings` shape) /
  synthetic project IAM + SA IAM + DNS alert / automated-backup & PITR-disabled log-shape /
  inventory proofs (S6), and re-applying `infra/bootstrap/` in `dev` so `dev` picks up the
  updated shared `policy_check.py` (including the three Cloud SQL backup-exfiltration
  watched permissions). Owner follow-up option noted in review: because
  `roadmapsPlatformOutputReader` moved into `infra/bootstrap-env/`, no custom role remains
  in `infra/envs/pre-prod/` — `roles/iam.roleAdmin` on `pre-prod-infra-apply` is kept
  per D4 until `STY-268`, or can be dropped earlier if the owner prefers. Note:
  `policy_check.py` stays one self-contained stdlib file so both bootstrap stacks upload
  and `filesha256`-verify a single object; if `STY-265`/`STY-268` warrant splitting it
  into a package later, record that as a follow-up chore.
