# STY-113: Manage members and revoke invitations

- **Status**: Done — Admins revoke or dismiss invitations, change roles and remove members,
  with the only enabled Admin guarded and their own role change or removal handled
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: STY-111 (hard), STY-179 (hard), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018 §Getting in; ADR-019 §What
  members and assigned leads may do, §Keeping access current
- **Suggested model**: Opus — session boundaries and member privacy
- **Delivered**: _(PR link in merge history)_

## Summary

Admins can revoke or dismiss invitations, change roles and remove members. The editor
protects the last Admin and handles changes to the signed-in person’s own access.

## Scope

Extend the directory and invitation panels with revoke/dismiss and Manage member,
bodyless DELETE, replay, confirmations, role warnings, session refresh and
self-removal notice. Finish D18’s full-stack journeys and verify S4 across the
completed page. Cover the new states in English and Welsh, including keyboard, axe,
phone reflow and session expiry. Keep FakeApi read-only.

## Acceptance criteria

### S3: Tenant Admins revoke pending invitations, change roles and remove members

**Given** a Tenant Admin viewing pending invitations and current members (with email and
last sign-in)
**When** they revoke a pending invitation, change a member's role, or remove a member
(after explicit confirmation)
**Then** the API updates access immediately, the list refreshes, and a clear status
confirmation is announced accessibly
**And** if removing or demoting would leave the tenant with no Admin, the UI explains
plainly that the tenant must keep at least one Admin (and advises keeping two, ADR-019)

### S4: Loading, empty, error, expired-session and Welsh states hold

**Given** loading, zero pending invitations, network/API failure, expired session (401)
and Welsh (`cy`) locale states
**When** rendered on desktop and phone
**Then** every state renders cleanly with DHCW tokens, keyboard focus management,
zero axe violations and complete English/Welsh copy

## Decisions

- **D1** (owner, 2026-11-26, `STY-103` D3; settles Q1): each membership and invitation
  holds a single `NOT NULL` role in v1, so the Invite and Change Role UI uses a single-role
  picker (Admin, Product Lead, or Viewer) rather than multi-role checkboxes.
- **D2** (owner, 2026-11-26, `STY-108` D2 and D4): Members & Invitations UX is prototyped
  just-in-time right after `STY-113` is grilled (no longer bundled in `STY-108`), using
  the sidebar utility slot and `/$tenantSlug/…` route structure settled in `STY-108` /
  `STY-109` D3.
- **D3** (owner, 2026-11-27, `STY-108` D11 /
  [Outcome](../../../analysis/api-sign-in-and-account-ux-analysis.md#outcome)): **Members**
  sits directly beneath `Families, categories and organisations` in the sidebar and phone
  navigation drawer (Design 1A, omitted in `STY-109` and added here).
- **D4** (owner, 2026-12-09, access and assignments planning R1 #6a and R2 #4a): tie
  `STY-113` directly to the combined `members-and-assignments-ux-analysis`
  (`ux-prototypes`) pass shared with `STY-168` and `STY-169`, completed before grilling
  `STY-113` to `Proposed` so the `Members` page leaves clean room for assigned roadmaps
  without redesign.
- **D5** (owner, 2026-12-10, Prototype 2 Step 1 #2a; settles Q2): default silently to the
  sole enabled sign-in provider on the Invite form (showing no provider selector while
  only one provider is enabled) and show a provider selector only once multiple providers
  are active (when Entra arrives).
- **D6** (owner, 2026-12-10, Prototype 2
  [members-and-assignments-ux-analysis](../../../analysis/members-and-assignments-ux-analysis.md)
  Journeys 1 and 2 grilling):
  - **Members directory & `Manage member` (Design `1B`, `1B1`–`1B7`; keeping `STY-169`
    separate)**: scannable 5-column desktop table (`Member`, `Role`, `Assigned roadmaps`
    slot for `STY-169`, `Last sign-in`, `Actions`; 3 columns for non-Admins; stacked cards
    on 375px phone), consistent `Manage` button on every row, no ellipses on action
    buttons, no role filter chips in `STY-113`, `512px` right-hand
    `DialogContent position="right"` (bottom sheet on phone) with pinned `Save changes` /
    `Cancel` footer, calm secondary `Remove member` opening a centred solid-red
    `AlertDialog` (`1B6`, truthful `"can no longer be published"` wording), and `1C2`'s
    sole-Admin guard.
  - **Invite flow & `Pending invitations` (Design `2A` refined hybrid, `2A1`–`2A6`)**:
    - `+ Invite a member` opens a `512px` right-hand `DialogContent position="right"`
      (bottom sheet on phone, pinned header/footer, no tabs), matching `Manage member`.
    - `Pending invitations` sits above `Members` whenever `count > 0`; when `0`, omit the
      section and fold `"No pending invitations"` into the Admin summary line (`6 members
· No pending invitations · 2 Admins, 3 Product leads, 1 Viewer`, `2A6`; never shown
      to non-Admins or on failed load, which renders `2B4`'s retryable error alert).
    - Step 1 (`2A1`): work email with provider-configured domain hint and inline
      validation from `GET /api/v1/auth/providers` (`@wales.nhs.uk` in DHCW production;
      `*.example` for `local_mock`; `STY-110` D8), single-role radio cards, inline
      duplicate-pending-email refusal (`invitation.already_pending`, `2B1`), and the quiet
      note that roadmaps are assigned once a Product lead joins.
    - Step 2 (`2A2`, `Invitation created`): green `"shown once"` banner, selectable
      monospace URL (`/#/invitations/accept?token=<token>`) + primary `Copy link`, visible
      ready-to-paste message signed `"Thanks,\n<signed-in displayName>"` + secondary
      `Copy message` (no `Link & message` / `Link only` toggles), pinned `Done` footer,
      native Base UI `disablePointerDismissal` preventing accidental outside-click loss
      while `Done` / `×` / Escape close cleanly, and a plain recovery notice on idempotent
      metadata-only retry (`STY-110` D1).
    - Pending & expired rows (`2A3`–`2A5`): active pending rows offer calm secondary
      `Re-invite` (confirmation `AlertDialog` `"Send a new link to <email>?"` → atomic
      `STY-110` reissue → Step 2) and `Revoke` (solid-red `AlertDialog`, `2A5`); expired
      unredeemed rows (shown inline up to 30 days with an `Expired` badge, hidden once
      superseded) offer one-click `Re-invite` (straight to Step 2) and one-click `Dismiss`
      (revokes without a red dialog); platform-issued rows show `"Issued by a platform
administrator · Expires/Expired <date>"` with no `Revoke` or `Dismiss`.
  - **Viewer role summary (`en.ts:338`, `cy.ts:299`)**: tighten
    `account.roles.viewer.summary` to `"View all your organisation's roadmaps, including
unpublished roadmaps."` (and matching Welsh in `cy.ts`) across `AccountPage`,
    `STY-112` previews, `Manage member` and `Invite a member`.
- **D7** (owner, 2026-12-10, `STY-110` grilling R1 #7b, R3 #1a, #2b, #3a, with Opus):
  aligns with `STY-110` D11/D13 — `GET /api/v1/auth/providers` returns
  `providers: [{ id, allowedEmailDomains }]`, `POST …/invitations` and `POST …/reissue`
  use server-generated IDs (`reissue` takes no request body), expired rows on
  `GET …/invitations` hide once superseded by a newer invitation (manual one-click
  `Dismiss` if a colleague joined via another email/invite), and `STY-113` handles
  `409 invitation.pending_limit_reached` (100 valid pending per tenant) and
  `400 invitation.email_domain_not_allowed`.
- **D8** (owner, 2026-12-11, `STY-111` grilling R1 #1a–#4a & R2 #1a, with Opus): aligns
  with `STY-111` D5–D8 — consumes `GET …/members` (`personId`, `displayName`, `role`,
  `management: { emails, lastSignInAt, disabled } | null`, counting enabled Admins only for
  `1C2`'s sole-Admin guard), `GET …/roles` (`permissions` driving role-change warnings
  without hard-coding role names), `PATCH …/members/{personId}` and
  `DELETE …/members/{personId}` (`200 { status: "ok" }`); adds bodyless `delete` (no
  `Content-Type`) to `ApiHttpClient` (`apps/editor/src/infrastructure/roadmaps-api/api-http-client.ts`,
  unit-tested, unless `STY-168` lands first); and treats `404`/`403` on a lost-response retry of
  self-removal or self-demotion off `members:manage` by calling `refreshSession()` and
  completing cleanly without a false error when the refreshed session reflects the change.
- **D9** (owner, 2026-12-11, `STY-112` grilling R1 #9a, with Opus; refines D6):
  tightening `account.roles.viewer.summary` (`en.ts:338`, `cy.ts:299`) lands in `STY-112`
  D16; `STY-113` reuses that already-tightened string on `Manage member` and `Invite a
member`.
- **D10** (owner, 2026-12-11, grilling R1 #1a, with Opus): **Dedicated `MembersRepository`
  port, `membersRepositoryFor` and hoisted `tenantQueryKey` (`ADR-002`).** Add
  `MembersRepository` under `apps/editor/src/domain/members/` (`listMembers`, `listRoles`,
  `changeMemberRole`, `removeMember`, `listInvitations`, `createInvitation`,
  `revokeInvitation`, `reissueInvitation`) and `ApiMembersRepository` in
  `infrastructure/roadmaps-api/`, wired in `composeApp` as
  `membersRepositoryFor(tenantSlug)` (`null` in Sheets mode and outside a tenant,
  mirroring `apiRoadmapRepositoryFor` / `STY-117` D1 in API mode). Hoist `tenantQueryKey` from
  `roadmap-queries.ts` to `features/auth/auth-scoped-queries.ts` (tenancy belongs to
  auth/session, not roadmaps) and add `useMembersKeys()` under
  `[...tenantQueryKey(tenantSlug), "members", …]` so both sign-out and `"tenant-removed"`
  purge cached emails and invitations automatically; update `apps/editor/AGENTS.md`'s
  `domain/` ports line to name `MembersRepository`.
- **D11** (owner, 2026-12-11, grilling R1 #2a, with Opus): **Lost-response replay via
  `sendReplayingOnce`; off `WriteHoldProvider`.** Replay all five `STY-179` and `STY-113` writes once
  under the same `Idempotency-Key` on `AppError("network")` inside `ApiMembersRepository`
  via `sendReplayingOnce`, returning typed domain outcomes (including `"unconfirmed"` when
  replay also drops or hits 5xx — never exposing `ReplayedWrite` on the port). Record this
  explicit replay exception beside `EPC-027/delivery-notes.md` in
  `EPC-025/delivery-notes.md`. Keep `STY-113` writes off the global app-blocking
  `WriteHoldProvider` (`DEF-015`), key mutations by tenant (`["members-write",
tenantSlug]`), bind starting `tenantSlug` + `useWriteStart()` (`letGo()`), and on
  `"unconfirmed"` refresh the relevant lists and render an inline warning alert on the
  page/panel (if the Admin retries Invite after an unconfirmed create that actually
  landed, the inline `409 invitation.already_pending` message points them to `Re-invite`
  on `Pending invitations`).
- **D12** (owner, 2026-12-11, grilling R1 #3 & R2 #2a, with Opus; refines D6): **Table
  columns before `STY-169`, disabled members, emails and `lastSignInAt`.** Because the
  slice ships only once all stories complete, keep the final page subtitle (`"Manage
people in <Organisation>, their roles, invitations and roadmap assignments."`) with no
  interim copy churn, and omit the `Assigned roadmaps` column in `STY-113` (4 desktop
  columns for Admins: `Member`, `Role`, `Last sign-in`, `Actions`; 2 for non-Admins:
  `Member`, `Role` — no throwaway `"—"` column; `STY-169` D2 inserts column 3 directly).
  Render disabled active members (`management.disabled === true`, Admin-only) with a
  `Badge variant="warning"` (`"Account disabled"`) beside their name and in `Manage
member` (noting they cannot sign in while keeping `Manage` active per `STY-111` D8);
  count all listed active members in the Admin summary line; show `emails[0]` (`+N more`
  when `emails.length > 1`, safe on `emails: []`) in the table and all emails in `Manage
member`; convert ISO `lastSignInAt` to epoch ms in the adapter and render date-only
  (`formatDateAndTime(ms, t).date`) or `"Not signed in yet"` when `null`.
- **D13** (owner, 2026-12-11, grilling R1 #4a, surfaced by Opus): **Soft active-member
  email warning on Invite Step 1.** Compare the trimmed, lower-cased ASCII email against
  loaded `members` `management.emails` and render a non-blocking inline `Alert
variant="warning"` naming the existing member (guiding the Admin to `Manage` instead
  while still allowing submit if `identities.email` is stale, `ADR-018`).
- **D14** (owner, 2026-12-11, grilling R1 #5a, with Opus): **Sole-Admin guard,
  permission-driven role-change warnings and self-removal (`AuthNotice`).** For the sole
  enabled Admin (`enabledAdmins <= 1` where `role.systemKey === "admin" &&
!management?.disabled`; disabled Admins stay removable per `STY-111` D8), render an
  inline `Alert variant="warning"` inside `Manage member` stating the organisation must
  keep at least one Admin (advising two) and guard the role picker and `Remove member`
  with `aria-disabled` + `aria-describedby` pointing to the alert, keeping `1C2`'s centred
  `AlertDialog` for concurrent `409 member.last_admin` races. Derive inline role-change
  warnings in `Manage member` from `GET …/roles`'s `permissions` via three independent
  predicates (covered by a pure helper unit test across `Product Lead → Admin`,
  `Product Lead → Viewer`, `Admin → Product Lead` and `Admin → Viewer`): (1) old role
  holds `roadmaps:edit` and new role lacks it → active roadmap assignments end straight
  away (`STY-111` D3, `ADR-019` _STY-111 / STY-167 amendments_; refined with exact counts
  in `STY-169` D3; never shown for `Admin → Product Lead`); (2) old role holds edit rights
  (`roadmaps:edit` or `roadmaps:edit-any`) and new role lacks `roadmaps:edit-any` →
  unpublished changes on roadmaps they can no longer edit `"can no longer be published"`
  (`1B6`, `STY-166`, `STY-169` D3 — preserving unpublished changes on `Product Lead →
Admin`, and warning about this tab's own pending edits on self-demotion off
  `roadmaps:edit-any`); (3) old role holds `members:manage` and new role lacks it →
  unexpired pending invitations they sent are revoked straight away (and on self-demotion,
  admin controls disappear straight away). On self-removal, use second-person red
  `AlertDialog` wording warning if `useChangedRoadmapCount()` for this tenant > 0 that
  those roadmaps' unpublished changes in this tab will be discarded, call
  `refreshSession()`, and add a calm `confirmed` `AuthNotice` variant (`"You left
<Organisation>."`, noting discarded changes if any) in place of the unexpected-removal
  `tenantRemoved` copy.
- **D15** (owner, 2026-12-11, grilling R1 #6a, with Opus): **Post-write and read-drift
  invalidation and session refresh.** Invalidate tenant `invitations` on invite writes
  (plus `members` on `409 invitation.not_pending`; `invitations` on expired-reissue
  `409 invitation.already_pending`). On `changeMemberRole`, invalidate `members`,
  invalidate `invitations` when dropping `members:manage` (`STY-111` D10), invalidate
  `roles` on `409 member.role_not_found`, and on self-role-change **`await
refreshSession()` first** (before removing caches, preventing enabled-observer `403`
  refetches) and invalidate `roadmapKeysFor(tenantSlug).list()` alone (leaving items
  caches untouched for pending merges). On `removeMember`, invalidate `members` and
  `invitations`, and on self-removal `await refreshSession()` (falling back to
  invalidating lists + an inline refresh notice if `/me` fails). Trigger `refreshSession()`
  on any `403 authz.forbidden` (write or `GET /invitations` / `GET /roles`) or
  `GET /members` returning `management: null` while the session still claims
  `members:manage`. Whenever a write's own answer (e.g. self-demotion returning
  `management: null`), an authoritative read response (`GET /members` returning
  `management: null`, or `403 authz.forbidden` on `GET /invitations` / `GET /roles`), or
  the refreshed session shows `members:manage` is gone (including mid-session demotion by
  another Admin, even if `/me` failed), `removeQueries` on tenant `invitations` and
  `roles` and invalidate `members` (proven by hook/page tests for self-demotion and for
  demoted-by-another with a failed `/me`, asserting cache removal and hidden Admin
  controls). On `404 request.not_found` for another member/invitation, close the
  panel/dialog, invalidate lists and show a calm `"already gone"` warning notice.
- **D16** (owner, 2026-12-11, grilling R1 #7a, with Opus): **Eager `roles` fetch,
  consistent role order, email/domain validation and refusals.** Fetch `GET …/roles`
  eagerly while `mayManage` (a `roles` failure stays scoped to a retryable alert inside
  Invite/Manage without blocking the directory or revoke/remove). Order roles consistently
  as `Product lead`, `Viewer`, `Admin`, then custom roles in **both** Invite Step 1
  (default-selected `Product lead`, never Admin) and `Manage member`. Handle
  `providers.status === "loading"` (panel skeleton/disabled submit) and `"unavailable"`
  (retryable alert calling `refreshProviders()`, `STY-112` D11). Validate email on submit
  (clearing/revalidating on edit once shown): trimmed, lower-cased, ASCII-only, single
  `@`, implementing both exact domains and `*.example` single-`@` suffix rules (`STY-110`
  D9/D11; skip restriction/hint if `allowedEmailDomains` is empty); render server `400
invitation.email_domain_not_allowed` inline under the email input and `409
invitation.pending_limit_reached` as an inline alert (`STY-113` D7).
- **D17** (owner, 2026-12-11, grilling R1 #8 & R2 #1a, with Opus; refines D6 `2A2`):
  **Shared link helper, token hygiene (`MutationCache` `gcTime: 0`), clipboard and
  optional bilingual message.** Build invitation links via `URLSearchParams({ token })`
  over `${window.location.origin}${window.location.pathname}#/invitations/accept?…` in one
  pure helper beside `STY-112`'s fragment extractor, with a round-trip unit test. Set
  `gcTime: 0` on `createInvitation` and `reissueInvitation` `useMutation` hooks and call
  `reset()` whenever the panel state is cleared (on Step 2 close, tenant change, confirmed
  sign-out or person mismatch) so `MutationCache` does not retain raw tokens after Step 2
  closes (proven by a hook test asserting `queryClient.getMutationCache().getAll()` holds
  no token after `reset()` and unmount); hold `{ invitation, token }` only in local panel
  state, clearing on `Done`/`×`/Escape, tenant change, confirmed sign-out or person
  mismatch while preserving it across same-person `expired` (`ReconnectDialog`). Copy via
  `navigator.clipboard.writeText` with inline `"Copied"` feedback (~2.5s) + polite
  `role="status"` live announcement and manual-select fallback on failure (no
  `execCommand`). Default Step 2's ready-to-paste message to **English-only** regardless
  of active UI language, with a subtle unchecked-by-default `"Bilingual (Welsh &
English)"` / `"Dwyieithog (Cymraeg a Saesneg)"` compact `Checkbox` (`size="sm"` on
  `components/ui/checkbox.tsx`, reset per invitation, never persisted) that updates the
  preview and `Copy message` text to the complete Welsh message first (including link and
  `"Diolch,\n<displayName>"`, via `i18n.getFixedT("cy")` and
  `localise(tenant.name, "cy")`), a blank line + `---` divider, then the complete English
  message below (including link and `"Thanks,\n<displayName>"`, via
  `i18n.getFixedT("en")` and `localise(tenant.name, "en")`).
- **D18** (owner, 2026-12-11, grilling R1 #9a, #10a & R2 #2a, with Opus): **UI primitives,
  existing-behaviour boundaries, `STY-112` hard dependency and E2E split.** Use semantic
  HTML `<table>` (stacked cards below `md`) and native `<fieldset>`/`<legend>` +
  `<input type="radio">` cards (`has-focus-visible:focus-ring`), reusing `Dialog`
  (`position="right"` directly — not `FormDialog`, which follows `useEditSurface()`),
  `AlertDialog`, `Badge`, `Alert`, `Button`, `Input`, `Label`, `NativeSelect`, `Skeleton`
  and `Checkbox` (adding only `size="sm"` for D17; zero new `components/ui/` primitives).
  Set `disablePointerDismissal` on both Invite and Manage panels (no dirty-discard prompt
  on Cancel/`×`/Escape) and wrap page/panel actions in `useSessionAction`. Add `members`
  to `tenantLinks(tenantSlug)` only in `workspace-links.ts` (narrowed via `"members" in
links` in `RoadmapNavigation`, zero Sheets-mode change). Make `STY-112` a hard
  dependency. Keep `FakeApi` (`e2e/api/`) strictly read-only (`GET …/members`,
  `GET …/invitations`, `GET …/roles`, adding an Admin persona with `members:manage`) for
  light/dark WCAG 2.2 AA axe scans, 375px phone cards + Welsh reflow and folded-rail
  `Members` tooltip; add one full-stack Playwright spec
  (`apps/editor/tests/e2e/full-stack/members.spec.ts`) in `cwm-aur` (as `IWAN`, unique
  `*.example` emails, clipboard permission granted, reusing `STY-112` D16's redemption
  steps by extracting a shared full-stack helper when `STY-179` lands) proving invite →
  copy (token absent from URL/storage/console) → `otherPage` redeem → read-only directory
  → role change → remove, plus create → reissue (`Re-invite`) → revoke.

- **D19** (owner, 2026-12-12, sizing split): `STY-178` takes S1 and the directory.
  `STY-179` takes S2, reissue, lists and the redemption helper. Keep revoke/dismiss and
  member changes together here for S3. Each increment covers its own S4 states and D18
  checks; finish the combined journeys here.

- **D20** (agent, 2026-12-12, from `STY-111`'s delivery, awaiting the owner's acceptance;
  refines D14's race case): when two Admins remove or demote each other at once, the
  second write answers `404 request.not_found` or `403 authz.forbidden` from `STY-111`'s
  post-lock caller re-check (its D11 order), not `409 member.last_admin`, which answers
  two Admins removing or demoting themselves at once
  ([STY-111](STY-111-tenant-members-list-role-changes-and-membership-removal-api.md) _Contract for
  dependents_).

## Starting point

- Audited at `b4989b78` (2026-12-11):
  - `apps/editor/src/app/router.tsx:16-23` (`whereKey`) watches only `status`, `personId`
    and `memberships[].tenantSlug`, not `permissions` or `role.id`. Do not guard
    `/$tenantSlug/members` on `members:manage` in `beforeLoad`; gate Admin controls inside
    components from the session, and call `await refreshSession()` after a caller changes
    their own role (self-removal changes `memberships[].tenantSlug` and redirects cleanly
    via `requireTenant`).
  - `apps/editor/src/features/roadmaps/dialogs/form-dialog.tsx:60,73` follows
    `useEditSurface()` (`surface === "panel" ? "right" : "center"`), so `Manage member`
    and `Invite a member` must compose `Dialog` + `DialogContent position="right"`
    directly (D18).
  - `apps/editor/src/lib/query-client.ts` leaves TanStack Query's default 5-minute
    `MutationCache` `gcTime`, so `createInvitation` and `reissueInvitation` must set
    `gcTime: 0` and call `reset()` when Step 2 closes (D17).
  - `apps/editor/tests/e2e/api/fixtures/fake-api.ts:434` captures any `[a-z]+` tenant read
    segment, but the dispatcher (`:318-323`, `:449-453`) serves only `roadmaps` and
    `LISTS` (`families`, `categories`, `organisations`) and logs every other route as a
    violation with a 404; it also signs in Product Lead `CARYS` (`:62`) by default
    (`:346`, `:367`), so D18 must add read handlers for `members`, `invitations` and
    `roles` plus an Admin persona with `members:manage`.

## Out of scope

- Six-monthly access review prompt and confirmation (`STY-114`).
- Approving or declining uninvited access requests (`STY-094` UI follow-on).
- Assigning Product Leads to specific roadmaps and displaying each member's assigned
  roadmaps (`STY-168` and `STY-169` in `EPC-027`).

## Delivery

### Departures

- D14's second warning reads its predicate as losing a way to edit: it shows when the
  new role lacks `roadmaps:edit-any` and drops `roadmaps:edit` or `roadmaps:edit-any`.
  The literal wording would also warn on a change between two roles that both hold
  `roadmaps:edit`, where nothing becomes unpublishable. The four named transitions
  answer as D14 states.
- Revoke and Dismiss use STY-110's bodyless `POST …/invitations/{id}/revoke`; the
  bodyless `delete` on `ApiHttpClient` serves member removal alone.
- `Manage member` is titled with the member's name, as the prototype's `1B2` shows. Saving
  an unchanged role closes the panel without a write. `Remove member` replaces the
  panel with its question, so one popup is open at a time; cancelling returns focus to
  the row's `Manage`.
- Once a change settles, focus moves to its outcome notice above the directory (a
  polite status for a success, an alert otherwise) rather than back to the row, which
  may have gone.
- A member write answered `401` reaches the query client, which ends the session it
  was sent in (ADR-018). A panel then says the session ended; a revoke's question closes
  with the session, so the page says it, as it says a failed Dismiss. Neither notice
  names the invitee, so both show through expiry. A `403 authz.forbidden` on any member
  write forgets the Admin lists and checks the session, as a refused read does.
- After a lost answer to the person's own role change, a `404` or `403` completes
  cleanly when the refreshed session shows the new role. Otherwise the page says it
  couldn't confirm the change and asks for a refresh, forgetting the Admin lists on a
  `403`.
- A `404` for another member or invitation checks the session first, so a removal of
  the person themselves meanwhile (D20) says nothing of the other member.
- An answered self-removal whose session check fails forgets the Admin lists at once
  and keeps the leave noted, so whichever later check drops the tenant confirms it.
- `Manage member` follows the member as the directory now lists them, keeping the role
  chosen, so another Admin's change meanwhile updates its warnings. Like the directory,
  it hides emails and last sign-in while the session is expired, and an expired session
  closes the Revoke question. A notice naming an invitee shows only while the person
  may manage members and is connected.
- API mode alone changes. The API, the shared data format, Google access and Sheets
  writes are unchanged.

### Contract for dependents

- `roleChangeWarnings(from, to)` and `soleEnabledAdmin(members, personId)` in
  `apps/editor/src/domain/members/member-changes.ts` are pure and read only
  permissions and `management.disabled`. STY-169 D3 can add assignment counts to the
  warnings `ManageMemberPanel` renders, and insert its column before `Last sign-in` in
  `MemberList`, whose `Actions` column stays last.
- `useMemberWrite` (`features/members/use-member-write.ts`) runs role changes, removals
  and revocations; `useInvitationWrite` still creates and reissues. Both mutations are
  keyed by `membersWriteKey(tenantSlug)` (D11), but nothing queues them: each surface
  disables its own controls while its write is busy. Each returns a notice or a
  problem. STY-114 can submit its review's removals and role changes through
  `useMemberWrite`, one at a time.
- `HeldState.noteLeaving(tenantSlug, organisation)` marks the next discard of that tenant as
  the person leaving, which `AuthNotice` confirms as `"You left <Organisation>."`. A
  self-demotion re-reads the roadmap list alone and leaves item caches for STY-181's
  mid-edit recovery.
- `ApiHttpClient.delete` sends no body or `Content-Type`; STY-168's unassign can use it.

### Scenario evidence

- **S3, domain and adapter.** `member-changes.test.ts` first failed on the missing
  module, then on the literal second predicate for a Product Lead to Product Lead
  change. The client's `delete` test failed until the method existed. The adapter tests
  first failed on the missing methods; they cover bodyless revoke and remove, the role
  body, a replay under the same key, unconfirmed answers and each refusal code.
- **S3, session boundaries.** `use-member-write.test.tsx` holds the self-demotion order:
  the session is checked while the Admin lists are still cached, and only the roadmap
  list is re-read. Moving the cache removal ahead of the session check, or never
  forgetting the lists after a failed `/me`, turned it red. It also covers self-removal
  confirming the leave, a failed `/me` asking for a refresh, `404` and `403` after a lost
  answer, a refused write, the last-Admin and missing-role refusals, invitations
  re-read after another Admin loses `members:manage`, an offline send and a tenant let
  go mid-write. `held-state.test.ts` went red until `noteLeaving` existed.
- **S3, page.** `members-page-changes.test.tsx` covers revoke and dismiss, the panel's
  warnings and save, the sole-Admin guard beside a removable disabled Admin, the 1C2
  question after a concurrent change, removing another member, leaving the
  organisation, a roles failure kept inside the panel, a member already gone and a
  retry after a failure. The notice first lost focus to the closing panel; returning
  no focus target once a change settles fixed it.
- **S3, round trip.** The full-stack Members spec now invites a colleague, who redeems
  the link in a second context. The Admin then makes them a Viewer and removes them.
  A second journey replaces a working link, revokes it in Welsh and finds the link
  no longer usable.
- **S4.** The API-mode Members spec opens the panel from the keyboard, holds focus on the
  guarded `Remove member` with its reason as its description, and opens the role
  warnings, the Remove question and the Revoke question. Each passes axe in light and
  dark and returns focus to its row. The Welsh panel, warnings and question reflow at
  375px. Loading, empty, failed and expired states remain covered by STY-178 and
  STY-179's specs and the page tests.
- **Review round 1.** Each fix began with a failing test:
  - Focus after a self-demotion: a hook test went red when losing permission
    mid-write dropped the change's settling; a page test now holds focus on the notice.
  - A late answer after a sign-out: tests caught it cancelling a fresh read and marking
    a leave.
  - Refused own-role changes, a not-found while the person was removed meanwhile, and a
    Dismiss under an ended session each went red until handled.
  - Email-bearing notices outliving permission, and the mutation cache keeping emails
    after unmount, were held red first.
  - Page tests caught a stale role in an open panel, emails kept through expiry, and
    the leave confirmation rendered as a note rather than a status.
- **Review round 2.** Hook tests went red while a write's `401` left the session
  connected and while a failed revoke or Dismiss under an ended session said nothing.
  Page tests went red while a late answer closed a panel opened since (and again with
  the guard removed) and while a notice shown again on reconnect took focus back.
