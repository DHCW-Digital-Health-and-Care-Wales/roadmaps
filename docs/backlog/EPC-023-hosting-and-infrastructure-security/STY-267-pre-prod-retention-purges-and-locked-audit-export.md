# STY-267: `pre-prod` retention purges and locked audit export

- **Status**: Placeholder — split from `STY-122` (2026-12-23); promotes to `Needs grilling`
  once `STY-260` is delivered and DHCW can answer the questions below
- **Type**: Feature + Docs
- **Area**: Infrastructure + API + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-257](../_archive/EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md) (hard),
  [STY-260](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md) (hard),
  [STY-261](STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md) (hard for the
  live half)
- **Binding ADRs**: ADR-015, ADR-018 §Records and retention, ADR-019 §Platform operators,
  §STY-102 amendments, §STY-104 / STY-259 & §STY-260 / STY-270 amendments, ADR-020

## Summary

Makes `pre-prod` delete what it should not keep and keep what it must not lose. Scheduled jobs
purge old sign-in records, sessions and invitations; operator secrets nobody collects are
destroyed after about 24 hours; and security events and Cloud Audit Logs are copied to a log
bucket locked for two years. All of it runs before `pre-prod` holds real data. `prod`'s copy
stays in `STY-122`.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-260` is delivered, to settle with DHCW:

1. **The two-year period**: ADR-018 uses it until the data protection assessment confirms it.
   Locking a bucket cannot be undone, so the assessment, or the owner's recorded acceptance,
   comes before the lock.
2. **What the assessment covers**: `lookup-person` output, and the first Admin's email
   address, which the export keeps for two years if `STY-261` finds that audit logs capture
   the `--email` argument.
3. **How long raw request logs are kept**: they carry IP addresses and sign-in callback codes,
   and `STY-257` keeps them for 30 days in a restricted, unlocked bucket.
4. **Whether logs alone are a full enough lasting record**. They name people by ID, and
   `STY-269` wipes the tables that say who an ID was. The alternative is to keep a
   restricted record of which person each ID was, taken before that reset.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- **Scheduled purges**: Cloud Scheduler starts one single-purpose Cloud Run job each for
  `roadmaps-purge-transactions`, `roadmaps-purge-sessions` and `roadmaps-purge-invitations`
  under the purge service account, whose database login (`STY-256`) holds only
  `roadmaps_purge`. A failed or missed purge raises an alert.
- **Unread operator secrets**: destroy any `platform-operator-output` version left for about
  24 hours, and alert when that happens. This is a hard gate before any real invitation. The
  secret must split if lookup rights ever widen beyond full platform operators.
- **Locked export**: the Data Access audit logs are already on and routed to `STY-260`'s
  dedicated `europe-west2` `audit-logs` bucket (`STY-256` turns on Cloud SQL's and Secret
  Manager's, `STY-260` Cloud Run's). Widen that exact bucket's sink to also copy Admin
  Activity audit logs, the API's structured security events, the platform jobs' post-commit
  audit events (`STY-104` D12) and refused-run (`platform.refused`) events, raise its
  retention to two years, and lock it once the copy is proven on synthetic data. Raw
  request logs stay in `STY-257`'s `request-logs` bucket unless question 3 says otherwise.
- **Proof on synthetic data**: rows past their age go and newer ones stay; an unread secret
  is destroyed; and for a real job the locked bucket alone shows what it committed and,
  through its `execution_id`, who started it (ADR-019's precondition), including after a
  database reset.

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

## Out of scope

- `prod`'s purges and export, hosted tracing and `security.txt` (`STY-122`).
- Alert recipients and the wider alert set (`STY-268`).
