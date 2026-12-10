# STY-112: Editor invitation acceptance and redemption flow

- **Status**: Needs grilling — delivers the editor's fragment-token invitation landing,
  confirmation and OIDC redemption experience in English and Welsh
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-109 (hard, Done), STY-110 (hard),
  `invitation-acceptance-ux-analysis` (`ux-prototypes` pass, hard — UX settled before
  grilling to `Proposed`; D4)
- **Binding ADRs**: ADR-002, ADR-004, ADR-008, ADR-010, ADR-018 §Getting in
- **Suggested model**: Sonnet — well-bounded vertical UI flow following a
  `ux-prototypes` pass before grilling to `Proposed` (`D4`) and `STY-110`'s contract

## Summary

Lets an invited colleague (such as a newly invited Product Lead, Viewer or first Tenant
Admin) open their single-use invitation link in the editor, see which organisation and
person invited them and which role they are being offered, accept the invitation, sign in
through the API's OIDC flow, and land inside their new tenant. Reads the token from the
URL fragment, strips it from the address bar immediately so it never lingers in browser
history or `Referer`, posts it only on explicit acceptance, and handles invalid, expired,
revoked and mismatched-email states clearly in English and Welsh.

## Scope

New invitation port/adapter methods in `apps/editor/src/domain/` and
`apps/editor/src/infrastructure/roadmaps-api/`, invitation acceptance feature and route
(following Prototype 1, `invitation-acceptance-ux-analysis`, before grilling to `Proposed`,
D4), bilingual copy (`en.ts`, `cy.ts` via `copywriter`), unit and component tests, and an
API-mode Playwright E2E test redeeming a mock OIDC invitation end to end.

## Acceptance criteria

### S1: Fragment token is read, cleared from the URL and previewed before acceptance

**Given** an invitation URL carrying the single-use token in its fragment
**When** the invited user opens it in API mode
**Then** the editor extracts the token into memory, clears the token from the browser
URL immediately (before any navigation or reload can leak it), calls the lookup endpoint
via `POST` JSON body, and shows the inviting tenant's name, who invited them, the role(s)
offered, and an explicit "Accept and sign in" action
**And** the invitation is never redeemed merely by opening the link (ADR-018 §Getting in)

### S2: Accepting triggers `purpose=redeem` OIDC sign-in and lands in the tenant

**Given** a previewed valid invitation
**When** the user clicks "Accept and sign in"
**Then** the editor posts `POST /api/v1/auth/sign-in` (`purpose=redeem`, token in body)
and navigates to the provider; upon callback completion, `/me` loads their new membership
and lands them inside that tenant with their name and tenant in the account menu

### S3: Unavailable invitations and mismatched emails show clear English and Welsh guidance

**Given** an expired, revoked, already-used or malformed token, or a callback refusal
(including an email-mismatch refusal if `STY-110` Q3 adopts a separate code)
**When** the user lands on the invitation or error screen
**Then** they see plain English/Welsh copy explaining the invitation cannot be used (or,
if `STY-110` Q3 separates email mismatch, that they must sign in with the invited email
address) and to ask their organisation's Admin for a new link, with no raw error codes,
expected email address or token values shown

## Open questions

- Implementation details #8–#11 in
  [invitation-acceptance-ux-analysis.md](../../analysis/invitation-acceptance-ux-analysis.md#decisions-needed)
  remain to be grilled before moving to `Proposed` (Q1, Q2, Prototype 1 design selection
  and `STY-110` contract items #5–#7 are settled in D5–D8).

## Decisions

- **D1** (owner, 2026-11-26, `STY-103` D3 and D5): invitation preview carries one offered
  role and bilingual tenant `nameEn` / optional `nameCy` (displayed in the active UI
  language with English fallback).
- **D2** (owner, 2026-11-26, `STY-108` D2 and D4): invitation acceptance UX is prototyped
  just-in-time right after `STY-112` is grilled (no longer bundled in `STY-108`). Joining
  a second tenant in the UI is deferred to
  [EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md);
  for now the UI assumes each member joins one tenant (e.g. DHCW) while the API remains
  multi-tenant.
- **D3** (owner, 2026-11-30, `STY-116` D4 / `ADR-017` _STY-116 amendments_; refines D1):
  invitation preview carries the tenant name as a `{ en, cy }` object (`cy` nullable)
  rather than flat `nameEn`/`nameCy`.
- **D4** (owner, 2026-12-09, access and assignments planning R1 #6a and R2 #4a): tie
  `STY-112` directly to the `invitation-acceptance-ux-analysis` (`ux-prototypes`) pass,
  completed before grilling `STY-112` to `Proposed`.
- **D5** (owner, 2026-12-10, `invitation-acceptance-ux-analysis` Step 1 grilling; settles
  Q1 and Q2):
  - **Fragment URL format (Q1a)**: use hash-route fragment
    `/#/invitations/accept?token=<token>` (native to `ADR-004` hash history, off the wire
    and out of server logs; extracted into memory and stripped via
    `window.history.replaceState` both before `createAppRouter` parses the hash on first
    load and on in-app hash changes).
  - **Already-signed-in notice (Q2a)**: when already signed in, show a calm notice naming
    who is signed in (catching an Admin testing or clicking their own sent link or a
    wrong colleague, while still fitting a removed member re-accepting an invitation)
    plus a `Back to roadmaps` link when they belong to an organisation.
  - **Preview framing and details**: keep `HeaderOnlyShell` + centred `GateCard`
    (`max-w-130`, `STY-109` Design 2B); show the offered role's one-line plain-language
    summary (`account.roles.*.summary`), the invitation's expiry date quietly, the
    sign-in provider directly on the primary button (`"Accept and sign in with Google"`,
    ready for Microsoft Entra ID in `EPC-028`), and plain service wording for
    platform-issued invitations (`"You've been invited to join Digital Health and Care
Wales as an Admin"`, with no internal jargon).
  - **Email-mismatch refusal (`STY-110` D7)**: resolves S3's condition — `STY-110`
    returns the separate `invitation.email_mismatch` code (never echoing the expected
    email address), so `STY-112` shows a dedicated wrong-account screen instructing the
    user to re-open their original invitation link and sign in with the invited address.
- **D6** (owner, 2026-12-10,
  [Outcome](../../analysis/invitation-acceptance-ux-analysis.md#outcome)): selects
  **Design `1B`** (`1S1`–`1S4`: structured DHCW summary list `<dl>` inside `GateCard`
  under a single-line `"You've been invited"` heading across all `1S` screens —
  `"Rydych wedi cael gwahoddiad"` in Welsh, amending D5's longer platform-issued
  heading because `<dl>` already shows Organisation and Role — with the top-of-card
  warning callout and inline `Back to roadmaps` link on already-signed-in `1S2`,
  amending D5's calm-notice tone) for invitation preview and acceptance, and
  **Design `2B`** (icons and heading format, `2S1`–`2S3`) for error states with two
  refinements: `2S1` (unavailable) uses `2A`'s concise copy (_"The link may have expired,
  been cancelled or already been used. Ask whoever sent you the link to send a new one."_,
  refining S3's wording so it also fits a platform-issued first Admin) with **no
  `InsetText`**, and `2S2` (email mismatch) removes the lead sentence _"This sign-in
  didn't use your invitation."_ while keeping the `InsetText` 2-step recovery and no
  sign-in link for signed-out users. Decisions #5–#11 in the analysis remained for
  `STY-110` / `STY-112` grilling (#5–#7 settled in D8).
- **D7** (owner, 2026-12-10, Prototype 2 Journey 2 grilling; `STY-113` D6): reuses the
  tightened `account.roles.viewer.summary` string (`"View all your organisation's
roadmaps, including unpublished roadmaps."` and matching Welsh in `cy.ts:299`) on Viewer
  invitation previews (`1S1`–`1S4`), staying aligned with `AccountPage` and `Members`.
- **D8** (owner, 2026-12-10, `STY-110` grilling R1 #3a, #4a, R2 #4a, with Opus; settles
  Prototype 1 #5–#7): `POST /api/v1/invitations/lookup` returns
  `invitedByKind` (`"person" | "platform_job"`), `invitedByDisplayName` (`string | null`)
  and `role: { name, systemKey }` (omitting `role.id` per `STY-110` S2); `STY-112` sends
  `returnPath: "/<tenantSlug>/roadmaps"` from lookup when starting `purpose="redeem"`;
  and callback refusals redirect to `/#/sign-in?error=<code>` with
  `invitation_unavailable` (and `person_disabled` / `entra_required`) taking precedence
  over `invitation_email_mismatch` (`STY-110` D10–D11).

## Starting point

- Audited at `HEAD` (2026-12-09):
  - Under D5 (`/#/invitations/accept?token=…`), extract the raw token into memory and
    strip it via `window.history.replaceState` **both** before `createAppRouter` parses
    the hash on first load **and** inside the route (with a replacing redirect) for an
    invitation link pasted into an already-loaded tab (where only the fragment changes
    and `createAppRouter` has already run). S1's proof covers both first load and in-app
    hash change, asserting the token is absent from router state, `history.state` and
    `sessionStorage`.
  - Full-stack E2E redemption builds on `STY-110` D12's mock OIDC `*.example`
    invited-email support.

## Out of scope

- Joining a second tenant and multi-tenant landing in the UI:
  [EPC-030](../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
  (D2).
- Creating and revoking invitations (`STY-113`).
- Asking for access without an invitation (`STY-094`).
