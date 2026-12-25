# STY-122: Platform operator Cloud Run Jobs, scheduled purge jobs, audit log export and security alerting

- **Status**: Placeholder — `pre-prod`'s part split into `STY-267`–`STY-269` (2026-12-23);
  promotes to `Needs grilling` once those and `STY-121` are delivered and DHCW confirms its
  security monitoring alert destination
- **Type**: Feature + Docs
- **Area**: Infrastructure + API
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: `STY-104` (hard), `STY-263` (hard), `STY-259` (hard),
  [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-270](../_archive/EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md) (hard),
  [STY-261](STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md) (hard),
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (hard),
  [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md) (hard),
  [STY-267](STY-267-pre-prod-retention-purges-and-locked-audit-export.md) (hard),
  [STY-268](STY-268-pre-prod-security-alerts-and-operator-start-rights.md) (hard),
  [STY-269](STY-269-first-live-google-sign-in-to-a-pre-prod-test-tenant.md) (hard),
  [CHO-149](../chores/CHO-149-phase-1-dpia-input-pack-for-prod-go-live.md) (hard — Phase 1
  DPIA sign-off gates `prod` real data and `prod`'s locked export)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §Records and retention, ADR-019 §Platform
  operators & §STY-102 amendments, ADR-020

## Summary

Finishes the operational security controls needed before production cut-over
([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).
It carries `pre-prod`'s platform jobs, start rights, purges, locked export and alerts
(`STY-260`, `STY-267`, `STY-268`) into `prod`, and sends both environments' alerts to DHCW
security monitoring. In `pre-prod` it creates the real `dhcw` tenant and proves the person
commands on real accounts. It also adds hosted OpenTelemetry tracing with second-layer
redaction and `security.txt`.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-121` and `STY-267`–`STY-269` are delivered and DHCW
confirms:

1. **Security alert routing**: which DHCW security monitoring system/team receives alerts
   and who responds.
2. **Hosted tracing destination and retention**: Cloud Trace (or another OTLP backend),
   sampling rate, and whether to trust the load balancer's inbound trace context
   (`STY-100` D5, D6, D11, D15).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- **End the no-production-data rule before creating `dhcw`**, whose data is the first that
  must last: delete the rule from `AGENTS.md` (_What this is_), restore in
  `apps/api/AGENTS.md` (_The database_) that a revision stays compatible with the version
  before it, and amend ADR-017 to close its _Pre-launch migration amendments_.
- **Platform operator Cloud Run Jobs and PAM in `prod`**: instantiate `STY-260`'s reusable
  `infra/modules/platform-operator/` module (seven single-command Cloud Run Jobs with
  tier Resource Manager tag bindings, dedicated subnet + `/30` route +
  `secretmanager.googleapis.com` private DNS, Terraform-managed
  `/run/roadmaps/platform.json` mount and write-only `platform-operator-output` Secret
  Manager secret), `STY-268`'s reusable `infra/modules/operator-access/` PAM entitlements
  (including `projectIamAdmin` via PAM from day 1, zero `reset` entitlement, and revisiting
  second-person `approvers` at `prod` operational handover; D3), and `STY-267`'s 12-hour
  unread-version clean-up (`>12h` threshold, hard gate before real invitations or lookup
  hits).
- **Retention and export in `prod`**: confirm `prod`'s `audit-logs` retention period under
  [CHO-149](../chores/CHO-149-phase-1-dpia-input-pack-for-prod-go-live.md)'s signed-off
  Phase 1 DPIA before locking (`infra/bootstrap-env/` already owns `prod`'s audit configs
  and buckets from `STY-265`, `STY-267` D8 & `STY-268` D5), add `STY-267`'s 6-hourly
  scheduled DB purges and locked export with project lien, with the
  `platform_audit_log.execution_id` → IAM principal join demonstrated on a real `prod` job
  before real data (ADR-019 precondition); future scratch expiry (ADR-015) in both
  environments.
- **Security alerting**: `STY-268`'s alerts in `prod`, and both environments' alerts,
  `STY-265`'s IAM and DNS change alerts included, routed to DHCW security monitoring.
- **`dhcw` tenant and live Phase 1 person-command proof in `pre-prod`**: check from a fresh
  access inventory that the clean backup and reset role are gone (`STY-269` D3), that nobody
  holds a standing `cloudsql.instances.restoreBackup`, inherited grants included, and that
  test-period backups were handled as `STY-269` question 2 settled; create the real `dhcw`
  tenant, and prove live platform-Admin member promotion (`STY-262` S5), `lookup-person`
  hit, `disable-person`, `enable-person`, and `remove-identity` last-identity refusal
  against real Phase 1 single-identity accounts (live multi-identity `remove-identity`
  success runs in `EPC-028` once Phase 2 Entra linking is live).
- **First real sign-in in `prod`**, once every control above runs there.
- **Restore drill over real history** in `pre-prod`, repeating `STY-266`'s, before production
  cut-over (`STY-121` D11).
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
  ([CHO-149](../chores/CHO-149-phase-1-dpia-input-pack-for-prod-go-live.md)) gates `prod`
  real data and confirms `prod`'s `audit-logs` retention before locking; `prod` uses PAM
  (`projectIamAdmin` + `bootstrap-apply`) from day 1 and confirms `approvers` before real
  data.
