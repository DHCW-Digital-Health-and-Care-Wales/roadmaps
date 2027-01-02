# CHO-149: Prepare Phase 1 DPIA input pack for `prod` go-live sign-off

- **Status**: Needs grilling — created from `STY-267` grilling (2026-12-24, R1–R2, with
  Opus); gates `prod` real data (`STY-122` / `EPC-028`) and `pre-prod`'s lasting
  `dhcw` tenant (`STY-328` D3), not its test tenant (`STY-269`)
- **Type**: Chore + Docs
- **Area**: Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  `STY-261`
  (hard — supplies live observation of whether Cloud Run `RunJob` audit logs or Execution
  details capture `--email`),
  `STY-266`
  (hard for grilling — settles backup and PITR log retention),
  `STY-329`
  (hard for grilling — settles how `pre-prod`'s import reads the Google Sheet and keeps any
  export of it; D6),
  `STY-269`
  (preferred — settles test-period backup handling; `STY-267` and `STY-268` are already
  grilled)
- **Binding ADRs**: ADR-015 §Roles, operation and data protection, ADR-018 §Records and
  retention, ADR-019 §Platform operators, ADR-020, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Multiple ADRs and stories defer confirmation of personal-data flows and retention periods
(including sign-in transactions, sessions, invitations, locked security/audit logs, raw
request logs, backups containing purged rows, `lookup-person` output, `--email` in Cloud Run
audit logs, alert emails and PAM justifications) to DHCW's Data Protection Impact Assessment
(DPIA), with no backlog item tracking it. Done produces a public-repo-safe Phase 1 DPIA
input pack summarising all Google Workspace Phase 1 data flows, lawful basis inputs,
retention windows and technical controls ready for DHCW Information Governance sign-off
ahead of `prod` real data (`STY-122` / `EPC-028`) and `pre-prod`'s lasting `dhcw` tenant
(`STY-328`), leaving internal tickets and signed approvals in DHCW's private governance record.

## Measurement

At commit `c57c05868`:

| Area             | Measurement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Verdict                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `docs/backlog/`  | Zero backlog stories or chores own creating the DPIA; only an owner gate bullet in `EPC-028/README.md` (line 33) and references in `ADR-015`, `ADR-018`, `ADR-019`, `identity-threat-model.md` §6, `STY-261`, `STY-266`, `STY-267`, `STY-269`                                                                                                                                                                                                                                                                                | Track Phase 1 DPIA preparation explicitly with clear story/decision dependencies |
| Open DPIA inputs | `STY-261` live `--email` capture across three separate stores (`audit-logs` Data Access `RunJob` in `europe-west2`, `_Required` `system_event` in `global` for 400d, and Cloud Run Execution resources in `europe-west2` kept up to 1,000 per job across DB resets); `STY-266` backup & PITR retention; `STY-269` test-period backup & execution-cleanup handling; `STY-267` 730d locked `audit-logs` / 30d `request-logs` / 1d-30d-90d purges / 12h unread-output clean-up; `STY-268` alert emails & PAM justification text | Block `prod` real data (`STY-122`), not `pre-prod` temporary testing (`STY-269`) |

## Acceptance criteria

_Candidate scenarios to confirm when grilling:_

### S1: Phase 1 DPIA input pack covers every personal-data store, flow and retention window

**Given** the settled Phase 1 controls from `ADR-015`, `ADR-018`–`ADR-021`,
`docs/analysis/identity-threat-model.md`, `STY-261` (live `--email` finding), `STY-266`
(backup/PITR retention), `STY-267` (purges, unread-output clean-up, 30d `request-logs`,
730d locked `audit-logs`), `STY-268` (alert emails, PAM justifications) and `STY-269`
(test-period backups)
**When** the Phase 1 DPIA input pack is produced
**Then** it lists every category of staff personal data processed (confirming zero patient
or clinical data), where it is stored (`europe-west2`), how long it is kept (including
backups holding copies of purged rows and any `--email` retained in locked `audit-logs`),
who can access it and under what controls, and every open IG confirmation item needed before
`prod` locks its `audit-logs` bucket and admits real staff in `STY-122`
**And** it records zero private identifiers, reviewer names or internal DHCW governance
ticket numbers in this public repository.

### S2: Owner-only IG sign-off pointer and Phase 2 hand-off are clear

**Given** the completed input pack
**When** DHCW Information Governance completes its review
**Then** the pack carries an owner-only Phase 1 DPIA status pointer (matching
`identity-threat-model.md` §7's public pointer / private governance-record pattern) and
explicitly lists the follow-on inputs to revisit for `STY-122` (hosted OpenTelemetry tracing
destination/retention and `prod` cut-over) and `EPC-028` (Microsoft Entra ID, identity
linking, Google Sheets import and retention/pseudonymisation of people with zero active
memberships).

## Open questions

- **Q1 (Where the input pack lives)**: Should the public-safe DPIA input pack live under
  `docs/analysis/` (beside `identity-threat-model.md`) or strictly in DHCW's private
  governance store (leaving only a pointer/checklist in this repo)?
  - (a) Public-safe analysis under `docs/analysis/` with an owner-only sign-off pointer,
    matching `docs/analysis/identity-threat-model.md` (recommended) — keeps the technical
    data-flow inventory versioned alongside the ADRs while internal tickets and IG sign-off
    stay private.
  - (b) Draft directly into DHCW's private DPIA template outside the repository, keeping only
    a short checklist in `docs/operations/`.
- **Q2 (Zero-membership person retention)**: Does Phase 1 DPIA confirm a retention or
  pseudonymisation rule for staff whose tenant memberships have all ended, or defer that
  decision to `EPC-028` before full switch-over?
  - (a) Include the proposed options in the Phase 1 pack so DHCW IG can confirm them once
    before `prod` go-live, implementing any automated pseudonymisation in `EPC-028` if
    required (recommended).
  - (b) Defer zero-membership person retention wholly to Phase 2 (`EPC-028`).

## Decisions

- **D1** (owner, 2026-12-24, `STY-267` grilling R1–R2, with Opus): track Phase 1 DPIA
  inputs (`STY-261` live `--email` check, `STY-266`–`STY-269` retention/controls) in a
  dedicated chore gating **`prod` go-live (`STY-122` / `EPC-028`)**, not `pre-prod`
  (`STY-269`, whose temporary test tenant holds only a select group of known DHCW testers).
- **D2** (owner, 2026-12-30, `STY-261` grilling R1 #5a & reviews, with Opus): extends S1 to
  inventory each `--email` store and its actual residency separately — `audit-logs`
  (`europe-west2`, 730d locked), `_Required` `system_event` (`global`, 400d Google-managed)
  and Cloud Run Execution resources (`europe-west2`, up to 1,000 retained per job across
  database resets) — alongside `STY-269`'s execution-cleanup decision.

- **D3** (owner, 2026-12-30, `STY-266` grilling R1 #1, with Opus): `STY-266` settled
  `pre-prod` automated backups at **7 daily backups + 7 days PITR transaction logs**
  (`europe-west2`, Google-managed encryption), giving effective maximum retention of purged
  rows of ~8 days (sign-in transactions), ~37 days (ended sessions) and ~97 days (terminal
  invitations) for the DPIA inventory (on-demand backups never auto-expire and are deleted
  explicitly).
- **D4** (agent, 2026-12-31, `STY-261` S4 live observation): records `STY-261`'s live
  `--email` capture findings across all three stores for S1's DPIA inventory — `--email`
  **is** captured in: (1) `audit-logs` v1 `data_access` (`europe-west2`, 30d unlocked →
  730d locked in `STY-267`) at
  `protoPayload.request.overrides.containerOverrides[0].args[*]`; (2) `_Required` (`global`,
  400d Google-managed) and `audit-logs` (`europe-west2`) `system_event` `/Jobs.RunJob` at
  `protoPayload.response.spec.template.spec.containers[0].args[*]`; and (3) Cloud Run v2
  Execution resources (`europe-west2`, up to 1,000 retained per job across database resets)
  at `template.containers[0].args[*]` (and nowhere else in the Execution JSON). **All
  seven** platform commands accept `--email` (`STY-261` S3/S4 live-observed the four
  commands exercised with `--email` — `create-tenant`, `invite-admin`, `revoke-invitation`
  and `lookup-person` — and the same capture applies to `disable-person`, `enable-person`
  and `remove-identity` whenever invoked with `--tenant-slug` + `--email` via their shared
  `PERSON` options rather than `--person-id`). Note also that Cloud Run v2 REST `RunJob`
  redacts `data_access` `request.overrides` to `{}` (`STY-261` S2 probe) while still
  writing resolved `args` to `system_event` and the Execution resource, and before
  finalising the DPIA confirm whether Cloud Run's v2 `Task` subresource
  (`.../executions/{exec}/tasks/{task}`) also exposes resolved override `args`.
- **D5** (agent, 2027-01-01): D1's exemption covers `STY-269`'s temporary tenant only.
  `STY-328`, which creates the lasting `dhcw` tenant in `pre-prod`, waits for this sign-off
  unless the owner settles otherwise there. The pack therefore also covers that tenant as it
  will run until `STY-122`: who receives its alerts, how operator access is approved, its
  IAP allow-list, and that no command deletes a person.
- **D6** (owner, 2027-01-02, `STY-328` D3 and D4): `STY-328` waits for this sign-off, and the
  pack covers importing DHCW's roadmaps from Google Sheets into that tenant (`STY-329`), which
  S2 leaves to `EPC-028`. Only `prod`'s import stays there.

## Out of scope

- Blocking `pre-prod`'s temporary test tenant (`STY-269`) or `STY-267`'s `pre-prod` bucket
  lock (covered by owner acceptance under D1).
- Phase 2 Entra ID, identity linking, `prod`'s Google Sheets import and hosted tracing
  updates (revisited in `STY-122` and `EPC-028`).
