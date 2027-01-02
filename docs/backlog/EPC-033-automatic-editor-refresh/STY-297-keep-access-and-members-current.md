# STY-297: Keep Members, Account and assignments in step with access

- **Status**: Proposed — hold-while-open modal rule, role-change precondition and access-loss notice settled in grilling.
- **Type**: Feature + Refactor
- **Area**: API + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-296 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, Members, Account, Search’s people results and the signed-in person’s permissions stay current automatically—without **Refresh**, data-only **Retry** buttons or page-reload notices. Short management panels hold routine background data updates while open and let the server settle rare conflicts on save (adding an `expectedRoleId` precondition so concurrent role changes cannot silently overwrite each other), while session, access and initial-load recovery checks stay live. Losing management rights redacts restricted details at once and explains once confirmed. Roadmap-page lead polling stays with `STY-191`, and Sheets mode stays unchanged.

## Scope

Extend `PATCH /api/v1/tenants/{tenantSlug}/members/{personId}` in `apps/api/` and `packages/api-types/` with an optional `expectedRoleId` precondition and `409 member.conflict`. In `apps/editor/src/`, opt Members (`/$tenantSlug/members`, `/$tenantSlug/members/$personId`), Account (`/account`) and Search’s `members` read (`/$tenantSlug/search`) into `STY-296`’s detached automatic-check mechanism, add passive `/me` checks to the shared cycle across opted-in routes (`infrastructure/` + `features/`), hold routine data checks while a Members management panel or confirmation dialog is showing, retire Members/Account manual refresh/retry controls and page-reload copy (`i18n/`), and harden non-connected redaction and access-loss notices. Review the [session threat model](../../analysis/identity-threat-model.md)—including `RR-05`, `RR-13`, `TM-22`, `TM-24`, `TM-26`, `TM-32` (updating `TM-32` for hiding `ShareInvitation` when not connected) and the Phase 1 reopen rule in §7—against the changed controls at delivery, and re-confirm the private Cloud Armor per-IP throttle threshold (`EPC-023`, `ADR-020`) for the added `/me`, `members` and `invitations` traffic behind shared corporate NAT; the owner records any materiality, threshold or sign-off decision. Leave roadmap/snapshot-page `AssignedLeads` polling, notice and Retry removal to `STY-191` and `STY-300`, and leave Google Sheets mode unchanged.

## Acceptance criteria

### S1: Members, Account and Search’s people read stay current automatically (D1, D5)

**Given** a connected API-mode member with **Update automatically** on, viewing Members (`/$tenantSlug/members` or `/$tenantSlug/members/$personId`), Account (`/account`) or Search results (`/$tenantSlug/search`) in a visible tab
**When** another Admin changes memberships, roles, pending invitations or roadmap assignments, or when a read fails transiently
**Then** the editor runs detached checks about every minute while visible—and on arrival, return and reconnect with `STY-296`’s ~10-second catch-up grace—covering `members`, `assignments`, `roadmaps` (and `invitations` while `holdsManagement`) on Members, `roadmaps` and `assignments` on Account when in a workspace, and `members` on Search results, committing `members` and `invitations` together so restricted emails never flicker
**And** Members has no **Refresh** button and no data-only **Retry** / **Try again** buttons on `members`, `memberRoadmaps`, `invitations`, `roles` or `providers`; Account’s `MembershipRoadmaps` has no data-only **Retry** button; initial missing-data failures surface immediately in place and recover automatically with backoff and on reconnect/return (without polling `roles`, `providers` or `NoOrganisationPage` on a timer)
**And** prolonged failures combine into each page’s single polite five-minute warning alert, and turning **Update automatically** off shows `STY-296`’s quiet paused status line with **Check now** and **Turn on** on Members and Account (reusing Search’s existing paused line).

### S2: Signed-in memberships and permissions stay current across opted-in routes (D5, D8)

**Given** a connected API-mode member viewing any opted-in route (Roadmaps, Search results, Members or Account)
**When** their role or organisation membership changes while the tab stays visible, or when a passive `/me` check (`STY-295` S1, D2) succeeds unchanged, updates only the session deadline (e.g. `idleExpiresAt` sliding from activity in another window), or fails transiently
**Then** passive `/me` runs first in each automatic-check cycle while **Update automatically** is on (and stops periodically while off per `STY-296 D7`, continuing on arrival, return, reconnect, **Check now**, actions and `STY-295` deadline checks), keeping **Add a roadmap**, **All / Assigned to you**, the Account menu’s role label, Account’s role/assigned-roadmaps view and access loss current within about a minute without avoidable `403`s
**And** an unchanged passive `/me` answer—same person, `displayName`, `provider`, `signedInAt`, identities, tenants (including names), roles and permissions—does not republish a new `AuthState`, and a deadline-only change updates the expiry and warning timers without remounting `AuthNotice`, reviving dismissed notices or clearing `sign-out-failed`; a transient passive `/me` failure feeds the quiet five-minute warning rather than `AuthNotice`’s `renewal-failed` banner
**And** if a live `/me` drops a previously held tenant while the person is on `/account`, the editor discards that tenant’s held state and cached queries without breaking `requireTenant`’s redirect to `/` on tenant routes.

### S3: Short management panels and confirmation dialogs hold routine data checks (grilling R2 Q1a; D2, D5, D9)

**Given** an Admin on Members who has `Manage member`, `Invite a member` (Steps 1 or 2), `Remove member`, `Revoke` or `Re-invite` visibly open
**When** a periodic timer fires, the tab returns or reconnects, or an already-in-flight detached data check settles
**Then** routine automatic data checks and commits of already-loaded data (including TanStack `refetchOnReconnect` on `members`, `roles` and `invitations`) are held while a management panel or confirmation dialog is actually rendered—keeping passive `/me`, `STY-295` session checks and S8 post-reauthentication permission/target rechecks, initial-load recovery for reads with no usable data yet (`roles`, `providers`, `assignments`, `roadmaps`, `invitations`), `Manage member`’s fresh read on open and post-write re-reads live—so loaded controls and confirmations never shift underneath the Admin while missing-data errors still recover inside the open panel
**And** if `Manage member`’s opening read returns a newer role before the Admin has changed any role or checkbox, it updates quietly without flashing `"role changed meanwhile"`; if the Admin has made a choice, `useAccessDraft`’s existing reset and warning still apply
**And** once the panel or dialog closes, the editor runs one catch-up check if **Update automatically** is on or if a return or reconnect check was held while open (`STY-296 D7`)—applying `STY-296`’s ~10-second grace if held open past five minutes—without raising a new five-minute warning behind an open panel, clearing one already on screen, or resetting data age.

### S4: Concurrent role changes cannot silently overwrite each other (grilling R2 Q2a; D3)

**Given** Gareth has `Manage member` open for Carys (currently Product lead) while Bethan changes Carys’s role to Viewer
**When** Gareth chooses Admin (or another role) and saves
**Then** the editor sends `expectedRoleId` (the role ID Carys held when the draft started) on `PATCH /api/v1/tenants/{tenantSlug}/members/{personId}`, and the API—after checking idempotency replay (including `expectedRoleId` in `request_hash` when supplied), active membership, role existence, strict permission parsing and whether the member already holds `roleId`, and before the `member.last_admin` check—refuses the mismatch with `409 member.conflict` without modifying the member or sending assignment writes
**And** the editor re-reads `members` and `assignments` so `Manage member` resets the draft to Carys’s current role (Viewer) with the existing `"role changed meanwhile"` warning and lets Gareth review before saving again
**And** omitting `expectedRoleId` remains accepted by the API for backwards compatibility with older tabs during rollout.

### S5: Losing management rights redacts immediately across routes and explains once confirmed (grilling R2 Q3a; D4, D8)

**Given** an Admin holding `members:manage` on Members (browsing or inside a management panel/dialog) or on any other route
**When** a management read or write returns `403`, a tenant-level collection read (`members`, `invitations` or `roles`—distinct from single-target write `404`s) returns `404`, a directory read omits management details, or `/me` drops `members:manage` for a change the person did not make themselves
**Then** the editor immediately redacts restricted member details (`management: null` across cached `members`), purges `invitations`, `roles` and detached member copies, blocks late commits and closes any open Members management panel or confirmation dialog—even if the `/me` recheck fails or the person is on another route (except a sequential `Manage member` assignment write whose `403`—or refused replay—checks `/me` and preserves `STY-169 D7` / `CHO-143 S1` partial-save feedback inside `Manage member` when `/me` confirms `members:manage` is still held, closing and redacting only if `members:manage` or tenant membership was lost)
**And** on Members after a `403` or collection `404` (before `/me` settles), the page shows a calm `"Checking your access…"` notice—moving focus to it immediately if a panel or dialog closed under the person, and retrying `/me` with bounded backoff and on reconnect/return (matching S7) if the check fails; if `/me` confirms `members:manage` is still held, the editor re-reads `members` once (bounded per refusal so repeated `403`s on the same list, such as `/roles`, surface the unresolved problem instead of looping) and returns focus safely to the page heading or opener if the checking notice held it; once `/me` confirms `members:manage` is gone, Members shows a dismissible warning (`"You can no longer manage members in <organisation />."`)—even if the person was only browsing—holding focus on the notice only when a panel or dialog had been closed under them
**And** a person’s own self-demotion keeps its existing confirmation notice.

### S6: One-time invitation hand-offs and open forms protect restricted data and typed work (D6)

**Given** an Admin on Step 2 (`ShareInvitation`) or `ReissueInvitationQuestion`, or filling in `InvitationForm`, or a member typing in an open **Add a roadmap** dialog
**When** routine refreshes run, the session ceases to be confirmed connected, sign-in providers change, or `roadmaps:create` is lost mid-visit
**Then** routine background refreshes never clear `ShareInvitation`’s link, message or bilingual toggle; whenever the session is not confirmed connected (idle timeout, 10-hour absolute limit or an unverifiable deadline offline), `ReissueInvitationQuestion` closes (matching `RevokeInvitationQuestion`) and `ShareInvitation` omits the invitee’s email and one-time link from the DOM (showing a quiet sign-in-again prompt) while retaining the raw token only in tab memory (never in query or mutation caches)—discarding the token and clearing cached `invitations` immediately on sign-out, remote revocation, account disablement, a missing or unknown session, person mismatch, tenant removal or loss of `members:manage` (`STY-295 D18`), and revealing Step 2 again only once a live `/me` confirms the same person and `members:manage` in that tenant
**And** `InvitationForm` never silently substitutes `available[0]` if a chosen sign-in provider becomes unavailable
**And** an already-open **Add a roadmap** dialog stays open with typed wording intact when `roadmaps:create` is lost (`STY-129 S4`), showing an inline alert, blocking submission and falling back cleanly when restoring focus after the toolbar button disappears.

### S7: Self-removal and self-demotion recover automatically without reload copy (D7)

**Given** an Admin who removes themselves from `<organisation />` or changes their own role, and the follow-up `/me` check fails transiently
**When** the write settles
**Then** neither `members.notice.refresh` nor `members.notice.roleUnconfirmed` instructs the person to refresh or reload the page
**And** on a confirmed `200` self-removal, the editor immediately drops that membership from local auth state (one-way fencing older in-flight `/me` answers so `/` does not redirect straight back in while never dropping a `401` or person mismatch, and keeping later `/me` answers authoritative), discards that tenant’s held state and cached queries, leaves the workspace with the normal `"You left <organisation />."` confirmation and retries `/me` automatically in the background
**And** on a `404` self-removal or an unconfirmed self-demotion, the editor immediately redacts restricted data, leaves unsynced edits untouched on `404` (since a bare `404` does not prove self-removal), distinguishes a failed `/me` check from an unchanged membership and retries `/me` automatically with bounded backoff and on reconnect/return until settled.

### S8: Quiet updates on Members and Account preserve place, controls and focus (D9)

**Given** a member browsing Members (desktop table or cards, including a linked member address `/$tenantSlug/members/$personId`) or Account
**When** an automatic check adds, removes or updates members, pending invitations or assigned roadmaps
**Then** expanded `"Show all"` rows, linked-member highlighting and scroll anchor stay intact, updates defer while a pointer is pressed, a removed focused member row or Account roadmap link rescues focus safely (never to an adjacent member/roadmap or `document.body`), and Search’s `members` check does not cause `useSaying` to re-announce results.

### S9: English, Welsh, responsive layouts and Google Sheets mode hold

**Given** English (`en`) and Welsh (`cy`), light and dark themes, phone (320 px) and desktop viewports, and both API and Google Sheets builds
**When** staff use Members, Account, Search results and **Add a roadmap**
**Then** every new or updated notice, paused line and warning has natural Welsh copy (reviewed with `copywriter-slim`), wraps cleanly at 320 px with zero horizontal overflow or axe violations, and Google Sheets mode remains unchanged.

## Tests

Follow `apps/api/AGENTS.md`, `apps/editor/AGENTS.md` and `apps/editor/tests/e2e/AGENTS.md` seams, lowest first:

- **API PostgreSQL tests (`apps/api/tests/`)**: `PATCH /api/v1/tenants/{tenantSlug}/members/{personId}` with `expectedRoleId` matching, mismatching (`409 member.conflict`, checked before `member.last_admin`, no role change, no ended assignments/invitations), omitted (backwards compatible), already holding `roleId` (converges `200`), idempotency replay with same and differing `expectedRoleId` (`409 request.idempotency_conflict`), and unknown target/role precedence.
- **Editor unit, hook & page tests (`apps/editor/src/`)**:
  - Passive `/me` in `api-auth-client` (unchanged person/`displayName`/`provider`/`signedInAt`/identities/tenants/roles/permissions does not republish; deadline-only `idleExpiresAt` change updates timers without remounting `AuthNotice`, reviving dismissed notices or clearing `sign-out-failed`; transient passive errors do not trigger `renewal-failed`; confirmed `200` self-removal drops local membership with one-way fencing that still applies a `401` or person mismatch; `checkOwnMembership` reports failure truthfully).
  - Detached Members/Account/Search-`members` checks: `/me`-first ordering, atomic `members` + `invitations` commit (no email flicker on `403`), immediate redaction, detached-copy purge and late-commit fencing on `403`, tenant-collection `404` (with previously cached emails, failed `/me` and late directory response) and off-page demotion on any route (including Search and non-opted-in return checks, asserting the query cache holds no `management`), bounded one-shot reread when `/me` still confirms `members:manage` (verifying repeated `/roles` `403`s stop looping and surface the error), 5-minute combined warning, paused line with **Check now** and **Turn on**, and `/account` tenant-removal `heldState` cleanup without turning tenant-route redirects into `404`s.
  - Hold-while-open rule: routine data checks/commits and reconnect refetches held while any management panel/dialog is rendered (not stuck after a failed re-invite notice where `panel` stays set); initial-load recovery for failed `roles`/`providers`/`assignments`/`roadmaps` still recovers with the panel open; `STY-295 S8` post-reauth target recheck still runs; passive `/me` keeps running during the hold; untouched open `readAgain()` stays quiet; close catch-up runs when updates are on or a return/reconnect check was held (with 10 s grace); `409 member.conflict` rebases `Manage member` to `"role changed meanwhile"`; sequential assignment `403` (including refused replay) preserves `STY-169 D7` partial-save feedback when `/me` confirms `members:manage` without repeating successful writes.
  - Access-loss notice on Members (read and write `403`s and collection `404`s: `"Checking your access…"` takes focus immediately if a panel closed, retries `/me` with backoff on failure, restores focus safely if access holds, and transitions to the confirmed warning without taking focus if only browsing), `ShareInvitation` and `ReissueInvitationQuestion` omitting email and link from the DOM (and keeping the raw token out of query/mutation caches) across idle expiry, 10-hour limit and unverified deadline (restoring `ShareInvitation` only after live `/me` confirms same person and `members:manage`; discarding token and clearing cached `invitations` on sign-out, revocation, disablement, missing/unknown session, mismatch, tenant drop or demotion), `InvitationForm` provider fallback fix, open **Add a roadmap** alert/block/focus fallback on lost `roadmaps:create`, and `200` vs `404` self-removal and self-demotion automatic `/me` recovery with zero reload copy.
  - Quiet-update stability on Members, Account and Search (S8): expanded `"Show all"` rows, linked-member highlighting/focus, scroll anchoring, pointer-down deferral, safe focus rescue when a focused member row or Account roadmap link vanishes, and silent Search `useSaying` on background `members` checks.
- **E2E (`apps/editor/tests/e2e/full-stack/`, `apps/editor/tests/e2e/api/` and Sheets regression)**:
  - `full-stack/`: concurrent role-change `PATCH` with `expectedRoleId` returning `409 member.conflict` and rebasing `Manage member` against the real API (extending existing member-write coverage).
  - `api/` (`FakeApi`): API-mode Members & Account quiet updates, paused line, mid-visit demotion redaction/notice, and 320 px Welsh layout with zero overflow/axe violations.
  - Sheets regression confirming Sheets mode stays unchanged.

## Decisions

- **D1** (agent, 2027-01-02, from STY-296 D4, D6–D8, D10): opt Search’s
  `members` read in alongside Members and Account, reusing **Update
  automatically**, the paused line, **Check now** and **Turn on** (keeping
  **Refresh** until then). Note **Add a roadmap** tracks session permissions,
  and STY-296 D7 applies to Members too.
- **D2** (owner, 2027-01-02, grilling R2 Q1a): hold routine automatic data
  checks and commits while a short management panel or confirmation dialog is
  visibly open (catching up on close when updates are on or a return/reconnect
  check was held, with `STY-296`’s 10-second grace), keeping passive `/me`,
  session checks, initial-load recovery, opening reads and post-write re-reads
  live and letting the server settle rare data races on submit. Sets the
  `EPC-033` rule for short modal admin tasks (excluding publication
  confirmation, `STY-300 D3`/`D5`). Adds: S3.
- **D3** (owner, 2027-01-02, grilling R2 Q2a): add an optional
  `expectedRoleId` precondition to `PATCH …/members/{personId}` (`409
member.conflict`, checked after idempotency replay and "already holds this
  role", before `member.last_admin`) so a held `Manage member` panel cannot
  silently overwrite another Admin’s concurrent role change (`STY-169 D7`).
  Adds: S4.
- **D4** (owner, 2027-01-02, grilling R2 Q3a): on mid-visit loss of
  `members:manage` (or `canManageLeads`, delivered on the roadmap page in
  `STY-191 D6` using agreed fresh `roadmaps` + `assignments` reads alongside
  `/me`), redact restricted data and close any open management panel/dialog
  immediately, show `"Checking your access…"` while verifying a `403`, and
  once confirmed show a dismissible warning even to someone only
  browsing—moving focus to it only when a panel or dialog was closed under
  them. Adds: S5.
- **D5** (agent, 2027-01-02, with Opus): run passive `/me` first in each cycle
  across all opted-in routes (Roadmaps, Search, Members, Account) without
  polling `roles`, `providers` or `NoOrganisationPage`, and leave roadmap-page
  / snapshot-page `AssignedLeads` polling, notice and Retry removal to
  `STY-191` (`D6`) and `STY-300` (`D12`), because `STY-191 D5` keeps
  **Refresh** there and polling `assignments` alone would trigger
  `useLeadsCheck` → `keys.list()` refetches on an unguarded open roadmap page.
- **D6** (agent, 2027-01-02, with Opus): refine `STY-113 D17` (which kept
  `ShareInvitation` visible across same-person expiry, `TM-32`) to align with
  `STY-295 D6` and `S6`: omit `ShareInvitation`’s email/link from the DOM (and
  keep the raw token out of query/mutation caches) and close
  `ReissueInvitationQuestion` whenever the session is not confirmed connected,
  retaining the token in tab memory only through timeout (either limit) or
  unverified deadline and discarding token + cached `invitations` in every
  other state (`STY-295 D18`, updating `TM-32` at delivery); fix
  `InvitationForm`’s silent `available[0]` provider fallback; keep an open
  **Add a roadmap** dialog open with an inline alert, blocked submit and focus
  fallback when `roadmaps:create` is lost (`STY-129 S4`).
- **D7** (agent, 2027-01-02, with Opus): split `200` from `404` on self-removal
  when `/me` fails (`200` proves leaving and drops local membership immediately
  with a one-way fence on older `/me` that never drops `401`/person mismatch;
  `404` can come from another Admin, disablement, replay or a proxy, so redact,
  keep unsynced edits and retry `/me`), and make `checkOwnMembership` report
  check failure rather than returning the stale held membership.
- **D8** (agent, 2027-01-02, with Opus): avoid republishing `AuthState` on
  unchanged passive `/me`, update deadline-only `/me` changes without
  remounting/reviving `AuthNotice` or clearing `sign-out-failed`, route
  transient passive `/me` failures to the 5-minute warning, commit `members`
  and `invitations` together (redacting `management` and detached copies on
  `403`, tenant-collection `404` or demotion on any route, bounding recovery
  rereads on persistent `403`s and preserving `STY-169 D7` partial-save
  feedback on assignment `403`s while `members:manage` holds), and discard
  removed tenants’ `heldState` on `/account` without racing `requireTenant`.
- **D9** (agent, 2027-01-02, with Opus): derive the modal hold from whether a
  panel or confirmation dialog is actually rendered (not `panel !== null` in
  `use-invitation-controls.tsx`), gate routine starts/commits plus TanStack
  `refetchOnReconnect` on loaded `members`/`roles`/`invitations` while
  exempting initial-load recovery and `STY-295 S8` post-reauth rechecks, keep
  the hold out of shared `Dialog`/`SidePanel`, limit close catch-up per
  `STY-296 D7`, and silence `useAccessDraft`’s `meanwhile` warning on an
  untouched open.

## Starting point

Audited at `af0a34c6e`.

- `api-auth-client.ts` currently calls `publishSession` on every `/me` answer
  (creating a new `AuthState` reference that makes `use-auth-notice.ts`
  increment `version`, remount `AuthNotice`, revive dismissed notices and clear
  `sign-out-failed`) and sets `lastError: "session-check-failed"` on a single
  failed `/me` (showing `AuthNotice`’s `renewal-failed` banner). `router.tsx`
  already guards `router.invalidate()` with `whereKey`.
- `use-invitation-controls.tsx` leaves `panel` set after a failed re-invite
  while rendering only a page notice (no dialog), and renders
  `ReissueInvitationQuestion` and `ShareInvitation` without checking
  `connected` (leaking invitee emails and the one-time token when not
  connected, unlike `RevokeInvitationQuestion` and `MemberPanelHeader`).
- `member-write-settlement.ts`’s `checkOwnMembership` returns the stale held
  membership when `refreshSession()` fails, `forgetManagement` invalidates
  `keys.list()` with `refetchType: "none"` without stripping `management` from
  cached `members` on off-page demotion (and stranding a falsely redacted Admin
  once **Refresh** is removed), and `route-guards.ts`’s `requireTenant` uses
  `heldState.tenants` to distinguish a redirect to `/` from `notFound()` while
  `/account` bypasses `requireTenant`.
- `use-access-draft.ts` sets `meanwhile` whenever `member.role.id !== seenRole`
  and `roleDraft !== member.role.id`—including when `roleDraft` is `null` and
  `toggles` is empty during `Manage member`’s opening `readAgain()`.
- `use-leads-check.ts` invalidates `keys.list()` when `assignments` and
  `roadmaps.canEdit` disagree, so polling `assignments` on `RoadmapDetailPage`
  before `STY-191`/`STY-299` would refresh the open roadmap unprompted.

## Out of scope

- Google Sheets mode (`EPC-028`) and the public site.
- Polling, `canManageLeads`-loss notice and `AssignedLeads` Retry removal on
  the open roadmap page (`STY-191`) and saved-version pages (`STY-300`).
- Shared lists and Search’s filter lists (`STY-298`), automated write-hold
  recovery (`STY-301`) and startup / sign-in / invitation-lookup recovery
  (`STY-302`).
