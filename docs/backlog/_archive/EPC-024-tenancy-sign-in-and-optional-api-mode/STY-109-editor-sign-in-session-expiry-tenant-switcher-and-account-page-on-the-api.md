# STY-109: Editor sign-in, session expiry, tenant switcher and account page on the API

- **Status**: Done — API-mode sign-in, refusals, header-only shell, tenant-prefixed
  workspace, account menu and page, session warning and new-tab re-sign-in with the
  tab-focus person check
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/361
- **Type**: Feature
- **Area**: Features/UI + Routing + Infrastructure + i18n (en + cy) + E2E
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](README.md)
- **Depends on**: STY-107 (hard), STY-108 (hard)
- **Binding ADRs**: ADR-004, ADR-008, ADR-010, ADR-018 §The sign-in transaction,
  §Sessions, §The editor, §STY-108 amendments; ADR-019 §Enforcement
- **Suggested model**: Opus — new routes, session-expiry tab-focus security check,
  bilingual copy and E2E against the API

## Summary

Delivers the complete sign-in and account experience when the editor runs in API mode
(`VITE_DATA_SOURCE=api`), following the designs chosen in `STY-108`. Users sign in via
the API's OIDC redirect, land on the callback route (which loads `/me`), or see a clear
"You haven't been invited" / sign-in error / "No organisation access" page in a clean
header-only shell when refused or holding zero memberships (D4). Once signed in, API-mode
tenant routes carry `/$tenantSlug/…` per ADR-019 Option 14 (with `/` redirecting to the
member's tenant, keeping Sheets mode's flat routes untouched; D3), the account menu shows
their name and active organisation while keeping Theme and Edit surface (D2, D5;
multi-tenant switcher and multi-tenant `/` picker deferred to `EPC-030`), the Account
page shows their display name, sign-in identity (provider, email and last sign-in),
membership and role, and "Sign out everywhere",
and session expiry warns two minutes before the idle limit ("Stay signed in") or opens
sign-in in a new tab for absolute expiry / 401, verifying on tab focus that the same
person signed back in.

## Scope

`apps/editor/src/features/auth/`, new routes under `apps/editor/src/routes/` (with
regenerated `routeTree.gen.ts`), `apps/editor/src/i18n/locales/{en,cy}.ts` (using
`copywriter`), unit/component/page tests, and Playwright E2E tests in API mode. Sheets
mode stays unchanged.

## Acceptance criteria

### S1: Sign-in, OIDC callback and refusal pages work in English and Welsh

**Given** an unauthenticated visitor in API mode (`VITE_DATA_SOURCE=api`)
**When** they click Sign in
**Then** the editor posts `POST /api/v1/auth/sign-in` and navigates to the provider's
authorisation URL; upon return to the static callback route, it calls `GET /api/v1/me`
and lands inside their tenant
**And** when redirected with a refusal code (`not_invited`, `person_disabled`,
`sign_in_failed`, etc.), the editor shows clear English/Welsh copy with no raw error
codes or token details

### S2: Account menu shows name, tenant and (when multi-tenant) a tenant switcher

**Given** a signed-in user in API mode
**When** they open the Account menu
**Then** it shows their display name and current tenant name, a link to the Account page,
and Sign out (revoking the session via `POST /api/v1/auth/sign-out` and clearing
auth-scoped queries)
**And** a tenant switcher appears if and only if the person holds active memberships in
more than one tenant, and switching updates the tenant in the URL (ADR-019)

### S3: Account page shows identity details and "Sign out everywhere"

**Given** a signed-in user visiting the Account page
**When** the page loads
**Then** it shows their display name, their sign-in identity's provider, email and last
sign-in time, their tenant memberships and roles, and a "Sign out everywhere" action that
calls `POST /api/v1/auth/sign-out-all` and signs the current tab out

### S4: Session warning, new-tab re-sign-in and tab-focus person check protect open work

**Given** a signed-in user in API mode
**When** two minutes remain before the 60-minute idle limit
**Then** the session warning offers "Stay signed in" (`POST /api/v1/auth/extend`) or
Sign out
**And** before the 10-hour absolute limit, or after any 401 expiry, "Sign in again" opens
sign-in in a new tab; when the original tab regains focus it re-checks `GET /api/v1/me`:
if the same person is signed in, open state is kept; if a different person signed in, the
tab discards held state and cached queries unsent and treats itself as signed out
(ADR-018 Option 15)

### S5: Sheets mode remains unaffected

**Given** `VITE_DATA_SOURCE=sheets` (or unset)
**When** the existing editor unit, integration and E2E suites run
**Then** every existing Google Sheets sign-in, account menu, session warning and roadmap
flow passes unchanged

## Decisions

- **D1** (owner, 2026-11-26, `STY-103` D3 and D5): each tenant membership from `/me`
  carries a single `NOT NULL` role and bilingual tenant `nameEn` / optional `nameCy` (shown
  by active UI language with English fallback).
- **D2** (owner, 2026-11-26, `STY-108` D4; refines S2): multi-tenant editor UX (the
  tenant switcher, multi-tenant `/` landing/picker and joining a second tenant in the UI)
  is deferred to
  [EPC-030](../../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md).
  While the backend and URLs stay multi-tenant from the start, `STY-109` assumes each
  member holds one tenant in the UI (e.g. `dhcw`), shows the person's name and active
  organisation in the shell/Account menu, and omits the tenant switcher (`/` redirects
  deterministically to the first active membership in `STY-106` D2's fixed order if
  dev/test data seeds more than one).
- **D3** (owner, 2026-11-26, `STY-108` D4 / review follow-up #1a; settles Q1a): prefix
  API-mode tenant routes under `/$tenantSlug/…` (e.g. `/#/dhcw/`, `/#/dhcw/families`,
  `/#/dhcw/roadmaps/$roadmapId`) beside non-tenant routes (`/sign-in`, `/auth/callback`,
  `/account`), while Sheets mode keeps today's flat routes unchanged. Each tab binds its
  tenant from the URL per ADR-019 Option 14 and calls `/api/v1/tenants/{tenantSlug}/…`
  (`STY-105` D2) directly; `/` redirects to `/#/$tenantSlug/` for a signed-in member with
  an active membership, and if a `/me` refresh shows the tab's URL tenant is no longer an
  active membership, the tab discards held state and cached tenant queries unsent.
- **D4** (owner, 2026-11-26, `STY-108` D6; settles Q2a): a signed-in user with zero active
  memberships sees a calm **"No organisation access"** screen with Sign out and a link to
  Account; unauthenticated, refusal and zero-membership screens render in a clean
  header-only shell (no sidebar or search).
- **D5** (owner, 2026-11-26, `STY-108` D7): keep **Theme** and **Edit surface** inside
  `AccountMenu` (consistent with Sheets mode) and keep the 375px phone header trigger
  compact so Cymraeg satisfies `tests/e2e/shell.spec.ts`.
- **D6** (owner, 2026-11-27, `STY-108` D11 /
  [Outcome](../../../analysis/api-sign-in-and-account-ux-analysis.md#outcome)): build from
  the settled [prototype designs](../../../analysis/api-sign-in-and-account-ux-analysis/api-sign-in-and-account-ux-prototypes.html)
  — **1A** (header `AccountMenu` + quiet sidebar org band folded to a `DHCW` rail chip,
  icon-only 375px phone account trigger, omitting `Members` in `STY-109` and reserving the
  slot beneath `Families, categories and organisations` for `STY-113`), **2B** (centred
  single-column card in a clean header-only shell, with dedicated refusal screen for
  `not_invited`/`person_disabled` and inline `AuthNotice` for `sign_in_failed`), **3B**
  (stacked DHCW section cards on `/account` inside the full authenticated shell for
  active-org members, per-identity email in `Sign-in methods` with room for `EPC-028`
  Entra linking, and one-line role permissions summary), and **4A** (2-minute idle
  warning, 2-minute pre-absolute-limit warning, post-expiry / 401 new-tab re-sign-in, and
  destructive red notice on cross-person edit discard).
- **D7** (owner, 2026-11-27, `STY-106` D9–D13): `STY-106` pins the callback redirect
  routes and auth contracts consumed here — success redirects to `/#/auth/callback`
  (with `?returnTo=<encoded relative path>` when non-root), refusals redirect to
  `/#/sign-in?error=<code>` with five closed codes (`not_invited`, `person_disabled`,
  `entra_required`, `sign_in_cancelled`, `sign_in_failed`), Google sign-in start always
  passes `prompt=select_account` (so Design 2B's `"Try a different account"` needs no
  extra flag), `/me` carries `identities[].lastSignInAt`/`linkedAt` and
  `session.signedInAt`/`provider`, and `POST /api/v1/auth/extend` returns
  `{ idleExpiresAt, absoluteExpiresAt }`. Because `/#/auth/callback?returnTo=…` lives in a
  client-side hash fragment that any external link can supply directly, the callback route
  parses `returnTo` as untrusted input with `STY-106` D9's exact relative-path grammar
  (starting with `"/"`, rejecting `"//"`, `"/\\"`, schemes/hosts, `#`, whitespace or
  control chars; max 512 chars; falling back to `"/"`), navigates strictly via internal
  TanStack Router `to` (never `href` or `window.location`), and includes unit tests
  refusing `https://…`, `//…`, `/\…` and `javascript:`.
- **D8** (owner, 2026-11-28, `STY-107` D5–D10, D13): `STY-109` builds on `STY-107`'s
  `mode: "api"` `AuthClient` (`ApiSession`, `VITE_AUTH_PROVIDER`, `signIn`/`refreshSession`/
  `extendSession`/`signOut`/`signOutAll`, API auth error codes). `STY-107` retains
  `personId` through `expired`/mismatch and keeps `visibilitychange` clock-only; `STY-109`
  calls `refreshSession()` on callback and post-re-sign-in focus, discarding pending edits and open `ReconnectRequest`s on `"person-mismatch"` (Design 4A).
- **D9** (owner, 2026-11-30, grilling R1 #1a; refines S4 & D8): inside
  `createApiAuthClient`, wire one handler for `visibilitychange` (to `visible`),
  `window.focus` and back/forward-cache `pageshow` (`event.persisted`) that calls
  `refreshSession()` whenever `personId() !== null` (as well as `connecting` on
  `pageshow`), skipping when a check is in flight or within a short cooldown (~2–5 s);
  make repeated `personMismatch()` idempotent and align `/me`'s `activity: false` comment
  with the server's same-origin `GET` activity sliding.
- **D10** (owner, 2026-11-30, grilling R1 #2a, R2 #3a; settles Q4): hang held-state
  discard (`PendingChangesStore.discardAll()`, queued `ReconnectRequest`s and any open
  `WriteHold`) off the existing `onSignOut`/`endSession()` transition (running only after
  a confirmed sign-out, a 401 during sign-out or `person-mismatch`, never before an
  in-flight sign-out) plus URL-tenant removal, leaving the tenant workspace via
  `router.invalidate()` and route `beforeLoad`. Clicking **Sign out** with pending edits
  asks confirmation (changed roadmaps list, **"Discard changes and sign out"** and
  **"Cancel"**, no "Keep changes"); **Sign out everywhere** folds that warning into
  **"Sign out everywhere?"**.
- **D11** (owner, 2026-11-30, grilling R1 #3a, R2 #1a; settles Q5): render **"Sign in
  again (opens in a new tab)"** as a plain link (`target="_blank" rel="noopener"`) to
  `/#/sign-in?returnTo=%2Fauth%2Fsigned-in` using one shared `SIGNED_IN_PATH` constant and
  D14's `returnTo` → `returnPath` flow (no `?reauth=1`). After callback confirms `/me`,
  `/#/auth/signed-in` shows _"You're signed in — you can close this tab and return to your
  work"_ with a link to roadmaps (no `window.close()`; a `ready` visitor on
  `/#/auth/signed-in` redirects to `/#/sign-in`). When already `connected` on `/#/sign-in`
  without `?error=`, stay on the card if `returnTo === SIGNED_IN_PATH` (supporting
  pre-absolute re-sign-in) and otherwise redirect to validated `returnTo` (falling back to
  `/`); with `?error=` while `connected`, include a **"Back to roadmaps"** link.
- **D12** (owner, 2026-11-30, grilling R1 #4a; refines S5): in Sheets mode, API-only
  routes (`/sign-in`, `/auth/callback`, `/auth/signed-in`, `/account`, `/$tenantSlug/…`)
  throw `notFound()` in `beforeLoad` and flat routes stay unchanged. In API mode, `/`
  redirects `ready` → `/sign-in`, renders _"No organisation access"_ for 0 memberships or
  redirects to `/$firstTenantSlug/`; flat `/families` and `/roadmaps/$roadmapId` throw
  `notFound()`; a `$tenantSlug` layout `beforeLoad` redirects `ready` → `/sign-in`, keeps
  `expired` mounted (ADR-018 Option 15) and throws `notFound()` when `$tenantSlug` is not
  an active membership. Scope `roadmapKeys` by `tenantSlug`, build workspace links with
  `$tenantSlug` (`AppHeader` logo → `/`), use the new-tab link in `ReconnectButton` and
  expired `WriteHold`, and give `ConnectionStatus` Google-free API copy.
- **D13** (owner, 2026-11-30, grilling R1 #5a; settles Q3 refusals): keep D6's dedicated
  refusal cards for `not_invited` and `person_disabled`; give `entra_required` a dedicated
  refusal card (explaining Microsoft sign-in is required, with a link back to Sign in and
  no Microsoft button before `EPC-028`); render `sign_in_cancelled` as a calm `info`
  inline notice on Sign-in; map unrecognised `?error=` values through a closed lookup to
  the generic `sign_in_failed` inline notice without echoing raw input; clear `?error=`
  (`replace: true`) on dismiss or fresh sign-in.
- **D14** (owner, 2026-11-30, grilling R1 #6a; settles Q3 deep links & tenant removal):
  unauthenticated (`ready`) visits to `/$tenantSlug/…` or `/account` redirect to
  `/sign-in` with `?returnTo=<pathname>` (pathname only, query string dropped, tested so
  query params like `?token=…` never reach `returnPath`), validated by D7's shared
  validator (`STY-106` D9's grammar; refusing `/sign-in` and `/auth/callback` by pathname
  component so self-loops with query strings are refused too, falling back to `/`) before
  sending `returnPath` to `POST /api/v1/auth/sign-in` and again on `/#/auth/callback`
  (cite D14 in TM-02 on delivery). When a `/me` refresh removes the tab's previously held
  URL tenant (tracked beside D17's store), `$tenantSlug` `beforeLoad` discards held state
  and cached tenant queries unsent and redirects to `/` with a dismissible notice; an
  unknown or never-held `$tenantSlug` throws `notFound()` (routing tests cover both).
- **D15** (owner, 2026-11-30, grilling R1 #7a; settles Q3 reserved paths): rely natively
  on TanStack Router's static-before-dynamic route precedence (guarded by a routing test
  proving `/account`, `/sign-in` and `/auth/callback` beat `$tenantSlug`), add no
  redundant client reserved-slug guard, and record the reserved-slug list (`sign-in`,
  `auth`, `account`, `invitations`, `families`, `roadmaps`, `api`) on `STY-104` (`D5`).
- **D16** (owner, 2026-11-30, grilling R2 #2a): settle initial `initializing` state
  through router context (no new `whenInitialized()` method on `AuthClient`) with
  `defaultPendingComponent` rendering `"Loading…"` in the header-only shell; render
  startup `session-check-failed` as a single calm centred error card with **Try again**
  (`refreshSession()`, no duplicate `AuthNotice`). `/#/auth/callback` awaits the startup
  `/me` check under `"Signing you in…"`, navigating to validated `returnTo` (or `/`) on
  `200`, redirecting to `/#/sign-in?error=sign_in_failed` on `401`, and showing the **Try
  again** card (preserving `returnTo`) on network/`5xx`.
- **D17** (owner, 2026-11-30, grilling R2 #3a; refines D6 4A): track whether unpublished
  changes were actually discarded in a small companion store next to
  `PendingChangesStore` (keeping `AuthState` pure) so `person-mismatch` and
  URL-tenant-removed notices render destructive red only when edits were discarded and
  amber warning otherwise. Preserve the green `"Signed out"` confirmation across the one
  redirect caused while that confirmed state is current, and render `<AuthNotice />` in
  the header-only shell as well.
- **D18** (owner, 2026-11-30, grilling R2 #4a; refines D6 4A): in the post-expiry
  `ReconnectDialog` only, once **Sign in again** has been clicked, show a quiet waiting
  hint and a secondary **"I've signed in"** button calling `refreshSession()` (bypassing
  D9's cooldown), surfacing inline _"You're not signed in yet"_ on `401` or an inline
  warning on `session-check-failed`. Keep the pre-absolute `SessionWarning` at its
  2-button layout (it closes automatically once `/me` returns a later `absoluteExpiresAt`).
- **D19** (owner, 2026-11-30, grilling R2 #5a & #6a; refines D5 & D6 1A/2B/3B): on
  `/#/account`, render **Sign out everywhere** as a calm secondary button on the resting
  card (solid red in the confirmation dialog only), and map shipped `role.systemKey`
  values (`admin`, `product_lead`, `viewer`) via a closed typed lookup to en/cy role names
  and one-line summaries, falling back to `role.name` with no canned summary. Keep
  `AccountMenu` always mounted in the header (signed out: **Theme** only; signed in: full
  menu). In the 64px folded rail, show `tenantSlug.toUpperCase()` when ≤ 4 chars with no
  hyphen (`DHCW`), otherwise Lucide `Building2`, with full localised tooltip/`aria-label`
  (explicit bilingual `shortNameEn`/`shortNameCy` noted for `EPC-030`).
- **D20** (owner, 2026-11-30, grilling R1 #8a): add a dedicated API-mode Playwright config
  and script (`pnpm editor:test:e2e:api` building with `VITE_DATA_SOURCE=api
VITE_AUTH_PROVIDER=local_mock`) using hermetic `page.route` API fakes validated against
  `@roadmaps/api-types` schemas (thin browser-only suite per
  `apps/editor/tests/e2e/AGENTS.md`), plus run and record one manual live smoke pass
  against `pnpm api:dev` and `mock_oidc` in Delivery.
- **D21** (owner, 2026-12-30, STY-295 D1, D3–D7 and D11–D13): refines S4,
  D6, D9, D10 and D18. Only deliberate interaction extends idle time across
  tabs. A return check is passive. Show the idle modal above open work
  and the 10-hour warning without taking focus. Distinguish confirmed
  expiry from sign-out and disablement. See STY-295 S6–S7 and S11–S13
  for when to prompt, keep local work visible or hide it in the original
  tab. A different person still triggers discard.

## Out of scope

- Multi-tenant switcher, multi-tenant `/` landing/picker and joining a second tenant in
  the UI:
  [EPC-030](../../EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
  (D2).
- Invitation acceptance route (`STY-112`) and Members & Invitations page (`STY-113`),
  both in EPC-025.
- Linking/removing Entra sign-in identities on the Account page (`EPC-028`).

## Delivery

### Departures

- **S2's tenant switcher is not built** (owner, D2): with one tenant per person in the
  UI, the account menu shows the organisation and role; `EPC-030` adds the switcher.
- **An API `expired` state keeps the session it was** (agent; refines D8 and ADR-018
  Option 15): `ApiExpiredState` carries `session`, read through `heldApiSessionOf`, so an
  expired tab keeps its person, tenant, account menu and organisation band on screen and
  its tenant route stays mounted. `apiSessionOf` still means a live session only.
- **`ApiAuthClient` gains `provider` and `signIn(returnPath?)`** (agent; D14): the
  sign-in button names the build's provider, and the validated return path travels in
  `POST /auth/sign-in`'s `returnPath`.
- **Held-state discard hangs off `onSignOut` through a held-state store** (agent; D10,
  D17): `createAppHeldState` (beside `PendingChangesStore`) owns the pending-edit store,
  the write hold and the tenants held, and `discard()` lets go of them; the composition
  root calls it from `onSignOut`, the `$tenantSlug` guard on tenant removal. The pending
  and write-hold stores are now made by the composition root and passed to their
  providers. Queued reconnect requests drop when an API tab becomes `ready`, in the
  dialog's provider.
- **The router is invalidated only on what moves a tab** (agent; D10): the status, the
  person and the tenant slugs, not an extension or a slid expiry; Sheets mode's router
  subscribes to nothing.
- **Sign out everywhere from a session already ended says so** (agent, review round 1):
  the API answers 401 and ends no other session, so the tab signs out with
  `lastError: "sign-out-all-incomplete"` and a warning that the other sessions are still
  signed in, never the "Signed out" confirmation.
- **An expired API page's own prompt signs in again in a new tab** (agent, review round
  1; D12): `ConnectButton` renders the new-tab link in API mode, with Google-free
  prompts on the families and roadmap pages.
- **An expired session's Account page shows no account details** (agent, review round
  2): the workspace page keeps its open work (Option 15), but `/account` asks to sign in
  again before it shows the person's emails and sign-ins.
- **A failed sign-in counts as signed out on every API route** (agent, review round 2;
  D12): `isSignedOut` (a failed sign-in, or nobody signed in; not a check that couldn't
  answer) sends `/`, `/account`, `/auth/signed-in` and tenant pages to sign-in. A `?error=`
  that is no string shows the failed notice (D13).
- **Focus moves to the new page when it opens in the other frame** (agent, review round
  2): the root route focuses the main landmark when the shell is swapped.
- **The sign-in card's lead is `landing.tagline`** (agent, review round 2): one sentence,
  one Welsh wording ("a hwyrach").
- **"Sign in again" is a plain relative hash link** (agent; D11): `#/sign-in?returnTo=…`
  resolves against the page, base path included, so the session warning and reconnect
  dialog, which sit above the router, render it too.
- **The new tab's sign-in card stays signed in** (agent; D11): Sign in there starts a
  fresh sign-in from `connected`, which `signIn()` allows.
- **Refusal cards** (agent; D13): only `not_invited` has a kicker ("Invitation
  required") and "Try a different account"; every refusal links back to sign-in, keeping
  `returnTo`. The access note names no provider.
- **Account page** (agent; Design 3B): the prototype's "Active" badge and "room for
  Microsoft" placeholder are left out; the sessions card says both limits and what Sign
  out everywhere ends, not "not Google". Times are the reader's local clock, with the
  catalogue's month names.
- **Organisation band sits above the navigation landmark** (agent; Design 1A): it is
  context, not a destination; in the rail its full name is screen-reader text and a
  tooltip on hover.
- **API-mode E2E port** (agent; D20): `EDITOR_API_PREVIEW_PORT` joins the worktree slot's
  ports (offset 7, default 4175), so both suites can run side by side; the build goes to
  `dist-api`.
- **The E2E focus check dispatches `focus`** (agent; D20): headless Chromium fires no
  focus or visibility event when tabs change, so `re-sign-in.spec.ts` dispatches the
  window's `focus` after the real second tab has signed in.
- **Test order**: the auth client's D9, mismatch, `returnPath` and held-session tests,
  `return-path.test.ts` and `held-state.test.ts` were written first and seen red (the
  last two only as missing modules); routing, page and component tests followed the
  code and were shown red by breaking each condition (_Scenario evidence_).

### Contract for dependents

- **`EPC-026`, `EPC-027`**: workspace links come from `useWorkspaceLinks()` and the page's
  tenant from `useWorkspaceTenant()` (`features/roadmaps/navigation/workspace-links.ts`);
  roadmap query keys from `useRoadmapKeys()` (`features/roadmaps/roadmap-scope.ts`),
  under `tenantQueryKey(slug)` in API mode. The write hold's Refresh renders above the
  router, so it reads with Sheets mode's keys: a tenant-bound repository needs the hold to
  carry its tenant. Pending changes are keyed by roadmap alone, not tenant: a tab moving
  between two tenants would carry them across, so `EPC-027` scopes them before serving
  writes. `heldState.discard()` is the one way to let go of what a tab holds.
- **`EPC-030`**: the organisation band (`OrganisationBand`) is where the switcher goes;
  `/` takes the first membership in the API's order.
- **`STY-112`, `STY-113`**: a page outside any tenant sets `staticData: { shell: "gate" }`
  and renders a `GateCard`; a signed-in-only page uses `requireSignedIn`, a tenant page
  sits under `routes/$tenantSlug/`. New root segments join `STY-104` D5's reserved list.
- **Catalogue keys**: `auth.api.*`, `auth.reconnectDialog.api.*`,
  `auth.sessionWarning.{staySignedIn,afterwardsApi,limitIn,limitAfterwards}`,
  `auth.renewal.{failedApi,signInLater}`, `signIn.*`, `account.*`, `layout.accountOf`,
  `layout.navigation.organisation`, `roadmaps.expired.descriptionApi`,
  `roadmaps.hold.signInAgain`, `common.tryAgain`.
- **Test seams**: `renderWithProviders` returns `heldState`; an `Alert` carries
  `data-variant`; `signOutFromHeader`
  (`features/auth/testing/account-menu.ts`); `pnpm editor:test:e2e:api` with `FakeApi`
  (`apps/editor/tests/e2e/api/fixtures/`).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `sign-in-page.test.tsx` (card, refusals, cancelled, unknown codes never echoed, `?error=` cleared, Welsh); `api-routing.test.tsx` (callback `returnTo` incl. `https:`, `//`, `/\`, `javascript:`; 401 → `sign_in_failed`; Try again keeps `returnTo`; deep link's pathname only); `return-path.test.ts`; `tests/e2e/api/sign-in.spec.ts`; observed live run against `pnpm api:dev` and the mock provider: deep link → sign-in → `/#/dhcw/families`, `person_disabled` and uninvited refusals, a cancelled sign-in, zero memberships → No organisation access, a two-tenant person → `/#/dhcw`, sign out and sign out everywhere  |
| S2       | `account-menu-api.test.tsx`; `organisation-band.test.tsx`; `sign-out-question.test.tsx`; `tests/e2e/api/shell.spec.ts` (name from 1024px, Welsh one line at 375px)                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S3       | `account-page.test.tsx` (identity, role lookup and fallback, Sign out everywhere, pending-changes warning, zero memberships, Welsh)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| S4       | `api-auth-client.test.ts` (_checking again as the tab comes back_, mismatch once, session kept through expiry, sign out everywhere on a 401); `composition.test.ts` (the tab's work let go on a mismatch from a call or a comeback check, and on a confirmed sign-out); `session-warning-api.test.tsx`; `reconnect-dialog-api.test.tsx` (D18); `held-state.test.ts`; `api-routing.test.tsx` (tenant removed, red only with changes, sign-out returns to sign-in); `auth-notice.test.tsx` (sign-out confirmation carried to sign-in, D17); `tests/e2e/api/re-sign-in.spec.ts` (same person carries on, another signs the tab out) |
| S5       | the Sheets Vitest suite and `pnpm editor:test:e2e` unchanged apart from Sheets-only guards; `api-routing.test.tsx` (_has no page at … in Sheets mode_)                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Red      | each new condition broken in turn turned its test red: the tenant-removal discard, the pathname-only return path, callback validation, the new-tab sign-in exception, the zero-membership shell, the red mismatch notice, the carried confirmation, the API-only routes, the link's new tab, "I've signed in", unknown refusal codes, the 10-hour-limit warning                                                                                                                                                                                                                                                                  |
