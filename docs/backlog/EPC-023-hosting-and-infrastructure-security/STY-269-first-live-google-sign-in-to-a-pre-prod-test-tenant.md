# STY-269: First live Google sign-in, to a temporary `pre-prod` test tenant

- **Status**: Placeholder — split from `STY-122` (2026-12-23); promotes to `Needs grilling`
  once `STY-265`–`STY-268` are delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + API + Editor + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-261](STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md) (hard),
  [STY-265](STY-265-pre-prod-change-control-and-approved-promotion.md) (hard),
  [STY-266](STY-266-pre-prod-backups-recovery-and-restore-drill.md) (hard),
  [STY-267](STY-267-pre-prod-retention-purges-and-locked-audit-export.md) (hard),
  [STY-268](STY-268-pre-prod-security-alerts-and-operator-start-rights.md) (hard)
- **Binding ADRs**: ADR-018, ADR-019 §Platform operators, §STY-102 amendments, §STY-104 /
  STY-259 amendments & §STY-269 amendments, ADR-020, ADR-021

## Summary

Proves the first real DHCW Google Workspace sign-in in `pre-prod`. An uninvited account is
refused; then an operator creates a temporary test tenant, and its first Admin accepts their
invitation, signs in and works in the editor. When testing ends, `pre-prod` goes back to an
empty database, and the clean backup and reset role are retired so the planned reset cannot
reach the real `dhcw` tenant that `STY-122` creates.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-265`–`STY-268` are delivered and proven, to settle:

1. **When testing ends**, and who decides.
2. **What happens to backups and recovery logs taken during testing**: they hold testers' real
   data after the reset, so they are deleted or left to expire under `STY-266`'s period.
3. **Who the first and backup Admins are**, recorded privately, never here.
4. **Whether to prove `disable-person` and `enable-person` on a tester**, so that its first
   live use is not in an incident.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle, in this order:_

1. **Check the gates**: `STY-265`–`STY-268` run live in `pre-prod` (including `STY-121`
   D8, D9 and D15's operator re-qualification, evidence deletion and cross-project audit-log
   review), `STY-267`'s export bucket is locked, and the data protection assessment covers
   `lookup-person` output and the first Admin's email address (`STY-267`).
2. **Last reset before real data**: restore `STY-264`'s clean backup with `STY-261`'s runbook,
   then check who and what has access. The clean backup is the one `STY-264` recorded, and
   nobody holds `cloudsql.instances.restoreBackup`, inherited grants included. Settle what
   happens to `STY-266`'s earlier backups, which hold synthetic data only.
3. **Refuse an uninvited account**: a DHCW Google account with no invitation signs in, sees
   "You haven't been invited", and leaves no person, identity or session row.
4. **Create the test tenant**: run `roadmaps-create-tenant` with a disposable slug, never
   `dhcw`; trace that run to its operator from `STY-267`'s locked export and confirm both
   people received its alert.
5. **Sign in**: the first Admin opens the invitation, signs in with Google, sees the empty
   tenant, invites a second Admin and signs out. The old session no longer works.
6. **Reset when testing ends**: confirm the locked export holds the period's sign-ins and
   operator actions, take the record of who each ID was if `STY-267` question 4 settled on
   one, restore the clean backup, migrate, run `STY-261`'s checks after a
   restore, and confirm the tenant has gone.
7. **Retire the reset**: delete the clean backup and the reset role. Record from a fresh
   access inventory, before `STY-122` creates `dhcw`, that both are absent and that nobody
   holds a standing `cloudsql.instances.restoreBackup`, inherited grants included.

Any account used here that also operates or approves deploys signs in only from a browser no
agent session can reach (`STY-121` D2).

## Decisions

- **D1** (owner, 2026-12-23): the first real sign-in uses a temporary test tenant, not `dhcw`.
  A real person signing in is real data in any tenant, so every gate still applies. `dhcw`
  stays uncreated for the Google Sheets import, which refuses a tenant that already holds
  content.
- **D2** (owner, 2026-12-23): try Google sign-in first with an uninvited account, here and
  not in `STY-258`, so the client and callback are tested before any person is stored.
- **D3** (owner, 2026-12-23): keep the clean backup and the time-limited reset role until
  testing ends, restore the empty database, then retire both before `dhcw` is created. This
  amends `STY-121` D11 and ADR-019 (_STY-269 amendments_): the database loses the testers'
  sign-ins and operator audit rows, and `STY-267`'s locked export keeps the lasting record.
- **D4** (owner, 2026-12-23): D3's reset, though it removes the testers' rows from
  `platform_audit_log`, is not material to the 2026-12-15 Phase 1 sign-off and does not
  reopen it (`identity-threat-model.md` §7, reopen rule): sign-in and its controls are
  unchanged, and `STY-267`'s locked export keeps the record. How complete that record must
  be is still for `STY-267` question 4 to settle.

## Out of scope

- The `dhcw` tenant, live member promotion and live person commands (`STY-122`). Until those
  run, `disable-person` has never succeeded live, so its first use could be in an incident.
- Importing roadmaps and Microsoft sign-in (`EPC-028`).
