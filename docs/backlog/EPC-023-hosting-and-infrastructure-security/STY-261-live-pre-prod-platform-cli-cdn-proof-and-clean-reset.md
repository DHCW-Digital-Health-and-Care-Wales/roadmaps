# STY-261: Live `pre-prod` platform CLI proof, CDN `200` proof and clean baseline reset

- **Status**: Placeholder — split from `STY-122` (2026-12-22); promotes to `Needs grilling`
  once `STY-258`, `STY-260` and `STY-270` are delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  `STY-258` (hard),
  [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-270](../_archive/EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md) (hard)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §STY-104 / STY-259 amendments, ADR-019
  §Platform operators, §STY-104 / STY-259 & §STY-260 / STY-270 amendments, ADR-020,
  ADR-021

## Summary

Applies `STY-260`'s seven platform operator Cloud Run Jobs to `pre-prod` under `STY-121`
D2 host isolation, validates them live inside `STY-258`'s zero-real-data boundary using a
disposable smoke tenant, proves the live `200` Cloud CDN cache hit and `?x=1`/`?x=2`
query-string normalisation (pulled forward from `STY-122`), checks Cloud Run `RunJob`
`--email` audit-log capture for the DPIA, and then executes and verifies the first
`pre-prod`-only Cloud SQL clean-empty baseline restore — leaving `pre-prod` empty with
zero real data, zero invitations and zero standing operator grants.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-258`, `STY-260` and `STY-270` are delivered, to confirm the
exact live proof checklist, the `pre-prod`-only custom IAM reset role's minimal permission
set, and the operator runbook commands in `docs/operations/google-cloud-hosting.md`.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- **Apply & time-bound operator proof (`STY-121` D2 host isolation)**: apply `STY-260` on
  `pre-prod` in a single Stage 5 step setting `platform_image` to `STY-258`'s
  provenance-verified digest containing `STY-104`, `STY-263` and `STY-259` (Terraform
  manages `platform-config` under the operator's time-bound `roles/secretmanager.admin`
  until `STY-265`, creates `roadmapsPlatformOutputReader` under time-bound
  `roles/iam.roleAdmin`, attaches `platform` under time-bound `roles/iam.serviceAccountUser`
  on `platform` alone, and pins `platform-config`'s exact numeric Secret Manager version per
  `STY-260` D6; remove Stage 5 apply grants before testing the restricted operator identity;
  verify zero `0.0.0.0/0` routes on `roadmaps` after apply; re-apply once if first-apply
  secret IAM eventual consistency fails). Grant a minimal time-bound custom operator role
  (exact execution/read/scoped-log-view permissions and separate execution-cleanup grant
  settled at grilling, carrying `run.jobs.get` + `run.jobs.run` +
  `run.jobs.runWithOverrides` + `run.executions.get` + `run.executions.list` (which finds a
  run whose start was never confirmed, `STY-270`) and zero `run.jobs.update` — never
  `roles/run.developer`, plus `STY-260`'s custom `roadmapsPlatformOutputReader`
  list/get/access/destroy role on `platform-operator-output` alone — never
  `roles/secretmanager.secretVersionManager`, which can add/forge versions, and zero
  Secret Manager grant for audit-only runs per `STY-270` D4, asserted in the IAM diff;
  run `STY-268` S5 trial item 3 first to check whether Cloud Run Jobs accept conditional
  `set-iam-policy` bindings since `gcloud run jobs add-iam-policy-binding` has no
  `--condition` flag, and remove all temporary grants at clean-up, leaving zero standing
  start rights ahead of `STY-268`'s PAM rollout).
- **Live zero-real-data CLI & CDN `200` proof (disposable smoke tenant, never `dhcw`)**:
  - Run `roadmaps-create-tenant` via `infra/scripts/run_platform_job.py` (proving
    `--flags-file=-` stdin passing, `--async` polling and `--resume`, and the log and
    execution labels `STY-270`'s _Contract for dependents_ lists) with a clearly
    disposable slug and synthetic unassigned email (never redeemed or emailed): prove
    Secret Manager write, exact-version read, envelope check, destroy, zero token in Cloud
    Logging, and live `POST /api/v1/invitations/lookup` returning `200`.
  - Prove live `200` `GET /api/v1/public/<smoke-slug>/roadmaps` (`Cache-Control: public,
max-age=300`), Cloud CDN cache hit, and `?x=1`/`?x=2` query-string normalisation.
  - Run `roadmaps-revoke-invitation` (proving `/invitations/lookup` flips to `404`),
    `roadmaps-invite-admin` and a second revoke (leaving zero open invitations).
  - Run `roadmaps-lookup-person` (valid-UUID & known-tenant zero-match misses) and
    `roadmaps-disable-person`, `roadmaps-enable-person`, `roadmaps-remove-identity` on an
    unknown UUID (proving IAM DB auth, `EXECUTE` and fail-closed no-match refusals —
    live `lookup-person`/`disable-person`/`enable-person` success and `remove-identity`
    last-identity refusal stay in `STY-122` on `dhcw`'s real accounts, and
    multi-identity `remove-identity` success stays in `EPC-028` once Phase 2 Entra
    linking is live).
  - Prove live `RunJob` negative overrides on Cloud Run: one `ROADMAPS_*` refusal, one
    `--args=-c,pass` override proving `ContainerOverride.args` reaches `argparse` and is
    refused (never Python `-c`), plus attempts to override `CLOUD_RUN_EXECUTION`,
    `CLOUD_RUN_JOB` and `CLOUD_RUN_TASK_COUNT` (recording whether Cloud Run rejects them
    or platform values win; any override that wins over the platform value is a stop
    condition reopening `STY-104` D12; also verify whether Cloud Run injects any
    undocumented runtime env vars such as `HOSTNAME`). Confirm the `platform` SA cannot
    read `platform-operator-output`, an ungranted principal cannot start a job, and the
    post-commit JSON log `execution_id` equals the execution name in Cloud Run's `RunJob`
    Data Access audit log in the `audit-logs` bucket (recording whether `--email` appears
    in Data Access audit logs, `_Required` / `cloudaudit.googleapis.com/system_event` logs
    or Cloud Run Execution resource details for the DPIA, and adding execution deletion to
    the runbook after the audit join if confirmed).
- **`pre-prod`-only clean reset & verification**:
  - Define the `pre-prod`-only custom IAM reset role (time-bound, bound only in `pre-prod`,
    zero `prod` Cloud SQL grant held during a reset: `cloudsql.instances.restoreBackup`,
    backup/instance read, `api-migrate` execute) and document the manual `pre-prod`-only
    runbook commands (no `--quiet`, no reusable wipe script taking `--project`, plus the
    refresh procedure if `bootstrap.sql`/logins ever change).
  - After recording audit-join evidence and destroying any leftover
    `platform-operator-output` versions, restore `STY-264`'s `europe-west2` clean-empty
    baseline backup, run `api-migrate` with the deployed `migration_image`, verify a clean
    `terraform plan` (catching any Cloud SQL `backup_configuration` reset) and confirm
    `DISALLOW_DATA_API`, `sslMode`, SQL user list, private IP and server CA match.
  - Wait >5 minutes for CDN TTL expiry and confirm
    `GET /api/v1/public/<smoke-slug>/roadmaps` answers `404`, proving the wipe end to end.
  - Remove temporary operator grants, record before/after full IAM/SQL/Secret Manager
    inventory diffs privately, and promote verified threat-model rows without touching §7.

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
  `STY-122` creates `dhcw` (`STY-121` D14, `STY-269` D3). `STY-267` now holds the locked export
  D1 names.
- **D3** (owner, 2026-12-23, `STY-260` D5–D8 & `STY-270` D1–D4, with Opus & Astra): amends
  D1 and the rough shape — hard-depend on `STY-270` (`infra/scripts/run_platform_job.py`)
  beside `STY-260`; apply Stage 5 in one step with Terraform-managed `platform-config`;
  verify the `RunJob` audit join in `STY-260`'s dedicated `audit-logs` bucket (plus a
  `_Required` / `system_event` DPIA check); and use a custom list/get/access/destroy
  Secret Manager role rather than `roles/secretmanager.secretVersionManager` (with zero
  Secret Manager grant for audit-only runs).
- **D4** (owner, 2026-12-29; amended 2026-12-30, `STY-258` D12, D15 & `STY-291`): while
  `STY-291`'s temporary `pre-prod` Load Balancer IAP toggle stays active, Cloud CDN cannot
  be enabled on `public-read`; live `200` Cloud CDN cache-hit and `?x=1`/`?x=2`
  normalisation proofs, the anonymous post-reset `404` check without an IAP token, and the
  four IAP-intercepted `STY-258` D10 raw-path probes (`/./health`, `/%2e/health`,
  `/x/../health` and `//api/v1/auth/sign-in` via `curl --path-as-is`, confirming each
  either matches its normalised form's Cloud Armor rule in `request-logs` or receives the
  application's `404`) wait until `temporary_iap_members` returns to `null` under the
  [retirement procedure](../../operations/google-cloud-hosting.md#retire-temporary-iap).
