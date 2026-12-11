# STY-113: Editor members and invitations management

- **Status**: Needs grilling — delivers the Members & Invitations page in API mode so
  Tenant Admins can invite Product Leads (and other roles), copy links, revoke
  invitations, change roles and remove members, while non-Admins see the member directory
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-109 (hard, Done), STY-110 (hard), STY-111 (hard),
  `members-and-assignments-ux-analysis` (`ux-prototypes` pass, hard — UX settled before
  grilling to `Proposed`; D4)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018 §Getting in; ADR-019 §What
  members and assigned leads may do, §Keeping access current
- **Suggested model**: Opus — new feature slice (domain port, API adapter, Admin &
  read-only UI, clipboard copy, confirmation dialogs, bilingual copy and E2E)

## Summary

Delivers the tenant Members & Invitations screen in the editor's API mode, following
Prototype 2 (`members-and-assignments-ux-analysis`) before grilling to `Proposed` (D4). Every member of the
tenant can view the member list (names and roles). Tenant Admins (`members:manage`) also
see each member's email and last sign-in date, can invite a new user (e.g. a Product Lead,
Viewer or Admin) by email and copy the one-time invitation link with plain instructions,
view and revoke pending invitations, change a member's role, and remove a member (with
clear confirmation and helpful guidance if the last-admin rule blocks the action). Never
shown in Sheets mode.

## Scope

Domain port (`TenantAccessRepository` or `MembersRepository`) under
`apps/editor/src/domain/`, API adapter in `apps/editor/src/infrastructure/roadmaps-api/`
wired in `composeApp` (API mode only), `apps/editor/src/features/members/`, new tenant
route (`/$tenantSlug/members`, matching `STY-109` D3) under `apps/editor/src/routes/`,
navigation link in the shell (API mode only), English and Welsh copy (`copywriter`),
component/page tests and an API-mode Playwright E2E covering the full
Admin-invites-Product-Lead → Product-Lead-accepts → Admin-manages journey.

## Acceptance criteria

### S1: Non-admin members see a calm, read-only member list

**Given** a signed-in Product Lead or Viewer in API mode
**When** they open the tenant's Members page
**Then** they see every member's display name and role(s) in alphabetical order, with no
email addresses, last sign-in times, pending invitations section or admin action buttons
(ADR-019 Option 9)

### S2: Tenant Admins invite a new user and copy the one-time link

**Given** a signed-in Tenant Admin (`members:manage`) on the Members & Invitations page
**When** they open "Invite a member", enter a colleague's email address, select a role
(e.g. Product Lead, Viewer or Admin) and submit
**Then** the API creates the invitation and the UI prominently displays the one-time
invitation link with a working "Copy link" button (and a selectable read-only field
fallback), stating clearly that the link is shown once, expires in seven days, and works
only for that email address
**And** the new pending invitation appears in the Pending invitations list (showing
email, role, inviter and expiry, never the raw token again)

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

## Open questions

None — Prototype 2 (`members-and-assignments-ux-analysis`) is settled across all three
journeys (D5–D6 below); ready for implementation grilling to `Proposed`.

## Decisions

- **D1** (owner, 2026-11-26, `STY-103` D3; settles Q1): each membership and invitation
  holds a single `NOT NULL` role in v1, so the Invite and Change Role UI uses a single-role
  picker (Admin, Product Lead, or Viewer) rather than multi-role checkboxes.
- **D2** (owner, 2026-11-26, `STY-108` D2 and D4): Members & Invitations UX is prototyped
  just-in-time right after `STY-113` is grilled (no longer bundled in `STY-108`), using
  the sidebar utility slot and `/$tenantSlug/…` route structure settled in `STY-108` /
  `STY-109` D3.
- **D3** (owner, 2026-11-27, `STY-108` D11 /
  [Outcome](../../analysis/api-sign-in-and-account-ux-analysis.md#outcome)): **Members**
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
  [members-and-assignments-ux-analysis](../../analysis/members-and-assignments-ux-analysis.md)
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

## Starting point

- Audited at `HEAD` (2026-12-09):
  - `apps/editor/src/app/router.tsx:16-23` (`whereKey`) watches only `status`, `personId`
    and `memberships[].tenantSlug`, not `permissions` or `role.id`. Do not guard
    `/$tenantSlug/members` on `members:manage` in `beforeLoad`; gate Admin controls inside
    components from the session, and call `refreshSession()` after a caller changes their
    own role (self-removal already changes `memberships[].tenantSlug` and redirects cleanly).

## Out of scope

- Six-monthly access review prompt and confirmation (`STY-114`).
- Approving or declining uninvited access requests (`STY-094` UI follow-on).
- Assigning Product Leads to specific roadmaps and displaying each member's assigned
  roadmaps (`STY-168` and `STY-169` in `EPC-027`).
