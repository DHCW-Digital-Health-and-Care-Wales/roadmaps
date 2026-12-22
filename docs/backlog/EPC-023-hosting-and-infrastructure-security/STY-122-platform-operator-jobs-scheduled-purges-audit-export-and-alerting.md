# STY-122: Platform operator Cloud Run Jobs, scheduled purge jobs, audit log export and security alerting

- **Status**: Placeholder — waits on `STY-104`, `STY-121`, and owner
  confirmation of DHCW's security monitoring alert destination and JIT/two-person operator
  procedure
- **Type**: Feature + Docs
- **Area**: Infrastructure + API
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: `STY-104` (hard),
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

Promotes to `Needs grilling` once `STY-104` (platform CLI), `STY-125`, `STY-126` and `STY-121` are
settled and DHCW confirms:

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

- **Platform operator Cloud Run Jobs** (`create-tenant`, `invite-admin`, `disable-person`,
  `remove-identity`) running under a dedicated platform SA whose IAM DB login is granted
  the `roadmaps_platform` caller role (isolated from the app-deployer SA, which holds no Cloud Run or
  `serviceAccountUser` rights on platform jobs); operators granted only job-execution rights
  with overrides via JIT/two-person approval, an alert on any modification to job
  definitions, and a written break-glass runbook.
- **Audit and security log export**: enable Cloud Run Data Access audit logs and Cloud SQL /
  Secret Manager Data Access audit logs; export API structured security events and Cloud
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
  denials and 429 spikes, enabling Cloud SQL Data API (`ALLOW_DATA_API`) or creating Cloud
  SQL users, plus routing `STY-121`'s project IAM policy and Cloud DNS zone/record-set
  change alerts to DHCW security monitoring.
- **First real sign-in and live `200` Cloud CDN cache-hit proof**: once purges, export,
  alerting and `create-tenant` run in `pre-prod`, prove the first real DHCW Google
  Workspace sign-in (`STY-121` stops short of it) and prove the live public-read `200`
  (`Cache-Control: public, max-age=300`), Cloud CDN cache hit and `?x=1`/`?x=2`
  query-string normalisation on the created tenant (deferred from `STY-258` so no
  ad-hoc `tenants` RLS bypass is needed).
- **Hosted tracing, `security.txt` and threat-model promotion**: configure OTel export and
  collector-side redaction, publish `security.txt`, and promote every verified
  `Mitigated by design` infrastructure row in
  [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md) to
  `Mitigated` with its proof (leaving §7 untouched).
