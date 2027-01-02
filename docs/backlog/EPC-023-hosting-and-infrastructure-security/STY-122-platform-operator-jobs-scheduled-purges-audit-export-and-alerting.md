# STY-122: Platform operator Cloud Run Jobs, scheduled purge jobs, audit log export and security alerting

- **Status**: Placeholder — `pre-prod`'s part split into `STY-267`–`STY-269` and `STY-328`;
  promotes to `Needs grilling` once those and `STY-121` are delivered and DHCW confirms its
  security monitoring alert destination
- **Type**: Feature + Docs
- **Area**: Infrastructure + API
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: `STY-104` (hard), `STY-263` (hard), `STY-259` (hard),
  [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-270](../_archive/EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md) (hard),
  `STY-261` (hard),
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  `STY-121` (hard),
  `STY-267` (hard),
  `STY-268` (hard),
  `STY-269` (hard),
  `STY-328` (hard — its lasting `dhcw` tenant supplies the real history for the restore
  drill),
  `STY-309` (hard — supplies the split operator custom roles and `platform-job-stdout`
  log view in `infra/bootstrap-env/`),
  `STY-310` (hard — settles `prod`'s invocation / CDN posture ahead of `prod` real data),
  `CHO-149` (hard — Phase 1
  DPIA sign-off gates `prod` real data and `prod`'s locked export)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §Records and retention, ADR-019 §Platform
  operators & §STY-102 amendments, ADR-020

## Summary

Finishes the operational security controls needed before production cut-over
([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).
It carries `pre-prod`'s platform jobs, start rights, purges, locked export and alerts
(`STY-260`, `STY-267`, `STY-268`) into `prod`, and sends both environments' alerts to DHCW
security monitoring. It also adds hosted OpenTelemetry tracing with second-layer redaction
and `security.txt`. `STY-328` creates the real `dhcw` tenant in `pre-prod`.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-121`, `STY-267`–`STY-269` and `STY-328` are delivered
and DHCW confirms:

1. **Security alert routing**: which DHCW security monitoring system/team receives alerts
   and who responds.
2. **Hosted tracing destination and retention**: Cloud Trace (or another OTLP backend),
   sampling rate, and whether to trust the load balancer's inbound trace context
   (`STY-100` D5, D6, D11, D15).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- **Platform operator Cloud Run Jobs and PAM in `prod`**: instantiate `STY-260`'s reusable
  `infra/modules/platform-operator/` module (seven single-command Cloud Run Jobs with
  tier Resource Manager tag bindings, dedicated subnet + `/30` route +
  `secretmanager.googleapis.com` private DNS, Terraform-managed
  `/run/roadmaps/platform.json` mount and write-only `platform-operator-output` Secret
  Manager secret), `STY-268`'s reusable `infra/modules/operator-access/` PAM entitlements
  (reusing `STY-309`'s split `roadmapsPlatformJobRunner`, `roadmapsExecutionReader` and
  `_Default` `platform-job-stdout` log view in `infra/bootstrap-env/`, including
  `projectIamAdmin` via PAM from day 1, zero `reset` role or entitlement, and revisiting
  second-person `approvers` at `prod` operational handover; D3), and `STY-267`'s 12-hour
  unread-version clean-up (`>12h` threshold, hard gate before real invitations or lookup
  hits).
- **Retention and export in `prod`**: confirm `prod`'s `audit-logs` retention period under
  `CHO-149`'s signed-off
  Phase 1 DPIA before locking (`infra/bootstrap-env/` already owns `prod`'s audit configs
  and buckets from `STY-312`, `STY-267` D8 & `STY-268` D5), add `STY-267`'s 6-hourly
  scheduled DB purges and locked export with project lien, with the
  `platform_audit_log.execution_id` → IAM principal join demonstrated on a real `prod` job
  before real data (ADR-019 precondition); future scratch expiry (ADR-015) in both
  environments.
- **Security alerting**: `STY-268`'s alerts in `prod`, and both environments' alerts,
  `STY-312`'s IAM, DNS, IAP and backup/PITR alerts included, routed to DHCW security
  monitoring.
- **First real sign-in in `prod`**, once every control above runs there.
- **Restore drill over real history** in `pre-prod`, repeating `STY-266`'s once `STY-328`'s
  `dhcw` tenant has built some up, before production cut-over (`STY-121` D11).
- **Hosted tracing, `security.txt` and threat-model promotion**: configure OTel export and
  collector-side redaction, publish `security.txt`, and promote every verified
  `Mitigated by design` infrastructure row in
  [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md) to
  `Mitigated` with its proof (leaving §7 untouched).

## Decisions

- **D1** (owner, 2026-12-23): split `pre-prod`'s part of this story into `STY-267` (purges and
  locked export), `STY-268` (alerts and start rights) and `STY-269` (first real sign-in, to a
  temporary test tenant), delivered ahead of `prod` with every gate kept. This story still
  creates `dhcw`, which stays empty for the Google Sheets import (`EPC-028`).
- **D2** (owner, 2026-12-23): `pre-prod` alerts go to the owner and a second person until this
  story adds DHCW security monitoring (`STY-268` D2).
- **D3** (owner, 2026-12-24, `STY-267` D5 & `STY-268` D5–D7, with Opus): Phase 1 DPIA
  (`CHO-149`) gates `prod`
  real data and confirms `prod`'s `audit-logs` retention before locking; `prod` uses PAM
  (`projectIamAdmin` + `bootstrap-apply`) from day 1 and confirms `approvers` before real
  data.
- **D4** (owner, 2027-01-01, `STY-328` D1): the `dhcw` tenant in `pre-prod` moves to
  `STY-328`, straight after `STY-269`. Amends D1, under which this story created it. The live
  person-command and member-promotion proofs move with it, and the restore drill over real
  history stays here (agent, `STY-328` D2).
- **D5** (owner, 2027-01-02, `STY-328` D6): D2's alert cover also stands for the lasting `dhcw`
  tenant until this story lands. The owner asks DHCW now where alerts should go (question 1
  above), rather than once `STY-121` is delivered.
