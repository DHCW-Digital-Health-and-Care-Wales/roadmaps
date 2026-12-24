# STY-268: `pre-prod` security alerts and operator start rights

- **Status**: Placeholder — split from `STY-122` (2026-12-23); promotes to `Needs grilling`
  once `STY-260` and `STY-270` are delivered and DHCW chooses the operator access model
- **Type**: Feature + Docs
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-270](../_archive/EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md) (hard),
  [STY-265](STY-265-pre-prod-change-control-and-approved-promotion.md) (hard — its IAM,
  approval and DNS change alerts),
  [STY-267](STY-267-pre-prod-retention-purges-and-locked-audit-export.md) (hard — its purge
  and unread-secret alerts),
  [STY-261](STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md) (hard for the
  live half)
- **Binding ADRs**: ADR-018 §Records and retention, ADR-019 §Platform operators, §STY-102
  amendments, §STY-104 / STY-259 & §STY-260 / STY-270 amendments, ADR-020, ADR-021

## Summary

Tells a person when something suspicious happens in `pre-prod`, and stops anyone holding a
standing right to run operator commands there. Alerts go to the owner as first responder and
to a second person, and each start right is granted for a limited time or by two people. Both
are in place before `pre-prod` holds real data. DHCW security monitoring and `prod` stay in
`STY-122`.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-260` and `STY-270` are delivered and DHCW chooses
the **operator access model**: time-limited grants (Privileged Access Manager) or a
documented two-person grant (ADR-019 _STY-102 amendments_).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- **Recipients**: email and phone push to the owner, and email to a second person, so an
  alert about the owner's own operator actions reaches someone else. No alert relies on text
  message alone. Names, addresses and what each person does on an alert are recorded
  privately.
- **Sign-in and access alerts**: bursts of refused sign-ins, cross-tenant or policy refusals,
  mass session revocations, Cloud Armor denials and `429` spikes.
- **Operator alerts**: every `platform_audit_log` entry, every `platform.refused` event from
  a platform operator job (consider grouping by `execution_id` when grilling: a zero-match
  `lookup-person` commits an audit row too, but `platform.refused` is its only log event),
  any change to a platform job or its IAM, any `UpdateRole` change to the custom operator
  roles (`roadmapsPlatformOutputReader` and `STY-261`'s job-runner role, whose permission
  sets `policy-check` also asserts), any new version of or IAM change on the
  `/run/roadmaps/platform.json` secret (`platform-config`; note a reviewed `terraform apply`
  legitimately adds a version when config inputs change per `STY-260` D6), and any grant of
  a start right.
- **Database alerts**: any `cloudsql.instances.restoreBackup` call, `ALLOW_DATA_API` being
  turned on, and a new Cloud SQL user.
- **Alerts on the controls themselves**, in `pre-prod`, and in `prod`'s project for the
  controls behind `STY-265`'s access and DNS alerts there: any change to log sinks,
  exclusions, log buckets or the Data Access audit-log settings, to alert policies,
  notification channels or log-based metrics, and to the promotion trigger or its secret, so
  nobody can quietly switch off the record or the warning. `policy-check` also asserts that
  they exist. Because `STY-260` D5 excludes `cloudaudit.googleapis.com/data_access` from
  `_Default` (routing it to `audit-logs`), verify live at grilling/proof whether
  log-matched alerts (`condition_matched_log`) fire on Data Access entries excluded from
  `_Default`, or build those alerts as log-based metrics on `audit-logs`.
- **Routing for other stories' alerts**: `STY-265`'s started-promotion, IAM, approval and
  DNS change alerts, `prod`'s project included, and `STY-267`'s purge and unread-secret alerts.
- **Start rights**: replace `STY-261`'s temporary operator grants with the chosen model,
  covering job start (`run.jobs.get`, `run.jobs.run`, `run.jobs.runWithOverrides`,
  `run.executions.get`, `run.executions.list`), `STY-260`'s custom `roadmapsPlatformOutputReader`
  (list/get/access/destroy) on `platform-operator-output` for output-producing runs only
  (never `roles/secretmanager.secretVersionManager`, and zero Secret Manager grant for the
  four audit-only commands per `STY-270` D4), and `STY-261`'s reset role; and finish the
  break-glass runbook beside `infra/scripts/run_platform_job.py`.
- **Proof on synthetic data**: trigger each alert once and confirm both people receive it;
  confirm an expired grant cannot start a job.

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

## Out of scope

- DHCW security monitoring as a destination, and `prod`'s other alerts and its start rights
  (`STY-122`).
