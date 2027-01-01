# STY-261: Live `pre-prod` platform CLI proof and clean baseline reset

- **Status**: Done — live `pre-prod` apply, all seven CLIs, negative overrides, DPIA/audit
  checks and clean-empty baseline reset proven
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-258](./STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) (hard),
  [STY-260](./STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-270](./STY-270-platform-operator-cloud-run-job-python-wrapper.md) (hard),
  [STY-309](./STY-309-platform-operator-custom-roles-scoped-log-view-and-reset-runbook.md) (hard — custom roles, scoped `_Default` log view, wrapper view query and reset
  runbook on `main`),
  [DEF-092](../defects/DEF-092-hosted-platform-jobs-reject-cloud-run-gen2-pwd-env-var.md) (hard — `platform_image` must include the Cloud Run Gen 2 `PWD` fix)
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
and credential revocation on pause or close, temp-dir/plan deletion on close, and zero
browser session on the agent host), runbook refinements from live findings, and
threat-model evidence additions to `TM-57`, `TM-58` and `TM-60` (keeping `Mitigated by
design` and never touching `identity-threat-model.md` §7).

## Acceptance criteria

### S1: Baseline pre-check, `STY-309` bootstrap apply and Stage 5 platform jobs apply succeed cleanly (D3, D5, D6, D12)

**Given** `STY-309` delivered on `main`, `STY-258`'s after-inventory recorded privately,
`STY-258`'s deployed Stage 4 `63b2282e3` digest re-scanned fail-closed with Trivy (`0`
fixable `HIGH`/`CRITICAL`; or a newly verified `>= 97624fd9b` digest if the owner chooses
to promote one), and the owner's explicit zero-real-data waiver for inherited ancestor
IAP/IAM checks (`D6`, deferred to `STY-265` D7 before real data)
**When** the baseline pre-check compares live `pre-prod` against `STY-258`'s
after-inventory (pausing on any difference), confirms `pre-prod`'s `_Default` log bucket
lives at `location = "global"`, `infra/bootstrap-env/` completes `STY-267`'s documented
one-off logging/audit-config imports (`lock_audit_logs = false`, keeping `audit-logs`
unlocked at 30 days) and applies `STY-309` (`roadmapsPlatformJobRunner`,
`roadmapsExecutionReader`, `roadmapsPreProdDatabaseReset`, `platform-job-stdout` custom
view on `_Default` and its empty authoritative `roles/logging.viewAccessor` binding), and
`infra/envs/pre-prod/` applies Stage 5 in one step with `platform_image` set to the
verified digest and `purge_image = null` (`removed-logs.tf` forgets the moved logging
addresses without destroying them; re-apply once only if first-apply Secret Manager IAM
propagation lags)
**Then** `roadmaps` VPC confirms `0` `0.0.0.0/0` default routes before and after apply,
all seven `roadmaps-*` Cloud Run v2 Jobs exist with pinned `cloud-sql-server-ca` and
`platform-config` secret versions, `platform-operator-output` has `0` versions and zero
unconditional readers, project-level secret/job-start/log-view checks confirm no
unexpected standing holders, and **every** temporary apply grant (`bootstrap-env` and
Stage 5, including `roles/secretmanager.admin`, `roles/iam.roleAdmin` and
`roles/run.admin`) is removed and allowed to propagate before any restricted operator
proof starts.

### S2: Conditional job IAM check, ungranted/restricted refusals, log-view exclusion and early audit-join gate (D8, D9, D10)

**Given** Stage 5 applied and all apply grants removed
**When** the session tests operator access boundaries in separate time-bound windows
(taking brief time-bound `roles/run.admin` only during per-job IAM grant/revoke steps,
then removing it and confirming via `testIamPermissions` that zero `run.jobs.update`,
`run.jobs.setIamPolicy` or `run.executions.delete` remain before every restricted proof;
passing every REST bearer token via a `0600` temp header file `-H @"$d/header"`, never in
`curl` argv)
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
`audit-logs`
**And** querying through `--bucket=_Default --location=global --view=platform-job-stdout`
as the restricted operator returns `0` entries for `api-migrate`,
`log_id("run.googleapis.com/stderr")` and the `roadmaps` Cloud Run service while a brief
admin read confirms those excluded log classes exist in `_Default`.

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
  verifies the payload envelope (`execution_id`, `command`), prints once, destroys v1,
  leaves zero tokens in Cloud Logging, and records the committed `platform.tenant_created`
  event's `execution_id` joined to its matching `RunJob` IAM principal in `audit-logs`
  before S5's reset (so both refused and committed executions are proven joined);
- the owner completes a **fresh IAP sign-in** on the editor host immediately before
  opening the smoke invitation URL in their own clean browser (zero browser session on the
  agent host, `D11`), confirming `POST /api/v1/invitations/lookup` returns `200` (without
  signing in to the API), and opens `GET /api/v1/public/<smoke-slug>/roadmaps` confirming
  `200` with the comma and Unicode `--name-en` intact and recording the observed
  `Cache-Control` header (noting whether Google-managed IAP alters `public, max-age=300`);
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
**When** negative overrides are sent via Cloud Run's v2 REST API (using `-H @"$d/header"`,
so client-side `gcloud` checks cannot mask API behaviour and bearer tokens stay out of
argv) and audit/execution records are inspected
**Then** all of the following are confirmed:

- a `ROADMAPS_*` env override is refused (`settings.invalid`);
- `--args=-c,pass` reaches `argparse` (`platform.invalid_arguments`), never Python `-c`;
- `--tasks=2` paired with `CLOUD_RUN_TASK_COUNT=1` on `roadmaps-disable-person` with valid
  `--person-id <unknown-uuid>` produces **either** explicit Cloud Run REST rejection of
  the reserved override **or** `settings.invalid` naming `CLOUD_RUN_TASK_COUNT` for every
  started task (never a generic or `person.not_found` refusal), and a validly formed fake
  `CLOUD_RUN_EXECUTION` on `roadmaps-disable-person` (unknown UUID) either fails at Cloud
  Run or keeps the platform execution name in the logged `execution_id` — **any** override
  winning over either platform value is a **hard stop** reopening `STY-104` D12;
- in a separate, narrow time-bound window (`roles/run.admin` +
  `roles/iam.serviceAccountUser` on `platform` alone, removed immediately after), a
  one-off diagnostic Cloud Run job pinned to the verified image digest with a fixed
  command and **zero** Cloud SQL or `platform-config` volume mount runs as `platform`,
  attempts to read an already-destroyed version of `platform-operator-output` and receives
  `403` `PERMISSION_DENIED` (avoiding `serviceAccountTokenCreator`); its execution name,
  service account and command are recorded privately for `STY-265` D6 before deleting the
  job (explicitly exempted from D8, logged in _Changes made by hand_, verified `0`
  leftover diagnostic jobs in S5, and never added to the runbook as a repeatable check);
- DPIA findings are recorded for `CHO-149`, `STY-267` S5 and `STY-269`: whether `--email`
  appears in (1) `audit-logs` Data Access `RunJob` (`europe-west2`), (2) `_Required`
  `cloudaudit.googleapis.com/system_event` (`global`), and (3) the v2 Cloud Run Execution
  resource (inspecting `template.containers[].args` and the full returned Execution JSON
  for the synthetic email), plus what Execution `creator` reports (noting the same-account
  caveat if applier and operator match); **zero** platform job executions are deleted
  during `STY-261` (`D8`, preserving `STY-265` D6 reconciliation).

### S5: `pre-prod`-only clean-empty baseline reset, post-reset verification, clean-up and exception closeout (D1, D2, D5, D7)

**Given** S1–S4 audit-join and DPIA evidence recorded privately and `0` `ENABLED` versions
confirmed in `platform-operator-output`
**When** the operator takes a separate time-bound reset window (`roadmapsPreProdDatabaseReset`,
`roles/run.invoker` on `api-migrate` alone and `roadmapsExecutionReader`, confirming zero
`prod` Cloud SQL grant held), restores `STY-264`'s `europe-west2` clean-empty baseline
backup using the manual runbook `gcloud sql backups restore` command (no `--quiet`, no
wipe script), runs `gcloud run jobs execute api-migrate --wait`, and removes the reset
grants (`roadmapsPreProdDatabaseReset`, `roles/run.invoker` on `api-migrate` and
`roadmapsExecutionReader`)
**Then** in a separate minimal verification window, all of the following are verified and
recorded privately:

- with restricted operator grants on `roadmaps-disable-person` alone
  (`roadmapsPlatformJobRunner`, `roadmapsExecutionReader` and `roles/logging.viewAccessor`
  on `platform-job-stdout`), `roadmaps-disable-person` on an unknown UUID is refused with
  `platform.refused` and `person.not_found` (wrapper exit `1`, zero database write),
  proving the restored `platform` IAM login and `roadmaps_platform` grant cleanly;
- with minimal read-only verification grants (`terraform plan` read roles,
  `roles/cloudsql.viewer` and `roles/logging.viewAccessor` on `audit-logs/_AllLogs`), a
  no-op `terraform plan` on `infra/envs/pre-prod/` shows zero unexpected drift (at most
  the known cosmetic `backup_configuration[0].location` diff while automated backups
  remain off until `STY-266`), `DISALLOW_DATA_API`, `sslMode = ENCRYPTED_ONLY`,
  `server_ca_mode = GOOGLE_MANAGED_INTERNAL_CA`, the six expected Cloud SQL users, private
  IP and server CA match baseline, and `audit-logs` still holds the pre-reset `RunJob`
  entries at 30-day retention;
- the owner's clean browser past IAP confirms `GET /api/v1/public/<smoke-slug>/roadmaps`
  returns `404` immediately (proving the database wipe);
- all remaining temporary grants on `pre-prod` are removed (`0` conditional bindings; `0`
  per-job bindings read back via Cloud Run v2 REST at IAM policy version 3; `0` diagnostic
  jobs), full before/after inventories (IAM, keys, buckets, secrets, jobs, SQL users, VPC
  routes) match expected Stage 5 state, temporary directories and saved plans are deleted,
  all `gcloud` and ADC credentials on the agent host are revoked (closing `STY-121` D17's
  empty-project exception), runbook lessons and _Changes made by hand_ are updated, and
  `TM-57`, `TM-58` and `TM-60` in `docs/analysis/identity-threat-model.md` record
  `STY-261`'s live evidence without promoting to `Mitigated` or touching §7.

## Tests

- Live `pre-prod` operator verification across S1–S5 (Cloud Run v2 REST policy-v3 IAM
  checks, `run_platform_job.py` across all seven jobs and `--resume`, `platform-job-stdout`
  exclusion checks, REST negative overrides, diagnostic `platform` SA read refusal,
  `audit-logs` / `_Required` / Execution DPIA inspection, manual `gcloud sql backups
restore`, `api-migrate --wait`, post-reset `disable-person` refusal, `terraform plan`,
  browser `404`, and full before/after inventory diff), with only public-safe summaries
  committed (`infra/AGENTS.md`).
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
  `platform_audit_log` retention for synthetic smoke runs only: ahead of `STY-122`'s
  2-year retention-locked audit export, GCP Cloud Audit Logs remain in `STY-257`'s 30-day
  unlocked restricted bucket (verified for immediate post-restore availability and
  configured retention), and the privately recorded pre-reset `execution_id` join
  evidence is the lasting record across the reset. Retire the baseline backup and reset
  custom role immediately before the first real staff sign-in enters `pre-prod` (`STY-121`
  D11, `STY-122`).
- **D2** (owner, 2026-12-23): amends D1's retirement point. The clean backup and time-limited
  reset role stay until testing on `STY-269`'s temporary tenant ends, then retire before
  `STY-122` creates `dhcw` (`STY-121` D14, `STY-269` D3). `STY-267` now holds the locked
  export D1 names.
- **D3** (owner, 2026-12-23, `STY-260` D5–D8 & `STY-270` D1–D4, with Opus & Astra): amends
  D1 and the rough shape — hard-depend on `STY-270` (`infra/scripts/run_platform_job.py`)
  beside `STY-260`; apply Stage 5 in one step with Terraform-managed `platform-config`;
  verify the `RunJob` audit join in `STY-260`'s dedicated `audit-logs` bucket (plus a
  `_Required` / `system_event` DPIA check); and use a custom list/get/access/destroy
  Secret Manager role rather than `roles/secretmanager.secretVersionManager` (with zero
  Secret Manager grant for audit-only runs).
- **D4** (owner, 2026-12-29; amended 2026-12-30, `STY-258` D12, D15 & `STY-291`, grilling
  R1 #1a & R2 #2a, with Opus): split live Cloud CDN `200`, `?x=1`/`?x=2`, over-5-minute
  TTL wipe, anonymous `404` and `STY-258` D10 raw-path probes into `STY-310` (gating
  `STY-121`'s `prod` app stack, `STY-122` and `EPC-028`, never `pre-prod` editor work);
  here, prove origin `200`, `/invitations/lookup` and uncached post-reset `404` in the
  owner's clean browser past IAP.
- **D5** (owner, 2026-12-30, grilling R1 #2c, with Opus): extend `STY-121` D17's empty-project
  exception one final time through `STY-261` (`bootstrap-env` + `envs/pre-prod`: _"one
  synthetic tenant, synthetic invitations never accepted, zero people, zero real data"_,
  IAM removed and `gcloud`/ADC revoked on pause or close, zero browser on agent host).
  Rolling non-overlapping `CHO-147` captures (`STY-264` by `2027-01-22`, `STY-258` initial
  by `2027-01-23`, then ≤29 days after the oldest uncaptured entry through verified
  revocation; hard stop on any gap) plus an all-principal `audit-logs` query and one
  isolated-host `google-client-secret` rotation gate `STY-265` D6.
- **D6** (owner, 2026-12-30, grilling R1 #3a, with Opus): accept a zero-real-data waiver for
  `STY-261` alone on inherited folder/org IAP (`allowHttpOptions`) and IAM runbook stop
  conditions that return `PERMISSION_DENIED` to a project-scoped operator; extend
  `STY-265` D7's pre-real-data platform-team checklist to cover them plus `restoreBackup`,
  `logging.views.access` and (if `--email` is captured) execution/log readers.
- **D7** (owner, 2026-12-30, grilling R1 #4a & R2 #2a, #3a, with Opus): split `STY-309`
  ahead of `STY-261` (hard dependency) for `roadmapsPlatformJobRunner`,
  `roadmapsExecutionReader`, `pre-prod`-only `roadmapsPreProdDatabaseReset`, `_Default`'s
  `platform-job-stdout` custom log view, `run_platform_job.py`'s view query and the manual
  reset / REST policy-v3 runbook updates.
- **D8** (owner, 2026-12-30, grilling R1 #5a, with Opus): keep `run.executions.delete` out
  of routine operator roles, delete zero platform job executions during `STY-261` (exempting
  S4's one-off `platform` diagnostic job after recording its execution name, SA and command
  privately for `STY-265` D6), and settle real-data execution cleanup in `STY-269` and
  `CHO-149`.
- **D9** (owner, 2026-12-30, grilling R1 #6a, with Opus): run `STY-268` S5 item 3
  (conditional Cloud Run Job IAM bindings via Cloud Run v2 REST at IAM policy version 3)
  directly on `pre-prod` during `STY-261` (amending `STY-268` D10), proving an expired
  binding is refused if accepted; if Google refuses conditional bindings on Cloud Run Jobs,
  accept session-scoped unconditional per-job bindings removed at clean-up and verified `0`
  in S5's after-diff.
- **D10** (owner, 2026-12-30, grilling R1 #7a, with Opus): a `RunJob` Data Access entry in
  `audit-logs` that does not name the exact `execution_id` is a hard stop returning to the
  owner — never accept timestamp correlation as proof of `TM-58`.
- **D11** (owner, 2026-12-30, grilling R2 #1a, with Opus): lift the temporary-IAP runbook's
  zero-invitation restriction for `STY-261`'s synthetic invitations (and real `STY-269`
  testers once `STY-265`–`STY-268` pass), requiring a fresh IAP sign-in on the editor host
  immediately before opening any invitation link (revoke and reissue if opened without
  one); owner confirms this is not material to the 2026-12-15 Phase 1 cyber sign-off.
- **D12** (agent, 2026-12-30, grilling R1–R2 & reviews, with Opus): reuse `STY-258`'s
  deployed Stage 4 `63b2282e3` digest (noting `97624fd9b` refactored `platform/delivery.py`
  and `config.py` with zero schema change; `STY-267` S5 proves `>= 97624fd9b`'s delivery
  path live, unless the owner opts to promote a newer digest here); drop `CLOUD_RUN_JOB`
  from stop conditions (presence-only in `launch.py`), run unknown-UUID `disable-person`
  first, and keep `TM-57`/`TM-58`/`TM-60` at `Mitigated by design`.
- **D13** (owner, 2026-12-31, `DEF-092` triage during S2): supersedes D12's reuse of
  `63b2282e3` for `platform_image` — Cloud Run Gen 2 injects `PWD`, causing `63b2282e3`
  (and any pre-`DEF-092` digest, including `97624fd9b`) to exit `1` with
  `settings.invalid` (`invalid_settings=PWD`). Promote a freshly verified and
  Trivy-scanned `main` digest that includes `DEF-092` (admitting and clearing `PWD` as the
  one Gen 2 exception beside `HOME`) into `pre-prod` and update Stage 5's `platform_image`
  before resuming S2–S5.
- **D14** (owner, 2026-12-31, live S2 `RunJob` audit-join triage): amends D10 and `TM-58`
  — live probes proved neither Cloud Run `v1.Jobs.RunJob` (`gcloud`) nor `v2.Jobs.RunJob`
  (REST) writes `execution_id` or `operation.id` into `cloudaudit.googleapis.com/data_access`.
  Keep `infra/scripts/run_platform_job.py` on `gcloud`, join exact `execution_id` via
  `audit-logs`'s `cloudaudit.googleapis.com/system_event` (`/Jobs.RunJob`
  `labels."run.googleapis.com/execution_name"`, `protoPayload.response.metadata.name`,
  `protoPayload.response.metadata.annotations."run.googleapis.com/creator"`) paired with
  `data_access` (`principalEmail`, `authorizationInfo`, caller IP, user agent, refused
  `403`s), and add a pre-real-data distinct-principal `creator` verification to `STY-268`
  D15 and `STY-313` D3 (since applier and operator were the same account here).
- **D15** (owner, 2026-12-31, S5 closeout instruction): keep `gcloud` CLI authenticated on
  the agent host at `STY-261` close while the owner completes immediate follow-on tasks,
  with the owner revoking `gcloud` and ADC credentials directly afterwards (`STY-313` S2
  still verifies revocation before any real data enters `pre-prod`); all temporary IAM
  bindings, saved Terraform plans and temporary directories are still removed on close.

## Starting point

Audited at `97624fd9b`:

- `pre-prod` is live at Stage 4 (`STY-258`) behind `STY-291` temporary IAP with
  `api-migrate`, `roadmaps` and `roadmaps-public` running the verified `63b2282e3` digest
  (carrying `STY-104`, `STY-263`, `STY-259`, `DEF-086`), `0` `0.0.0.0/0` VPC routes
  (`STY-264` D9), `audit-logs` live (`run.googleapis.com` `DATA_WRITE`), and `STY-264`'s
  clean-empty `europe-west2` baseline backup intact.
- `STY-267`'s code half (`97624fd9b`) moved `audit-logs`, `request-logs` and the three
  environment Data Access audit configs (`cloudsql`, `secretmanager`, `run`) into
  `infra/bootstrap-env/` alongside the two already there (`storage`, `artifactregistry`,
  making five total), with `removed-logs.tf` / `removed-request-logs.tf` preventing
  destruction on `envs/pre-prod` apply and `purge_image = null` keeping Stage 6 off until
  `STY-267` S5 — so S1's `infra/bootstrap-env/` apply runs `STY-267`'s documented imports
  first with `lock_audit_logs = false` (keeping `audit-logs` unlocked at 30 days).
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
  `200` cache-hit / `?x=1`/`?x=2` / over-5-minute TTL wipe proofs, anonymous `404` and
  `STY-258` D10's four raw-path probes (`STY-310`).
- Real staff Google sign-in and execution-cleanup decision for real emails (`STY-269`),
  live person-command success / `dhcw` creation / `prod` rollout (`STY-122`), and formal
  Phase 1 DPIA input pack (`CHO-149`).

## Delivery

### Departures

- **S1 (`infra/bootstrap-env/` bucket imports)**: `hashicorp/google` 8.12.0's
  `google_logging_project_bucket_config` importer writes `project = "projects/<PROJECT_ID>"`,
  which forces replacement against `project = var.project_id` (`prevent_destroy = true` on
  `audit` caught it; `requests` has no `prevent_destroy`). Left
  `google_logging_project_bucket_config.{audit,requests}` out of `terraform import` so the
  provider's AcquireOrCreate `Create` path (shown as `+ create` in the plan) adopted both
  existing buckets in place with zero destroys; updated `docs/operations/google-cloud-hosting.md`
  and `delivery-notes.md` to match.
- **S1 / S2 (`platform_image` digest, `DEF-092`, D13)**: Cloud Run Gen 2 injected `PWD`,
  failing `63b2282e3` with `settings.invalid` (`PWD`). Delivered and merged `DEF-092`
  (`b7ebd68dc`), verified provenance + Trivy scan, copied the immutable digest into
  `pre-prod` and updated Stage 5 `platform_image` with owner approval before resuming S2–S5.
- **S2 (`RunJob` audit join, D14)**: neither Cloud Run v1 nor v2 `RunJob` `data_access`
  carries `execution_id` or `operation.id`. Per owner D14, kept `gcloud`, joined exact
  `execution_id` via `audit-logs`'s `system_event` (`/Jobs.RunJob` `execution_name` +
  `run.googleapis.com/creator`) paired with `data_access`, and tracked distinct-principal
  `creator` verification in `STY-268` D15 and `STY-313` D3.
- **S2 (unscoped `gcloud logging read`)**: when `platform-job-stdout` is the caller's sole
  readable view, unscoped `gcloud logging read` auto-scopes to that view instead of failing;
  confirmed explicit `PERMISSION_DENIED` on `_Default/_AllLogs`, `_Required/_AllLogs`,
  `audit-logs/_AllLogs` and `request-logs/_AllLogs`.
- **S4 (Window 4b diagnostic job creation IAM)**: Cloud Run job creation also checks
  `artifactregistry.repositories.downloadArtifacts` on the caller, and binding per-SA
  `roles/iam.serviceAccountUser` requires brief `roles/iam.serviceAccountAdmin` to call
  `iam.serviceAccounts.setIamPolicy`; added both time-bound to Window 4b (`serviceAccountAdmin`
  removed before running the diagnostic job; all bindings removed immediately after).
- **S5 (host `gcloud` revocation, D15)**: per owner D15, temporary IAM bindings, saved
  `.tfplan` files and temporary directories were all removed on close while leaving
  `gcloud` CLI authenticated for the owner's immediate follow-on tasks; the owner revokes
  both `gcloud` and ADC credentials directly afterwards (ahead of `STY-312`'s isolated-host
  entry gate, as removing temporary IAM alone does not requalify an authenticated account)
  and `STY-313` S2 verifies private revocation evidence before real data (`STY-121` D17,
  `STY-265` D6).

### Contract for dependents

- **`pre-prod` live state**: `infra/bootstrap-env/` now owns `audit-logs` (unlocked, 30d),
  `request-logs` (unlocked, 30d), all five Data Access audit configs, the four GA custom
  roles (`roadmapsPlatformOutputCleaner`, `roadmapsPlatformJobRunner`,
  `roadmapsExecutionReader`, `roadmapsPreProdDatabaseReset`), `cloudscheduler.googleapis.com`
  (adding Google's standing `roles/cloudscheduler.serviceAgent`), `pre-prod-output-cleanup`
  and `pre-prod-scheduler` SAs, and `_Default`'s `platform-job-stdout` view. Stage 5
  (`infra/envs/pre-prod/`) runs all seven `roadmaps-*` jobs on the verified `b7ebd68dc`
  (`DEF-092`) digest; `pre-prod` database is reset to `STY-264`'s clean-empty baseline with
  current migrations applied (`api-migrate`), zero tenants/people/invitations, zero
  `ENABLED` versions in `platform-operator-output`, and zero standing per-job/view/operator
  bindings.
- **For `STY-267` (D13)**: `infra/bootstrap-env/` logging moves and post-`DEF-092`
  `platform_image` promotion are already live; S5 verifies the `system_event` +
  `data_access` `execution_id` join in `audit-logs` and confirms `--email` retention ahead
  of the 730-day lock.
- **For `STY-268` (D15)**: conditional Cloud Run Job IAM bindings at policy version 3
  (expiry enforced with `403`) and per-job `roadmapsExecutionReader` are proven live
  (closing S5 item 3); S3's `RunJob` alert must not assume `execution_id` on `data_access`,
  and S6 verifies distinct-principal `run.googleapis.com/creator` attribution.
- **For `STY-313` (D3) & `CHO-149` (D4)**: `--email` is confirmed captured in `audit-logs`
  v1 `data_access` (`request.overrides.containerOverrides[0].args`), `_Required` (`global`,
  400d) + `audit-logs` (`europe-west2`) `system_event`
  (`response.spec.template.spec.containers[0].args`), and v2 Execution resources
  (`template.containers[0].args`), activating `STY-313` S3(a)'s inherited execution and
  `_Required` log-read checks. Private evidence (including S4's diagnostic job record for
  `STY-313` S1) is filed in DHCW's private governance record.

### Scenario evidence

Raw live outputs, IAM snapshots, inventories and private identifiers stay in DHCW's private
governance record (`infra/AGENTS.md`).

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | Live `pre-prod` baseline pre-check matching `STY-258` after-inventory (benign Google Cloud SQL metadata diff verified `0` update/patch audit entries, owner-approved), fail-closed Trivy re-scan (`0` fixable `HIGH`/`CRITICAL`, `0` secrets), `_Default` `location = "global"` confirmed, owner-approved `infra/bootstrap-env/` apply (`13` added, `1` changed, `0` destroyed; buckets adopted via AcquireOrCreate), owner-approved Stage 5 apply (`21` added, `2` changed, `0` destroyed; `11` moved addresses forgotten with `destroy = false`), post-`DEF-092` verified digest copy + owner-approved `platform_image` update (`0` added, `8` changed, `0` destroyed), `0` `0.0.0.0/0` VPC routes, `0` versions/readers on `platform-operator-output`, and clean standing IAM before S2. |
| S2 | Live `pre-prod` proofs: ungranted `:run` `403`; conditional v3 Cloud Run Job IAM binding accepted, read back at v3 and returning `403` after expiry (`D9`); per-job `roadmapsExecutionReader` covering execution reads directly; restricted `roadmaps-disable-person` on unknown UUID (`testIamPermissions = {}`, zero Secret Manager IAM) exiting `1` with `platform.refused code=person.not_found` (proving VPC egress, IAM DB auth, Secret Manager mounts, `DEF-092`, and expected labels); `D14` `execution_id` → principal join in `audit-logs` (`system_event` + `data_access`); restricted refusals (`403`/`PERMISSION_DENIED`) on `api-migrate`, `run.jobs.update`, `request-logs`, `audit-logs`, `_Default/_AllLogs` and `_Required/_AllLogs`; `platform-job-stdout` returning `0` entries for `api-migrate`, `stderr` and `roadmaps` service while admin `_Default/_AllLogs` confirmed all three exist. |
| S3 | Live `pre-prod` proofs on disposable smoke tenant (`--name-en` with comma + Unicode `ê`, synthetic unassigned email in `google_allowed_hd`, zero real data): `roadmaps-create-tenant` via `run_platform_job.py --prompt-email` interrupted (`SIGINT`), leftover-version refusal warning on `roadmaps-invite-admin` without auto-opening v1, `--resume` verifying envelope, printing once and destroying v1 with `0` tokens in `_Default`/`audit-logs` and committed `platform.tenant_created` joined in `audit-logs`; owner's clean browser past fresh IAP confirming `POST /api/v1/invitations/lookup` `200` and `GET /api/v1/public/<smoke-slug>/roadmaps` `200` with intact comma/Unicode name and `Cache-Control: public, max-age=300` unaltered by IAP; `roadmaps-revoke-invitation` (zero Secret Manager IAM on the invoking operator) flipping owner's browser lookup to `404` (`invitation.unavailable`); `roadmaps-invite-admin` v2 write/verify/destroy + second `revoke-invitation` leaving `0` open invitations; `roadmaps-lookup-person` UUID and tenant+email misses (`person.not_found`, `0` secret versions added); `disable-person`, `enable-person` and `remove-identity` (`person.not_found`, zero Secret Manager IAM on the invoking operator). |
| S4 | Live `pre-prod` Cloud Run v2 REST negative overrides (`-H @"$d/header"`): `ROADMAPS_ENV=local` → `settings.invalid`, `--args=-c,pass` → `platform.invalid_arguments` (never Python `-c`), `--tasks=2` + `CLOUD_RUN_TASK_COUNT=1` and fake `CLOUD_RUN_EXECUTION` → Cloud Run v2 REST `400 INVALID_ARGUMENT` rejecting reserved env names; one-off `pre-prod-platform` diagnostic job (`0` volumes, verified digest) receiving `403 PERMISSION_DENIED` on `platform-operator-output` `versions/1:access`, recorded privately and deleted immediately (`8` jobs remain, `0` platform job executions deleted per D8); DPIA `--email` and Execution `creator` findings recorded across all three stores (`CHO-149` D4, `STY-268` D15, `STY-313` D3) with `0` `ENABLED` output versions. |
| S5 | Live `pre-prod` clean-empty reset (confirmed zero `prod` Cloud SQL grants): interactive `CLOUDSDK_CORE_DISABLE_PROMPTS=false gcloud sql backups restore` of `STY-264`'s `europe-west2` baseline (owner-confirmed target, no `--quiet`), `api-migrate --wait` (`migrate.done`), reset grants immediately removed; post-reset restricted `roadmaps-disable-person` returning `platform.refused code=person.not_found` (exit `1`); read-only `terraform plan -lock=false` showing zero unexpected drift (`0` add, `1` cosmetic `backup_configuration[0].location` change, `0` destroy); Cloud SQL (`DISALLOW_DATA_API`, `ENCRYPTED_ONLY`, `GOOGLE_MANAGED_INTERNAL_CA`, 6 expected users, unchanged private IP & server CA fingerprint) and `audit-logs` (`30d` unlocked, pre-reset `RunJob` entries intact) verified; owner's clean browser past IAP confirming immediate `404` on `GET /api/v1/public/<smoke-slug>/roadmaps`; full before/after inventory clean (`0` conditional project bindings, `0` bindings across all 8 jobs and 3 log views at policy v3, `0` diagnostic jobs, `0` user-managed keys, `0` `0.0.0.0/0` VPC routes); saved plans and temp dirs deleted; runbook, _Changes made by hand_ and `identity-threat-model.md` (`TM-57`/`TM-58`/`TM-60`, keeping `Mitigated by design`, §7 untouched) updated; `gcloud` auth kept per owner D15. |
