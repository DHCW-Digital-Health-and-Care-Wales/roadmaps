# STY-268: `pre-prod` security alerts and operator start rights

- **Status**: Proposed — grilled with owner (2026-12-24, R1–R2, with Opus); ready once
  prerequisites are delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-270](../_archive/EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md) (hard),
  [CHO-148](../_archive/chores/CHO-148-emit-authz-refused-structured-api-security-event.md) (hard —
  emits the `authz.refused` and `platform.person_created` API events alerted on here),
  `STY-265` (hard — promotion pipeline triggers and alerts),
  `STY-312` (hard — `policy-check`, first version of `infra/modules/security-alerts/`,
  bounded `<env>-infra-apply` SAs and `prod`'s initial `infra/bootstrap-env/`),
  `STY-267` (hard — its purge
  and unread-secret alerts and bootstrap log-bucket move),
  `STY-261` (hard for the
  live half),
  `STY-309` (hard — already declares `roadmapsPlatformJobRunner`,
  `roadmapsExecutionReader`, `pre-prod`-only `roadmapsPreProdDatabaseReset` and the
  `platform-job-stdout` `_Default` log view in `infra/bootstrap-env/`)
- **Binding ADRs**: ADR-018 §Records and retention, ADR-019 §Platform operators, §STY-102
  amendments, §STY-104 / STY-259 & §STY-260 / STY-270 amendments, ADR-020, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Adds security alerting and time-limited operator start rights in `pre-prod` before real
staff sign in. Alerts route to the owner (email plus mobile push) and a second person
(email), covering sign-in/authorisation refusals, Cloud Armor spikes, every
`platform_audit_log` entry and operator failure, database tampering, missed
purges/`policy-check`, and changes to logging, alerting, tags, liens, snoozes or PAM
controls (in `prod`'s bootstrap stack too). Standing start rights on platform jobs are
replaced by tiered, Resource Manager tag-conditioned Privileged Access Manager (PAM)
entitlements. DHCW security monitoring and `prod`'s operational handover stay in `STY-122`.

## Scope

Completes the `infra/bootstrap-env/` security-control trust boundary (project IAM,
`platform`/`purge` service accounts, custom operator roles, Resource Manager tag key and
values, PAM entitlements and security alerts), adds reusable `infra/modules/operator-access/`
and `infra/modules/security-alerts/` Terraform modules (replacing `STY-265`'s minimal
IAM/DNS alerts in `pre-prod` and `prod`, plus a `pre-prod`-only temporary reset
entitlement), binds explicit tier and non-tier tags to every Cloud Run job, runs a small
logged `dev` trial of unproven GCP behaviours before applying live, proves every alert and
expired-grant refusal on synthetic data in `pre-prod`, amends ADR-019 and finishes the PAM
runbook.

## Acceptance criteria

### S1: Security-control trust boundary consolidated in `infra/bootstrap-env/` with explicit tags on every Cloud Run job (D5, D8)

**Given** `infra/bootstrap-env/` and `infra/envs/pre-prod/` (after `STY-267` D8's logging
and clean-up/scheduler moves)
**When** `pnpm infra:verify` runs and documented state moves complete
**Then** `infra/bootstrap-env/` enables `monitoring.googleapis.com` and
`privilegedaccessmanager.googleapis.com` and owns all project-level security controls:
`database_login` IAM, `platform`, `purge`, `output-cleanup` and `scheduler` service
accounts, all custom operator and clean-up roles (`roadmapsPlatformOutputReader`, the
custom Cloud Run job-runner role holding `run.jobs.get`, `run.jobs.run`,
`run.jobs.runWithOverrides`, `run.executions.get`, `run.executions.list` and zero
`run.jobs.update`, and `STY-267`'s clean-up role), `audit-logs` and `request-logs`, one
Resource Manager tag key (`roadmaps_job_tier`) with explicit values (`contain`, `restore`,
`issue_or_disclose`, `migrate`, `scheduled`), PAM entitlements, and all security alert
policies and notification channels
**And** `infra/envs/pre-prod/`'s bounded apply identity (`STY-265` D5) now drops
`roles/resourcemanager.projectIamAdmin` and `roles/iam.roleAdmin` (having dropped
`roles/logging.admin` in `STY-267`), keeping `roles/iam.serviceAccountUser` on the
workload/scheduler accounts and `roles/resourcemanager.tagUser` on the tag values alone
**And** Terraform enforces non-authoritative project IAM (no `google_project_iam_policy` or
`google_project_iam_binding` in any stack) so Terraform applies never wipe active PAM grants
**And** every Cloud Run job receives an explicit tag value on `roadmaps_job_tier` — the
seven platform jobs receive their tier value, **`api-migrate` receives `migrate`**, and the
four scheduled purge/clean-up jobs receive **`scheduled`** — overriding any inherited
project/folder/org tag so no operator tier can ever reach `api-migrate` or the scheduled
jobs
**And** `policy-check` asserts **effective** tags on every Cloud Run job, asserts no tier
tag value is bound at project level, asserts the **exact permission sets** of every custom
operator and clean-up role (`roadmapsPlatformOutputReader`, the job-runner role, `STY-267`'s
clean-up role and `STY-261`'s reset role while present), recognises PAM's org service
agent, verifies operator bindings carry a PAM expiry bounded to the entitlement's
`max_request_duration` (refusing permanent operator grants and hand-made far-future
expiries, while honouring the declared temporary exception for the owner's standing
`projectIamAdmin` in `pre-prod` until `STY-269` step 7 removes it), and asserts the alert
policies exist.

### S2: Tiered PAM entitlements replace standing operator start rights (D6, D7)

**Given** `infra/modules/operator-access/` instantiated in `infra/bootstrap-env/`
**When** the owner requests operator access from their `STY-121` D2 agent-proof account
**Then** three reusable tag-conditioned entitlements exist (matching permanent Resource
Manager tag value IDs, with Secret Manager scoped by `resource.name` — zero secret tags
needed — and **unconditional** scoped log read `logging.logEntries.list` on all tiers so
`infra/scripts/run_platform_job.py` always reads job results and refusals):

- **Contain** (`roadmaps-disable-person`, `roadmaps-revoke-invitation`, tag `contain`): max
  **1 hour** (`3600s`), zero Secret Manager access;
- **Restore** (`roadmaps-enable-person`, `roadmaps-remove-identity`, tag `restore`): max
  **1 hour** (`3600s`), zero Secret Manager access;
- **Issue or disclose** (`roadmaps-create-tenant`, `roadmaps-invite-admin`,
  `roadmaps-lookup-person`, tag `issue_or_disclose`): max **1 hour** (`3600s`), plus
  `roadmapsPlatformOutputReader` conditioned to `platform-operator-output` alone (never
  `secretVersionManager`).

**And** a **`pre-prod`-only Reset** entitlement (max **2 hours**, `7200s`, `STY-261`'s
custom reset role scoped to Cloud SQL restore plus `run.jobs.run` on tag **`migrate`**
alone — never reaching any platform or scheduled job — and zero Secret Manager access) is
declared **outside** the reusable module so `prod` can never enable it (retired and deleted
in `STY-269`)

**And** two bounded administrative PAM entitlements are defined and applied in **both
`pre-prod` and `prod`** (with zero operator tiers or `reset` in `prod`, which wait for
`STY-122`): a **`projectIamAdmin` entitlement** (max **1 hour**, `3600s`, bounded by a
`modifiedGrantsByRole` condition listing at most 10 permitted roles and excluding
IAM-setting, PAM-admin, role-admin and service-account impersonation roles) and an
**owner-equivalent `bootstrap-apply` entitlement** (max **1 hour**, `3600s`, bundling only
the exact roles needed for reviewed `infra/bootstrap-env/` applies so routine applies never
need ad hoc self-grants). In `prod`, `STY-268` retires any temporary standing
`projectIamAdmin` at the end of its `prod` bootstrap apply so `STY-121` starts with zero
standing `projectIamAdmin`; in `pre-prod`, the owner keeps standing `projectIamAdmin`
through `STY-269` step 7 (explicitly documented alongside `SetIamPolicy`/PAM alerts)

**And** every entitlement requires an unstructured justification (runbook: ticket or
execution reference, never a person's name), accepts an optional `approvers` input
(`approvers = []` auto-approved JIT for the solo operator until `prod` handover in
`STY-122`, where `STY-121`/`STY-122` confirms whether `prod` requires non-empty `approvers`
on `restore`, `issue-or-disclose`, `projectIamAdmin` and `bootstrap-apply` before real
data), and if the `dev` trial (S5) shows `run.executions.get`/`list` does not inherit job
tags, grants execution read/list in a separate read-only binding without widening
`run.jobs.run` to `api-migrate` (falling back to tier-scoped impersonated service accounts
only if tags fail on Cloud Run jobs altogether — which alters `RunJob` attribution to
delegation info, so taking that fallback returns to the owner and re-proves the
`TM-58`/ADR-019 join).

### S3: Notification channels and security alerts cover sign-in, operator, DB, edge, missed-run and tamper events (D2, D3, D4, D9)

**Given** the reusable `infra/modules/security-alerts/` module instantiated in `pre-prod`'s
and `prod`'s `infra/bootstrap-env/` stacks (replacing `STY-265`'s minimal IAM/DNS alerts)
**When** `pnpm infra:verify` runs and alerts are applied (allowing a second apply if Google
has not yet registered a brand-new log-based metric)
**Then** every alert routes to the owner's **email** (primary) + optional pre-paired Google
Cloud **Mobile App** push channel ID (passed via private `tfvars`, never relying on SMS
alone) and the **second person's email**, with all burst/spike thresholds held in private
`tfvars` (zero thresholds or addresses in committed files)

**And** repeatable events use **user-defined log-based metrics** (avoiding Cloud Monitoring's
20 notifications/day cap on `condition_matched_log`) or **built-in metrics**:

- **Sign-in & access:** bursts of `auth.sign_in_refused`, bursts of `authz.refused`
  (`CHO-148`), any `authz.unknown_permission`, mass session revocations
  (`auth.signed_out_all`, `platform.person_disabled`, `platform.identity_removed` above
  threshold), and Cloud Armor denials + `429` spikes via built-in Load Balancer / Cloud
  Armor metrics;
- **Every `platform_audit_log` entry & operator failure:** all 7 committed `platform.*` job
  events, API-driven `platform.person_created` (`CHO-148`, covering new-person invitation
  redemption per ADR-019), every `platform.refused`, `platform.failed`,
  `platform.invalid_arguments` and `settings.invalid` from platform jobs, plus Cloud Run
  `RunJob` Data Access entries on platform jobs (catching post-commit crashes before stdout
  flushes), grouped by `execution_id` where supported;
- **Missed & failed scheduled runs:** `purge.failed`, `purge.invalid_args`,
  `settings.invalid` **and failed Cloud Run job executions** across all four scheduled jobs,
  any unread `platform-operator-output` version destroyed by `STY-267`'s clean-up job,
  PromQL absence alerts on **successful** Cloud Run job executions (within Google's
  23.5-hour window) for all four scheduled jobs, and a matching absence alert on
  `policy-check`'s actual runtime completion signal (running at least every 6–12 hours so
  the 23.5-hour window never flaps: Cloud Build build-success metric if `STY-265` uses
  Cloud Build, or Cloud Run successful execution otherwise).

**And** rare control-plane tamper events use dedicated **log-matched alerts** (split so
noise on one cannot hit the 20/day cap on another):

- **PAM:** (1) _Operator grant used_ (`CreateGrant`, `ApproveGrant` matching the three
  Terraform-declared operator entitlement names), (2) a **dedicated policy** for
  high-privilege _Admin/reset grant used_ (`CreateGrant`, `ApproveGrant` matching the
  Terraform-declared `projectIamAdmin`, `bootstrap-apply` and `reset` entitlement names),
  and (3) _PAM changed_ as the **complement by entitlement** — any
  `privilegedaccessmanager.googleapis.com` Admin Activity entry not matching one of those
  two declared-entitlement grant filters (catching `UpdateSettings`, entitlement CRUD,
  `RevokeGrant`, `DenyGrant`, `WithdrawGrant`, **and** grants on any hand-created
  entitlement outside Terraform);
- **Operator, job, tag & IAM tampering:** any change to any Cloud Run job or its IAM, **any
  Resource Manager tag key, value, binding or tag-IAM change in the project**, any
  `UpdateRole` on custom operator/clean-up roles, any new version of or IAM change on
  `platform-config` (expected during reviewed applies per D4), and any `SetIamPolicy`
  change (**never** exempting PAM's org service agent by principal alone, which would hide
  parent folder/org grants — keep unexempted or exempt only exact project-entitlement role
  deltas);
- **Database:** `cloudsql.instances.restoreBackup`, `ALLOW_DATA_API` enabled, and any new
  Cloud SQL user;
- **Controls themselves (in `pre-prod` and `prod`):** any change to log sinks, exclusions,
  log buckets, Data Access audit configs, **project liens (`DeleteLien`) or project deletion
  (`DeleteProject`)**, alert policies, notification channels, **Monitoring snoozes
  (`CreateSnooze`, `UpdateSnooze`)**, log-based metrics, **Cloud Scheduler job
  pause/update/delete**, **Service Usage `DisableService`** (for `monitoring`, `logging`,
  `cloudscheduler`, `privilegedaccessmanager`, `run`, `secretmanager`, `sqladmin`),
  `STY-265`'s **approval-setting**, promotion-trigger or webhook-secret changes, IAM or
  Cloud DNS, plus `STY-265`'s started-promotion alert.

### S4: Operator PAM, alert-response runbook and ADR-019 amendment with zero private identifiers

**Given** `docs/operations/google-cloud-hosting.md` and `docs/adr/ADR-019-*.md`
**When** `pnpm repo:test` and `pnpm test:docs` run
**Then** the public runbook documents requesting a PAM grant beside
`infra/scripts/run_platform_job.py`, the justification convention (ticket/reason reference,
never a person's name), expected vs suspicious alerts (including reviewed `platform-config`
version adds), the second person's response checklist pointing to DHCW's private store for
concrete break-glass grants, escalation contacts and recovery steps (per the runbook's
_Private only_ table), and the residual risks that folder/org PAM entitlements log above
the project (`STY-121` D9) and single-project self-monitoring is circular until `STY-122`
adds DHCW security monitoring
**And** delivering this story amends `ADR-019` (_Platform operators_) from direct per-job
bindings to tag-conditioned PAM entitlements with explicit non-tier tags on `api-migrate`
and scheduled jobs
**And** zero email addresses, channel IDs, project IDs, thresholds, live API/policy states
or escalation contacts appear in committed files.

### S5: Throwaway `dev` trial settles unproven GCP behaviours ahead of live `pre-prod` apply (D10)

**Given** owner-approved throwaway testing in `dev` (`infra/AGENTS.md`, logged in the
runbook's _Changes made by hand_, never touching a log bucket lock and removing every
temporary resource/grant immediately after; item 3 runs ahead of `STY-261`)
**When** the trial runs
**Then** it records observed answers for all seven unproven GCP behaviours:

1. tag-conditioned `run.jobs.runWithOverrides` allows a tagged job and refuses a non-tier
   one;
2. whether `run.executions.get` and `run.executions.list` inherit the job's tag or need a
   separate read-only binding;
3. whether Cloud Run jobs accept conditional bindings via `set-iam-policy` (run before
   `STY-261`);
4. the exact principal and IAM delta recorded in `SetIamPolicy` when PAM activates/expires
   a grant (and where a parent-scope entitlement logs, if testable);
5. whether `condition_matched_log` fires on Data Access entries excluded from `_Default`
   and routed to a custom bucket;
6. whether recreating a Cloud Run job drops its Resource Manager tag binding;
7. that a tier tag bound on the project reaches an untagged job, and binding an explicit
   non-tier value (`migrate`/`scheduled`) on the job overrides and blocks it.

### S6: Live synthetic proof on `pre-prod` verifies every alert and expired-grant refusal

**Given** `pre-prod` holding synthetic data only (after `STY-261` and `STY-267`)
**When** the operator runs the live verification under `STY-121` D2 host isolation
**Then** each alert category — including new-person redemption (`platform.person_created`,
also confirmed directly in `STY-267`'s `audit-logs` bucket since `CHO-148` lands after
`STY-267`), a misconfigured scheduled job (`settings.invalid`), a paused/missed schedule,
an approval-setting change, a tag change, a snooze/tamper check and a control-plane change
— is triggered once synthetically and confirmed delivered to both the owner (email + mobile
push) and the second person (email)
**And** custom-role permission drift is proven to fail `policy-check`
**And** using **only** each PAM grant, the operator proves in `pre-prod`: each tier starts
its own jobs and collects output / reads refusals via `run_platform_job.py`, refuses
`api-migrate` (tag `migrate`), scheduled jobs (tag `scheduled`) and other-tier jobs
(including when a tier tag is inherited), an audit-only tier holds zero Secret Manager
access on `platform-operator-output`, and once expired or revoked, starting the job is
refused — with all temporary `STY-261` operator grants absent in the post-proof IAM diff
**And** in `prod`, the operator proves activating `bootstrap-apply` and `projectIamAdmin`
entitlement grants, confirms refusal after expiry, and records zero standing
`projectIamAdmin` in `prod`'s post-proof access inventory (ahead of `STY-121`).

## Tests

- Mocked `terraform test` suites in `infra/modules/operator-access/tests/`,
  `infra/modules/security-alerts/tests/`, `infra/bootstrap-env/tests/` and
  `infra/envs/pre-prod/tests/` covering tag-condition expressions, explicit `migrate`/
  `scheduled` tags on non-operator jobs, zero `secretVersionManager`, `reset` absent from
  the reusable module, `bootstrap-apply` 1h bound and role list, `modifiedGrantsByRole` on
  `projectIamAdmin` (≤10 roles, excluding IAM/PAM/role-admin/impersonation roles), PAM
  complement-by-entitlement alert filter, notification channel wiring, metric vs log-match
  separation, and non-authoritative project IAM guard.
- Unit tests in `infra/tests/test_policy_check.py` covering PAM org service agent,
  bounded-expiry PAM grant validation (refusing permanent and far-future bindings),
  exact custom-role permission-set assertions, temporary standing `projectIamAdmin`
  exception, effective job-to-tag + zero project-tier tag assertions, and alert-policy
  presence checks.
- Live `dev` trial (S5) and live `pre-prod` synthetic proof (S6).

## Decisions

- **D1** (owner, 2026-12-23): deliver `pre-prod`'s part of `STY-122` here, ahead of `prod`,
  and keep every gate.
- **D2** (owner, 2026-12-23): `pre-prod` alerts go to the owner, as responder, and by email to
  a second person until `STY-122` adds DHCW security monitoring. The owner confirmed this
  needs no new Phase 1 sign-off.
- **D3** (owner, 2026-12-23): alert on every `platform.refused` event from platform operator
  jobs alongside `platform_audit_log` entries (inherited by `STY-122` for `prod`).
- **D4** (owner, 2026-12-23, `STY-260` D6 & `STY-270` D1, D4): `platform-config` version
  adds occur during reviewed `terraform apply` changes (expected in the alert runbook);
  start-right grants use a custom list/get/access/destroy Secret Manager role on
  `platform-operator-output` for output-producing runs only (zero Secret Manager IAM for
  audit-only commands), beside `infra/scripts/run_platform_job.py`.
- **D5** (owner, 2026-12-24, grilling R2 Q5a, with Opus): consolidate project security
  controls (IAM, `platform`/`purge`/clean-up/scheduler SAs, audit configs, custom roles,
  log buckets, tag key/values, PAM, alerts) in `infra/bootstrap-env/`; `STY-265` applies
  `prod`'s bootstrap with minimal IAM/DNS alerts, and `STY-268` replaces them with the
  shared alert module and drops `projectIamAdmin`/`iam.roleAdmin` from `envs/pre-prod`.
- **D6** (owner, 2026-12-24, grilling R1–R2, with Opus): use GCP PAM (prerequisites
  verified privately by owner) with reusable `contain`, `restore`, `issue-or-disclose` (1h)
  and `pre-prod`-only `reset` (2h, outside module, tag `migrate`), scoped via explicit
  `roadmaps_job_tier` tags on every job (`migrate`/`scheduled` blocking inheritance) and
  Secret Manager `resource.name`, amending ADR-019 on delivery.
- **D7** (owner, 2026-12-24, grilling R1–R2, with Opus): run PAM as solo-operator JIT
  (`approvers = []`, mandatory justification, `STY-121` D2 account, alerts to owner + second
  person) until `prod` handover (`STY-122`); keep standing `projectIamAdmin` during
  `pre-prod` stand-up (`STY-265`–`STY-269`, accepted residual in `STY-265` D5), then use
  bounded `projectIamAdmin` + `bootstrap-apply` PAM entitlements (and in `prod` from day 1).
- **D8** (owner, 2026-12-24, grilling R2 Q5a, with Opus): keep project IAM non-authoritative
  so applies never wipe PAM grants; `policy-check` validates PAM's org service agent,
  bounded PAM expiries (with a temporary declared exception for standing `projectIamAdmin`
  removed in `STY-269`), effective job tags, zero project-tier tags and alert presence.
- **D9** (owner, 2026-12-24, grilling R1–R2, with Opus): split `authz.refused` and
  `platform.person_created` into [CHO-148](../_archive/chores/CHO-148-emit-authz-refused-structured-api-security-event.md);
  use log-based/built-in metrics for repeatable/Cloud Armor events, successful-run absence
  for purges/`policy-check`, split log-matches for control/PAM/tag/lien/snooze/scheduler
  tampering (never blanket-exempting PAM from `SetIamPolicy`), private thresholds and push.
- **D10** (owner, 2026-12-24, grilling R2 Q6a, with Opus): run one logged, cleaned-up
  throwaway `dev` trial (S5; item 3 ahead of `STY-261`) to verify the seven unproven GCP
  behaviours before applying live; if Resource Manager tags cannot scope Cloud Run jobs,
  fall back to tier-scoped impersonated service accounts with expiring `serviceAccountTokenCreator`.
- **D11** (agent, 2026-12-24, `CHO-148` delivery): `CHO-148` landed before `STY-267`, not
  after it as S6 says, so `STY-267` can prove both API events reach `audit-logs`; S6's check
  of the bucket stays as a confirmation. The `authz.refused` alert's runbook treats a
  line's `person_id` as whose session was used, not who meant the request: a page on a
  same-site host can make a signed-in person's browser send `GET`s that are refused.
- **D12** (owner, 2026-12-24, on the `CHO-148` PR): S3's alerts also cover the volume of
  logs written to `audit-logs`, its threshold private as the others' are. `STY-267` locks
  that bucket for 730 days, so lines a signed-in person floods it with cannot be deleted
  early, and the edge's per-address limits slow a flood without capping its total.
- **D13** (owner, 2026-12-30, `STY-261` grilling R1 #1a, #4a, #6a & R2 #1a, #2a, with
  Opus): amends S1, S2, S3, S5, D6 and D10 — (i) S1's job-runner role is split into
  `roadmapsPlatformJobRunner` (`run.jobs.get`, `run.jobs.run`, `run.jobs.runWithOverrides`)
  and `roadmapsExecutionReader` (`run.executions.get`, `run.executions.list`), already
  declared alongside `pre-prod`-only `roadmapsPreProdDatabaseReset` in
  `infra/bootstrap-env/` by `STY-309` (zero cross-stack state move; `policy-check` asserts
  all of their exact permission sets); (ii) S2's operator log access uses
  `roles/logging.viewAccessor` conditioned by `resource.name` on `_Default`'s
  `platform-job-stdout` view rather than project-level `logging.logEntries.list`, and
  `reset` pairs `roadmapsPreProdDatabaseReset` with `roles/run.invoker` on tag `migrate`
  plus `roadmapsExecutionReader`; (iii) S5 item 3 / D10's conditional Cloud Run Job IAM
  binding trial runs directly on `pre-prod` during `STY-261` (using Cloud Run's v2 REST
  API at IAM policy version 3); and (iv) while `pre-prod` runs behind `STY-291` temporary
  IAP without waiting on `STY-310`, move `pre-prod`'s conditional `iap.googleapis.com` API
  enablement and `DATA_WRITE` audit configuration from `infra/envs/pre-prod/edge.tf` into
  `infra/bootstrap-env/` (`var.environment == "pre-prod"` only, keeping `prod` free of
  IAP) via state move before `envs/pre-prod` drops `projectIamAdmin`, and extend S3's
  tamper alerts to cover backend-service `iap.enabled` updates, `UpdateIapSettings` (a
  Data Access entry, so gated on S5 item 5), `iap.googleapis.com` in `DisableService`, and
  IAP backend `SetIamPolicy` changes (with synthetic `auth.*`/`authz.*` triggers in S6
  sent via browser past IAP).

- **D14** (owner, 2026-12-30, `STY-265` grilling R1–R2, with Opus): aligns S1–S3 with
  `STY-312` and `STY-265` — (i) `STY-312` creates the first version of
  `infra/modules/security-alerts/` in `infra/bootstrap-env/` (IAM, DNS, IAP, approval/trigger
  and Cloud SQL backup-failure/delete/`restoreBackup`/PITR-disabled alerts) and moves
  `iap.googleapis.com` + `DATA_WRITE` audit config permanently into `infra/bootstrap-env/`
  for **both** `pre-prod` and `prod` (replacing D13's `var.environment == "pre-prod"` guard)
  with a per-backend `iap_backends` toggle and GA `roles/iap.viewer` in `policy-check`;
  (ii) `STY-268` extends that same alert module (retaining the Cloud SQL backup/PITR alerts,
  dropping the webhook-secret alert since `STY-265` D10 uses manual Pub/Sub start, and
  documenting `STY-265`'s `api-migrate` image patch as an expected job-change event); and
  (iii) S2's PAM entitlements include `STY-312`'s custom `iam.serviceAccounts.getAccessToken`
  impersonation grant for `<env>-infra-apply` alongside `bootstrap-apply` and
  `projectIamAdmin`.
- **D15** (owner, 2026-12-31, `STY-261` D9, D14 & S2/S4 live findings): settles S5 item 3
  and updates S3/S6 for live Cloud Run behaviour — (i) `STY-261` proved conditional Cloud
  Run Job IAM bindings accepted and enforced (returning `403` on expiry) at policy version 3
  via Cloud Run v2 REST, and proved per-job `roadmapsExecutionReader` covers execution reads
  directly; (ii) neither Cloud Run v1 nor v2 `RunJob` `data_access` carries `execution_id`,
  so S3's `RunJob` Data Access alert does not assume `execution_id` on `data_access` (exact
  `execution_id` attribution uses `audit-logs`'s `system_event` `/Jobs.RunJob`
  `run.googleapis.com/creator` paired with `data_access`); and (iii) because `STY-261`'s
  job applier and operator were the same account, S6 adds a pre-real-data distinct-principal
  check proving `system_event` / Execution `run.googleapis.com/creator` records the invoker
  (not the job applier) when applier and operator differ (shared with `STY-313` D3).

## Starting point

Audited at `c57c05868`:

- PAM prerequisites on `pre-prod` were verified by the owner on 2026-12-24; evidence is
  held in DHCW's private governance record (`infra/AGENTS.md`).
- `gcloud run jobs add-iam-policy-binding` (`595.0.0`) has no `--condition` flag (unlike
  `gcloud run services`), and `run.googleapis.com` is not in Google's `resource.name` IAM
  Conditions attribute table — hence Resource Manager tags for Cloud Run jobs (with explicit
  non-tier values on `api-migrate` and scheduled jobs to block tag inheritance), while
  Secret Manager supports `resource.name` natively.
- Google Cloud Monitoring caps `condition_matched_log` policies at 20 notifications/day per
  policy and metric-absence windows at 23.5 hours (requiring an earlier data point), while
  Google Cloud Mobile App (`mobile_app`) notification channels cannot be provisioned by
  Terraform and must be paired in the app and referenced by resource name via private
  `tfvars`.
- Every PAM mutation (`CreateGrant`, `ApproveGrant`, `RevokeGrant`, `DenyGrant`,
  `WithdrawGrant`, `UpdateSettings`, entitlement CRUD) emits Admin Activity audit logs
  (always on; long-running operations log twice).
- `infra/bootstrap/policy-check/policy_check.py`'s `is_service_agent` regex only matches
  project-scoped `service-<PROJECT_NUMBER>@...` agents, not PAM's
  `service-org-<ORG_NUMBER>@gcp-sa-pam.iam.gserviceaccount.com`, and `check_policies`
  matches `(role, member)` without checking bounded expiry conditions.

## Out of scope

- DHCW security monitoring as a destination, `prod`'s other alerts, operational-team
  second-person PAM approval handover, and `prod`'s platform jobs (`STY-122`).
- Strict allow-listing of all non-service-account project bindings (`CHO-115`).
- Emitting `authz.refused` and `platform.person_created` structured API log events
  ([CHO-148](../_archive/chores/CHO-148-emit-authz-refused-structured-api-security-event.md)).
