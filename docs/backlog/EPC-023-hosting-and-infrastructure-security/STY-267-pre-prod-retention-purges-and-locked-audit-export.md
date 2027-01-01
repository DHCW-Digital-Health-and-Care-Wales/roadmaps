# STY-267: `pre-prod` retention purges and locked audit export

- **Status**: In progress — S1–S4 code, Terraform, tests and runbook delivered on `main`;
  S5 live synthetic proof and 730-day lock await an isolated operator session
- **Type**: Feature + Docs
- **Area**: Infrastructure + API + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-257](../_archive/EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md) (hard),
  [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  `STY-261` (hard for the
  live half)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §Records and retention, ADR-019 §Platform
  operators, §STY-102 amendments, §STY-104 / STY-259, §STY-260 / STY-270 & §STY-269
  amendments, ADR-020, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Makes `pre-prod` delete data it must not keep and permanently retain the security audit
record before real staff sign in. Scheduled jobs purge old sign-in transactions, ended
sessions and terminal invitations every six hours; a scheduled clean-up destroys unread
platform operator secret versions older than 12 hours every 12 hours; and security events
and Cloud Audit Logs are copied to a dedicated log bucket locked for two years (730 days)
with a project lien once proven on synthetic data. Raw request logs stay unlocked for 30
days. `prod`'s rollout stays in `STY-122`.

## Scope

New zero-argument unread-output clean-up CLI in the API package (reusing the stdlib Secret
Manager HTTP helper), reusable scheduled-job Terraform module wiring all four scheduled
Cloud Run jobs with Cloud Scheduler, moving the `audit-logs` and `request-logs` buckets,
sinks, exclusions and audit configs plus the new clean-up/scheduler identities and custom
clean-up role into the non-`dev` bootstrap stack (before locking, via documented Terraform
state moves) alongside widening and locking `audit-logs` at 730 days with a protected
project lien, mocked Terraform and API unit tests, runbook updates and live synthetic proof
on `pre-prod`.

## Acceptance criteria

### S1: Reusable scheduled-job module runs the three database retention purges every six hours (D5)

**Given** the reusable `scheduled-job` Terraform module wired into `infra/envs/pre-prod/`
and `infra/bootstrap-env/` enabling `cloudscheduler.googleapis.com` and declaring the
scheduler service account (`pre-prod-scheduler`)
**When** `pnpm infra:verify` runs and the stack is applied with a provenance-verified image
digest
**Then** `pre-prod-purge` is added to `cloud-sql-server-ca` secret readers in `secrets.tf`
(still holding zero access to `google-client-secret`, `platform-config` or
`platform-operator-output`, and holding PostgreSQL `roadmaps_purge` alone)
**And** three single-purpose Cloud Run v2 Jobs (`roadmaps-purge-transactions`,
`roadmaps-purge-sessions`, `roadmaps-purge-invitations`) run under `pre-prod-purge` on the
`isolated` subnet (`ALL_TRAFFIC`), `EXECUTION_ENVIRONMENT_GEN2`, `task_count = 1`,
`parallelism = 1`, `max_retries = 0`, pinned `cloud-sql-server-ca` secret mount, and only
`ROADMAPS_PURGE_DATABASE_URL` in `env`
**And** Cloud Scheduler invokes each job every **6 hours** (`europe-west2`) under
`pre-prod-scheduler` granted `roles/run.invoker` on each scheduled job resource alone (zero
`run.jobs.runWithOverrides` and zero grant on `api-migrate` or any platform operator job).

### S2: Scheduled unread `platform-operator-output` clean-up CLI destroys versions older than 12 hours every 12 hours (D6)

**Given** the production image, `infra/bootstrap-env/` declaring `pre-prod-output-cleanup`
and its custom role, and `infra/envs/pre-prod/`
**When** `roadmaps-purge-operator-outputs` runs in isolated mode (`python -I`, zero CLI
arguments, failing closed on any unexpected `ROADMAPS_*` variable, sharing
`platform/delivery.py`'s stdlib metadata-token and Secret Manager HTTPS helper and deriving
the `platform-operator-output` secret from the metadata server's project ID)
**Then** it lists all versions of `platform-operator-output`, destroys every non-destroyed
version — both `ENABLED` and `DISABLED` — older than **12 hours** (bounding stale age to
at most 24 hours on a 12-hour schedule), never calls `versions.access`, emits an
allow-listed JSON event on stdout naming each destroyed version number (which `STY-268`
alerts on) and a summary `purge.done` event (`table = "platform_operator_output"`,
`deleted_count`), and exits non-zero logging `purge.failed` if any list or destroy call
fails
**And** the scheduled Cloud Run v2 Job runs every **12 hours** on the `platform` subnet
(`ALL_TRAFFIC`) under `pre-prod-output-cleanup` holding **only** a bootstrap-owned minimal
custom role (`secretmanager.versions.list`, `secretmanager.versions.get`,
`secretmanager.versions.destroy` — never `versions.access` or `versions.add`) on
`platform-operator-output` alone and **zero** Cloud SQL or database login rights
**And** the hosting runbook records that destroying an unread invitation version does not
revoke the database invitation (still valid for up to 7 days), so an operator must run
`roadmaps-revoke-invitation` before reissuing.

### S3: `audit-logs` and `request-logs` move to `infra/bootstrap-env/`; `audit-logs` widens and locks at 730 days with a project lien (D4, D5, D7, D8)

**Given** `infra/bootstrap-env/` and `infra/envs/pre-prod/`
**When** the documented Terraform state moves complete before locking and `pnpm infra:verify`
passes
**Then** `audit-logs` and `request-logs` (buckets, sinks, `_Default` exclusions, `_AllLogs`
view bindings) plus the `cloudsql`, `secretmanager` and `run` Data Access audit configs live
in `infra/bootstrap-env/` so the `envs/pre-prod/` apply identity drops `roles/logging.admin`
once this move lands
**And** `request-logs` stays at **30 days, unlocked** (unchanged filter:
`http_load_balancer` and `run.googleapis.com/requests`)
**And** `google_logging_project_sink.audit`'s filter is widened with `OR`-only top-level
branches (leaving `_Default`'s exclusion on `cloudaudit.googleapis.com/data_access` alone
and updating mocked Terraform tests to assert the exclusion filter remains a standalone
branch of the sink) to copy:

- Cloud Audit Logs: `data_access`, `activity`, `system_event` and `policy`;
- API structured security events from `roadmaps` (`auth.*`, `authz.*`, including `CHO-148`'s
  `authz.refused` and `platform.person_created` once landed);
- **JSON `stdout` only** (`log_id("run.googleapis.com/stdout")` with `jsonPayload.message:*`,
  never `stderr`) from all seven platform operator jobs and all four purge/clean-up jobs.

**And** `audit-logs` carries `prevent_destroy = true`, a Terraform variable gating the
two-step live lock (`lock_audit_logs`, defaulting to `false` for Stage 1 synthetic proof at
30 days and flipped to `true` at **730 days** once every log class is proven), and a
`google_resource_manager_lien` (`resourcemanager.projects.delete`, `prevent_destroy = true`)
protecting the project from deletion while locked logs exist.

### S4: Unit and mocked Terraform tests prove every retention and export invariant

**Given** `apps/api/tests/` and `infra/`
**When** `pnpm api:test`, `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs` run
**Then** API unit tests prove `roadmaps-purge-operator-outputs` refuses CLI arguments and
unexpected `ROADMAPS_*` variables, destroys `ENABLED` and `DISABLED` versions strictly older
than 12 hours while leaving newer and already-`DESTROYED` versions untouched, never calls
`versions.access`, emits only allow-listed JSON fields on stdout (zero secret payload or
raw response bodies), and fails closed on HTTP/API errors
**And** mocked Terraform tests prove `pre-prod-scheduler` holds `roles/run.invoker` only on
the four scheduled jobs (never `api-migrate` or platform jobs), `pre-prod-output-cleanup`
holds zero `versions.access` / `versions.add` / Cloud SQL grants, the `audit-logs` sink
preserves the `data_access` exclusion branch and copies JSON `stdout` alone (excluding
`stderr`), and `request-logs` remains 30 days unlocked.

### S5: Live synthetic proof on `pre-prod` before locking `audit-logs` at 730 days (D5, D7, D8)

**Given** `pre-prod` holding synthetic data only (after `STY-261`'s clean reset and live
`RunJob` `--email` finding)
**When** the operator runs the two-step live proof under `STY-121` D2 host isolation
**Then** step 1 (unlocked at 30 days) proves:

- using a temporary one-off synthetic seed (e.g. a brief Data API session inserting aged
  synthetic rows past 1d/30d/90d alongside fresh ones, then returning to
  `DISALLOW_DATA_API`, deleting the temporary database login, confirming the Cloud SQL user
  list matches baseline and logging the seed in _Changes made by hand_), each DB purge job
  deletes rows past its age window and keeps newer rows;
- an unread `ENABLED` version and a `DISABLED` version of `platform-operator-output` past
  12 hours are destroyed by `roadmaps-purge-operator-outputs` while a fresh version stays,
  logging each destroyed version number and `purge.done`;
- **every** required log class reaches `audit-logs` (`data_access`, `activity`,
  `system_event`, `policy`, API `auth.*`/`authz.*`, purge/clean-up JSON `stdout`, and a
  real synthetic platform job's `platform.*` + `platform.refused` joining `execution_id` to
  Cloud Run's `RunJob` Data Access entry per ADR-019) while `stderr` and request logs do
  **not** enter `audit-logs`;
- after running `STY-261`'s clean-empty baseline restore, the synthetic job's `audit-logs`
  join remains readable.

**And** step 2 reviews `STY-261`'s `--email` capture finding (owner acceptance in D5 covers
retaining first-Admin `--email` for 730 days ahead of `CHO-149`'s `prod` DPIA), raises
`audit-logs` to **730 days**, applies `lock_audit_logs = true` and the project lien,
verifies `locked: true` and `retentionDays: 730`, and records evidence privately.

## Tests

- API unit tests for `roadmaps-purge-operator-outputs` following `apps/api/AGENTS.md`
  (pure cutoff/filtering logic and direct HTTP boundary tests matching `test_delivery.py`
  and `test_purge.py`, plus `verify-image.sh` smoke check).
- Mocked `terraform test` suites in `infra/modules/scheduled-job/tests/`,
  `infra/bootstrap-env/tests/` and `infra/envs/pre-prod/tests/` (non-trivial expressions,
  IAM invariants and filter-branch assertions only per `infra/AGENTS.md`).
- Live synthetic proof on `pre-prod` (S5) before locking `audit-logs`.

## Decisions

- **D1** (owner, 2026-12-23): deliver `pre-prod`'s part of `STY-122` here, ahead of `prod`,
  and keep every gate.
- **D2** (owner, 2026-12-23): this export is the lasting record of the test tenant's sign-ins
  and operator actions once `STY-269` resets the database.
- **D3** (owner, 2026-12-23): the locked export also copies `platform.refused` events from
  platform operator jobs, matching `STY-268` D3.
- **D4** (owner, 2026-12-23, `STY-260` D5): widen, raise retention on, and lock `STY-260`'s
  dedicated `audit-logs` bucket rather than creating a second audit bucket (`STY-260` keeps
  its sink and `_Default` exclusion as separate expressions for this).
- **D5** (owner, 2026-12-24, grilling R1–R2, with Opus): lock `audit-logs` at 730 days with
  project lien after 30-day proof (accepting any `RunJob` `--email` capture ahead of
  `CHO-149`'s `prod` DPIA;
  Phase 1 `TM-58` unchanged); keep `request-logs` 30d unlocked, 6-hourly 1d/30d/90d purges,
  and logs alone across `STY-269`'s reset (no open incident).
- **D6** (owner, 2026-12-24, grilling R1–R2, with Opus): run `roadmaps-purge-operator-outputs`
  (`python -I`, sharing `delivery.py` HTTP code) every 12h on `platform` subnet via a
  reusable `scheduled-job` module, destroying `ENABLED` and `DISABLED` versions >12h old
  under a bootstrap-owned SA + custom `list`/`get`/`destroy` role (no `access`/`add`/DB).
- **D7** (owner, 2026-12-24, grilling R1 Q3a, with Opus): widen `audit-logs`'s sink with
  `OR`-only branches to copy `data_access`, `activity`, `system_event`, `policy` audit logs,
  API `auth.*`/`authz.*` (and `CHO-148`'s `platform.person_created`), and JSON `stdout` alone
  (never `stderr`) from the 7 platform jobs and 4 purge/clean-up jobs.
- **D8** (owner, 2026-12-24, grilling R2 Q5a, with Opus): move `audit-logs`, `request-logs`,
  audit configs and the clean-up/scheduler SAs + clean-up custom role into
  `infra/bootstrap-env/` via state moves before locking so `envs/pre-prod` drops
  `roles/logging.admin` (and needs `iam.serviceAccountUser` on the new SAs).
- **D9** (agent, 2026-12-24, `CHO-148` delivery): `CHO-148` landed first, so the API already
  writes `authz.refused` and `platform.person_created`, and this story proves the sink copies
  both. `platform.person_created` needs its own branch: neither `auth.*` nor `authz.*` matches it.
- **D10** (owner, 2026-12-30, `STY-261` grilling R1 #1a & R2 #1a, with Opus): amends S5 for
  `pre-prod` proceeding behind `STY-291` temporary IAP without blocking on `STY-310` —
  synthetic `auth.*` and `authz.*` proof triggers in S5 run through a browser past IAP,
  S5 relies on `STY-261` D10's proven `RunJob` `execution_id` join (any `--email`
  observed by `STY-261` stays for 730 days once locked), and unless `STY-261` already
  promoted a `>= 97624fd9b` digest, S5 sets `platform_image` to the same `>= 97624fd9b`
  digest as `purge_image` and runs one output-producing platform job (`create-tenant` or
  `invite-admin`) with envelope verification and version destruction before its post-reset
  check so `97624fd9b`'s refactored `platform/delivery.py` is proven live. Because S1–S4
  (`97624fd9b`) kept `google_project_iam_audit_config.iap` in
  `infra/envs/pre-prod/edge.tf`, moving `pre-prod`'s conditional `iap.googleapis.com` API
  enablement and `DATA_WRITE` audit configuration into `infra/bootstrap-env/`
  (`var.environment == "pre-prod"` only, keeping `prod` free of IAP) is tracked in
  `STY-268` D13 before `envs/pre-prod` drops `projectIamAdmin`.
- **D11** (agent, 2026-12-30, from `STY-265` & `STY-266` grilling R1–R2, with Opus): amends
  D10 and S5's live notes — `STY-312` now owns moving `iap.googleapis.com` and its
  `DATA_WRITE` audit configuration permanently into `infra/bootstrap-env/` for **both**
  `pre-prod` and `prod` (superseding D10's `STY-268` / `pre-prod`-only note); if S5's
  clean-baseline restore runs after `STY-266` enables automated backups and PITR, the
  operator immediately re-applies `backup_configuration` (`STY-266` D5); if S5 runs
  **before** `STY-265`'s first approved promotion, S5 must align `migration_image` and
  `service_image` (and the initial Stage 4/Stage 6 baseline digest + commit SHA in
  `pre-prod.tfvars.json`) to the same `>= 97624fd9b` digest as `platform_image` and
  `purge_image` (before `STY-265` adds `ignore_changes`) so the 11 jobs match the serving
  digest when `STY-265` starts — or else run S5 after `STY-265`'s first promotion; and if
  S5 installs Stage 6 (`purge_image`) after `STY-265` lands, S5 confirms advancing
  `purge_image` leaves `api-migrate`, `roadmaps` and `roadmaps-public` untouched (`STY-265`
  S4, S6).
- **D12** (agent, 2026-12-31, `DEF-092` delivery): amends D10 and D11's minimum
  `platform_image` digest floor — `97624fd9b` predates `DEF-092`, so every platform
  operator job run in S5 requires a verified `main` digest containing `DEF-092` (which
  transitively carries `97624fd9b`'s refactored `platform/delivery.py` and which `STY-261`
  D13 promoted into `pre-prod`; confirm the live digest before S5).
- **D13** (owner, 2026-12-31, `STY-261` D14 & S4 live findings): updates S5's `audit-logs`
  proof expectations — neither Cloud Run v1 nor v2 `RunJob` `data_access` carries
  `execution_id`, so S5 verifies the exact `execution_id` → principal join through
  `audit-logs`'s `system_event` `/Jobs.RunJob` (`labels."run.googleapis.com/execution_name"`,
  `protoPayload.response.metadata.name`, `run.googleapis.com/creator`) paired with
  `data_access` (`principalEmail`, `authorizationInfo`, caller IP, user agent and refused
  `403`s); both `data_access` and `system_event` in `audit-logs` are confirmed to capture
  `--email` arguments and stay for 730 days once locked (accepted in D5/D10). Also note
  `STY-261` already completed S5's one-off `infra/bootstrap-env/` logging/audit-config
  moves (with `lock_audit_logs = false`) and `platform_image` promotion to a post-`DEF-092`
  digest.

## Starting point

Audited at `c57c05868`:

- `apps/api/pyproject.toml` already declares `roadmaps-purge-transactions`,
  `roadmaps-purge-sessions` and `roadmaps-purge-invitations` backed by
  `apps/api/src/roadmaps_api/purge/runner.py`, and `pre-prod-purge` already holds its Cloud
  SQL IAM login and PostgreSQL `roadmaps_purge` grant (`STY-256`, `STY-264`), needing only
  addition to `cloud-sql-server-ca` readers in `secrets.tf`.
- Secret Manager has no per-version expiration (`ttl`/`expire_time` deletes the entire
  secret container, and `version_destroy_ttl` only delays deletion after `destroy`); a
  `DISABLED` version still retains its payload until destroyed.
- `google_secret_manager_secret_iam_binding.no_output_readers` in
  `infra/modules/platform-operator/secrets.tf` authoritatively binds only
  `roadmapsPlatformOutputReader`, `secretAccessor` and `secretVersionManager` to `[]`, so
  a dedicated custom clean-up role (`list`/`get`/`destroy`) does not conflict.
- Cloud Logging retention increases are not retroactive on earlier entries, and Google's
  `LogBucket` REST API reference documents locked retention as immutable — so all bucket
  moves, filter checks and synthetic proofs must finish before flipping `lock_audit_logs = true`.
- `infra/bootstrap-env/apis.tf` does not yet enable `cloudscheduler.googleapis.com`.

## Out of scope

- `prod`'s purges and export, hosted tracing and `security.txt` (`STY-122`).
- Alert recipients, missed-run/destroyed-output alert policies and the wider alert set
  (`STY-268`).
- Formal Phase 1 DPIA sign-off for `prod` go-live
  (`CHO-149`) and
  zero-membership person retention (`EPC-028`).

## Delivery

### Departures

- **Stage 6 image variable (`purge_image`)** (agent): `infra/envs/pre-prod/variables.tf`
  gates all four scheduled jobs and the `output_cleanup` Secret Manager binding on a
  nullable `purge_image` variable (default `null`, requiring `migration_image != null` and
  `platform_image != null`, validated to the project's own Artifact Registry digest),
  matching `migration_image`, `service_image` and `platform_image` so Stages 1–5 (including
  `STY-261`) continue planning cleanly until a digest holding
  `roadmaps-purge-operator-outputs` is promoted.
- **Temporary IAP audit config remains beside `local.temporary_iap`** (agent):
  `google_project_iam_audit_config.iap` moved from the removed `audit-logs.tf` into
  `infra/envs/pre-prod/edge.tf` at the same resource address, since `STY-291`'s temporary
  `pre-prod`-only IAP toggle is retired outside `infra/bootstrap-env/`.
- **Staggered 6-hour DB purge minutes** (agent): the three DB purges run every 6 hours at
  `:00` (`transactions`), `:15` (`sessions`) and `:30` (`invitations`) UTC so expired
  sign-in transactions clear before session/invitation FK-aware purges run and cold DB
  connections do not burst together.

- **One-off state-removal scaffolding (`removed` blocks)** (agent, security review):
  `infra/envs/pre-prod/removed-logs.tf` and `infra/modules/edge/removed-request-logs.tf`
  declare `removed { lifecycle { destroy = false } }` for all 11 moved logging and
  audit-config addresses so an out-of-order environment apply cannot destroy live
  resources. Delete both files once `pre-prod`'s state has forgotten those addresses in
  `STY-267` S5.

### Contract for dependents

- `STY-268`:
  - `roadmaps-purge-operator-outputs` emits `WARNING` `purge.operator_output_destroyed`
    (`table = "platform_operator_output"`, `secret_version`) for each destroyed stale
    version, `INFO` `purge.done` (`table = "platform_operator_output"`, `deleted_count`),
    `ERROR` `purge.failed` (`table`, optional `secret_version`), `ERROR`
    `purge.invalid_args` (`table`), and `ERROR` `settings.invalid` (`invalid_settings`).
  - Bootstrap custom clean-up role ID is `roadmapsPlatformOutputCleaner`
    (`projects/<project>/roles/roadmapsPlatformOutputCleaner`) holding exact permissions
    `secretmanager.versions.destroy`, `secretmanager.versions.get`,
    `secretmanager.versions.list`.
  - Scheduled job names are `roadmaps-purge-transactions`, `roadmaps-purge-sessions`,
    `roadmaps-purge-invitations` and `roadmaps-purge-operator-outputs`.
- `STY-122`: `infra/modules/scheduled-job/` is reusable for `prod`; `infra/bootstrap-env/`
  already creates `prod-scheduler`, `prod-output-cleanup`, `roadmapsPlatformOutputCleaner`,
  `audit-logs` (gated on `lock_audit_logs`), `request-logs` and all five Data Access audit
  configs.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 ✅ | `infra/modules/scheduled-job/tests/scheduled_job.tftest.hcl`, `infra/bootstrap-env/tests/bootstrap_env.tftest.hcl` (`cloudscheduler.googleapis.com`, `pre-prod-scheduler`), `infra/envs/pre-prod/tests/pre_prod.tftest.hcl` (`each_login_and_secret_reader_is_named`, `the_four_scheduled_jobs_are_scoped_to_their_own_accounts_and_subnets`) |
| S2 ✅ | `apps/api/tests/test_operator_outputs.py`, `scripts/container/verify-image.sh`, `infra/bootstrap-env/tests/bootstrap_env.tftest.hcl` (`roadmapsPlatformOutputCleaner`), `infra/envs/pre-prod/tests/pre_prod.tftest.hcl`, `docs/operations/google-cloud-hosting.md` (unrevoked-invitation warning) |
| S3 ✅ | `infra/bootstrap-env/tests/bootstrap_env.tftest.hcl` (`audit_and_request_logs_filters_and_stage_one_defaults`, `stage_two_locks_audit_logs_at_730_days_with_project_lien`, `broad_log_readers_are_refused`), `terraform graph` on backend-free copies, `docs/operations/google-cloud-hosting.md` (state moves and removal of `roles/logging.admin` from `envs/pre-prod`) |
| S4 ✅ | `pnpm api:test`, `pnpm infra:verify`, `pnpm repo:test`, `pnpm test:docs` |
| S5 ⏳ | Runbook procedure documented in `docs/operations/google-cloud-hosting.md`; `STY-261` completed the bootstrap logging moves and post-`DEF-092` `platform_image` promotion (D13); live synthetic purge proof and irreversible 730-day lock await an isolated operator session |
