# STY-261: Live `pre-prod` platform CLI proof and clean baseline reset

- **Status**: Proposed — grilled with owner (2026-12-30, R1–R2, with Opus); ready once
  `STY-309` is delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-258](../_archive/EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) (hard),
  [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-270](../_archive/EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md) (hard),
  `STY-309` (hard — custom roles, scoped `_Default` log view, wrapper view query and reset
  runbook on `main`)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §STY-104 / STY-259 amendments, ADR-019
  §Platform operators, §STY-104 / STY-259 & §STY-260 / STY-270 amendments, ADR-020,
  ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Applies `STY-309`'s bootstrap custom roles and scoped `platform-job-stdout` log view plus
`STY-260`'s seven platform operator Cloud Run Jobs to `pre-prod` behind `STY-291`'s
temporary Load Balancer IAP, proves all seven jobs, `infra/scripts/run_platform_job.py`,
negative overrides, Cloud Audit Log `execution_id` attribution and DPIA `--email` capture
using one disposable smoke tenant (zero people, zero real data), verifies origin `200` and
`/invitations/lookup` past IAP in the owner's clean browser, and executes and verifies the
first `pre-prod`-only Cloud SQL clean-empty baseline restore — leaving `pre-prod` empty
with zero standing operator grants. Live Cloud CDN `200`, anonymous `404` and raw-path
proofs move to `STY-310`.

## Scope

Operator- and agent-assisted live `pre-prod` apply and verification under one final
empty-project extension of `STY-121` D17 (_"one synthetic tenant, synthetic invitations
never accepted, zero people, zero real data"_, ending on `STY-261` close with explicit
owner approval before every `terraform apply`, reviewed saved plans, temporary IAM removal
on pause/exit, credential revocation and temp-dir/plan deletion on close, and zero browser
session on the agent host), runbook refinements from live findings, and threat-model
evidence additions to `TM-57`, `TM-58` and `TM-60` (keeping `Mitigated by design` and
never touching `identity-threat-model.md` §7).

## Acceptance criteria

### S1: Baseline pre-check, `STY-309` bootstrap apply and Stage 5 platform jobs apply succeed cleanly (D3, D5, D6)

**Given** `STY-309` merged to `main`, `STY-258`'s after-inventory recorded privately,
`STY-258`'s copied `63b2282e3` production image digest re-scanned fail-closed with Trivy
(`0` fixable `HIGH`/`CRITICAL`), and the owner's explicit zero-real-data waiver for
inherited ancestor IAP/IAM checks (`D6`, deferred to `STY-265` D7 before real data)
**When** the baseline pre-check compares live `pre-prod` against `STY-258`'s
after-inventory (pausing on any difference), `infra/bootstrap-env/` completes `STY-267`'s
documented one-off logging/audit-config imports (`lock_audit_logs = false`, keeping
`audit-logs` unlocked at 30 days) and applies `STY-309`
(`roadmapsPlatformJobRunner`, `roadmapsExecutionReader`, `roadmapsPreProdDatabaseReset`,
`platform-job-stdout` custom view on `_Default` and its empty authoritative
`roles/logging.viewAccessor` binding), and `infra/envs/pre-prod/` applies Stage 5 in one
step with `platform_image` set to the verified `63b2282e3` digest and `purge_image = null`
(`removed-logs.tf` forgets the moved logging addresses without destroying them; re-apply
once only if first-apply Secret Manager IAM propagation lags)
**Then** `roadmaps` VPC confirms `0` `0.0.0.0/0` default routes before and after apply,
all seven `roadmaps-*` Cloud Run v2 Jobs exist with pinned `cloud-sql-server-ca` and
`platform-config` secret versions, `platform-operator-output` has `0` versions and zero
unconditional readers, project-level secret/job-start/log-view checks confirm no
unexpected standing holders, and **every** temporary apply grant (`bootstrap-env` and
Stage 5, including `roles/secretmanager.admin` and `roles/iam.roleAdmin`) is removed and
allowed to propagate before any restricted operator proof starts.

### S2: Conditional job IAM check, ungranted/restricted refusals and early audit-join gate (D8, D9, D10)

**Given** Stage 5 applied and all apply grants removed
**When** the session tests operator access boundaries in separate time-bound windows
**Then** before granting per-job rights, starting a platform job is refused
(`PERMISSION_DENIED`)
**And** conditional Cloud Run Job IAM bindings are tested directly on `pre-prod` (`D9`,
amending `STY-268` S5 item 3 / D10) via Cloud Run's v2 REST API with
`options.requestedPolicyVersion=3` and `etag`: if accepted, the policy is read back at
version 3 and an expired conditional binding is proven refused (not merely accepted); if
Google refuses conditional bindings on Cloud Run Job IAM policies, the session falls back
to session-scoped unconditional per-job bindings removed immediately at clean-up and
verified `0` in S5's after-diff (never project-level `run.jobs.run`)
**And** `roadmapsExecutionReader` is tried on the job first (falling back to project-level
read-only only if per-job binding does not cover `executions.get`/`executions.list`) and
`roles/logging.viewAccessor` is bound on `platform-job-stdout` alone
**And** `roadmaps-disable-person` runs **first** on an unknown UUID via
`infra/scripts/run_platform_job.py` (rolling back cleanly): proving Direct VPC egress on
the `platform` subnet, IAM DB auth, both Secret Manager mounts, zero undocumented Cloud
Run env vars (e.g. `HOSTNAME`; any undocumented var stops for a mid-session defect fix),
`STY-270`'s expected execution labels (`cloud.googleapis.com/location`,
`run.googleapis.com/job`) and log label (`run.googleapis.com/execution_name`), zero Secret
Manager calls with **zero** Secret Manager IAM on the operator, and **immediately**
confirming (`D10`) that the `RunJob` Data Access entry in `audit-logs` names the exact
`execution_id` joined to the invoking IAM principal (a missing or unjoinable
`execution_id` is a hard stop returning to the owner — never satisfied by timestamp
correlation)
**And** the restricted operator identity is proven refused (`PERMISSION_DENIED`) on:
starting `api-migrate`, `run.jobs.update` on a platform job, unscoped `gcloud logging
read` without `--view=platform-job-stdout`, reading `request-logs`, and reading
`audit-logs`.

### S3: End-to-end live proof of all seven platform CLIs, wrapper recovery and IAP-gated origin checks (D1, D4, D7, D11)

**Given** S2 passing and `roadmapsPlatformOutputReader` granted conditionally on
`platform-operator-output` alone only for output-producing job runs (never
`roles/secretmanager.secretVersionManager`, and removed before audit-only proofs)
**When** the operator runs the full zero-real-data proof on one clearly disposable smoke
tenant slug (never `dhcw`) with a clearly synthetic unassigned email inside
`google_allowed_hd` (never emailed or redeemed) and a comma plus Unicode character in
`--name-en`
**Then** all of the following succeed and are recorded privately (zero private
identifiers, tokens or links committed):

- `roadmaps-create-tenant` via `run_platform_job.py` with `--prompt-email` and
  `--flags-file=-`: interrupted once after `Started <execution>` to prove recovery —
  running `roadmaps-invite-admin` refuses cleanly and prints the metadata-only leftover
  enabled-version warning without auto-opening v1, and `--resume <execution>` then
  verifies the payload envelope (`execution_id`, `command`), prints once, destroys v1 and
  leaves zero tokens in Cloud Logging;
- the owner signs in to IAP on the editor host _first_ in their own clean browser (zero
  browser session on the agent host, `D11`), opens the smoke invitation URL (without
  signing in to the API) confirming `POST /api/v1/invitations/lookup` returns `200`, and
  opens `GET /api/v1/public/<smoke-slug>/roadmaps` confirming `200` with the comma and
  Unicode `--name-en` intact and recording the observed `Cache-Control` header (noting
  whether Google-managed IAP alters `public, max-age=300`);
- with **zero** Secret Manager IAM on the operator, `roadmaps-revoke-invitation` succeeds
  and the owner's clean browser confirms `/api/v1/invitations/lookup` flips to `404`;
- `roadmaps-invite-admin` (with `roadmapsPlatformOutputReader` re-granted) writes,
  verifies and destroys v2, followed by a second `roadmaps-revoke-invitation` leaving zero
  open invitations;
- `roadmaps-lookup-person` (valid-UUID zero-match miss and `--tenant-slug <smoke-slug>
--email <synthetic>` zero-match miss) exits refused with `person.not_found` and writes
  no secret version, and `roadmaps-disable-person`, `roadmaps-enable-person` and
  `roadmaps-remove-identity` on an unknown UUID prove IAM DB auth, `EXECUTE`, fail-closed
  refusals and zero Secret Manager IAM.

### S4: Strengthened negative override proofs, `platform` SA read refusal and DPIA `--email` / `creator` audit check (D3, D8, D10)

**Given** S3 complete and all smoke invitations revoked
**When** negative overrides are sent via Cloud Run's v2 REST API (so client-side `gcloud`
checks cannot mask API behaviour) and audit/execution records are inspected
**Then** all of the following are confirmed:

- a `ROADMAPS_*` env override is refused (`settings.invalid`);
- `--args=-c,pass` reaches `argparse` (`platform.invalid_arguments`), never Python `-c`;
- `--tasks=2` paired with `CLOUD_RUN_TASK_COUNT=1` is refused (proving an env override
  cannot defeat the task-count guard), and a validly formed fake `CLOUD_RUN_EXECUTION` on
  `roadmaps-disable-person` (unknown UUID) either fails at Cloud Run or keeps the platform
  execution name in the logged `execution_id` (any override winning over the platform
  value is a **hard stop** reopening `STY-104` D12);
- a short-lived diagnostic Cloud Run job running as the `platform` service account
  attempting to read an already-destroyed version of `platform-operator-output` receives
  `403` `PERMISSION_DENIED` (avoiding `serviceAccountTokenCreator` grants), and the
  diagnostic job is deleted immediately after;
- DPIA findings are recorded for `CHO-149`, `STY-267` S5 and `STY-269`: whether `--email`
  appears in (1) `audit-logs` Data Access `RunJob`, (2) `_Required`
  `cloudaudit.googleapis.com/system_event`, and (3) Cloud Run Execution resource details
  (`overrides`), plus what Execution `creator` reports (noting the same-account caveat if
  applier and operator match); **zero** Cloud Run executions are deleted during `STY-261`
  (`D8`, preserving execution reconciliation for `STY-265` D6).

### S5: `pre-prod`-only clean-empty baseline reset, post-reset verification, clean-up and exception closeout (D1, D2, D5, D7)

**Given** S1–S4 audit-join and DPIA evidence recorded privately and `0` `ENABLED` versions
confirmed in `platform-operator-output`
**When** the operator takes a separate time-bound reset window (`roadmapsPreProdDatabaseReset`,
`roles/run.invoker` on `api-migrate` alone and `roadmapsExecutionReader`, confirming zero
`prod` Cloud SQL grant held), restores `STY-264`'s `europe-west2` clean-empty baseline
backup using the manual runbook `gcloud sql backups restore` command (no `--quiet`, no
wipe script), runs `gcloud run jobs execute api-migrate --wait`, and removes all temporary
grants
**Then** all of the following are verified and recorded privately:

- `roadmaps-disable-person` on an unknown UUID succeeds cleanly post-reset (proving the
  restored `platform` IAM login and `roadmaps_platform` grant without writing an audit
  row);
- a no-op `terraform plan` on `infra/envs/pre-prod/` shows zero unexpected drift (at most
  the known cosmetic `backup_configuration[0].location` diff while automated backups
  remain off until `STY-266`);
- `DISALLOW_DATA_API`, `sslMode = ENCRYPTED_ONLY`, `server_ca_mode =
GOOGLE_MANAGED_INTERNAL_CA`, the six expected Cloud SQL users, private IP and server CA
  match baseline, and `audit-logs` still holds the pre-reset `RunJob` entries at 30-day
  retention;
- the owner's clean browser past IAP confirms `GET /api/v1/public/<smoke-slug>/roadmaps`
  returns `404` immediately (proving the database wipe);
- all temporary grants on `pre-prod` are removed (`0` conditional bindings; `0` per-job
  bindings read back via Cloud Run v2 REST at IAM policy version 3), full before/after
  inventories (IAM, keys, buckets, secrets, jobs, SQL users, VPC routes) match expected
  Stage 5 state, temporary directories and saved plans are deleted, all `gcloud` and ADC
  credentials on the agent host are revoked (closing `STY-121` D17's empty-project
  exception), runbook lessons and _Changes made by hand_ are updated, and `TM-57`,
  `TM-58` and `TM-60` in `docs/analysis/identity-threat-model.md` record `STY-261`'s live
  evidence without promoting to `Mitigated` or touching §7.

## Tests

- Live `pre-prod` operator verification across S1–S5 (Cloud Run v2 REST policy-v3 IAM
  checks, `run_platform_job.py` across all seven jobs and `--resume`, REST negative
  overrides, diagnostic `platform` SA read refusal, `audit-logs` / `_Required` / Execution
  DPIA inspection, manual `gcloud sql backups restore` + `api-migrate --wait` + `terraform
plan` + post-reset `disable-person` & browser `404`, and full before/after inventory
  diff), with only public-safe summaries committed (`infra/AGENTS.md`).
- `pnpm repo:test`, `pnpm test:docs` and `pnpm format:check` (plus `pnpm infra:verify` if
  live findings prompt any Terraform/script/runbook adjustment).

## Decisions

- **D1** (owner, 2026-12-22, with Opus): keep `STY-261` strictly inside `STY-258`'s
  zero-real-data boundary using a disposable smoke tenant (never `dhcw`), pull `STY-258`'s
  deferred live `200` Cloud CDN cache-hit and `?x=1`/`?x=2` proof forward here, and reset
  `pre-prod` back to empty afterwards via `STY-264`'s on-demand `europe-west2` Cloud SQL
  clean-empty baseline backup (`gcloud sql backups restore` + `api:migrate` + `terraform
plan` drift check, guarded by a `pre-prod`-only time-bound custom IAM role and runbook
  commands with no wipe script). Under `ADR-019` _STY-104 / STY-259 amendments_, this
  pre-real-data `pre-prod` restore is an explicit exception to permanent database
  `platform_audit_log` retention for synthetic smoke runs only: GCP Cloud Audit Logs
  remain in `audit-logs` (verified for immediate post-restore availability and configured
  retention), and the privately recorded pre-reset `execution_id` join evidence is the
  lasting record across the reset.
- **D2** (owner, 2026-12-23): amends D1's retirement point. The clean backup and time-limited
  reset role stay until testing on `STY-269`'s temporary tenant ends, then retire before
  `STY-122` creates `dhcw` (`STY-121` D14, `STY-269` D3). `STY-267` now holds the locked
  export D1 names.
- **D3** (owner, 2026-12-23, `STY-260` D5–D8 & `STY-270` D1–D4, with Opus & Astra): amends
  D1 — hard-depend on `STY-270` (`infra/scripts/run_platform_job.py`) beside `STY-260`;
  apply Stage 5 in one step with Terraform-managed `platform-config`; verify the `RunJob`
  audit join in `STY-260`'s dedicated `audit-logs` bucket (plus a `_Required` /
  `system_event` DPIA check); and use a custom list/get/access/destroy Secret Manager role
  rather than `roles/secretmanager.secretVersionManager` (with zero Secret Manager grant
  for audit-only runs).
- **D4** (owner, 2026-12-29; amended 2026-12-30, `STY-258` D12, D15 & `STY-291`, grilling
  R1 #1a & R2 #2a, with Opus): while `STY-291`'s temporary `pre-prod` Load Balancer IAP
  toggle stays active, Cloud CDN cannot be enabled on `public-read`. Split live `200`
  Cloud CDN cache-hit, `?x=1`/`?x=2` normalisation, >5-minute TTL wipe, anonymous `404`
  and `STY-258` D10's four raw-path probes into `STY-310` (which gates `STY-121`'s `prod`
  application stack, `STY-122` and `EPC-028`, never `pre-prod` editor work in `STY-261` or
  `STY-265`–`STY-269`). Here, verify origin `200` (recording any IAP `Cache-Control`
  change), `/invitations/lookup` `200`/`404` and uncached post-reset `404` in the owner's
  clean browser past IAP.
- **D5** (owner, 2026-12-30, grilling R1 #2c, with Opus): extend `STY-121` D17's empty-project
  host-isolation exception one final time through `STY-261` — covering both
  `infra/bootstrap-env/` and `infra/envs/pre-prod/` applies (_"one synthetic tenant,
  synthetic invitations never accepted, zero people, zero real data"_) and ending at
  `STY-261` close (explicit owner approval per apply, reviewed saved plans, temporary IAM
  removed on pause/exit, `gcloud`/ADC credentials revoked and temp dirs/plans deleted on
  close, zero browser session on the agent host, synthetic invitation links revoked and
  database wiped). Extends `STY-265` D6's `CHO-147` review window (two capture deadlines:
  `STY-264` by `2027-01-22`, `STY-258` initial capture by `2027-01-23`, and `STY-261`
  through verified revocation within 30 days, reconciling `AccessSecretVersion` on
  `google-client-secret` and `platform-operator-output` plus every Cloud Run job execution)
  with a single `google-client-secret` rotation on an isolated host before `STY-265` /
  real data.
- **D6** (owner, 2026-12-30, grilling R1 #3a, with Opus): accept a zero-real-data waiver for
  `STY-261` alone on inherited folder/organisation IAP (`allowHttpOptions`) and IAM
  (platform job start/update, platform secret readers/adders) runbook stop conditions that
  return `PERMISSION_DENIED` to a project-scoped operator; extend `STY-265` D7's mandatory
  pre-real-data platform-team checklist to cover all of them plus `restoreBackup` and
  `logging.views.access`.
- **D7** (owner, 2026-12-30, grilling R1 #4a & R2 #2a, #3a, with Opus): split `STY-309`
  ahead of `STY-261` (hard dependency) to declare `roadmapsPlatformJobRunner`,
  `roadmapsExecutionReader`, `pre-prod`-only `roadmapsPreProdDatabaseReset`, and the
  `_Default` `platform-job-stdout` custom log view (verified live in `dev` with a flat
  anchored RE2 filter) in `infra/bootstrap-env/`, plus the `run_platform_job.py` view
  update and manual reset / REST policy-v3 runbook updates.
- **D8** (owner, 2026-12-30, grilling R1 #5a, with Opus): keep `run.executions.delete`
  strictly out of routine operator roles, delete zero Cloud Run executions during
  `STY-261` (synthetic email; preserves `STY-265` D6 execution reconciliation), and settle
  real-data execution cleanup in `STY-269` (ahead of real tester emails) and `CHO-149`
  (for `prod` DPIA).
- **D9** (owner, 2026-12-30, grilling R1 #6a, with Opus): run `STY-268` S5 item 3
  (conditional Cloud Run Job IAM bindings, via Cloud Run's v2 REST API at IAM policy
  version 3) directly on `pre-prod` during `STY-261` (amending `STY-268` D10), proving an
  expired binding is refused if accepted; if Google refuses conditional bindings on Cloud
  Run Jobs, accept session-scoped unconditional per-job bindings removed at clean-up and
  verified `0` in S5's after-diff.
- **D10** (owner, 2026-12-30, grilling R1 #7a, with Opus): a `RunJob` Data Access entry in
  `audit-logs` that does not name the exact `execution_id` is a hard stop returning to the
  owner — never accept timestamp correlation as proof of `TM-58`.
- **D11** (owner, 2026-12-30, grilling R2 #1a, with Opus): lift the temporary-IAP runbook's
  zero-invitation restriction for `STY-261`'s synthetic invitations (and real `STY-269`
  testers once `STY-265`–`STY-268` pass), requiring signing in to IAP on the editor host
  _before_ opening any invitation link so IAP never redirects the fragment token to Google
  sign-in; owner confirms this is not material to the 2026-12-15 Phase 1 cyber sign-off.
- **D12** (agent, 2026-12-30, grilling R1–R2, with Opus): reuse `STY-258`'s `63b2282e3`
  digest (zero API changes since `63b2282e3`, re-scanned before apply); drop
  `CLOUD_RUN_JOB` from the stop-condition matrix (since `launch.py` checks presence alone
  and never logs it) and strengthen `CLOUD_RUN_TASK_COUNT` by pairing `--tasks=2` with
  `CLOUD_RUN_TASK_COUNT=1` over REST; run `disable-person` unknown-UUID first to catch any
  undocumented Cloud Run env var and prove S2's audit join before creating the smoke
  tenant; keep `TM-57`, `TM-58` and `TM-60` at `Mitigated by design` while `STY-267`,
  `STY-268` and `STY-122` remain open.

## Starting point

Audited at `22fc2f3a0`:

- `pre-prod` is live at Stage 4 (`STY-258`) behind `STY-291` temporary IAP with
  `api-migrate`, `roadmaps` and `roadmaps-public` running the verified `63b2282e3` digest
  (carrying `STY-104`, `STY-263`, `STY-259`, `DEF-086`), `0` `0.0.0.0/0` VPC routes
  (`STY-264` D9), `audit-logs` live (`run.googleapis.com` `DATA_WRITE`), and `STY-264`'s
  clean-empty `europe-west2` baseline backup intact.
- `STY-267`'s code half (`97624fd9b`) already moved `audit-logs`, `request-logs` and the
  five Data Access audit configs into `infra/bootstrap-env/` (with `removed-logs.tf` /
  `removed-request-logs.tf` preventing destruction on `envs/pre-prod` apply and
  `purge_image = null` keeping Stage 6 off until `STY-267` S5), so S1's
  `infra/bootstrap-env/` apply runs `STY-267`'s documented imports first with
  `lock_audit_logs = false` (keeping `audit-logs` unlocked at 30 days).
- `tenants.py` and `invitations.py` enforce `is_invitable` against `google_allowed_hd`, so
  the synthetic unassigned smoke email must sit inside `google_allowed_hd` (never emailed,
  never redeemed, never committed).
- `GET /api/v1/public/{tenantSlug}/roadmaps` returns `tenant.name.en`, so passing a comma
  and Unicode character in `--name-en` proves `--flags-file=-` end to end without opening
  Cloud SQL Data API (`--reason` is not exposed by any HTTP endpoint).
- `gcloud run jobs get-iam-policy` (`595.0.0`) does not request IAM policy version 3; S2
  and S5 read and write job policies via Cloud Run's v2 REST API with
  `options.requestedPolicyVersion=3` and `etag`.

## Out of scope

- Terraform custom roles, `_Default` `platform-job-stdout` log view, wrapper view query
  and runbook prep (`STY-309`).
- Retiring `STY-291` temporary IAP, `prod` invocation policy decision, live Cloud CDN
  `200` cache-hit / `?x=1`/`?x=2` / >5m TTL wipe proofs, anonymous `404` and `STY-258`
  D10's four raw-path probes (`STY-310`).
- Real staff Google sign-in and execution-cleanup decision for real emails (`STY-269`),
  live person-command success / `dhcw` creation / `prod` rollout (`STY-122`), and formal
  Phase 1 DPIA input pack (`CHO-149`).
