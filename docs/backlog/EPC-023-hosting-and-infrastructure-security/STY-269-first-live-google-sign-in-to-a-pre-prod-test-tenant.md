# STY-269: First live Google sign-in, to a temporary `pre-prod` test tenant

- **Status**: Placeholder — split from `STY-122` (2026-12-23); promotes to `Needs grilling`
  once `STY-312`, `STY-266`, `STY-265`, `STY-267`, `STY-268`, `STY-314` and `STY-313` are
  delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + API + Editor + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  `STY-261` (hard),
  `STY-312` (hard),
  `STY-266` (hard),
  `STY-265` (hard),
  `STY-267` (hard),
  `STY-268` (hard),
  `STY-314` (hard),
  `STY-313` (hard — final pre-real-data access review, secret rotation and audit-log
  reconciliation)
- **Binding ADRs**: ADR-018, ADR-019 §Platform operators, §STY-102 amendments, §STY-104 /
  STY-259 amendments & §STY-269 amendments, ADR-020, ADR-021

## Summary

Proves the first real DHCW Google Workspace sign-in in `pre-prod`. An uninvited account is
refused; then an operator creates a temporary test tenant, and its first Admin accepts their
invitation, signs in and works in the editor. When testing ends, `pre-prod` goes back to an
empty database, and the clean backup and reset role are retired so the planned reset cannot
reach the real `dhcw` tenant that `STY-328` creates.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-312`, `STY-266`, `STY-265`, `STY-267`, `STY-268`,
`STY-314` and `STY-313` are delivered and proven, to settle:

1. **When testing ends**, and who decides.
2. **What happens to backups and recovery logs taken during testing**: they hold testers' real
   data after the reset, so they are deleted or left to expire under `STY-266`'s period.
3. **Who the first and backup Admins are**, recorded privately, never here.
4. **Whether to prove `disable-person` and `enable-person` on a tester**, so that its first
   live use is not in an incident.
5. **Cloud Run Execution cleanup (`run.executions.delete`) — now required (`STY-261` S4
   confirmed `--email` appears on Execution resources at `template.containers[0].args[*]`,
   `D8`)**: Cloud Run keeps the latest 1,000 executions per job indefinitely and a Cloud
   SQL reset does not remove them, so settle whether a separate post-audit-join
   execution-deletion step is needed before real tester emails enter `pre-prod` (never
   granted to routine operators).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle, in this order:_

1. **Check the gates**: `STY-312`, `STY-266`, `STY-265`, `STY-267`, `STY-268`, `STY-314`
   and `STY-313` run live in `pre-prod` (including `STY-121` D8, D9, D15 and D17's
   operator re-qualification, temporary-file and evidence deletion, fresh post-revocation
   inventory diff, `google-client-secret` rotation and continuous cross-project audit-log
   review, plus `STY-313` S3's expanded platform-team ancestor checks), and `STY-267`'s
   `audit-logs` bucket is locked at 730 days with its project lien (formal Phase 1 DPIA
   sign-off in `CHO-149` gates `prod` go-live in `STY-122`, not this temporary `pre-prod`
   test tenant; D5).
2. **Last reset before real data**: restore `STY-264`'s clean backup with `STY-261`'s runbook,
   then check who and what has access. The clean backup is the one `STY-264` recorded, and
   nobody holds `cloudsql.instances.restoreBackup`, `cloudsql.backupRuns.get`,
   `cloudsql.instances.clone` or `cloudsql.instances.export`, inherited grants included.
   Settle what happens to `STY-266`'s earlier backups, which hold synthetic data only.
3. **Refuse an uninvited account**: a DHCW Google account with no invitation signs in, sees
   "You haven't been invited", and leaves no person, identity or session row.
4. **Create the test tenant**: run `roadmaps-create-tenant` with a disposable slug, never
   `dhcw`; trace that run to its operator from `STY-267`'s locked export and confirm both
   people received its alert.
5. **Sign in**: while `STY-291` temporary IAP remains active (`D6`), every tester completes
   a **fresh IAP sign-in** on the editor host immediately before opening an invitation
   link in the same browser (preventing IAP from redirecting the
   `#/invitations/accept?token=...` fragment to Google sign-in; any link opened without an
   active IAP session is treated as exposed — revoke and reissue); the first Admin opens
   the invitation, signs in with Google, sees the empty tenant, invites a second Admin,
   tests how the editor behaves when an IAP session expires, and signs out. The old
   session no longer works.
6. **Reset when testing ends**: confirm there is no open security incident and that the
   locked export holds the period's sign-ins and operator actions (relying on `audit-logs`
   alone with no separate ID-to-person file per `STY-267` D5), restore the clean backup,
   migrate, run `STY-261`'s checks after a restore, and confirm the tenant has gone.
7. **Retire the reset and standing `projectIamAdmin`**: delete the clean backup, the reset
   role and `STY-268`'s `pre-prod`-only `reset` PAM entitlement, retire the owner's
   standing `projectIamAdmin` into `STY-268`'s `projectIamAdmin` PAM entitlement (`STY-268`
   D7), and remove its temporary `policy-check` exception (`STY-268` S1). Record from a
   fresh access inventory, before `STY-328` creates `dhcw`, that all are absent and nobody
   holds standing `cloudsql.instances.restoreBackup`, `cloudsql.backupRuns.get`,
   `cloudsql.instances.clone`, `cloudsql.instances.export` or `projectIamAdmin`, inherited
   grants included.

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
  unchanged, and `STY-267`'s locked export keeps the record.
- **D5** (owner, 2026-12-24, `STY-267` D5 & `STY-268` D7, with Opus): Phase 1 DPIA
  (`CHO-149`) gates `prod`
  (`STY-122`), not this temporary test tenant; `audit-logs` alone is the lasting record
  across the reset (no open incident); step 7 retires the reset entitlement, standing
  `projectIamAdmin` (into PAM) and its temporary `policy-check` exception.
- **D6** (owner, 2026-12-30, `STY-261` grilling R1 #1a & R2 #1a, with Opus): this story
  does **not** block on `STY-310` (IAP retirement) — real DHCW testers may use `pre-prod`
  behind `STY-291` temporary IAP once all `STY-265`–`STY-268` gates pass, provided testers
  complete a fresh IAP sign-in on the editor host immediately before opening any
  invitation link (revoking and reissuing if opened without one), and `pre-prod` does not
  retire temporary IAP mid-test while real tester data exists (`STY-310` D1, unless the
  owner explicitly accepts otherwise). Application Google OIDC sign-in stays untouched and
  ignores IAP's identity, and the owner confirms this is not material to the 2026-12-15
  Phase 1 cyber sign-off (`identity-threat-model.md` §7 untouched).

- **D7** (owner, 2026-12-30, `STY-265` & `STY-266` grilling R1–R2, with Opus): gate step 1
  on all split pre-real-data stories (`STY-312`, `STY-266`, `STY-265`, `STY-267`, `STY-268`,
  `STY-314` and closing gate `STY-313`, which carries `STY-265` D4/D6/D7's host
  re-qualification, secret rotation, continuous audit-log reconciliation and platform-team
  ancestor checks); and after every clean-baseline restore in steps 2 and 6, immediately
  re-apply `infra/envs/pre-prod/` `backup_configuration` (`STY-266` D5, since Cloud SQL
  in-place restore resets backup settings to defaults), verify `location = europe-west2`,
  run the currently promoted `api-migrate` image and take a fresh backup.

- **D8** (agent, 2026-12-31, from `STY-261` S4 live finding): `STY-261` S4 confirmed
  `--email` is stored on Cloud Run v2 Execution resources (`template.containers[0].args[*]`),
  so grilling item 5 (settling post-audit-join execution cleanup via `run.executions.delete`,
  never granted to routine operators) is now required before real tester emails enter
  `pre-prod`.

- **D9** (agent, 2027-01-01, from `STY-328` D1): `STY-328` creates `dhcw` straight after this
  story, in place of `STY-122`. D1–D3 stand: `dhcw` is not created until testing ends, the
  last reset has run, and the clean backup and reset role are retired.
- **D10** (agent, 2027-01-02, from `STY-328` D4): before step 6, check whether `STY-329` has
  rehearsed its roadmap import. Its disposable tenant goes with that reset, and no command
  deletes one afterwards. This story doesn't wait for it.

## Out of scope

- The `dhcw` tenant, live member promotion and live person commands (`STY-328`). Unless
  question 4 proves `disable-person` here, its first live use could be in an incident.
- Importing roadmaps and Microsoft sign-in (`EPC-028`).
