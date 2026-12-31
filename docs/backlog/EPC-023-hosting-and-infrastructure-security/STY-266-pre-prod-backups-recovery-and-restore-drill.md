# STY-266: `pre-prod` backups, point-in-time recovery and restore drill

- **Status**: In progress — S1 Terraform/mocked tests and S4 runbook delivered on
  `feat/sty-266-pre-prod-backups-pitr`; S1 live apply and S2–S3 restore drill await
  `STY-261`, `STY-312` live apply and an isolated `STY-121` D2 operator session
- **Type**: Feature + Docs
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-256](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [STY-264](../_archive/EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md) (hard),
  `STY-261` (hard for the live half),
  `STY-312` (hard for the live half — supplies `pre-prod` guard rails, `policy-check` and
  bounded `terraform apply` before the drill; this story runs before `STY-265`'s first
  promotion)
- **Binding ADRs**: ADR-015, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Turns on `pre-prod`'s automated UK backups (7 daily backups) and point-in-time recovery (7
days of transaction logs) with Google-managed encryption and no standby database, then
proves end-to-end service and data recovery on synthetic history before `pre-prod` holds
real data. The drill clones to a chosen moment, restores that clone's backup onto
`roadmaps` to verify private-IP and Terraform continuity, confirms `STY-264`'s clean-empty
baseline backup still restores and immediately re-applies Terraform's backup configuration.
`prod`'s recovery and high availability stay in `STY-121`.

## Scope

`infra/envs/pre-prod/database.tf` automated backup and PITR configuration with mocked
`terraform test` assertions, recovery and post-restore security runbook updates in
`docs/operations/google-cloud-hosting.md` (including `STY-261`/`STY-269` reset runbook
alignment for Cloud SQL's backup-configuration reset on in-place restore), and a live
isolated-host restore drill on synthetic history in `pre-prod`.

## Acceptance criteria

### S1: Automated UK backups (7 daily) and 7-day PITR enabled in `infra/envs/pre-prod/` (D4)

**Given** `infra/envs/pre-prod/database.tf` (`POSTGRES_18`, `ENTERPRISE`, `db-custom-1-3840`,
`ZONAL`, `europe-west2`, Google-managed encryption, no HA per D2)
**When** `pnpm infra:verify` runs and the reviewed saved plan is applied under `STY-312`'s
bounded `pre-prod-infra-apply` identity from an isolated `STY-121` D2 host
**Then** `backup_configuration` enables `enabled = true`, `location = "europe-west2"`,
`point_in_time_recovery_enabled = true`, `transaction_log_retention_days = 7` and
`backup_retention_settings` keeping **7** daily automated backups (`retention_unit =
"COUNT"`), with zero CMEK (ADR-015, `STY-121` D4)
**And** mocked `terraform test` assertions verify UK-only backup location, PITR enabled,
7-day transaction-log retention, 7 retained automated backups and `availability_type =
"ZONAL"`
**And** the live apply confirms `STY-264`'s on-demand clean-empty baseline backup remains
present and `SUCCESSFUL` in `europe-west2` (on-demand backups never auto-expire).

### S2: Full end-to-end PITR restore drill proves both data and service recovery on synthetic history (D5)

**Given** `pre-prod` holding synthetic data only (after `STY-261`'s clean reset, before
`STY-265`'s first promotion and outside `STY-267`'s live proof)
**When** the operator runs the restore drill from an isolated `STY-121` D2 host using
temporary time-bound Cloud SQL clone/restore/delete operator roles (never held by
`pre-prod-infra-apply`, `STY-312`)
**Then** the drill:

1. seeds representative synthetic history on `roadmaps` (including a synthetic pending
   invitation and a Product Lead roadmap assignment), records timestamp `T1`, then mutates
   or damages that synthetic state at `T2` — including revoking the synthetic invitation as
   a tenant Admin and unassigning the Product Lead from the roadmap (so restoring to `T1`
   resurrects both and rehearses tenant-level reconciliation);
2. runs a **PITR clone** at `T1` (`gcloud sql instances clone`) to a temporary private-IP
   instance (`roadmaps-restore-drill`, `europe-west2`), enables Cloud SQL Data API on the
   clone alone to verify pre-damage rows, roles, grants, forced RLS and history immutability
   triggers (since a restore bypasses immutability triggers), then disables Data API on the
   clone;
3. checks that both `roadmaps` and `roadmaps-restore-drill` have `europe-west2` backup
   location, takes an on-demand backup of the damaged `roadmaps` instance (rehearsing
   forensic preservation) and an on-demand backup of the verified clone (confirming both
   backups landed in `europe-west2`), then **restores the clone's backup onto `roadmaps`**
   — confirming `roadmaps` keeps its instance name, private IP, server CA and Terraform
   state;
4. immediately re-applies `infra/envs/pre-prod/` (restoring `backup_configuration`, which
   in-place restore resets to defaults), verifies `location = europe-west2` and 7d/7d
   retention, lists any backups created in the restore-to-reapply gap (confirming none left
   `europe-west2`), runs `api-migrate` (using the currently deployed image), rehearses
   revoking/reconciling the resurrected post-`T1` tenant-Admin invitation and Product Lead
   unassignment (confirming the unassigned lead cannot edit or publish that roadmap) and
   re-checks database roles against `bootstrap.sql`, verifies the editor and public hosts
   in an isolated browser past IAP (`D3`), achieves a clean `terraform plan`, and records
   observed RTO and RPO privately;
5. deletes `roadmaps-restore-drill` and all temporary/clone on-demand backups, confirming
   `0` leftover Cloud SQL instances and `0` leftover temporary backups.

### S3: `STY-264` clean-empty baseline survives PITR enablement and restores cleanly (D5)

**Given** S2 complete on synthetic drill history
**When** the operator restores `STY-264`'s on-demand clean-empty baseline backup onto
`roadmaps`, immediately re-applies Terraform's `backup_configuration`, verifies `location =
europe-west2`, 7d/7d retention and zero out-of-region backups created in the gap, runs
`api-migrate`, and takes a fresh verification backup in `europe-west2`
**Then** `STY-264`'s clean-empty baseline backup restores cleanly with `0` synthetic rows
remaining, `terraform plan` reports zero drift, temporary operator roles are removed and
confirmed absent in the post-drill inventory diff, and `pre-prod` is left clean for
`STY-265` and `STY-269`.

### S4: Recovery and reset runbooks capture backup-config reset, post-restore access revocation and DPIA figures (D4, D5)

**Given** `docs/operations/google-cloud-hosting.md`
**When** `pnpm repo:test` and `pnpm test:docs` run
**Then** the runbook documents:

- enabling PITR restarts the instance once, and Cloud SQL `ENTERPRISE` caps
  `transaction_log_retention_days` at 7 days;
- the complete recovery procedure (in-place backup restore vs PITR clone + verifying
  `europe-west2` backup location before taking the clone's backup + restoring clone backup
  onto `roadmaps`, temporary Data API on the clone alone, temporary operator roles outside
  `pre-prod-infra-apply`, and clean-up of both temporary instances and temporary backups);
- **mandatory post-restore backup-configuration re-apply** (every in-place restore,
  including `STY-261`/`STY-269` clean resets, overwrites PITR logs and resets
  `backup_configuration` to defaults — run `terraform plan`/`apply`, confirm `location =
europe-west2` and 7d/7d retention, list backups created in the gap to confirm none left
  `europe-west2`, run the currently promoted `api-migrate` image, and take a fresh backup);
- **mandatory post-restore security checklist for real-data incidents**: restoring brings
  back revoked sessions, disabled people, cancelled invitations, removed memberships, role
  changes, unpublished roadmaps and source database roles/passwords — before reopening
  traffic: (1) end all active sessions, (2) replay `platform.*` actions from `audit-logs`,
  (3) reconcile tenant-Admin access and publication changes (`member.remove`,
  `member.change_role`, `invitation.revoke`, `roadmap_assignments` removals including
  self-unassignments, and `roadmap.unpublish`, sourced from the preserved damaged-instance
  backup and exported security events) and **fail-closed revoke all outstanding pending
  invitations** that cannot be confirmed still valid, (4) re-check PostgreSQL users/roles
  against `bootstrap.sql` and rotate any fallback `postgres` password, and (5) run the
  retention purge jobs;
- zero private identifiers in committed files.

## Tests

- Mocked `terraform test` assertions in `infra/envs/pre-prod/tests/pre_prod.tftest.hcl`
  verifying `backup_configuration` (`enabled`, `location = "europe-west2"`,
  `point_in_time_recovery_enabled`, `transaction_log_retention_days = 7`,
  `retained_backups = 7`, `availability_type = "ZONAL"`).
- Live isolated-host restore drill and post-drill inventory diff in `pre-prod` (S2–S3),
  with public-safe summary committed and private evidence stored in DHCW's governance
  record.

## Decisions

- **D1** (owner, 2026-12-23): deliver `pre-prod`'s part of `STY-121` here, ahead of `prod`.
- **D2** (owner, 2026-12-23): `pre-prod` has no regional high availability. A standby adds
  running cost, and backups are enough for a test environment; `prod` keeps it. This changes
  `STY-121`, which asked for it in `pre-prod` before real data.
- **D3** (agent, 2026-12-30, `STY-261` grilling R1–R2, with Opus): note for grilling and
  runbook that a same-instance Cloud SQL backup restore overwrites existing point-in-time
  recovery logs (harmless on empty `pre-prod` in `STY-261`, material when choosing a
  same-instance vs temporary-instance drill here and in `STY-269`), and that HTTP checks
  after a restore run through an IAP browser session while `STY-291` temporary IAP remains
  active (`STY-310` does not block this story).
- **D4** (owner, 2026-12-30, grilling R1 #1, with Opus): keep **7 daily automated backups
  and 7 days of PITR transaction logs** in `pre-prod` (`europe-west2`, Google-managed
  encryption; `ENTERPRISE` caps PITR logs at 7 days), recording the effective maximum
  retention of purged rows for `CHO-149` (~8 days for sign-in transactions, ~37 days for
  ended sessions, ~97 days for terminal invitations). On-demand backups never auto-expire
  and are deleted explicitly (`STY-269`).
- **D5** (owner, 2026-12-30, grilling R1 #2, with Opus): run a full end-to-end PITR drill
  proving both data and service recovery — PITR clone at `T1` verified via temporary
  clone-only Data API, backup damaged original + clone, restore clone's backup onto
  `roadmaps` (proving name/IP/CA/Terraform continuity), re-apply `backup_configuration`
  (since Cloud SQL in-place restore resets backup settings to defaults), `api-migrate`, IAP
  browser check, clean `terraform plan`, delete clone and temp backups, then restore
  `STY-264`'s clean baseline and re-apply `backup_configuration`. Document the post-restore
  access-revocation replay checklist (sessions, `platform.*` from `audit-logs`, purges).

## Starting point

Audited at `8083a6fed`:

- `infra/envs/pre-prod/database.tf` currently sets `backup_configuration { enabled = false,
location = local.region }` on `google_sql_database_instance.roadmaps` (`ENTERPRISE`,
  `db-custom-1-3840`, `ZONAL`), and Cloud SQL returns an empty location while backups are
  off.
- Enabling `point_in_time_recovery_enabled = true` on Cloud SQL for PostgreSQL restarts
  the instance once, and `ENTERPRISE` edition caps `transaction_log_retention_days` at 7
  days.
- Google Cloud SQL's in-place restore (`gcloud sql backups restore`) overwrites PITR logs
  **and resets the target instance's `backup_configuration` to defaults** — so every
  restore (including `STY-261`/`STY-269` clean resets) must be followed immediately by
  Terraform re-apply, `europe-west2` verification and a fresh backup.
- `STY-312`'s bounded `pre-prod-infra-apply` SA intentionally lacks `restoreBackup`,
  `backupRuns.delete` and `instances.delete` (`STY-269` step 7), so the drill uses a
  temporary time-bound operator role removed immediately afterwards.

## Out of scope

- `prod`'s backups, high availability and drill (`STY-121`), and the drill over real history
  before cut-over (`STY-122`).
- Cloud SQL backup-failure, backup-deletion and PITR-disabled alerts (`STY-312`, extended in
  `STY-268`).
- Retiring the clean backup (`STY-269`).

## Delivery

- **Offline code, Terraform, mocked tests and runbook (`feat/sty-266-pre-prod-backups-pitr`)**:
  - S1 (offline): Enabled automated UK backups (`enabled = true`, `location = local.region`
    / `"europe-west2"`, `retained_backups = 7`, `retention_unit = "COUNT"`) and 7-day PITR
    (`point_in_time_recovery_enabled = true`, `transaction_log_retention_days = 7`) on
    `google_sql_database_instance.roadmaps` (`ENTERPRISE`, `ZONAL`, Google-managed
    encryption, zero CMEK) in `infra/envs/pre-prod/database.tf`, removed the now-obsolete
    `AVD-GCP-0024` Trivy suppression, and added mocked `terraform test` assertions in
    `infra/envs/pre-prod/tests/pre_prod.tftest.hcl`.
  - S4: Updated `docs/operations/google-cloud-hosting.md` with the PITR one-time restart
    and Cloud SQL `ENTERPRISE` 7-day cap, `CHO-149` effective maximum purged-row retention
    figures (~8d transactions, ~37d ended sessions, ~97d terminal invitations) and explicit
    deletion of non-expiring on-demand backups, the complete recovery procedure (in-place
    backup restore vs PITR clone + `europe-west2` backup-location check + temporary
    clone-only Data API + restoring clone backup onto `roadmaps` + temporary time-bound
    operator roles outside `pre-prod-infra-apply` + clean-up), mandatory post-restore
    `backup_configuration` re-apply aligned with `STY-261`/`STY-269` clean-reset steps, and
    the mandatory 5-step post-restore security checklist for real-data incidents.
- **Remaining before closing (`Done`)**: live isolated-host `pre-prod` apply of S1 (confirming
  one-time restart and `STY-264`'s clean-empty baseline backup intact in `europe-west2`),
  synthetic PITR restore drill (S2) and clean-empty baseline restore + post-drill inventory
  diff (S3), once `STY-261` and `STY-312` live applies complete.

### Departures

None for the offline half; S1 live apply and S2–S3 live restore drill are deferred to an
isolated `STY-121` D2 operator session per the delivery boundary (story remains `In
progress`, not archived).

### Contract for dependents

- `STY-261` and `STY-269`: every in-place Cloud SQL restore onto `roadmaps` resets
  `backup_configuration` to defaults and must be followed immediately by re-applying
  `infra/envs/pre-prod/`, verifying `location = europe-west2` and 7d/7d retention, checking
  zero out-of-region gap backups, running the currently promoted `api-migrate` image and
  taking a fresh `europe-west2` backup.
- `CHO-149`: effective maximum retention of purged rows in `pre-prod` under 7d backups +
  7d PITR is ~8 days (`sign_in_transactions`), ~37 days (`sessions`) and ~97 days
  (`invitations`), with on-demand backups never auto-expiring.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 (offline Terraform & mocked tests) | `infra/envs/pre-prod/tests/pre_prod.tftest.hcl` (`the_database_keeps_uk_backups_and_pitr_without_ha`) and `pnpm infra:verify` (`terraform fmt`/`validate`/`test`, `tflint`, `trivy config`) |
| S4 (runbook & public-repo hygiene) | `docs/operations/google-cloud-hosting.md`, `pnpm repo:test` (`build/public-identifiers.test.ts`), `pnpm test:docs` |
| S1 (live apply), S2, S3 | Deferred to live isolated `STY-121` D2 operator session after `STY-261` and `STY-312` live apply |
