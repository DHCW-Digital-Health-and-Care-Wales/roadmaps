# STY-328: DHCW's own tenant in `pre-prod`

- **Status**: Needs grilling — Q1–Q4 answered (owner, 2027-01-02, D3–D7); Q5 and Q6, which
  those answers raised, remain
- **Type**: Feature + Docs
- **Area**: Infrastructure + API + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  `STY-269` (hard — ends testing with the last reset, then retires the clean backup and
  reset role, so that no reset can reach this tenant),
  `STY-268` (hard — operator start rights and alerts),
  `CHO-149` (hard — Phase 1 DPIA sign-off; D3),
  `STY-329` (hard — the job that imports DHCW's roadmaps, rehearsed; D4)
- **Binding ADRs**: ADR-015, ADR-018, ADR-019 §Platform operators, §STY-104 / STY-259
  amendments & §STY-269 amendments, ADR-020, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Creates the real `dhcw` tenant in `pre-prod` and invites DHCW's Admins and colleagues to
it, once testing on `STY-269`'s temporary tenant ends. It is the first tenant there that is
never reset, and is filled from Google Sheets before colleagues join. It also proves the
commands that act on a person, and the promotion of a member to Admin, on real accounts. It
waits for the data protection sign-off (`CHO-149`), but not for `prod`, nor for what
`STY-122` adds later: DHCW security monitoring and the restore drill over real history.
Google Sheets stays the source of DHCW's public roadmaps until `EPC-028`.

## Open questions

Q1–Q4 are answered in D3–D7.

- **Q5 (old drafts and saved text)**: Real drafting now starts before two things planned ahead
  of `EPC-028`'s switch-over. A Product Lead's private draft stays until they save or discard
  it, rather than expiring after 30 untouched days (`STY-194`). Text saved by mistake, such as
  a person's details, stays in the roadmap's history, since no command removes it
  (`content:redact`). Every member can read it there, and anyone who may publish can publish
  the older version that holds it. Does either control come first?
  - (a) Neither: accept both as missing for now (recommended) — `CHO-149`'s pack says so.
    `STY-194` stays due before launch, and `EPC-028` still decides before switch-over whether
    to build `content:redact`. If text must go, an operator corrects the live database by hand
    with emergency access (`ADR-015` _STY-184_, _STY-185_, _STY-224_, _STY-281_ and _STY-288
    amendments_). This story writes and rehearses those hosted steps before colleagues are
    invited, because the runbook has none yet.
  - (b) Draft expiry first — `STY-194` is grilled and delivered before colleagues are invited,
    with `pre-prod`'s schedule for it brought forward from `STY-122`. Saved text is as in (a).
  - (c) Removing saved text first — a new story builds `content:redact` before colleagues are
    invited. Drafts are as in (a).
  - (d) Both first, as in (b) and (c).
- **Q6 (who gets past the temporary Google sign-in)**: D5 keeps temporary IAP on. Whom does
  its allow-list name? Everyone still needs an invitation to open the tenant.
  - (a) The whole `wales.nhs.uk` domain (recommended) — an Admin's invitation is enough to
    bring in a colleague. Every account in that Google Workspace, its secondary domains
    included, can then reach both hosts signed out of the app and read what the tenant
    publishes, before the independent penetration test, which ADR-018 sets only before
    switch-over. The hosting runbook's checks on the domain come first (_Temporary IAP on the
    two pre-prod hosts_).
  - (b) Named people — only they get past it, but each newcomer waits for an operator to
    apply a change to `pre-prod` before their invitation works.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill, in this order:_

1. **Check the gates**: a fresh access inventory shows that the clean backup, the reset role
   and its PAM entitlement are gone (`STY-269` D3, D5), and that nobody holds a standing
   `cloudsql.instances.restoreBackup`, `cloudsql.backupRuns.get`, `cloudsql.instances.clone`,
   `cloudsql.instances.export` or `projectIamAdmin`, inherited grants included. Test-period
   backups and job executions were handled as `STY-269` questions 2 and 5 settled. Temporary
   IAP is on for both hosts, back on if `STY-310`'s proofs turned it off: its allow-list is the
   one Q6 settles, and a signed-out request to either host gets no further than IAP. An
   access review has covered `STY-329`'s job, and the owner has recorded it as reviewed, or as
   not material to the Phase 1 sign-off; both were due before that job was first applied.
2. **Create the tenant**: run `roadmaps-create-tenant` with the slug `dhcw`, trace that run to
   its operator from `STY-267`'s locked export, and confirm both people received its alert.
   The first and backup Admins are recorded privately, never here. `STY-269`'s last reset
   removed every tester, so each of them needs a new invitation, opened straight after a
   fresh IAP sign-in (`STY-269` D6).
3. **Prove promotion and the person commands on real accounts**: the first Admin invites the
   backup Admin as a Viewer, and a platform Admin invitation then promotes them (`STY-262`
   S5). Against Phase 1 accounts that hold one identity each, prove a `lookup-person` hit,
   `disable-person`, `enable-person` and `remove-identity`'s last-identity refusal, by
   `--person-id` once it is known, because Google Cloud's logs keep `--email` (`CHO-149` D4).
   `remove-identity`'s success on a linked account runs in `EPC-028`.
4. **Import DHCW's roadmaps** with `STY-329`'s job. Until it has run, only the Admins are
   members, and they add nothing: one product family or tag shuts the import out for good
   (`STY-165` S2). The Sheet stays in use, so dry-run what will be imported just before the
   write. Go ahead only if:
   - the dry run refuses nothing beyond what `STY-329` Q1 accepts, and gives no
     `text.invisible_character` warning (`CHO-080`);
   - `pre-prod` runs the changes `EPC-028` sets before any real-data import (`DEF-065`,
     `STY-272`, `CHO-134`);
   - the write is tied to that dry run's input, as `STY-329` settles;
   - `CHO-149`'s signed-off pack covers the import; and
   - a backup has just been taken.

   Check the result against the dry run before inviting anyone, then remove the job, its start
   right, and the path and grants that gave it its input.

5. **Invite colleagues**, telling them to sign in to IAP before opening the invitation link
   (`STY-269` D6), and that the roadmaps are a copy. If someone opens the link first, an Admin
   revokes that invitation and sends a new one. What they change does not reach DHCW's
   public site, whose source stays Google Sheets until `EPC-028`, and nothing planned carries
   it to `prod`.

Any account used here that also operates or approves deploys signs in only from a browser no
agent session can reach (`STY-121` D2).

## Decisions

- **D1** (owner, 2027-01-01): split the `dhcw` tenant out of `STY-122` into its own story,
  straight after `STY-269`, so that it does not wait for `prod`. Amends `STY-122` D1 and
  `STY-121` D14, which had `STY-122` create it.
- **D2** (agent, 2027-01-01): the live person-command and promotion proofs move here too,
  because they need this tenant's real accounts and nothing from `prod`. The restore drill
  over real history stays in `STY-122`, which runs it once that history has built up.
- **D3** (owner, 2027-01-02, Q1 (a)): wait for the Phase 1 DPIA sign-off (`CHO-149`), over
  letting a small named group in first, because colleagues' names, email addresses and
  sign-ins stay here and no command deletes a person. `CHO-149` is prepared early to shorten
  the wait.
- **D4** (owner, 2027-01-02, Q2 (a)): import DHCW's roadmaps, then invite colleagues, over
  colleagues adding them by hand or the tenant staying empty until `EPC-028`. `STY-329`
  brings the import forward. Until it has run, only the Admins join, and they add nothing.
- **D5** (owner, 2027-01-02, Q3 (a)): keep temporary IAP on here and don't wait for `STY-310`.
  `STY-310`'s proofs that need IAP off therefore run before this tenant exists, with IAP back
  on before it is created, or over its data only with the owner's explicit acceptance.
- **D6** (owner, 2027-01-02, Q4 (a)): accept `STY-268` D2 and D7's cover for this lasting tenant
  until `STY-122`, which has no date. Someone who took over the operator's account could
  approve their own access, alerts to the owner and a second person would be the only warning,
  and no reset could undo it. The owner asks DHCW now where its alerts should go.
- **D7** (owner, 2027-01-02, Q4 (a)): D6's alert and approval cover is not material to the
  2026-12-15 Phase 1 sign-off (`identity-threat-model.md` §7, reopen rule): the tenant holds
  staff names, email addresses and roadmaps, and no patient data. The question covered nothing
  else, so the owner judges `STY-329`'s job separately (step 1).

## Out of scope

- `prod`'s controls and first real sign-in, DHCW security monitoring, hosted tracing,
  `security.txt` and the restore drill over real history (`STY-122`).
- Building and rehearsing the import job (`STY-329`).
- The public site's switch to the API, and Microsoft sign-in (`EPC-028`).
