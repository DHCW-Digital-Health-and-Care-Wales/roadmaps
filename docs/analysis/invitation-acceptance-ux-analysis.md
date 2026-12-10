# Invitation acceptance and redemption — UX analysis

- **Date**: 2026-12-10
- **Question**: how should the Roadmap Editor present a single-use invitation preview, an
  already-signed-in notice, a platform-issued first-Admin invitation, and the unavailable,
  email-mismatch and transient lookup-failure states in `STY-112` (keeping visual
  consistency with `STY-109`'s header-only gate shell and `GateCard`)?
- **Scope**: invitation preview and acceptance in API mode (`/#/invitations/accept?token=…`,
  extracted into memory and stripped immediately per `STY-112` D5) across signed-out
  colleague invitations, already-signed-in arrivals (such as an Admin testing or clicking
  their own sent link, a wrong colleague with an account, or a removed member being
  re-invited), platform-issued first/replacement Admin invitations
  (`invited_by_kind = 'platform_job'`), a Cymraeg 375px width check, and the failure
  states (`invitation.unavailable`, `invitation.email_mismatch` per `STY-110` D7, and
  transient retryable lookup failure). Base `44f710df`. Only documents and one prototype
  page were added; no application code, and no correction to the `ux-prototypes` skill's
  `mock.css` or starter (the page's shared stylesheet draws `HeaderOnlyShell`, `GateCard`,
  `InsetText`, summary-list rows and DHCW alerts strictly from
  `apps/editor/src/styles/globals.css` semantic tokens, checked against live 1280px and
  375px captures of `SignInPage`, `RefusalCard` and `SessionCheckFailed`).
- **Prototypes**: one self-contained page of **frames**,
  [`invitation-acceptance-ux-prototypes.html`](invitation-acceptance-ux-analysis/invitation-acceptance-ux-prototypes.html).
  The frames shape fits because every decision is about screen structure, visual hierarchy,
  copy clarity and cross-screen error recovery rather than tactile manipulation inside one
  editing control. Six designs across two journeys (3 and 3), 21 desktop-and-phone
  artboards in total.
- **Sample world**: invented for Thursday 10 December 2026 (`10 Rhagfyr 2026`), with
  invitations expiring 7 days later on Thursday 17 December 2026 (`17 Rhagfyr 2026`, per
  `ADR-018` §Getting in). Organisation (tenant): `Digital Health and Care Wales` (29
  characters, slug `dhcw`; Welsh `Iechyd a Gofal Digidol Cymru`, 28 characters).
  Colleague-invited recipient (Journey 1 `ab1`, `ab4`; Journey 2 `ab1`–`ab3`): **Nia
  Pritchard**, invited by **Gareth Davies** (Admin) as a **Product lead** (`Arweinydd
cynnyrch`) with Google Workspace; her email address is never shown on screen (`STY-110`
  S2/S3, `ADR-018`). Already-signed-in user (Journey 1 `ab2`): **Gareth Davies** (Admin,
  opening the link he sent Nia). Platform-issued first-Admin recipient (Journey 1 `ab3`):
  **Gareth Davies** (`invited_by_kind = 'platform_job'`, no named human inviter, role
  **Admin**). Planted awkward cases: 29-character English and 28-character Welsh
  organisation names inside a 520px desktop / 343px inner phone `GateCard`; the
  32-character Welsh CTA `Derbyn a mewngofnodi gyda Google` beside `Mapiau Trywydd` at
  375px; the 115-character Welsh `Product lead` role summary; and missing human inviter
  handling on platform-issued invitations. Welsh frames reuse
  `apps/editor/src/i18n/locales/cy.ts` verbatim (`Iechyd a Gofal Digidol Cymru`,
  `Golygydd Mapiau Trywydd`, `Mapiau Trywydd`, `Cymraeg`, `Cyfrif`, `Beta`, phase banner,
  `Cau'r neges`, footer, `Sefydliad`, `Rôl`, `Arweinydd cynnyrch`, `account.roles.product_lead.summary`,
  and `17 Rhagfyr 2026`); **draft Welsh** drawn for prototype measurement is `Gwahoddiad`,
  `Ymunwch ag Iechyd a Gofal Digidol Cymru`, `Rydych wedi cael gwahoddiad i'r Golygydd
Mapiau Trywydd`, `Gwahoddodd Gareth Davies chi i ymuno fel Arweinydd cynnyrch.`,
  `Gwahoddwyd gan`, `Yn dod i ben`, `Mae'r gwahoddiad yn dod i ben 17 Rhagfyr 2026.`,
  `Derbyn a mewngofnodi gyda Google`, `Mewngofnodwch gyda'r cyfeiriad e-bost y danfonwyd
y gwahoddiad hwn ato.`, and `Cyn i chi barhau`.

## Readers and where they are

Three internal NHS Wales personas interact with invitation acceptance (DHCW first;
nothing one tenant holds is visible to another, ADR-015):

- **Product Lead** ([product-lead.md](../backlog/personas/product-lead.md)): spends about
  30 minutes a week on roadmaps (A1), primarily on desktop with phone supported (A2).
  Sign-in is plumbing — they need to verify which organisation invited them (A14),
  understand their role, and sign in without OAuth/token jargon in English or Welsh (A4).
- **Tenant Admin** ([tenant-admin.md](../backlog/personas/tenant-admin.md)): receives a
  platform-issued link as a tenant's first or replacement Admin (T1), or copies and sends
  colleague links out-of-band with the 7-day expiry and email-binding rules (T3) — and may
  occasionally click their own sent link to verify it while already signed in (desktop
  primary, phone supported, T2).
- **Viewer** ([viewer.md](../backlog/personas/viewer.md)): visits occasionally, often from a
  shared link (V2). Needs calm, plain-language orientation on what their read-only role
  means before entering, without noisy error chrome (V3).

All readers arrive outside any tenant workspace in `HeaderOnlyShell` (`STY-109` D4),
clicking a single-use link received in email or Microsoft Teams. Every screen holds
bilingual English and Welsh interface copy (ADR-008), keeping `Mapiau Trywydd` on one line
at 375px (`apps/editor/tests/e2e/shell.spec.ts`).

## Journeys covered

| Group                                                        | Journeys                                                                                                                                                                                                                                                                                                                                                                                  | Stories                                                    |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1. Invitation preview and acceptance                         | Valid colleague invitation (signed out); already-signed-in arrival (Admin testing/clicking own sent link, with on-card notice and `Back to roadmaps`); platform-issued first/replacement Admin invitation (no named human inviter); Cymraeg 1280px and 375px width check                                                                                                                  | `STY-112` (S1, S2, D1, D3, D5), `STY-110` (S2, S3, D2, D5) |
| 2. Unavailable invitation, email mismatch and lookup failure | Uniform unavailable invitation (`invitation.unavailable`: expired, revoked, used, malformed or refreshed after token stripped); verified-email mismatch on OIDC callback (`invitation.email_mismatch`, `STY-110` D7 — link still valid, token gone from tab memory so recovery requires re-opening the original link); transient lookup failure (`Try again` while token stays in memory) | `STY-112` (S3), `STY-110` (S2, S3, D7)                     |

Persona assumptions relied on: Product Lead A1, A2, A4, A14; Tenant Admin T1, T2, T3;
Viewer V2, V3.

**Excluded** (and why):

- **Creating, copying, listing and revoking invitations (`STY-113`)**: covered in
  Prototype 2 (`members-and-assignments-ux-analysis`).
- **Joining a second organisation / multi-tenant switcher**: deferred to
  [EPC-030](../backlog/EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
  per `STY-112` D2.
- **Asking for access without an invitation (`STY-094`)**: bypassed by the tenant user
  management slice / later `EPC-025` story.
- **Post-redemption workspace onboarding and roadmap assignments (`STY-168`, `STY-169`)**:
  covered in Prototype 2 (`members-and-assignments-ux-analysis`).
- **Google Sheets mode**: untouched; never shows invitation screens.

## What every design shares

- **Settled gate shell and centred `GateCard` (`STY-109` Design 2B, `STY-112` D5)**:
  `HeaderOnlyShell` (DHCW navy header, full logo + `Roadmap Editor` on desktop, knot icon
  - `Roadmaps` / `Mapiau Trywydd` on 375px phone, `LanguageSwitcher` and `AccountMenu`
    matching the live app with no chevron, dismissible `Beta` phase banner, `--muted` page
    background, and DHCW footer) wrapping one centred `520px` `GateCard` (`shadow-card-bar`,
    `p-8` desktop / `p-6` phone).
- **Fragment token security (`ADR-018` §Getting in, `STY-112` D5)**: arrives at
  `/#/invitations/accept?token=<token>`, extracted into memory and stripped via
  `window.history.replaceState` immediately on first load and in-app hash change; never
  redeemed merely by opening the link; never stored in router state, `history.state` or
  `sessionStorage`.
- **Settled preview contents (`STY-112` D1, D3, D5; `STY-110` S2)**: organisation name in
  the active UI language (`{ en, cy }`), inviter display name (or plain service wording
  `"You've been invited to join Digital Health and Care Wales as an Admin"` for
  platform-issued invitations), one offered role with its existing one-line plain-language
  summary (`account.roles.*.summary`), quiet expiry date (`17 December 2026`), and a
  full-width primary button naming the sign-in provider (`Accept and sign in with Google`,
  ready for `Microsoft` in `EPC-028`). **Never** shows the invited email address, raw
  token, or internal error codes.
- **Already-signed-in clarity (`STY-112` D5)**: names the currently signed-in person on
  the card (vital on 375px phone where `AccountMenu` is icon-only) and gives a direct
  `Back to roadmaps` exit for members who belong to an organisation.
- **Honest email-mismatch recovery (`STY-110` D7, `ADR-018`)**: because OIDC is a
  top-level redirect and the raw token is never persisted in `sessionStorage` or the URL,
  returning from an email-mismatch callback leaves the tab without the token. Every design
  therefore tells the user plainly that their link is still valid and to **re-open the
  original invitation link** with the invited account — never offering a dead in-page
  retry button or naming a specific provider (matching `SignInPage`'s closed redirect
  grammar).
- **Voice and vocabulary (`copywriter`, `docs/GLOSSARY.md`)**: plain British English and
  Welsh in sentence case; says **organisation** (naming `Digital Health and Care Wales`)
  and **admin** in staff-facing copy; zero internal jargon (`tenant`, `OIDC`, `token`,
  `platform_job`, `401` or raw error codes).
- **Nothing written to the public site**: all journeys touch membership onboarding only.

## 1. Invitation preview and acceptance

Nia Pritchard (newly invited Product Lead) opens Gareth Davies's link on desktop and phone
(`ab1`, English; `ab4`, Cymraeg); Gareth Davies (Admin) clicks the link he sent Nia while
already signed in (`ab2`); and Gareth Davies opens a platform-issued first-Admin link with
no human inviter (`ab3`). All three designs keep `GateCard` (`520px`) inside
`HeaderOnlyShell` and vary how the invitation details, role summary, already-signed-in
notice and platform-issued heading are organised.

| Design                                           | Idea                                                                                                                                                                                                                                                                                                                                                                                                              | Strengths                                                                                                                                                                                                                                                                                                                                            | Risks                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Compact start-card prose + DHCW InsetText** | Closest sibling to `SignInPage` and `RefusalCard`: `Invitation` kicker, organisation heading (`Join Digital Health and Care Wales`), one-sentence inviter line (`Gareth Davies invited you to join as a Product lead.`), DHCW `InsetText` holding the role badge, one-line summary and quiet expiry date, info `Alert` when already signed in, full-width primary CTA, and quiet `Back to roadmaps` link.         | Feels 100% native beside `SignInPage`, `NoOrganisationPage` and `RefusalCard` — zero new layout idioms to learn. Warm, human first impression (`Join Digital Health and Care Wales`). Platform-issued `ab3` drops the inviter sentence cleanly without changing the card's structure. Compact height fits comfortably above the fold on 375px phone. | On `ab2` (already signed in), the info `Alert` sits below the `InsetText`, so an Admin clicking their own link reads the invitation block before seeing `"You're already signed in as Gareth Davies"`. On `ab3`, the `Admin` badge repeats `"as an Admin"` right below the heading.                                                                 |
| B. Structured DHCW summary list                  | Uses a GOV.UK/DHCW key-value `<dl>` (`Organisation`, `Invited by`, `Role` + summary, `Expires`) under `"You've been invited to Roadmap Editor"`, omitting `Invited by` cleanly on platform-issued `ab3`. When already signed in (`ab2`), places a yellow `warning` `Alert` at the very top of the card (before the heading) with an inline `Back to roadmaps` link.                                               | Easiest to scan as a consent check — mirrors the Account page's key-value rhythm and separates `Organisation`, `Invited by`, `Role` and `Expires` unambiguously. Top-of-card warning callout catches an Admin testing their own link immediately before they read further.                                                                           | Visually taller on 375px phone when summary rows stack vertically (`ab2` scrolls slightly on smaller phones). Yellow `warning` callout can feel slightly high-temperature for a routine "you're already signed in" check (`copywriter` rule 2), and `"You've been invited to Roadmap Editor"` is less direct than naming DHCW in the `h1`.          |
| C. Guided two-part confirmation card             | Splits `GateCard` into a tinted `--muted` top header band (`Invitation`, org name, role badge and `Invited by Gareth Davies`) over a white lower action area containing the role summary, a `"Before you continue"` two-bullet expectation list (matching email + expiry date), and the primary CTA. When already signed in (`ab2`), pairs the primary CTA with a full-width secondary `Back to roadmaps` button. | Gives the invitation a clear visual identity distinct from generic sign-in cards and front-loads the `"Sign in with the email address this invitation was sent to"` check before the button, helping prevent email-mismatch mistakes. Full-width secondary `Back to roadmaps` button on `ab2` is a generous, unmistakable escape hatch on phone.     | Introduces a new two-zone split-card variant not used on any other gate page (`SignInPage`, `NoOrganisationPage`, `SignedInPage` are all single-zone padded cards). Having two full-width buttons on `ab2` adds vertical weight, and the tinted header band sits over a `--muted` page background (same fill token separated only by a 1px border). |

**Recommendation**: **Design 1A** (Compact start-card prose + DHCW `InsetText`), with one
recommended add-on from **1B**: when already signed in (`ab2`), move the calm **info**
`Alert` (keeping 1A's calm blue `info` tone rather than 1B's yellow `warning`, per
`copywriter` rule 2) **above** the `InsetText` or heading — or keep 1A's order if you
prefer seeing which invitation you opened first (Decision 2 below). 1A stays completely
consistent with `SignInPage` and `RefusalCard`, reuses `InsetText` and `Alert` off the
shelf, reads warmest for first-time colleagues, and fits cleanly on 375px phone in both
English and Welsh.

## 2. Unavailable invitation, email mismatch and lookup failure

Nia Pritchard opens a link that lookup refuses with `invitation.unavailable` (`ab1`),
returns from OIDC callback after signing in with the wrong account
(`invitation.email_mismatch`, `ab2`), or hits a transient network error during lookup
while her raw token stays in memory (`ab3`). All three designs keep `GateCard` inside
`HeaderOnlyShell`, never echo the expected email or raw error codes, and never offer a
non-functional retry button after a top-level OIDC redirect.

| Design                                                        | Idea                                                                                                                                                                                                                                                                                                                                | Strengths                                                                                                                                                                                                                                                                                                                  | Risks                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Direct sibling of RefusalCard**                          | Matches `RefusalCard` (`sign-in-page.tsx`) and `SessionCheckFailed` verbatim: kicker (`Invitation unavailable` / `Wrong account`), `h1`, one concise paragraph, `Go to sign in` text link; `ab3` reuses `SessionCheckFailed`'s exact icon + `Try again` layout.                                                                     | Zero visual divergence from `You haven't been invited`, `Your account has been disabled` and `Couldn't check your sign-in`. Shortest copy, calm tone, trivial to implement by extending `RefusalCard` directly.                                                                                                            | On `ab2` (email mismatch), burying `"Your invitation link is still valid — open the link again…"` inside a single 3-line paragraph is easier to skim past than a structured callout, so a hurried user might still message their Admin for a new link unnecessarily.                                                                                                          |
| **B. Icon-led status cards with InsetText next steps**        | Uses a calm 24px Lucide icon beside `h1` (matching `SessionCheckFailed` and `SignedInPage`) and separates _what happened_ from _what to do next_ via DHCW `InsetText` — including a numbered 2-step recovery list on `ab2` (`1. Open the original invitation link…`, `2. Sign in with the account for the invited email address.`). | Makes the non-obvious recovery path on `ab2` (`re-open the original link` rather than looking for a Retry button) crystal clear at a glance. Reassuring headline + `"Your invitation link hasn't been used and is still valid."` directly prevents wasted trips to an Admin. Reuses `InsetText` coherently with Design 1A. | Slightly more vertical chrome on `ab1` (`InsetText` wrapping a single sentence `"Ask an admin…"` is heavier than 2A's prose paragraph). Uses icons on refusal headings where `RefusalCard` (`not_invited`, `person_disabled`) currently uses kickers without icons.                                                                                                           |
| C. Alert-accented recovery cards with secondary action button | Replaces the `Go to sign in` text link with a full-width secondary button (matching `NoOrganisationPage`), highlights `"Your invitation link is still valid"` in a blue `Alert` box on `ab2`, and uses `ProvidersUnavailable`'s red inline `Alert` with embedded `Try again` button on `ab3`.                                       | Strong visual reassurance on `ab2` via the bordered `Alert` box, and large tap target for `Go to sign in` on phone.                                                                                                                                                                                                        | Full-width `Go to sign in` button on `ab1` and `ab2` gives visual prominence to a secondary fallback action (on `ab2`, clicking `Go to sign in` does _not_ redeem the invitation — the user needs to re-open their link instead, so a prominent button can pull them the wrong way). Red `Alert` box on `ab3` feels hotter than `SessionCheckFailed`'s calm `Try again` card. |

**Recommendation**: **Design 2B** (Icon-led status cards with `InsetText` next steps) for
`email_mismatch` (`ab2`), or **Design 2A** (Direct sibling of `RefusalCard`) across all
three states with 2B's `InsetText` 2-step recovery adopted on `ab2` alone. Pairing **2A's
calm `RefusalCard` simplicity** for `ab1` (`invitation.unavailable`) and `ab3` (transient
lookup failure, matching `SessionCheckFailed`) with **2B's `InsetText` 2-step recovery**
on `ab2` (`invitation.email_mismatch`) keeps visual consistency with `STY-109`'s existing
refusal screens while giving extra clarity to the one recovery flow that requires leaving
the page to re-open the original link.

## Decisions needed

Each row records an owner decision needed before grilling `STY-112` (and aligned `STY-110`
details) to `Proposed`. (`STY-112` Q1, `STY-112` Q2 and `STY-110` Q3 were settled in
Step 1 grilling and recorded in `STY-112` D5 and `STY-110` D7.)

| #   | Decision                                                                                                                                                                                                                                                                                | Options                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Journey 1 — Invitation preview card structure** (`STY-112` S1, D5)                                                                                                                                                                                                                    | **(a) Design 1A — Compact start-card prose + DHCW `InsetText` (recommended)**; (b) Design 1B — Structured DHCW summary list (`<dl>`); (c) Design 1C — Guided two-part confirmation card                                                                                                                                                                                                                                                                                |
| 2   | **Already-signed-in notice placement & tone on `ab2`** (`STY-112` D5)                                                                                                                                                                                                                   | **(a) Calm blue `info` `Alert` inside the card (as in 1A, either above the button or moved to the top of the card) + quiet `Back to roadmaps` link (recommended)**; (b) Top-of-card yellow `warning` `Alert` (as in 1B); (c) Info `Alert` + full-width secondary `Back to roadmaps` button (as in 1C)                                                                                                                                                                  |
| 3   | **Journey 2 — Error & recovery card pattern** (`STY-112` S3, `STY-110` D7)                                                                                                                                                                                                              | **(a) Design 2A (`RefusalCard` / `SessionCheckFailed` sibling) with 2B's `InsetText` 2-step recovery on `email_mismatch` (recommended)**; (b) Design 2B across all three error states; (c) Design 2A verbatim across all three states; (d) Design 2C (alert-accented cards + secondary button)                                                                                                                                                                         |
| 4   | **Platform-issued inviter payload shape in `STY-110` S2** (contract detail surfaced by trace) — `STY-110` S2 returns `"the inviter's display name (or platform label)"`, which needs bilingual localisation in `STY-112` (`ADR-008`)                                                    | **(a) Return structured `invitedByKind: "person" \| "platform_job"` and `invitedByDisplayName: string \| null` on lookup so the editor formats colleague vs. platform-issued copy cleanly in both English and Welsh (recommended)**; (b) Return a single English-only string from the API                                                                                                                                                                              |
| 5   | **Callback refusal routing & `sign_in_cancelled` / `sign_in_failed` during redemption** (`STY-110` S3, `STY-112` S3)                                                                                                                                                                    | **(a) Extend `SignInErrorCode` (`auth.py`) with `invitation_unavailable` and `invitation_email_mismatch` redirecting to `/#/sign-in?error=<code>` (reusing `SignInPage`'s `RefusalCard` + `BackToRoadmaps`), and keep `sign_in_cancelled` / `sign_in_failed` on `SignInPage`'s inline `DismissibleNotice` (recommended)**; (b) Add separate invitation-specific callback error routes or redemption-specific cancel/fail copy reminding the user to re-open their link |
| 6   | **Missing token after browser refresh & already-signed-in pending edits** (edge rules chosen by sample sheet)                                                                                                                                                                           | **(a) Reuse `invitation.unavailable` if someone opens `/#/invitations/accept` with no token (including after refreshing once stripped), and if an already-signed-in user with tab-held pending edits pastes an invitation link and clicks Accept, confirm discarding changes as `STY-109` D10 does for Sign out (recommended)**; (b) Add distinct copy for a missing token after refresh, or discard held edits without prompting                                      |
| 7   | **Long Welsh primary button wrapping at 375px** (`ADR-008`, observed in `ab4`) — `"Derbyn a mewngofnodi gyda Google"` fits tightly inside `Button`'s `whitespace-nowrap` at 375px, while future `"Derbyn a mewngofnodi gyda Microsoft"` (`EPC-028`) is 3 characters wider and will clip | **(a) Allow wrapping on the full-width accept button (`h-auto min-h-10 py-2 whitespace-normal text-center`) in `STY-112` so Google, Microsoft and Welsh labels never overflow at 375px (recommended)**; (b) Shorten the Welsh CTA when Microsoft launches in `EPC-028`                                                                                                                                                                                                 |

## Not yet drawn

- **Dark theme artboards**: every frame uses `apps/editor/src/styles/globals.css` semantic
  tokens (zero hardcoded colours), so `.dark` carries over automatically; dark-theme
  captures will be verified in `STY-112` (`screenshots.md`).
- **Initial lookup loading screen & button busy spinner**: reuses `Waiting`
  (`apps/editor/src/features/auth/pages/loading-page.tsx`, e.g. `"Checking your
invitation…"`) while `POST /api/v1/invitations/lookup` runs, and `ProviderButton`'s
  inline spinner while `POST /api/v1/auth/sign-in` (`purpose=redeem`) starts.
- **OIDC callback loading (`/auth/callback`) and post-redemption workspace landing**:
  already built in `STY-109` (`SigningInPage` → `/me` → `/#/$tenantSlug/`).
- **Already-signed-in user with zero memberships**: reuses `ab2`'s already-signed-in notice
  omitting `Back to roadmaps` (showing `Go to your account` as `NoOrganisationPage` does)
  so a removed member being re-invited sees no dead link.
- **Signed-in colleague arriving on `email_mismatch`**: `SignInPage`'s `BackToRoadmaps`
  helper (`sign-in-page.tsx:309-320`) automatically renders a `Back to roadmaps` link
  below `Go to sign in` whenever `state.status === "connected"`.
- **OIDC `sign_in_cancelled` / `sign_in_failed` notices**: reuses `SignInPage`'s existing
  dismissible inline `DismissibleNotice` (`signIn.cancelled`, `signIn.failed`).
- **Welsh review of drawn draft strings**: all draft Welsh strings listed in the head will
  go through `copywriter` and full `cy.ts` catalogue parity in `STY-112` (with fluent
  Welsh speaker review before launch per `ADR-008`).

## What does not change

- **Google Sheets mode (`VITE_DATA_SOURCE=sheets` or unset)**: never registers or shows
  any invitation acceptance route or copy.
- **Existing API-mode sign-in, refusals (`not_invited`, `person_disabled`, `entra_required`),
  `NoOrganisationPage`, `SignedInPage`, `AccountPage` and session warnings**: unchanged,
  except adding the new invitation callback refusal codes in `STY-112` if Decision 5a is
  chosen.
- **Authenticated workspace shell (`AppShell`, sidebar, header, footer, phase banner)**:
  unchanged.
- **Public site (`apps/public-site/`)**: untouched.

## Related

- [STY-112: Editor invitation acceptance and redemption flow](../backlog/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md)
- [STY-110: Invitation create, list, revoke, lookup and OIDC redemption API](../backlog/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md)
- [EPC-025: Tenant members and invitations](../backlog/EPC-025-tenant-members-and-invitations/README.md)
- [Tenant user management slice](../backlog/slices/tenant-user-management.md)
- [API-mode sign-in and Account UX analysis](api-sign-in-and-account-ux-analysis.md)
- [Identity threat model](identity-threat-model.md)
- [ADR-004: TanStack Router with hash history](../adr/ADR-004-tanstack-router-hash-history.md)
- [ADR-008: Internationalisation — English and Welsh](../adr/ADR-008-internationalisation-english-and-welsh.md)
- [ADR-010: Align the UI with the DHCW design system](../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md)
- [ADR-018: People sign in through the API and hold a server-side session](../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md)
- [ADR-019: The API authorises every route by a declared policy](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
- [Product Lead persona](../backlog/personas/product-lead.md),
  [Tenant Admin persona](../backlog/personas/tenant-admin.md),
  [Viewer persona](../backlog/personas/viewer.md)
- [Prototypes HTML page](invitation-acceptance-ux-analysis/invitation-acceptance-ux-prototypes.html)
