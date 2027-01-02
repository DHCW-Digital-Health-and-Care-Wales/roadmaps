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
  `CHO-149` (hard unless Q1 settles otherwise — Phase 1 DPIA sign-off),
  `STY-310` (preferred — settles `pre-prod`'s long-term IAP posture before it holds data
  that lasts; Q3)
- **Binding ADRs**: ADR-015, ADR-018, ADR-019 §Platform operators, §STY-104 / STY-259
  amendments & §STY-269 amendments, ADR-020, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Creates the real `dhcw` tenant in `pre-prod` and invites DHCW's Admins and colleagues to
it, once testing on `STY-269`'s temporary tenant ends. It is the first tenant there that is
never reset. It also proves the commands that act on a person, and the promotion of a member
to Admin, on real accounts. It waits for every gate that `STY-269` waits for, but not for
`prod`, nor for what `STY-122` adds later: DHCW security monitoring and the restore drill
over real history. Google Sheets stays the source of DHCW's public roadmaps until `EPC-028`.

## Open questions

- **Q1 (data protection)**: Does a tenant that lasts wait for the Phase 1 DPIA sign-off
  (`CHO-149`)? `CHO-149` D1 lets `STY-269` go ahead without it because that tenant is
  temporary and holds a few known testers. Here, colleagues' names, email addresses and
  sign-ins stay, and no command deletes a person.
  - (a) Yes (recommended) — `CHO-149` only prefers to follow `STY-269`, so it can be prepared
    earlier to shorten the wait.
  - (b) Not for a small named group — extends `CHO-149` D1 to those people here; wider
    invitations wait for the sign-off. Only the Admins' care holds the group to those names:
    an Admin can invite any DHCW address, which is stored at once. An IAP allow-list (Q3 (a))
    that names people, checked before the first invitation, stops anyone else opening the
    editor.
- **Q2 (roadmaps)**: How do DHCW's roadmaps get into the tenant? The importer refuses a
  tenant that already holds any roadmap, product family, category, organisation or tag
  (`STY-165` S2), and `EPC-028` holds the hosted job that runs it. One product family added
  by an Admin, or one tag by a Product Lead, shuts the import out from then on, and no
  command empties or deletes a tenant.
  - (a) Import first, then invite colleagues (recommended) — a new story brings `EPC-028`'s
    import job forward for `pre-prod`, with the checks `EPC-028` sets before any real-data
    import, and `CHO-149`'s pack grows to cover it. Until it has run, only the Admins
    join, and they add nothing. Colleagues then open DHCW's real roadmaps, as a copy that
    does not follow later Sheets edits.
  - (b) Start empty and let colleagues add roadmaps by hand — soonest, but amends `STY-122`
    D1 and `STY-269` D1, and `EPC-028` tries its import in another tenant.
  - (c) Keep the tenant to its Admins, who add nothing, until `EPC-028`.

  (a) and (b) both start real drafting before two things planned ahead of `EPC-028`: private
  drafts that expire after 30 days (`STY-194`, scheduled by `STY-122`), and a way to redact
  saved content (`content:redact`, or the manual procedure `EPC-028` describes). Choosing
  either also settles whether each comes first or is accepted as missing for now.

- **Q3 (temporary IAP)**: Does `pre-prod` keep temporary IAP once it holds this tenant, and
  does this story wait for `STY-310`? `STY-310` retires IAP there only while `pre-prod` holds
  no real data, unless the owner explicitly accepts otherwise, and this tenant's data never
  leaves.
  - (a) Keep it, without waiting (recommended) — each person signs in to IAP before opening
    an invitation link, as `STY-269` D6 has testers do. Its allow-list names either each
    person, which takes an apply for every newcomer, or the whole `wales.nhs.uk` domain,
    which leaves the app's invitations as the only limit.
    `STY-310`'s proofs that need IAP off then run before this tenant exists, or over its data
    with the owner's explicit acceptance. Leaving them for `prod` means amending `STY-310`
    D1, which has `prod`'s application wait for them.
  - (b) Retire it first — `STY-310` becomes a hard dependency, and retires it between
    `STY-269`'s last reset and this story. Anyone on the internet can then read what
    colleagues publish in this tenant.
- **Q4 (security cover until `STY-122`)**: `STY-268` settled `pre-prod`'s alerts and
  operator approvals while its only real data was to be a short test. Here more people join,
  their data stays, a reset can no longer undo a compromise, and `STY-122` has no date. Until
  it lands, alerts reach the owner and a second person rather than DHCW security monitoring,
  and the operator's own requests for access are approved automatically (`STY-268` D2, D7).
  Does the owner accept that, and is it material to the 2026-12-15 Phase 1 sign-off
  (`identity-threat-model.md` §7, reopen rule)?
  - (a) Accept it until `STY-122`, as not material, and ask DHCW now where its alerts should
    go (recommended) — the tenant holds staff names, email addresses and roadmaps, and no
    patient data. Someone who took over the operator's account could still approve their own
    access, and those two people's alerts would be the only warning.
  - (b) Send `pre-prod`'s alerts to DHCW security monitoring first — a new story, split from
    `STY-122`, that needs DHCW's answer but nothing from `prod`.
  - (c) Ask DHCW cyber security before this story starts.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill, in this order:_

1. **Check the gates**: a fresh access inventory shows that the clean backup, the reset role
   and its PAM entitlement are gone (`STY-269` D3, D5), and that nobody holds a standing
   `cloudsql.instances.restoreBackup`, `cloudsql.backupRuns.get`, `cloudsql.instances.clone`,
   `cloudsql.instances.export` or `projectIamAdmin`, inherited grants included. Test-period
   backups and job executions were handled as `STY-269` questions 2 and 5 settled.
2. **Create the tenant**: run `roadmaps-create-tenant` with the slug `dhcw`, trace that run to
   its operator from `STY-267`'s locked export, and confirm both people received its alert.
   The first and backup Admins are recorded privately, never here. `STY-269`'s last reset
   removed every tester, so each of them needs a new invitation.
3. **Prove promotion and the person commands on real accounts**: the first Admin invites the
   backup Admin as a Viewer, and a platform Admin invitation then promotes them (`STY-262`
   S5). Against Phase 1 accounts that hold one identity each, prove a `lookup-person` hit,
   `disable-person`, `enable-person` and `remove-identity`'s last-identity refusal, by
   `--person-id` once it is known, because Google Cloud's logs keep `--email` (`CHO-149` D4).
   `remove-identity`'s success on a linked account runs in `EPC-028`.
4. **Invite colleagues** as Q1–Q3 settle, telling them that `pre-prod` does not change DHCW's
   public site: Google Sheets stays its source until `EPC-028`.

Any account used here that also operates or approves deploys signs in only from a browser no
agent session can reach (`STY-121` D2).

## Decisions

- **D1** (owner, 2027-01-01): split the `dhcw` tenant out of `STY-122` into its own story,
  straight after `STY-269`, so that it does not wait for `prod`. Amends `STY-122` D1 and
  `STY-121` D14, which had `STY-122` create it.
- **D2** (agent, 2027-01-01): the live person-command and promotion proofs move here too,
  because they need this tenant's real accounts and nothing from `prod`. The restore drill
  over real history stays in `STY-122`, which runs it once that history has built up.

## Out of scope

- `prod`'s controls and first real sign-in, DHCW security monitoring (unless Q4 settles
  otherwise), hosted tracing, `security.txt` and the restore drill over real history
  (`STY-122`).
- The public site's switch to the API, and Microsoft sign-in (`EPC-028`).
