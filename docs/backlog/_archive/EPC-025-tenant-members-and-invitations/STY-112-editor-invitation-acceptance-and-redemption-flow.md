# STY-112: Editor invitation acceptance and redemption flow

- **Status**: Done — invitation links preview, redeem through OIDC and land in the tenant, in English and Welsh
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + Routing + i18n (en + cy) + E2E
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: STY-109 (hard, Done), STY-110 (hard), STY-172 (hard), STY-173 (hard),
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
URL fragment, strips it from the address bar immediately so it never lingers in the
active session-history entry or `Referer`, posts it only on explicit acceptance, and handles invalid, expired,
revoked and mismatched-email states clearly in English and Welsh.

## Scope

New invitation port/adapter methods in `apps/editor/src/domain/` and
`apps/editor/src/infrastructure/roadmaps-api/`, invitation acceptance feature and route
(following Prototype 1, `invitation-acceptance-ux-analysis`, before grilling to `Proposed`,
D4), bilingual copy (`en.ts`, `cy.ts` via `copywriter`), unit and component tests, and an
API-mode Playwright E2E test redeeming a mock OIDC invitation end to end.

## Acceptance criteria

### S1: Fragment token is read, cleared from the URL and previewed before acceptance ✅

**Given** an invitation URL carrying the single-use token in its fragment
**When** the invited user opens it in API mode
**Then** the editor extracts the token into memory, clears the token from the browser
URL immediately (before any navigation or reload can leak it), calls the lookup endpoint
via `POST` JSON body, and shows the inviting tenant's name, who invited them, the role(s)
offered, and an explicit "Accept and sign in" action
**And** the invitation is never redeemed merely by opening the link (ADR-018 §Getting in)

### S2: Accepting triggers `purpose=redeem` OIDC sign-in and lands in the tenant ✅

**Given** a previewed valid invitation
**When** the user clicks "Accept and sign in"
**Then** the editor posts `POST /api/v1/auth/sign-in` (`purpose=redeem`, token in body)
and navigates to the provider; upon callback completion, `/me` loads their new membership
and lands them inside that tenant with their name and tenant in the account menu

### S3: Unavailable invitations and mismatched emails show clear English and Welsh guidance ✅

**Given** an expired, revoked, already-used or malformed token, or a callback refusal
(including an email-mismatch refusal if `STY-110` Q3 adopts a separate code)
**When** the user lands on the invitation or error screen
**Then** they see plain English/Welsh copy explaining the invitation cannot be used (or,
if `STY-110` Q3 separates email mismatch, that they must sign in with the invited email
address) and to ask their organisation's Admin for a new link, with no raw error codes,
expected email address or token values shown

## Decisions

- **D1** (owner, 2026-11-26, `STY-103` D3 and D5): invitation preview carries one offered
  role and bilingual tenant `nameEn` / optional `nameCy` (displayed in the active UI
  language with English fallback).
- **D2** (owner, 2026-11-26, `STY-108` D2 and D4): invitation acceptance UX is prototyped
  just-in-time right after `STY-112` is grilled (no longer bundled in `STY-108`). Joining
  a second tenant in the UI is deferred to
  [EPC-030](../../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md);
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
  [Outcome](../../../analysis/invitation-acceptance-ux-analysis.md#outcome)): selects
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
  sign-in link for signed-out users. Decisions #5–#11 in the analysis remain for
  `STY-110` / `STY-112` grilling (settled in D8–D13).
- **D7** (owner, 2026-12-10, Prototype 2 Journey 2 grilling; `STY-113` D6): reuses the
  tightened `account.roles.viewer.summary` string (`"View all your organisation's
roadmaps, including unpublished roadmaps."` and matching Welsh in `cy.ts:299`) on Viewer
  invitation previews (`1S1`–`1S4`), staying aligned with `AccountPage` and `Members`.
- **D8** (owner, 2026-12-10, `STY-110` grilling R1 #3a, #4a, R2 #4a, with Opus; settles
  Prototype 1 #5–#7; amended in D9–D10): `POST /api/v1/invitations/lookup` returns
  `invitedByKind` (`"person" | "platform_job"`), `invitedByDisplayName` (`string | null`)
  and `role: { name, systemKey }` (omitting `role.id` per `STY-172` S2); `STY-112` sends
  `returnPath: "/<tenantSlug>/roadmaps"` (amended in D9 to `"/<tenantSlug>/"`) from
  lookup when starting `purpose="redeem"`; and callback refusals redirect to
  `/#/sign-in?error=<code>` with `invitation_unavailable` (and `person_disabled` /
  `entra_required`) taking precedence over `invitation_email_mismatch` (`STY-110`
  D10–D11).
- **D9** (owner, 2026-12-11, grilling R1 #1a, with Opus; amends D8; reconciles `STY-110`
  D10): **Tenant landing `returnPath` and `safeReturnPath`.** Send
  `returnPath: safeReturnPath("/" + encodeURIComponent(tenant.slug) + "/")` (e.g.
  `"/dhcw/"`, matching `routes/$tenantSlug/index.tsx` — there is no `/$tenantSlug/roadmaps`
  route) when starting `purpose="redeem"`. Add `"/invitations/accept"` to
  `REFUSED_PATHNAMES` in `apps/editor/src/features/auth/return-path.ts` so normal sign-ins
  never return to a stripped tokenless invitation URL.
- **D10** (owner, 2026-12-11, grilling R1 #2a, with Opus; reconciles `STY-110` D10;
  settles Prototype 1 #8): **Redemption OIDC cancel/failure callback codes.** When
  `consumed.purpose == "redeem"` at the OIDC callback, `STY-173` redirects cancel to
  `/#/sign-in?error=invitation_sign_in_cancelled` and provider/OIDC failure to
  `/#/sign-in?error=invitation_sign_in_failed` (pre-match failures remain `sign_in_failed`).
  `SignInPage` renders both codes with the shared calm **"Open your invitation link
  again"** recovery card (`D11`) and **no** regular sign-in buttons (`Back to sign in` only
  when signed out; `BackToRoadmaps` when signed in), preventing cancelled invitees from
  hitting false `not_invited` or silent non-redemption.
- **D11** (owner, 2026-12-11, grilling R1 #3a, #4a, with Opus; settles Prototype 1 #9):
  **Missing vs malformed tokens and provider availability gating.**
  - Absent token on `/#/invitations/accept` (refreshed tab, direct visit, or non-bfcache
    Back from OIDC) renders a calm `GateCard` (**"Open your invitation link again"**)
    explaining the page cannot keep the link across a refresh or navigation, with
    `Back to sign in` only when signed out (`BackToRoadmaps` when signed in).
  - Present-but-empty/malformed token failing the generated `@roadmaps/api-types` lookup
    request schema resolves directly to `2S1` (_"This invitation link can't be used"_)
    without sending an invalid 422 payload.
  - Wait for `getProviders()` alongside lookup before offering Accept: if
    `providers.status === "unavailable"`, render `2S3` (_"Couldn't check your invitation"_,
    with **Try again** calling both `refreshProviders()` and lookup refetch); if
    `providers.status === "loaded"` and `invitation.provider` is not enabled (e.g. `entra`
    or a disabled provider), render `2S1`.
- **D12** (owner, 2026-12-11, grilling R1 #5a, with Opus; refines D6 `1S2`; settles
  Prototype 1 #10): **Pending edits discard confirmation & browser-wide `1S2` wording.**
  When `useChangedRoadmapCountInTab() > 0`, clicking Accept opens a local confirmation
  `AlertDialog` (matching `AccountPage`'s `SignOutEverywhereQuestion` and `STY-109` D10:
  count of roadmaps with unpublished changes, solid-red confirm button + Cancel). On
  confirm, call `redeemInvitation` passing `beforeLeave: () =>
heldState.discard("sign-out")` so `heldState` is discarded synchronously **only after**
  `POST /api/v1/auth/sign-in` (`purpose="redeem"`) returns a valid `authorizationUrl` and
  **immediately before** `navigate(address)` runs (D15), preserving edits on any API error
  or invalid URL; update `useLeaveWarning` in `pending-changes-provider.tsx` to re-check
  `registry.changedRoadmapCount() > 0` inside its `beforeunload` listener so no duplicate
  browser _"Leave site?"_ prompt fires. Update `1S2`'s warning callout copy to say **"in
  this browser"** because redemption overwrites the browser-wide session cookie
  (`STY-110` D10).
- **D13** (owner, 2026-12-11, grilling R1 #6a, with Opus; settles Prototype 1 #11):
  **Shared wrapping `ProviderButton` at 375px.** Extract `ProviderButton` (adding a
  `label` prop and `h-auto min-h-10 w-full py-2 whitespace-normal text-center
text-balance`, keeping `components/ui/button.tsx` unchanged globally) and reuse it on
  both `SignInPage` and `InvitationAcceptPage` so Google, `local_mock` and future
  Microsoft Welsh CTAs wrap cleanly without clipping at 375px.
- **D14** (owner, 2026-12-11, grilling R1 #7a, with Opus): **Accept-start failures leave
  `AuthState` untouched.** Keep `redeemInvitation` off `AuthState` (reusing
  `safeAuthorizationUrl` and injected `navigate`; local `accepting` state drives the
  spinner and resets on `pageshow` when `event.persisted` is true, leaving any live
  `connected` or `expired` session intact with zero `router.invalidate()` churn). Inside
  `api-auth-client.ts`, map `404 invitation.unavailable` and `400
auth.provider_not_enabled` to `"unavailable"` (so UI never inspects raw `ErrorCode`,
  ADR-002/ADR-008) — clearing the in-memory token and transitioning directly to `2S1`; any
  transient failure (network, 5xx, `auth.provider_unavailable`, invalid
  `authorizationUrl`) rejects with `AppError`, keeping the preview and in-memory token and
  rendering an inline destructive `DismissibleNotice` (`role="alert"`) inside `GateCard`
  so the user can retry Accept.
- **D15** (owner, 2026-12-11, grilling R1 #8a, with Opus; refines Summary, `ADR-018`
  _Consequences_ and `TM-31` / `RR-12`): **Port, token-holder lifecycle, lookup query and
  `TM-31` scope.**
  - Extend `ApiAuthClient` (`domain/auth/auth-client.ts` &
    `infrastructure/roadmaps-api/api-auth-client.ts`) with `lookupInvitation(token, {
signal })` (rejecting with `AppError`, reusing `STY-110` D14's `not-found` → `2S1`
    mapping) and `redeemInvitation({ provider, token, returnPath, beforeLeave })`
    (resolving to `"redirecting" | "unavailable"` per D14, invoking optional synchronous
    `beforeLeave()` after `safeAuthorizationUrl` succeeds and immediately before
    `navigate(address)` — never on error or invalid URL, proven by an adapter unit test —
    and rejecting with `AppError` on transient/unexpected failures; note on
    `ApiAuthClient` that these invitation methods reject with `AppError`, unlike its
    state-settling session actions). Widen `roleName` and `roleSummary` (`role-name.ts`)
    to `Pick<TenantMembership["role"], "name" | "systemKey">`.
  - Run lookup via `useQuery` keyed by an opaque token-store sequence nonce
    (`["invitation-lookup", seq]`), `gcTime: 0`, reading the raw token inside `queryFn` so
    the token never enters `queryKey` or cached data while keeping native React
    `<StrictMode>` de-duplication, abort signals, `shouldRetryQuery` and `refetch()`.
  - Hold the extracted token in a subscribable external store (so pasting a second
    invitation link while already on `/invitations/accept` re-keys lookup), using one pure
    `URLSearchParams` hash extractor across `apps/editor/src/app/main.tsx` (unconditional
    pre-router strip) and `beforeLoad` (throwing a replacing redirect **before** `await
settledAuthState` so the token-bearing URL never becomes the resolved location and the
    address bar is token-free before waiting on `/me`), and clear the store in TanStack
    Router's native `onLeave` route hook.
  - Refine Summary's _"never lingers in browser history"_ wording to the active
    session-history entry; record the pre-JS global/synced browser-history residual in
    `ADR-018` _Consequences_ and `docs/analysis/identity-threat-model.md` (`TM-31`,
    `RR-12`), bounded by single-use consumption + `TM-33` verified-email binding.
- **D16** (owner, 2026-12-11, grilling R1 #9a, with Opus): **Existing screens & E2E
  split.**
  - Align `BackToRoadmaps` (across `SignInPage` refusals, `1S2`, and missing-token card)
    to render `"Back to roadmaps"` (`to="/"`) when `connected` with ≥1 membership and
    `"Go to your account"` (`to="/account"`) when `connected` with 0 memberships.
  - Render `1S2`'s `"Already signed in as …"` warning callout only when
    `state.status === "connected"` (`apiSessionOf`), not `expired` (pending edits in an
    `expired` tab still trigger D12's discard dialog).
  - Tighten `account.roles.viewer.summary` (`en.ts:338`, `cy.ts:299`, D7) in this story so
    `AccountPage` and Viewer previews match immediately. Keep `/invitations/accept`
    `notFound()` in Sheets mode (`requireMode(context, "api")`).
  - Hold callback refusal screens in Vitest page tests; extend `FakeApi` (`e2e/api/`) for
    light/dark axe scans and 375px Welsh CTA wrapping; add one `e2e/full-stack/`
    redemption spec where Admin Iwan creates a fresh unique `*.example` invitation in
    `cwm-aur` (using Iwan's `role.id` from `/api/v1/me` so parallel runs/retries never
    exhaust a seeded token and without depending on `STY-111`) and a fresh browser context
    (`otherPage`) redeems it via `STY-110` D12's mock OIDC `*.example` picker, asserting
    token absence from `page.url()`, `history.state`, `sessionStorage` (including
    `tsr-scroll-restoration-v1_3`), `localStorage` and console, and landing in
    `/#/cwm-aur/` with the new member's name and organisation in the Account menu.

- **D17** (owner, 2026-12-12, sizing split): Keep S1–S3 together. `STY-171` supplies
  providers and the mock picker, `STY-110` creates the test invitation, `STY-172` previews
  it and `STY-173` completes redemption. Retention is independent.

## Starting point

- Audited at `df9bfee6` (2026-12-11):
  - Under D5 and D15 (`/#/invitations/accept?token=…`), extract the raw token into the
    subscribable external store via one pure `URLSearchParams` hash helper and strip it
    via `window.history.replaceState` **both** unconditionally before `createAppRouter`
    runs in `apps/editor/src/app/main.tsx` **and** inside the route's `beforeLoad`
    (throwing a replacing redirect **before** `await settledAuthState`, so the
    token-bearing URL never becomes the resolved location and the address bar is
    token-free before waiting on `/me`). Prove the pre-`await` ordering in a Vitest router
    test that holds auth at `initializing`, triggers an in-app hash change, and asserts
    `window.location.href` and the router's location are token-free while `/me` is
    pending; keep the E2E assertions across `page.url()`, `history.state`,
    `sessionStorage` (including `tsr-scroll-restoration-v1_3`), `localStorage` and console
    as defence in depth.
  - `PendingChangesProvider`'s `useLeaveWarning` (`pending-changes-provider.tsx`) removes
    its `beforeunload` listener only in post-render effect cleanup; re-checking
    `registry.changedRoadmapCount() > 0` inside the listener prevents a duplicate native
    _"Leave site?"_ prompt when discarding immediately before `window.location.assign`
    (D12).
  - Full-stack E2E redemption builds on `STY-110` D12's mock OIDC `*.example`
    invited-email support, using Admin Iwan's session in `cwm-aur` and a fresh browser
    context (`otherPage`) for the invitee (D16).

## Out of scope

- Joining a second tenant and multi-tenant landing in the UI:
  [EPC-030](../../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
  (D2).
- Creating and revoking invitations (`STY-179`, `STY-113`).
- Asking for access without an invitation (`STY-094`).

## Delivery

### Departures

- **Where it lives.** The invitation page, its cards, the token store and the shared
  `ProviderButton` and `BackToRoadmaps` sit in `features/auth/` beside sign-in, since
  sign-in's callback renders the same cards (D10); a feature of their own would import
  `features/auth` and be imported by it (agent, routine path).
- **The token store's third state.** D15's subscribable store reports `absent`, `held`
  (with the sequence nonce the lookup is keyed by) or `spent`. `spent` is what D14's
  "clears the in-memory token and transitions directly to `2S1`" needs: an accepting that
  answers `"unavailable"` forgets the token, and the page shows `2S1` rather than the
  missing-token card. The snapshot never carries the token; only the lookup's function and
  Accept read it (agent).
- **One extractor, two readers.** `takeInvitationToken` reads the fragment without its
  `#` in `main.tsx` and the router location's `href` in the route's `beforeLoad`; both are
  `/invitations/accept?token=…`, its path matched in any case, as the router matches it; the `beforeLoad` takes the token from the query of whatever spelling the router routed there (an encoded letter, a doubled slash) without matching the path again (`takeRoutedInvitationToken`).
  A token in an invitation address leaves it in Sheets mode too, but is held only in API
  mode, before the route answers `notFound()` (agent).
- **The lookup query.** Beside D15's `gcTime: 0`, it has `staleTime: Infinity`, so a
  reconnecting network does not look the invitation up again after the default minute;
  Try again and a new link still do. Try again keeps its card, busy and focused, until
  both the lookup and the providers answer (agent).
- **An attempt let go.** Accepting passes an `AbortSignal` the preview aborts as it
  unmounts, when the page is left or a new link replaces the token: the adapter then
  neither discards held work nor leaves, and a late `"unavailable"` no longer spends the
  token that replaced it (agent, review).
- **Wrapping buttons beyond D13.** The not-invited refusal's "Try a different account"
  buttons use `ProviderButton` too, so they wrap in Welsh as sign-in's do (agent).
- **Copy settled in delivery** (agent, `copywriter`): `1S2`'s callout reads "Already
  signed in as {name} in this browser" (D12's wording in its title); the missing-token and
  cancelled or failed redemption card reads "This page can't keep your invitation after a
  refresh or once you leave it. Open the link from your message again to accept it."; a
  sign-in that couldn't start shows "Couldn't start sign-in"; and the discard question is
  "Discard unpublished changes?" with "Discard changes and accept". Welsh is machine-assisted and
  listed in the PR's Copy section for the launch read (ADR-008).
- **`ADR-018` and `TM-31` / `RR-12`.** Both already recorded D15's pre-JS
  global/synced-history residual, bounded by single-use consumption and `TM-33`, when
  this story was grilled; delivery checked them against the build and left them
  unchanged (agent).
- **Test order.** The adapter's invitation tests, the token store's and the leave
  warning's re-check were written first and failed before the code. The route's
  pre-`await` ordering test was written with the route and shown red by moving
  `await settledAuthState` above the extractor. Review's abandoned-attempt, replaced-link
  and Try again tests failed before their fixes (agent).

### Contract for dependents

- **The link (`STY-179`, `STY-113`).** An invitation link is the editor's address with
  the fragment `#/invitations/accept?token=<token>` (`INVITATION_PATH`,
  `features/auth/invitation-token.ts`); encode the token with `encodeURIComponent`. The
  page refuses a sign-in's return to it (`REFUSED_PATHNAMES`, in any case).
- **The port.** `ApiAuthClient.lookupInvitation(token, { signal })` resolves to
  `InvitationPreview` (`domain/auth/invitation.ts`: tenant slug and `LocalisedText` name,
  `invitedBy` `null` for a platform job's, role `{ name, systemKey }`, provider, expiry in
  epoch ms) and rejects with `AppError` (`not-found` for any unusable or malformed token,
  never sent). `redeemInvitation({ provider, token, returnPath, beforeLeave, signal })` resolves
  to `"redirecting" | "unavailable"` and rejects with `AppError`, or with its signal's reason once aborted; neither touches
  `AuthState`. The fake auth client's lookup rejects `not-found` until a test answers it.
- **Shared UI (`STY-178`, `STY-179`, `STY-113`).** `ProviderButton` (`label`, `disabled`,
  `busy`, `onClick`) is the full-width wrapping sign-in button. `BackToRoadmaps` is the
  signed-in way back: "Back to roadmaps" with a membership, "Go to your account" without.
  `roleName` and `roleSummary` take any `{ name, systemKey }`. The catalogues' `invitation.*`
  keys hold this story's copy, and `account.roles.viewer.summary` now ends "including
  unpublished roadmaps".
- **Routing.** `AppRouteContext` carries `invitationToken`; `main.tsx` creates the store
  and `renderWithProviders` takes one (`invitationToken`).
- **Leaving with changes.** `useLeaveWarning` asks the registry again inside its
  `beforeunload` listener, so held work discarded just before a `window.location.assign`
  never prompts.
- **E2E.** `FakeApi.invite()` holds one pending invitation for its lookup under
  `INVITATION_TOKEN`; any other token is `invitation.unavailable`. It refuses a redeeming sign-in as a violation: that runs against the real API. `full-stack/invitation-redemption.spec.ts` issues a fresh
  `*.example` invitation from Iwan's session (`invite`), a pattern `STY-179` can reuse.

### Scenario evidence

| Scenario                      | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1, token out of the address  | `invitation-token.test.ts` (extractor and store); `api-routing.test.tsx` (`takes the token out of the address on an in-app hash change, before the session check answers`, red with the `await` moved above the extractor; `takes the token out of any spelling the router routes to the page`; `lets go of the token once the tab leaves the page`; `is no page in Sheets mode, and holds no token there (D16)`); `tests/e2e/full-stack/invitation-redemption.spec.ts` (first load through `main.tsx`: URL, `history.state`, `sessionStorage`, `localStorage` and console free of the token) |
| S1, preview                   | `api-auth-client.test.ts` (`looking up an invitation`); `invitation-accept-page.test.tsx` (`an invitation's preview`, `an invitation opened while signed in`, `the invitation's token, in memory alone`); `tests/e2e/api/accessibility.spec.ts` (preview signed in, both themes)                                                                                                                                                                                                                                                                                                              |
| S1, never redeemed by opening | `invitation-accept-page.test.tsx` (`redeemInvitation` called only on Accept)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| S2                            | `api-auth-client.test.ts` (`accepting an invitation`: body, `beforeLeave` before `navigate`, unavailable codes, transient failures, unsafe addresses and an attempt let go never leaving); `invitation-accept-page.test.tsx` (`accepting an invitation`, its discard question included); `pending-changes-provider.test.tsx` (red before the re-check); `tests/e2e/full-stack/invitation-redemption.spec.ts` (Iwan invites, a fresh context redeems through the mock picker and lands in `/#/cwm-aur/` with the new name and organisation in the Account menu)                                |
| S3                            | `invitation-accept-page.test.tsx` (`an invitation that can't be previewed`: `2S1`, `2S3`, provider not enabled, missing token); `sign-in-page.test.tsx` (`an invitation's sign-in, ended at the callback`, Welsh included; `the way back for someone signed in with no organisation`); `tests/e2e/api/accessibility.spec.ts` (`2S1`, `2S2`, both themes)                                                                                                                                                                                                                                      |
| D13                           | `tests/e2e/api/invitation.spec.ts` (`the Welsh button wraps within a 375px screen, unclipped`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
