# STY-328: DHCW's own tenant in `pre-prod`

- **Status**: Needs grilling — split from `STY-122` so that it does not wait for `prod`
  (owner, 2027-01-01)
- **Type**: Feature + Docs
- **Area**: Infrastructure + API + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  `STY-269` (hard — ends testing with the last reset, then retires the clean backup and
  reset role, so that no reset can reach this tenant),
  `STY-268` (hard — operator start rights and alerts),
  `STY-310` (preferred — settles `pre-prod`'s long-term IAP posture before it holds data
  that lasts; Q3)
- **Binding ADRs**: ADR-015, ADR-018, ADR-019 §Platform operators, §STY-104 / STY-259
  amendments & §STY-269 amendments, ADR-020, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Creates the real `dhcw` tenant in `pre-prod` and invites DHCW's Admins and colleagues to
it, once testing on `STY-269`'s temporary tenant ends. It is the first tenant there that is
never reset. It also proves the commands that act on a person, and the promotion of a member
to Admin, on real accounts. It waits for every `pre-prod` gate, but not for `prod` to be
built. Google Sheets stays the source of DHCW's public roadmaps until `EPC-028`.

## Open questions

- **Q1 (data protection)**: Does a tenant that lasts wait for the Phase 1 DPIA sign-off
  (`CHO-149`)? `CHO-149` D1 lets `STY-269` go ahead without it because that tenant is
  temporary and holds a few known testers. Here, colleagues' names, email addresses and
  sign-ins stay.
  - (a) Yes (recommended) — `CHO-149` and the sign-off it records become a hard dependency.
    `CHO-149` only prefers to follow `STY-269`, so preparing it earlier keeps this story from
    waiting on it.
  - (b) Not for a small named group — extends `CHO-149` D1 to those people here; wider
    invitations wait for the sign-off.
- **Q2 (roadmaps)**: How do DHCW's roadmaps get into the tenant? The importer refuses a
  tenant that already holds any roadmap, product family, category, organisation or tag
  (`STY-165` S2), and `EPC-028` holds the hosted job that runs it. If a Product Lead adds one
  product family by hand, the import refuses the tenant from then on, and no command empties
  or deletes a tenant.
  - (a) Import first, then invite colleagues (recommended) — a new story brings `EPC-028`'s
    import job forward for `pre-prod`; until it has run, only Admins are invited. Colleagues
    then open DHCW's real roadmaps, as a copy that does not follow later Sheets edits.
  - (b) Start empty and let colleagues add roadmaps by hand — soonest, but amends `STY-122`
    D1 and `STY-269` D1, and `EPC-028` tries its import in another tenant.
  - (c) Keep the tenant to its Admins, and empty, until `EPC-028`.
- **Q3 (temporary IAP)**: Does `pre-prod` keep temporary IAP once it holds this tenant?
  `STY-310` retires it there only while `pre-prod` holds no real data, unless the owner
  explicitly accepts otherwise, and this tenant's data never leaves.
  - (a) Keep it (recommended) — each person must be on its allow-list, and signs in to IAP
    before opening an invitation link, as `STY-269` D6 has testers do. `STY-310` settles
    where its proofs that need IAP off run.
  - (b) Retire it first — `STY-310` becomes a hard dependency, and retires it between
    `STY-269`'s last reset and this story.
- **Q4 (cyber sign-off)**: Is creating this tenant ahead of `STY-122` material to the
  2026-12-15 Phase 1 sign-off (`identity-threat-model.md` §7, reopen rule)? Until `STY-122`,
  alerts reach the owner and a second person rather than DHCW security monitoring, and no
  restore drill has run over real history.
  - (a) Not material (recommended) — the gates and alert routing are the ones `STY-269`'s
    testers sign in behind, which the owner confirmed need no new sign-off (`STY-265` D1,
    `STY-268` D2); only how long the data stays changes.
  - (b) Ask DHCW cyber security before this story starts.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill, in this order:_

1. **Check the gates**: a fresh access inventory shows that the clean backup, the reset role
   and its PAM entitlement are gone (`STY-269` D3, D5), and that nobody holds a standing
   `cloudsql.instances.restoreBackup`, `cloudsql.backupRuns.get`, `cloudsql.instances.clone`,
   `cloudsql.instances.export` or `projectIamAdmin`, inherited grants included. Test-period
   backups and job executions were handled as `STY-269` questions 2 and 5 settled.
2. **Create the tenant**: run `roadmaps-create-tenant` with the slug `dhcw`. The first and
   backup Admins are recorded privately, never here. `STY-269`'s last reset removed every
   tester, so each of them needs a new invitation.
3. **Prove the person commands on real accounts**: platform-Admin member promotion
   (`STY-262` S5), a `lookup-person` hit, `disable-person`, `enable-person`, and
   `remove-identity`'s last-identity refusal, against Phase 1 accounts that hold one identity
   each (`remove-identity`'s success on a linked account runs in `EPC-028`).
4. **Invite colleagues** as Q2 settles, telling them that `pre-prod` does not change DHCW's
   public site: Google Sheets stays its source until `EPC-028`.

## Decisions

- **D1** (owner, 2027-01-01): split the `dhcw` tenant out of `STY-122` into its own story,
  straight after `STY-269`, because creating it needs nothing from `prod`. Amends `STY-122`
  D1 and `STY-121` D14, which had `STY-122` create it.
- **D2** (agent, 2027-01-01): the live person-command and promotion proofs move here too,
  because they need this tenant's real accounts and nothing from `prod`. The restore drill
  over real history stays in `STY-122`, which runs it once that history has built up.

## Out of scope

- `prod`'s controls and first real sign-in, DHCW security monitoring, hosted tracing,
  `security.txt` and the restore drill over real history (`STY-122`).
- The public site's switch to the API, and Microsoft sign-in (`EPC-028`).
