# STY-266: `pre-prod` backups, point-in-time recovery and restore drill

- **Status**: Needs grilling — split from `STY-121` (2026-12-23); promoted on `STY-264`
  delivery (2026-12-24)
- **Type**: Feature + Docs
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-256](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [STY-264](../_archive/EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md) (hard),
  `STY-261` (hard for the
  live half)
- **Binding ADRs**: ADR-015, ADR-021

## Summary

Turns on `pre-prod`'s automated UK backups and point-in-time recovery, which `STY-256` leaves
off, and proves with a recorded restore drill that a lost or damaged database can be
recovered. The drill runs on synthetic history before `pre-prod` holds real data. `pre-prod`
gets no standby database. `prod`'s recovery stays in `STY-121`.

## Open questions

1. **How long backups and recovery logs are kept**. They hold copies of rows the retention
   purges have since deleted, so the data protection assessment should cover the period.
2. **Where the drill restores to**: a temporary second instance, or `pre-prod` itself while it
   still holds synthetic data only.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- Automated backups and point-in-time recovery on `STY-256`'s zonal instance, with backups
  and logs verified in `europe-west2` and Google-managed encryption (ADR-015, `STY-121` D4).
- A drill over representative synthetic history: recover to a chosen moment, check rows,
  roles, grants and history triggers (a restore bypasses the triggers that keep history
  unchangeable), and record how long it took. `STY-261`'s clean reset does not count as this
  drill (`STY-121` D11).
- The recovery runbook, including what a restore does to existing recovery logs, the
  `terraform plan` check afterwards and the clean-up of any temporary instance.
- Confirmation that `STY-264`'s clean backup survives the change and still restores, since
  `STY-269` needs it twice.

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

## Out of scope

- `prod`'s backups, high availability and drill (`STY-121`), and the drill over real history
  before cut-over (`STY-122`).
- Retiring the clean backup (`STY-269`).
