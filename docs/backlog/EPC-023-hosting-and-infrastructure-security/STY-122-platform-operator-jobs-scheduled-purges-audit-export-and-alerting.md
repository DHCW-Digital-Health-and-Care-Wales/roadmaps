# STY-122: Platform operator Cloud Run Jobs, scheduled purge jobs, audit log export and security alerting

- **Status**: Placeholder — waits on `STY-104`, `STY-263`, `STY-259`, `STY-260`,
  `STY-261`, `STY-121`, and owner confirmation of DHCW's security monitoring alert
  destination and JIT/two-person operator procedure
- **Type**: Feature + Docs
- **Area**: Infrastructure + API
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: `STY-104` (hard), `STY-263` (hard), `STY-259` (hard),
  [STY-260](STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-261](STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md) (hard),
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md) (hard)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §Records and retention, ADR-019 §Platform
  operators & §STY-102 amendments, ADR-020

## Summary

Delivers the operational security controls required before any environment holds real
data and before production cut-over
([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)):
one-command Cloud Run Jobs for ADR-019 platform operations under a dedicated platform
service account with just-in-time or two-person start rights, Cloud Scheduler jobs for
ADR-018/ADR-015 retention purges under the purge service account,
retention-locked 2-year export of security events and Cloud Audit Logs (proving the
`execution_id` → IAM principal join on a real job), hosted OpenTelemetry tracing with
second-layer redaction, DHCW security alerting and `security.txt`.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-104`, `STY-263`, `STY-259` (platform CLIs),
`STY-260`, `STY-261` (`pre-prod` platform jobs and live zero-real-data proof), `STY-125`,
`STY-126` and `STY-121` are settled and DHCW confirms:

1. **Security alert routing**: which DHCW security monitoring system/team receives alerts
   and who responds.
2. **Operator access model**: Privileged Access Manager (PAM) just-in-time grants vs a
   documented two-person IAM grant procedure for starting platform jobs (`ADR-019`
   _STY-102 amendments_).
3. **Hosted tracing destination and retention**: Cloud Trace (or another OTLP backend),
   sampling rate, and whether to trust the load balancer's inbound trace context
   (`STY-100` D5, D6, D11, D15).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- **Platform operator Cloud Run Jobs (`prod` rollout, PAM/two-person IAM & ~24-hour
  Secret Manager backstop)**: replicate `STY-260`'s seven single-command Cloud Run Jobs,
  dedicated subnet / `secretmanager.googleapis.com` private DNS, `/run/roadmaps/platform.json`
  mount and `platform-operator-output` Secret Manager secret into `prod` (extending
  `STY-260`'s `pre-prod` Terraform); replace `STY-261`'s temporary operator grants with
  DHCW's settled JIT/two-person IAM approval model; add the ~24-hour unread Secret Manager
  version cleanup/alert backstop (hard gate before real invitations or lookup hits,
  recording that `platform-operator-output` must split if lookup rights ever widen beyond
  full platform operators); add job-modification alerts and finalise the break-glass
  runbook alongside `STY-260`'s `infra/scripts/run-platform-job.sh` wrapper.
- **Audit and security log export**: enable Cloud Run Data Access audit logs and Cloud SQL /
  Secret Manager Data Access audit logs across `pre-prod` and `prod` (extending `STY-260`'s
  `pre-prod` `run.googleapis.com` `DATA_WRITE` config and carrying forward `STY-261`'s
  `--email` capture finding for the DPIA); export API structured security events and Cloud
  Audit Logs to a retention-locked log bucket (2-year default until the data protection
  assessment confirms retention); confirm during grilling whether raw Load Balancer and
  Cloud Run `run.googleapis.com/requests` logs — which carry client IP addresses and OIDC
  callback `code`/`state` and are already routed to a restricted 30-day unlocked
  `europe-west2` bucket excluded from `_Default` in `STY-257` (`STY-120` D14) — should
  keep a shorter retention window rather than joining ADR-018's 2-year security-event
  export; demonstrate the `platform_audit_log.execution_id` → Cloud Audit Logs IAM
  principal join on a real job execution before real data (ADR-019 precondition).
- **Scheduled retention jobs**: Cloud Scheduler triggering single-purpose Cloud Run Jobs
  (`roadmaps-purge-transactions`, `roadmaps-purge-sessions`, `roadmaps-purge-invitations`
  and future scratch expiry) under the purge SA, whose IAM DB login is granted the
  `roadmaps_purge` caller role.
- **Security alerting**: log-based alerts for bursts of refused sign-ins, cross-tenant or
  policy refusals, mass session revocations, every `platform_audit_log` entry, Cloud Armor
  denials and 429 spikes, enabling Cloud SQL Data API (`ALLOW_DATA_API`), creating Cloud
  SQL users, any `cloudsql.instances.restoreBackup` call in any environment holding real
  data (`pre-prod` once real sign-ins begin and `prod`), any `AddSecretVersion` or IAM
  change on the `/run/roadmaps/platform.json` config secret, plus routing `STY-121`'s
  project IAM policy and Cloud DNS zone/record-set change alerts to DHCW security
  monitoring.
- **First real sign-in and live Phase 1 person-command proof**: after retiring `pre-prod`'s
  `STY-264`/`STY-261` clean-empty baseline backup and `pre-prod` reset custom IAM role
  (`STY-121` D11, asserting both are absent in `STY-122`'s pre-real-data inventory check)
  and confirming DPIA coverage of `lookup-person` Secret Manager output,
  once purges, the ~24-hour Secret Manager backstop, 2-year export and alerting run in
  `pre-prod`, create the real `dhcw` tenant, prove the first real DHCW Google Workspace
  sign-in (`STY-121` stops short of it), and prove live platform-Admin member promotion
  (`STY-262` S5), `lookup-person` hit, `disable-person`, `enable-person`, and
  `remove-identity` last-identity refusal against real Phase 1 single-identity accounts
  (live multi-identity `remove-identity` success runs in `EPC-028` once Phase 2 Entra
  linking is live; live `200` Cloud CDN cache-hit and `?x=1`/`?x=2` query-string
  normalisation are already proven on a disposable tenant in `STY-261`), and repeat
  `STY-121`'s HA/PITR restore drill over real history before production cut-over
  (`STY-121` D11).
- **Hosted tracing, `security.txt` and threat-model promotion**: configure OTel export and
  collector-side redaction, publish `security.txt`, and promote every verified
  `Mitigated by design` infrastructure row in
  [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md) to
  `Mitigated` with its proof (leaving §7 untouched).
