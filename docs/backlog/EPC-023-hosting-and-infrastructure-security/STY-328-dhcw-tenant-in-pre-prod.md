# STY-328: DHCW's own tenant in `pre-prod`

- **Status**: Needs grilling — Q1–Q4 answered (owner, 2027-01-02, D3–D6); Q5 and Q6, which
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

Q1–Q4 are answered in D3–D6.

- **Q5 (old drafts and saved text)**: Real drafting now starts before two things planned ahead
  of `EPC-028`'s switch-over. A Product Lead's private draft stays until they save or discard
  it, rather than expiring after 30 untouched days (`STY-194`). Text saved by mistake, such as
  a person's details, stays in the roadmap's history until someone corrects the database by
  hand, since no command removes it (`content:redact`). Does either come first?
  - (a) Neither: accept both as missing for now (recommended) — `CHO-149`'s pack states them,
    an operator follows the manual procedure `EPC-028` describes if text must go, and both
    stay due before switch-over.
  - (b) Both first — `STY-194` is grilled and delivered, and a new story builds
    `content:redact`, before colleagues are invited.
- **Q6 (who gets past the temporary Google sign-in)**: D5 keeps temporary IAP on. Whom does
  its allow-list name? Everyone still needs an invitation to open the tenant.
  - (a) The whole `wales.nhs.uk` domain (recommended) — an Admin's invitation is enough to
    bring in a colleague. Anyone with a Google account in that Workspace can reach the
    sign-in page and read what the tenant publishes. The hosting runbook's checks on the
    domain come first (_Temporary IAP on the two pre-prod hosts_).
  - (b) Named people — only they get past it, but each newcomer waits for an operator to
    apply a change to `pre-prod` before their invitation works.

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
4. **Import DHCW's roadmaps** with `STY-329`'s job, and check the result against its dry run.
   Until then only the Admins are members, and they add nothing: one product family or tag
   shuts the import out for good (`STY-165` S2).
5. **Invite colleagues**, telling them to sign in to IAP before opening the invitation link
   (`STY-269` D6), and that the roadmaps are a copy. What they change does not reach DHCW's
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
  sign-ins stay here and no command deletes a person. `CHO-149` can be prepared now.
- **D4** (owner, 2027-01-02, Q2 (a)): import DHCW's roadmaps, then invite colleagues, over
  colleagues adding them by hand or the tenant staying empty until `EPC-028`. `STY-329`
  brings the import forward. Until it has run, only the Admins join, and they add nothing.
- **D5** (owner, 2027-01-02, Q3 (a)): keep temporary IAP on here and don't wait for `STY-310`.
  `STY-310`'s proofs that need IAP off therefore run before this tenant exists, or over its
  data only with the owner's explicit acceptance.
- **D6** (owner, 2027-01-02, Q4 (a)): until `STY-122`, accept that `pre-prod`'s alerts reach
  the owner and a second person, and that the operator's own access requests are approved
  automatically (`STY-268` D2, D7), for this lasting tenant too. This is not material to the
  2026-12-15 Phase 1 sign-off (`identity-threat-model.md` §7, reopen rule). The owner asks
  DHCW now where its alerts should go.

## Out of scope

- `prod`'s controls and first real sign-in, DHCW security monitoring, hosted tracing,
  `security.txt` and the restore drill over real history (`STY-122`).
- Building and rehearsing the import job (`STY-329`).
- The public site's switch to the API, and Microsoft sign-in (`EPC-028`).
