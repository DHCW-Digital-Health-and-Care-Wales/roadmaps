# STY-309: Platform operator custom IAM roles, scoped log view and reset runbook

- **Status**: Done — delivered in code and docs; live `pre-prod` apply and proof run in `STY-261`
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-255](STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  [STY-260](STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-270](STY-270-platform-operator-cloud-run-job-python-wrapper.md) (hard),
  [STY-291](STY-291-temporary-iap-toggle-for-pre-prod-load-balancer-backends.md) (hard)
- **Binding ADRs**: ADR-015, ADR-019 §Platform operators, §STY-104 / STY-259, §STY-260 /
  STY-270 & §STY-309 amendments, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the Terraform-managed custom IAM roles and scoped `_Default` Cloud Logging view that
platform operators and `pre-prod` clean resets need before `STY-261` runs live: splits job
execution from execution reading in `infra/bootstrap-env/`, adds the `pre-prod`-only Cloud
SQL reset role there, restricts `infra/scripts/run_platform_job.py` to the seven platform
jobs' `stdout` log view so operators never read `_Required` or API logs, and finishes the
REST policy-v3 job IAM and manual `pre-prod` reset runbook. Runs zero live GCP applies.

## Scope

`infra/bootstrap-env/` custom IAM roles and `_Default` custom log view with mocked
`terraform test` suites, `infra/scripts/run_platform_job.py` and its direct-data unit
tests (`infra/tests/test_run_platform_job.py`), an `ADR-019` amendment for the scoped log
view and split roles, and operator runbook updates in
`docs/operations/google-cloud-hosting.md`. Zero live GCP changes.

## Acceptance criteria

### S1: Split operator runner/reader custom roles and `pre-prod`-only Cloud SQL reset role in `infra/bootstrap-env/` (D1, D2)

**Given** `infra/bootstrap-env/`
**When** `infra/ci/verify.sh` runs
**Then** `infra/bootstrap-env/` declares two reusable project custom IAM roles in both
`pre-prod` and `prod` (keeping all custom operator roles in the bootstrap trust boundary
ahead of `STY-268` D5):

- `roadmapsPlatformJobRunner`: `run.jobs.get`, `run.jobs.run` and
  `run.jobs.runWithOverrides` alone (zero `run.jobs.update`, zero `run.executions.delete`,
  zero `logging.*`, zero `secretmanager.*`), intended for per-job binding (and later
  tag-conditioned PAM in `STY-268`);
- `roadmapsExecutionReader`: `run.executions.get` and `run.executions.list` alone (tried on
  the job first, or granted read-only at project level without widening `run.jobs.run` to
  `api-migrate`, and reused by reset operators alongside `roles/run.invoker` on
  `api-migrate` alone).

**And** `infra/bootstrap-env/` declares `roadmapsPreProdDatabaseReset` gated strictly on
`var.environment == "pre-prod"` (`count = var.environment == "pre-prod" ? 1 : 0`) holding
**only** the four Cloud SQL restore permissions: `cloudsql.instances.restoreBackup`,
`cloudsql.instances.get` (which covers `operations.get` polling),
`cloudsql.backupRuns.get` and `cloudsql.backupRuns.list` — zero `run.jobs.*`, zero
`cloudsql.users.*`, zero `cloudsql.instances.update`/Data API, zero
`cloudsql.instances.delete` and zero `secretmanager.*`
**And** mocked `terraform test` suites verify every custom role's exact permission set and
prove `var.environment = "prod"` plans zero `roadmapsPreProdDatabaseReset` role.

### S2: Scoped `_Default` custom log view `platform-job-stdout` in `infra/bootstrap-env/` (D3)

**Given** `infra/bootstrap-env/` (referencing GCP's built-in `_Default` log bucket at
`location = "global"` by name without managing the bucket itself)
**When** `infra/ci/verify.sh` runs
**Then** `infra/bootstrap-env/` declares a `google_logging_log_view` (`platform-job-stdout`)
on bucket `_Default` (`location = "global"`) using the flat, unnested anchored filter
verified live in `dev`:
`log_id("run.googleapis.com/stdout") AND resource.type="cloud_run_job" AND resource.labels.location="europe-west2" AND resource.labels.job_name=~"^roadmaps-(create-tenant|invite-admin|revoke-invitation|lookup-person|disable-person|enable-person|remove-identity)$"`
(matching the seven platform jobs alone and never `api-migrate` or `STY-267`'s scheduled
purge jobs)
**And** `infra/bootstrap-env/` declares an empty authoritative
`google_logging_log_view_iam_binding` (`members = []`) on `platform-job-stdout` for
`roles/logging.viewAccessor` so no unconditional standing reader persists while conditional
time-bound grants stay intact
**And** mocked Terraform and Python tests assert that the seven job names in
`platform-job-stdout`'s filter stay in lockstep with `infra/modules/platform-operator/jobs.tf`
and `infra/scripts/run_platform_job.py`'s `JOBS`.

### S3: `infra/scripts/run_platform_job.py` queries the scoped `platform-job-stdout` view (D3)

**Given** `infra/scripts/run_platform_job.py` and `infra/tests/test_run_platform_job.py`
**When** the wrapper reads Cloud Logging for a platform job execution
**Then** it passes `--bucket=_Default`, `--location=global` and
`--view=platform-job-stdout` to `gcloud logging read` alongside its existing strict filter
so operators holding `roles/logging.viewAccessor` on `platform-job-stdout` alone never need
project-level `logging.logEntries.list` and can never read `_Required` (including
`system_event` copies of `RunJob`), `request-logs`, `audit-logs`, `stderr` or API logs
**And** direct-data unit tests verify the exact `gcloud logging read` view arguments.

### S4: Operator runbook and `ADR-019` amendment with zero private identifiers (D1–D4)

**Given** `docs/operations/google-cloud-hosting.md` and `docs/adr/ADR-019-*.md`
**When** `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs` run
**Then** `docs/operations/google-cloud-hosting.md` is updated with:

- `infra/bootstrap-env/` apply steps updated to list the new custom roles and
  `platform-job-stdout` view alongside `STY-267`'s `logs.tf` and
  `roadmapsPlatformOutputCleaner` (noting `roles/iam.roleAdmin` and `roles/logging.admin`,
  and admitting the view's empty authoritative `roles/logging.viewAccessor` binding in plan
  review);
- Cloud Run Job IAM read and conditional write commands using Cloud Run's v2 REST API with
  `options.requestedPolicyVersion=3`, `etag`, and bearer tokens passed via a `0600` temp
  header file (`-H @"$d/header"`, never in `curl` argv), replacing `gcloud run jobs
get-iam-policy`, which does not request IAM policy version 3 in `gcloud` 595.0.0;
- `_Run a platform operator job_` and `_Without the script_` updated to grant
  `roadmapsPlatformJobRunner`, `roadmapsExecutionReader` and `roles/logging.viewAccessor`
  on `platform-job-stdout` (never project-level `logging.logEntries.list`) and pass
  `--bucket=_Default --location=global --view=platform-job-stdout` in raw `gcloud logging
read` commands;
- `_Temporary IAP on the two pre-prod hosts_` updated to permit `STY-261`'s synthetic
  invitations and `STY-269`'s real test tenant once `STY-265`–`STY-268` gates pass, require
  a fresh IAP sign-in on the editor host immediately _before_ opening any invitation link
  (revoking and reissuing if opened without one, so IAP never redirects the
  `#/invitations/accept?token=...` fragment to Google sign-in), keep credential revocation
  on exit or pause consistent with `STY-261` D5, record `STY-261`'s owner-accepted
  zero-real-data ancestor-check waiver (`STY-261` D6), and add the zero-real-data
  precondition (plus explicit owner-acceptance exception) to `_Retire temporary IAP_`
  (`STY-310` D1);
- a manual `pre-prod`-only clean-empty baseline reset section using
  `roadmapsPreProdDatabaseReset`, `roles/run.invoker` on `api-migrate` alone and
  `roadmapsExecutionReader` (manual `gcloud sql backups restore` with no `--quiet` and no
  reusable wipe script taking `--project`, confirming zero `prod` Cloud SQL grant held,
  running `api-migrate --wait`, noting that same-instance restore overwrites PITR recovery
  logs, running `terraform plan` and post-restore SQL/CA/IP/SSL/Data API/user checks, and
  documenting the baseline refresh procedure if `bootstrap.sql` or database logins change).

**And** delivering this story amends `ADR-019` to record the scoped `_Default`
`platform-job-stdout` log view and split `roadmapsPlatformJobRunner` /
`roadmapsExecutionReader` custom roles
**And** every check passes with zero Google credentials and zero internal identifiers.

## Tests

- Mocked `terraform test` suites in `infra/bootstrap-env/tests/` asserting the exact
  permission sets of `roadmapsPlatformJobRunner`, `roadmapsExecutionReader` and
  `roadmapsPreProdDatabaseReset`, zero reset role planned when `environment = "prod"`, and
  `platform-job-stdout`'s exact filter and empty authoritative `viewAccessor` binding.
- Direct-data unit tests in `infra/tests/test_run_platform_job.py` asserting
  `--bucket=_Default`, `--location=global` and `--view=platform-job-stdout` on
  `gcloud logging read` and job-name lockstep with `platform-job-stdout`.
- `pnpm infra:verify`, `pnpm repo:test`, `pnpm test:docs` and `pnpm format:check`.

## Decisions

- **D1** (owner, 2026-12-30, `STY-261` grilling R1–R2, with Opus): split `STY-261`'s
  Terraform custom roles, scoped log view, wrapper update and runbook prep into this
  code-only prerequisite story so `STY-261` runs live from a clean checkout of `main`
  (matching `STY-260` + `STY-270` → `STY-261`).
- **D2** (agent, 2026-12-30, `STY-261` grilling R1–R2, with Opus): declare all three custom
  roles in `infra/bootstrap-env/` (`roadmapsPreProdDatabaseReset` gated on
  `var.environment == "pre-prod"`) rather than `infra/envs/pre-prod/`, avoiding a later
  cross-stack state move in `STY-268` D5 while keeping `prod` free of the reset role; split
  `roadmapsExecutionReader` from `roadmapsPlatformJobRunner` so execution read can fall
  back to project level if per-job binding does not cover executions without ever exposing
  `run.jobs.run` on `api-migrate`; keep `run.jobs.run` out of the project-level SQL reset
  role (`roles/run.invoker` on `api-migrate` alone + `roadmapsExecutionReader` runs
  `api-migrate --wait`); omit `run.executions.delete` from operator roles (`STY-261` D8).
- **D3** (owner, 2026-12-30, `STY-261` grilling R1 #4a & R2 #3a, with Opus): replace
  project-level `logging.logEntries.list` with a Terraform-managed custom log view
  (`platform-job-stdout`) on `_Default` (`location = "global"`) queried via
  `roles/logging.viewAccessor`, so operators never read `_Required` (where Google lists
  `RunJob` under `system_event`), `request-logs`, `audit-logs`, `stderr` or API logs, and
  `STY-268` PAM can condition `roles/logging.viewAccessor` by `resource.name`.
- **D4** (owner, 2026-12-30, `STY-261` grilling R1 #3a & R2 #1a, with Opus): update the
  temporary IAP runbook section to permit `STY-261`'s synthetic invitations and `STY-269`'s
  real test tenant once `STY-265`–`STY-268` pass, mandate signing in to IAP on the editor
  host before opening any invitation link (fragment protection), and record `STY-261`'s
  zero-real-data ancestor-check waiver (`STY-265` D7 remains mandatory before real data).
- **D5** (agent, 2026-12-30, from `STY-265` & `STY-266` grilling R1–R2, with Opus): amends
  D4 and S4's runbook wording note — after `STY-265`'s split, the temporary-IAP runbook
  section should name the full real-data gate set (`STY-312`, `STY-266`, `STY-265`,
  `STY-267`, `STY-268`, `STY-314` and `STY-313`) and cite `STY-313` (carrying former
  `STY-265` D7) for the mandatory pre-real-data ancestor-IAM check.

## Starting point

Audited at `97624fd9b` (where `STY-267` S1–S4 already landed `infra/bootstrap-env/logs.tf`
and `roadmapsPlatformOutputCleaner`, so `platform-job-stdout` sits directly in `logs.tf`
and the three custom roles sit alongside `roadmapsPlatformOutputCleaner`) and verified live
in `dev` on 2026-12-30 (owner-approved throwaway trial logged in
`docs/operations/google-cloud-hosting.md` _Changes made by hand_, zero standing IAM
change):

- `_Default` lives at `location = "global"` (`retentionDays = 30`) in `dev`; `STY-261` S1
  confirms `pre-prod`'s `_Default` bucket location before applying.
- Google Cloud Logging **refused** a parenthesised `AND (... OR ...)` view filter with
  `INVALID_ARGUMENT: Filter exceeds the view filter nesting depth limit of 1`, and
  **accepted** the flat anchored RE2 regex filter
  `log_id("run.googleapis.com/stdout") AND resource.type="cloud_run_job" AND resource.labels.location="europe-west2" AND resource.labels.job_name=~"^roadmaps-(create-tenant|invite-admin|revoke-invitation|lookup-person|disable-person|enable-person|remove-identity)$"`.
- Verified against Google IAM docs and installed `gcloud` 595.0.0:
  - `cloudsql.operations.get` does not exist; `cloudsql.instances.get` covers operation
    polling (`operations.get`).
  - `roles/run.jobsExecutor` holds only `run.jobs.run` and `run.executions.cancel` (cannot
    poll `api-migrate --wait`); `roles/run.invoker` on `api-migrate` alone plus
    `roadmapsExecutionReader` (`run.executions.get`, `run.executions.list`) is narrower and
    supports `--wait`.
  - `gcloud run jobs get-iam-policy` (`surface/run/jobs/get_iam_policy.yaml`) omits
    `iam.policy_version: 3` (unlike `services/get_iam_policy.yaml`), so conditional Cloud
    Run Job IAM policies must be read and written via Cloud Run's v2 REST API with
    `options.requestedPolicyVersion=3` and `etag`.

## Out of scope

- Live `pre-prod` apply of `infra/bootstrap-env/` and Stage 5, live platform CLI proof and
  clean baseline reset (`STY-261`).
- PAM entitlements, Resource Manager job tags and security alerts (`STY-268`).
- Retiring temporary IAP and live Cloud CDN `200` / raw-path proofs (`STY-310`).

## Delivery

### Departures

None. All four scenarios (S1–S4) were delivered in code and documentation with zero live
GCP calls.

### Contract for dependents

- `STY-261`: `infra/bootstrap-env/` declares `roadmapsPlatformJobRunner`,
  `roadmapsExecutionReader`, `pre-prod`-only `roadmapsPreProdDatabaseReset`, and the
  `_Default` (`location = "global"`) `platform-job-stdout` custom log view with its empty
  authoritative `roles/logging.viewAccessor` binding; `infra/scripts/run_platform_job.py`
  passes `--bucket=_Default`, `--location=global` and `--view=platform-job-stdout` to
  `gcloud logging read`; `docs/operations/google-cloud-hosting.md` carries the Cloud Run
  v2 REST IAM policy-v3 read/write commands (`-H @"$d/header"`, `etag`), scoped log-view
  grants, temporary IAP fragment-protection rule and `STY-261` D6 waiver, and manual
  `pre-prod` clean-empty baseline reset procedure.
- `STY-268` and `STY-122`: the three new operator custom roles (`roadmapsPlatformJobRunner`,
  `roadmapsExecutionReader` and `pre-prod`-only `roadmapsPreProdDatabaseReset`) and
  `platform-job-stdout` already sit in `infra/bootstrap-env/` across both `pre-prod` and
  `prod` (with `roadmapsPreProdDatabaseReset` excluded from `prod`), requiring no
  cross-stack state move for them. `roadmapsPlatformOutputReader` remains in
  `infra/modules/platform-operator/secrets.tf` and still needs `STY-268` S1's move into
  `infra/bootstrap-env/`.
- `STY-310`: `_Retire temporary IAP_` in `docs/operations/google-cloud-hosting.md`
  records the zero-real-data precondition (`STY-310` D1).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `infra/bootstrap-env/service-accounts.tf`, `infra/bootstrap-env/tests/bootstrap_env.tftest.hcl` (`pre-prod` exact permission sets, `prod` zero `roadmapsPreProdDatabaseReset`)                                                                                  |
| S2 ✅    | `infra/bootstrap-env/logs.tf`, `infra/bootstrap-env/tests/bootstrap_env.tftest.hcl` (exact flat filter, empty authoritative `viewAccessor` binding, `jobs.tf` lockstep), `infra/tests/test_run_platform_job.py` (`JOBS` lockstep), `terraform graph` edge check |
| S3 ✅    | `infra/scripts/run_platform_job.py` (`log_read_arguments`, `Cloud.event`), `infra/tests/test_run_platform_job.py` (`test_reads_logs_from_the_scoped_platform_job_stdout_view`)                                                                                  |
| S4 ✅    | `docs/operations/google-cloud-hosting.md`, `docs/adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md`, `infra/README.md`, `pnpm repo:test`, `pnpm test:docs`, `pnpm format:check`                                                 |

### Observations

- [experiment:timely-startup-checks] 2026-12-30 STY-309/r1-r2-startup-checks counter | delivery agent, Gemini Neon high | main 8083a6fed | schedule 3-minute startup check at each worker launch and read status once for non-reporting workers | scheduled 180s timers at R1 batch launch, R1 Codex retry launch and R2 recheck launch; checked non-reporting workers on time in all three | all running workers verified healthy with zero stall | STY-309
