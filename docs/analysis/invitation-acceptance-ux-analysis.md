# Invitation acceptance and redemption — UX analysis

- **Date**: 2026-12-10
- **Question**: how should the Roadmap Editor present a single-use invitation preview, an
  already-signed-in notice, a platform-issued first-Admin invitation, and the unavailable,
  email-mismatch and transient lookup-failure states in `STY-112` (keeping visual
  consistency with `STY-109`'s header-only gate shell and `GateCard`)?
- **Scope**: invitation preview and acceptance in API mode (`/#/invitations/accept?token=…`,
  extracted into memory and stripped via `history.replaceState` per `STY-112` D5) across
  signed-out colleague invitations, already-signed-in arrivals (such as an Admin testing or
  clicking their own sent link, a wrong colleague with an account, or a removed member
  being re-invited), platform-issued first/replacement Admin invitations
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
  editing control. Eight designs across two journeys (the owner-selected design `S` at the
  top of each journey followed by the three original alternatives `A`, `B`, `C`), 28
  desktop-and-phone artboards in total. Every frame carries a 4-character reference code
  `<journey><design><screen><D|M>` (e.g. `1S1D`, `2S2M`, `1B1D`, `2B2M`).
- **Sample world**: invented for Thursday 10 December 2026 (`10 Rhagfyr 2026`), with
  invitations expiring 7 days later on Thursday 17 December 2026 (`17 Rhagfyr 2026`, per
  `ADR-018` §Getting in). Organisation (tenant): `Digital Health and Care Wales` (29
  characters, slug `dhcw`; Welsh `Iechyd a Gofal Digidol Cymru`, 28 characters).
  Colleague-invited recipient (Journey 1 `ab1`, `ab4`; Journey 2 `ab1`–`ab3`): **Nia
  Pritchard**, invited by **Gareth Davies** (Admin) as a **Product lead** (`Arweinydd
cynnyrch`) with Google Workspace; her email address is never shown on screen (`STY-110`
  S2/S3, `ADR-018`). Already-signed-in user (Journey 1 `ab2`): **Gareth Davies** (Admin,
  opening the link he sent Nia). Platform-issued first-Admin recipient (Journey 1 `ab3`):
  **Eleri Hughes** (`invited_by_kind = 'platform_job'`, no named human inviter, role
  **Admin**). Planted awkward cases: 29-character English and 28-character Welsh
  organisation names inside a 520px desktop / 343px inner phone `GateCard`; the
  32-character Welsh CTA `Derbyn a mewngofnodi gyda Google` beside `Mapiau Trywydd` at
  375px; the 113-character Welsh `Product lead` role summary; and missing human inviter
  handling on platform-issued invitations. Welsh frames reuse
  `apps/editor/src/i18n/locales/cy.ts` verbatim (`Iechyd a Gofal Digidol Cymru`,
  `Golygydd Mapiau Trywydd`, `Mapiau Trywydd`, `Cymraeg`, `Cyfrif`, `Beta`, phase banner,
  `Cau'r neges`, footer, `Sefydliad`, `Rôl`, `Arweinydd cynnyrch`,
  `account.roles.product_lead.summary`, and `17 Rhagfyr 2026`); **draft Welsh** drawn for
  prototype measurement is `Gwahoddiad`, `Ymunwch ag Iechyd a Gofal Digidol Cymru`,
  `Rydych wedi cael gwahoddiad`,
  `Rydych wedi cael gwahoddiad i'r Golygydd Mapiau Trywydd`, `Gwahoddodd Gareth Davies chi
i ymuno fel Arweinydd cynnyrch.`, `Gwahoddwyd gan`, `Yn dod i ben`, `Mae'r gwahoddiad yn
dod i ben 17 Rhagfyr 2026.`, `Mae'r gwahoddiad hwn yn dod i ben 17 Rhagfyr 2026.`,
  `Derbyn a mewngofnodi gyda Google`, `Mewngofnodwch gyda'r cyfeiriad e-bost yr anfonwyd y
gwahoddiad hwn ato.`, and `Cyn i chi barhau`.

## Settled design

_Settled 2026-12-10; see [Outcome](#outcome) for the full decision table. Rejected options
and prototype rounds remain below._

- **Preview and acceptance (`1S` / `1B` refined)**: single-line `"You've been invited"`
  heading (`"Rydych wedi cael gwahoddiad"` in Welsh) over a structured DHCW `<dl>` summary
  list (`Organisation`, `Invited by` omitted on platform-issued invitations, `Role` badge +
  one-line summary, `Expires`) inside `HeaderOnlyShell` + `GateCard`; when already signed
  in, a top-of-card warning callout with inline `Back to roadmaps` link (`1S2`).
- **Failure states (`2S` / `2B` refined)**:
  - **Unavailable (`2S1`)**: mail-x icon, heading, concise prose (_"The link may have
    expired, been cancelled or already been used…"_ without `InsetText`), `Back to sign in`.
  - **Email mismatch (`2S2`)**: user-x icon, heading, `InsetText` 2-step recovery list
    (no lead sentence, no sign-in link for signed-out users; `invitation.unavailable` takes
    precedence at callback).
  - **Transient lookup failure (`2S3`)**: `CircleAlertIcon`, `"Couldn't check your
invitation"`, `"Try again"`, `"Back to sign in"`.
- **Wire / callback codes**: HTTP lookup returns dotted `invitation.unavailable`; callback
  redirect `/#/sign-in?error=<code>` uses `snake_case` `SignInErrorCode` values
  (`invitation_unavailable`, `invitation_email_mismatch`, `invitation_sign_in_cancelled`,
  `invitation_sign_in_failed`).
- **Decisions live in**: `STY-110` (`D10`–`D11`, `D16`) and `STY-112` (`D6`–`D13`).

## Readers and where they are

Three internal NHS Wales personas interact with invitation acceptance (DHCW first;
nothing one tenant holds is visible to another, ADR-015):

- **Product Lead** ([product-lead.md](../backlog/personas/product-lead.md)): spends about
  30 minutes a week on roadmaps (A1), primarily on desktop with phone as a secondary
  device (A2). Per the persona brief, sign-in is plumbing — they do not think in OIDC
  subjects or tokens, and need clear confirmation of which organisation they are joining
  (ADR-018 §Getting in) in English or Welsh (ADR-008).
- **Tenant Admin** ([tenant-admin.md](../backlog/personas/tenant-admin.md)): typically a
  dual-hatted senior Product Lead or delivery manager (T1), desktop-primary with phone
  supported (T2). Copies and sends colleague links out-of-band with the 7-day expiry and
  invited-email rules (T3) — and, as assumed by this analysis, may click their own sent
  link to check it while already signed in, or arrive via a platform-issued link as a
  tenant's first or replacement Admin (ADR-018 §Getting in).
- **Viewer** ([viewer.md](../backlog/personas/viewer.md)): visits occasionally on desktop
  or phone (V2) and values calm, plain-language interfaces without noisy error chrome
  (V3). This analysis assumes a first-time Viewer benefits from seeing their read-only
  role summary on the invitation preview before entering.

All readers arrive outside any tenant workspace in `HeaderOnlyShell` (`STY-109` D4),
clicking a single-use link received in email or Microsoft Teams. Every screen holds
bilingual English and Welsh interface copy (ADR-008), keeping `Mapiau Trywydd` on one line
at 375px (`apps/editor/tests/e2e/shell.spec.ts`).

## Journeys covered

| Group                                                        | Journeys                                                                                                                                                                                                                                                                                                                                                                                                       | Stories                                                                        |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1. Invitation preview and acceptance                         | Valid colleague invitation (signed out); already-signed-in arrival (Admin testing/clicking own sent link, with on-card notice and `Back to roadmaps`); platform-issued first/replacement Admin invitation (no named human inviter); Cymraeg 1280px and 375px width check                                                                                                                                       | `STY-112` (S1, S2, D1, D3, D5), `STY-172` S2, `STY-173` S3, `STY-110` (D2, D5) |
| 2. Unavailable invitation, email mismatch and lookup failure | Uniform unavailable invitation (`invitation.unavailable`: expired, revoked, used or malformed); verified-email mismatch on OIDC callback (`invitation.email_mismatch`, `STY-110` D7 — token gone from tab memory so recovery requires re-opening the original link, with no sign-in link to misdirect signed-out users into `not_invited`); transient lookup failure (`Try again` while token stays in memory) | `STY-112` (S3, D5), `STY-172` S2, `STY-173` S3, `STY-110` (D7)                 |

Persona owner-answer assumptions relied on: Product Lead A1, A2; Tenant Admin T1, T2, T3;
Viewer V2, V3 (plus the ADR-008/ADR-018 framing and analysis assumptions noted above).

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
  `window.history.replaceState` so it is absent from the URL, router state,
  `history.state` and `sessionStorage` once the route settles, on both first load and an
  in-app hash change; never redeemed merely by opening the link.
- **Settled preview contents (`STY-112` D1, D3, D5; `STY-172` S2)**: organisation name in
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
  therefore tells the user plainly to **re-open the original invitation link** with the
  invited account (the `2A`–`2C` alternatives also include the lead sentence _"This
  sign-in didn't use your invitation."_, which the owner removed from the selected `2S2`
  in _Outcome_ / `STY-112` D6) — offering **no sign-in link or button** for signed-out
  users (clicking sign-in with an unredeemed account would trigger `not_invited`,
  contradicting the guidance) and naming no specific provider (matching `SignInPage`'s
  closed redirect grammar).
- **Voice and vocabulary (`copywriter`, `docs/GLOSSARY.md`)**: plain British English and
  Welsh in sentence case; says **organisation** (naming `Digital Health and Care Wales`)
  in staff-facing copy, reuses `signIn.backToSignIn` (`Back to sign in`) on `ab1` in all
  three designs (and on `ab3` in 2B and 2C), and addresses recovery to `"whoever sent you
the link"` so it fits both Tenant Admin and platform-issued first-Admin invitations;
  zero internal jargon (`tenant`, `OIDC`, `token`, `platform_job`, `401` or raw error
  codes).
- **Nothing written to the public site**: all journeys touch membership onboarding only.

## 1. Invitation preview and acceptance

Nia Pritchard (newly invited Product Lead) opens Gareth Davies's link on desktop and phone
(`ab1`, English; `ab4`, Cymraeg); Gareth Davies (Admin) clicks the link he sent Nia while
already signed in (`ab2`); and Eleri Hughes opens a platform-issued first-Admin link with
no human inviter (`ab3`). All three designs keep `GateCard` (`520px`) inside
`HeaderOnlyShell` and vary how the invitation details, role summary, already-signed-in
notice and platform-issued heading are organised.

| Design                                           | Idea                                                                                                                                                                                                                                                                                                                                                                                                              | Strengths                                                                                                                                                                                                                                                                                                                                            | Risks                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Compact start-card prose + DHCW InsetText** | Closest sibling to `SignInPage` and `RefusalCard`: `Invitation` kicker, organisation heading (`Join Digital Health and Care Wales`), one-sentence inviter line (`Gareth Davies invited you to join as a Product lead.`), DHCW `InsetText` holding the role badge, one-line summary and quiet expiry date, info `Alert` when already signed in, full-width primary CTA, and quiet `Back to roadmaps` link.         | Feels 100% native beside `SignInPage`, `NoOrganisationPage` and `RefusalCard` — zero new layout idioms to learn. Warm, human first impression (`Join Digital Health and Care Wales`). Platform-issued `ab3` drops the inviter sentence cleanly without changing the card's structure. Compact height fits comfortably above the fold on 375px phone. | The offered role appears twice across `ab1`–`ab4` (once in the lead sentence or heading, and again as the badge inside `InsetText`). On `ab2` (already signed in), the info `Alert` sits below the `InsetText`, so an Admin clicking their own link reads the invitation block before seeing `"You're already signed in as Gareth Davies"`.                                                          |
| B. Structured DHCW summary list                  | Uses a GOV.UK/DHCW key-value `<dl>` (`Organisation`, `Invited by`, `Role` + summary, `Expires`) under `"You've been invited to Roadmap Editor"`, omitting `Invited by` cleanly on platform-issued `ab3`. When already signed in (`ab2`), places a yellow `warning` `Alert` at the very top of the card (before the heading) with an inline `Back to roadmaps` link.                                               | Easiest to scan as a consent check — mirrors the Account page's key-value rhythm and separates `Organisation`, `Invited by`, `Role` and `Expires` unambiguously. Top-of-card callout catches an Admin testing their own link immediately before they read further.                                                                                   | Visually taller on 375px phone when summary rows stack vertically (`ab2` scrolls slightly on smaller phones). Yellow `warning` callout departs from `STY-112` D5's calm notice and feels slightly high-temperature for a routine check (`copywriter` rule 2); `"You've been invited to Roadmap Editor"` is less direct than naming DHCW in the `h1`.                                                 |
| C. Guided two-part confirmation card             | Splits `GateCard` into a tinted `--muted` top header band (`Invitation`, org name, role badge and `Invited by Gareth Davies`) over a white lower action area containing the role summary, a `"Before you continue"` two-bullet expectation list (matching email + expiry date), and the primary CTA. When already signed in (`ab2`), pairs the primary CTA with a full-width secondary `Back to roadmaps` button. | Gives the invitation a clear visual identity distinct from generic sign-in cards and front-loads the `"Sign in with the email address this invitation was sent to"` check before the button, helping prevent email-mismatch mistakes. Full-width secondary `Back to roadmaps` button on `ab2` is a generous escape hatch on phone.                   | Introduces a new two-zone split-card variant not used on any other gate page (`SignInPage`, `NoOrganisationPage`, `SignedInPage` are all single-zone padded cards). Pairing two full-width buttons on `ab2` departs from D5's quiet `Back to roadmaps` link and adds vertical weight; the tinted header band sits over a `--muted` page background (same fill token separated only by a 1px border). |

**Recommendation**: **Design 1A** (Compact start-card prose + DHCW `InsetText`), with one
definite add-on from **1B**: when already signed in (`ab2`), place 1A's calm blue `info`
`Alert` at the **top of the card** (above the kicker and heading) so an Admin clicking
their own link immediately sees who is signed in before reading the invitation details,
while keeping 1A's calm `info` tone and quiet `Back to roadmaps` link (`STY-112` D5).

## 2. Unavailable invitation, email mismatch and lookup failure

Nia Pritchard opens a link that lookup refuses with `invitation.unavailable` (`ab1`),
returns from OIDC callback after signing in with the wrong account
(`invitation.email_mismatch`, `ab2`), or hits a transient network error during lookup
while her raw token stays in memory (`ab3`). All three designs keep `GateCard` inside
`HeaderOnlyShell`, never echo the expected email or raw error codes, reuse
`signIn.backToSignIn` (`Back to sign in`) on `ab1` (and on `ab3` in 2B and 2C; 2A's
`ab3` keeps `SessionCheckFailed`'s single `Try again` button), and deliberately omit any
sign-in link or button on `ab2` for signed-out users (since signing in normally without a
token triggers `not_invited`; a signed-in colleague still sees `Back to roadmaps` via
`SignInPage`'s `BackToRoadmaps` helper).

| Design                                                        | Idea                                                                                                                                                                                                                                                                                                                                | Strengths                                                                                                                                                                                           | Risks                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. Direct sibling of RefusalCard**                          | Follows `RefusalCard` (`sign-in-page.tsx`) and `SessionCheckFailed`: kicker (`Invitation unavailable` / `Wrong account`, matching `not_invited`), `h1`, one concise paragraph, and `Back to sign in` on `ab1` (none on `ab2`); `ab3` matches `SessionCheckFailed`'s icon + `Try again` card.                                        | Closest match to `You haven't been invited`, `Your account has been disabled` and `Couldn't check your sign-in`. Shortest copy, calm tone, and straightforward to build by extending `RefusalCard`. | On `ab2` (email mismatch), putting the two recovery steps inside a single prose paragraph is easier to skim past than a structured callout, so a hurried user may miss that they need to leave this tab and re-open their original link.                                                               |
| B. Icon-led status cards with InsetText next steps            | Uses a calm 24px Lucide icon beside `h1` (matching `SessionCheckFailed` and `SignedInPage`) and separates _what happened_ from _what to do next_ via DHCW `InsetText` — including a numbered 2-step recovery list on `ab2` (`1. Open the original invitation link…`, `2. Sign in with the account for the invited email address.`). | Makes the non-obvious recovery path on `ab2` (`re-open the original link` rather than looking for a Retry button) crystal clear at a glance, and reuses `InsetText` coherently with Design 1A.      | Slightly more vertical chrome on `ab1` (`InsetText` wrapping a single sentence `"Ask whoever sent you the link…"` is heavier than 2A's prose paragraph). Uses heading icons on refusal cards where `RefusalCard` uses a kicker (`not_invited`) or plain heading (`person_disabled`, `entra_required`). |
| C. Alert-accented recovery cards with secondary action button | Uses a full-width secondary `Back to sign in` button on `ab1` (matching `NoOrganisationPage`), highlights `"This sign-in didn't use your invitation"` in a blue `Alert` box on `ab2` (no sign-in button), and uses `ProvidersUnavailable`'s red inline `Alert` with embedded `Try again` button on `ab3`.                           | Strong visual framing on `ab2` via the bordered `Alert` box and a larger tap target on `ab1` on phone.                                                                                              | Full-width `Back to sign in` button on `ab1` gives strong prominence to a fallback that does not help an uninvited user get a new link. Red `Alert` box on `ab3` feels hotter than `SessionCheckFailed`'s calm `Try again` card (`copywriter` rule 2).                                                 |

**Recommendation**: **Design 2A** (Direct sibling of `RefusalCard` and
`SessionCheckFailed`) as the primary design across all three error states, with one
definite add-on from **2B**: adopt 2B's `InsetText` numbered 2-step recovery block on
`email_mismatch` (`ab2`) alone. That keeps `ab1` and `ab3` completely aligned with
`STY-109`'s existing refusal and check-failed cards while making the off-page recovery
steps unmistakable on `ab2` (with a `STY-112` component test asserting `ab2` renders no
sign-in link for signed-out users).

## Decisions needed

Each row asks one owner decision needed before grilling `STY-112` (and aligned `STY-110`
details) to `Proposed`. (`STY-112` Q1, `STY-112` Q2 and `STY-110` Q3 were settled in
Step 1 grilling and recorded in `STY-112` D5 and `STY-110` D7.)

| #   | Decision                                                                                                                                                                                                                                                                                                    | Options                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Journey 1 — Invitation preview card structure** (`STY-112` S1, D5)                                                                                                                                                                                                                                        | **(a) Design 1A — Compact start-card prose + DHCW `InsetText` (recommended)**; (b) Design 1B — Structured DHCW summary list (`<dl>`); (c) Design 1C — Guided two-part confirmation card                                                                                                                                                                                                                                                                          |
| 2   | **Already-signed-in notice placement & chrome on `ab2`** (`STY-112` D5 settled a calm notice + `Back to roadmaps` link)                                                                                                                                                                                     | **(a) Calm blue `info` `Alert` at the top of the card + quiet `Back to roadmaps` link (recommended — matches D5)**; (b) Calm blue `info` `Alert` above the button (as drawn in `1A2`) + quiet `Back to roadmaps` link; (c) Top-of-card yellow `warning` `Alert` (as drawn in `1B2`; departs from D5's calm tone); (d) Info `Alert` + full-width secondary `Back to roadmaps` button (as drawn in `1C2`; departs from D5's link)                                  |
| 3   | **Journey 2 — Error & recovery card pattern** (`STY-112` S3, `STY-110` D7; all options omit any sign-in action on `ab2` for signed-out users)                                                                                                                                                               | **(a) Design 2A with 2B's `InsetText` 2-step recovery on `ab2` (recommended)**; (b) Design 2A verbatim across all three states; (c) Design 2B across all three states; (d) Design 2C (alert-accented cards + secondary button on `ab1`)                                                                                                                                                                                                                          |
| 4   | **Departure from `STY-112` S3 wording on `unavailable`** (`STY-112` S3 says _"ask their organisation's Admin for a new link"_; the `email_mismatch` re-open wording is already settled by `STY-110` D7 / `STY-112` D5)                                                                                      | **(a) Record a `STY-112` Decision refining `unavailable` copy to _"Ask whoever sent you the link to send a new one"_ so it also fits a platform-issued first Admin who has no organisation Admin yet (recommended)**; (b) Keep _"Ask an admin at your organisation for a new link"_ on `unavailable`                                                                                                                                                             |
| 5   | **Lookup payload shape in `STY-172` S2 for platform-issued invitations and role summaries** (contract gaps surfaced by trace: `STY-112` D5 needs bilingual platform-issued wording and `account.roles.*.summary`, which requires the role's system key per `STY-109` D19)                                   | **(a) Return structured `invitedByKind: "person" \| "platform_job"`, `invitedByDisplayName: string \| null`, and `role: { id, name, systemKey: string \| null }` on lookup so the editor localises platform-issued copy in English/Welsh and looks up shipped-role summaries (showing no summary for custom roles) (recommended)**; (b) Return flat English-only inviter and role name strings (would prevent Welsh platform wording and shipped-role summaries) |
| 6   | **Callback check precedence in `STY-110` D7** (surfaced by threat review: if an invitation is revoked/expired during the 10-minute OIDC transaction and the user also picks the wrong account, check order decides which code returns; `2S2` omits any caveated lead sentence per _Outcome_ / `STY-112` D6) | **(a) `invitation.unavailable` takes precedence — return `invitation.email_mismatch` only after availability checks pass at callback, backed by an integration test, so `2S2` never tells a user to re-open a link that is already dead (recommended)**; (b) Check verified email before availability (a user whose link expired or was revoked mid-sign-in would hit `2S1` only after re-opening the link)                                                      |
| 7   | **Callback refusal routing (`STY-173` S3, `STY-112` S3)**                                                                                                                                                                                                                                                   | **(a) Extend `SignInErrorCode` (`auth.py`) with `invitation_unavailable` and `invitation_email_mismatch` redirecting to `/#/sign-in?error=<code>`, reusing `SignInPage`'s `RefusalCard` + `BackToRoadmaps` while suppressing `RefusalCard`'s `Back to sign in` link for `invitation_email_mismatch` (recommended)**; (b) Add separate invitation-specific callback error routes outside `/#/sign-in`                                                             |
| 8   | **OIDC `sign_in_cancelled` / `sign_in_failed` copy during redemption** (`STY-112` S3)                                                                                                                                                                                                                       | **(a) Reuse `SignInPage`'s existing inline `DismissibleNotice` (`signIn.cancelled`, `signIn.failed`) (recommended)**; (b) Add redemption-specific cancel/failure copy reminding the user to re-open their original invitation link (since the token no longer lives in tab memory)                                                                                                                                                                               |
| 9   | **Missing token on `/#/invitations/accept` (including after browser refresh once stripped)** (trade-off: a backgrounded phone tab reloading a stripped URL loses its in-memory token even though the invitation link is still valid)                                                                        | **(a) Show distinct calm copy when no token is present — _"Open the invitation link from your message again"_ (with `Back to sign in`) — so a refreshed tab doesn't send the user to ask for a new link unnecessarily (recommended)**; (b) Reuse the `invitation.unavailable` screen for missing tokens too (simpler, but tells a user who refreshed the page that their valid link can't be used)                                                               |
| 10  | **Already-signed-in user with tab-held pending edits (in-app hash paste)**                                                                                                                                                                                                                                  | **(a) Confirm discarding tab-held pending edits via `AlertDialog` before starting `purpose=redeem`, matching `STY-109` D10's Sign out question (recommended)**; (b) Navigate to OIDC immediately, discarding tab-held edits without prompting                                                                                                                                                                                                                    |
| 11  | **Long Welsh primary button wrapping at 375px** (`ADR-008`, observed in `ab4`: `"Derbyn a mewngofnodi gyda Google"` fits tightly inside `Button`'s `whitespace-nowrap` at 375px, while future `"Derbyn a mewngofnodi gyda Microsoft"` in `EPC-028` is 3 characters wider and will clip)                     | **(a) Allow wrapping on the full-width accept button (`h-auto min-h-10 py-2 whitespace-normal text-center`) in `STY-112` so Google, Microsoft and Welsh labels never overflow at 375px (recommended)**; (b) Keep `whitespace-nowrap` and shorten the Welsh CTA when Microsoft launches in `EPC-028`                                                                                                                                                              |

## Outcome

On 2026-12-10, the owner selected the designs across both journeys, and the prototype page
was updated to lead each journey with the settled design (`1S` and `2S`) alongside the
original comparison alternatives (`A`, `B`, `C`), with 4-character screen codes
(`<journey><design><screen><D|M>`) on every frame:

- **Journey 1 — Design `1B` with a concise heading (`1S1`–`1S4`):** structured DHCW
  summary list (`<dl>` with `Organisation`, `Invited by` omitted cleanly on
  platform-issued `1S3`, `Role` badge + one-line summary, and `Expires`) under a
  single-line `"You've been invited"` heading across all English `1S` screens
  (`"Rydych wedi cael gwahoddiad"` on Welsh `1S4`, removing `"to Roadmap Editor"` /
  repeating the organisation and role so the title stays on one row), with the
  top-of-card warning callout and inline `Back to roadmaps` link when already signed in
  (`1S2` / `1B2`, amending `STY-112` D5's calm-notice tone to `1B`'s top warning
  callout).
- **Journey 2 — Design `2B` (icons and heading format) with two refinements (`2S1`–`2S3`):**
  - **Unavailable invitation (`2S1`):** `2B`'s mail-x icon and heading paired with `2A`'s
    concise prose (_"The link may have expired, been cancelled or already been used. Ask
    whoever sent you the link to send a new one."_) and **no `InsetText` formatting**,
    followed by `Back to sign in`.
  - **Verified-email mismatch (`2S2`):** `2B`'s user-x icon, heading and `InsetText`
    2-step recovery list, **removing** the lead sentence _"This sign-in didn't use your
    invitation."_ (and keeping no sign-in link for signed-out users). Removing that lead
    sentence strengthens Decision #6(a) (`invitation.unavailable` taking precedence at
    callback so `2S2` never directs a user to re-open a dead link).
  - **Transient lookup failure (`2S3`):** `2B` as drawn (`CircleAlertIcon`,
    `"Couldn't check your invitation"`, `"Try again"`, `"Back to sign in"`).

| Decisions  | Where they landed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 2, 3, 4 | Settled in [STY-112](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md#decisions) (`D6`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 5, 6, 7    | Settled in [STY-110](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions) (`D10`–`D11`, amended in `D16`) and [STY-112](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md#decisions) (`D8`, amended in `D9`–`D10`; callback query codes on `/#/sign-in?error=<code>` use `snake_case` `SignInErrorCode` values `invitation_unavailable`, `invitation_email_mismatch`, `invitation_sign_in_cancelled` and `invitation_sign_in_failed`, while HTTP lookup uses dotted `invitation.unavailable`) |
| 8–11       | Settled in [STY-112](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md#decisions) (`D10`–`D13`) and [STY-110](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions) (`D16`, narrowed redemption cancel/failure codes)                                                                                                                                                                                                                                                                          |

## Not yet drawn

- **Additional Welsh frames**: already-signed-in (`1S2`), platform-issued (`1S3`), and all
  Journey 2 error screens (`2S1`–`2S3`);
  full Welsh length verification and `cy.ts` catalogue parity were done in `STY-112` (with
  fluent Welsh speaker review before launch per `ADR-008`).
- **Dark theme artboards**: every frame uses `apps/editor/src/styles/globals.css` semantic
  tokens (zero hardcoded colours), so `.dark` carries over automatically; `STY-112`'s
  dark-theme captures verified it (`screenshots.md`).
- **Viewer-role preview**: shares the exact layout of `ab1`, swapping the badge and summary
  to `Viewer` (`account.roles.viewer.name` / `.summary`).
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
  helper (`sign-in-page.tsx:309-320`) renders `Back to roadmaps` whenever
  `state.status === "connected"` (still with no `Back to sign in` link on `ab2`).
- **Discard-changes confirmation `AlertDialog`** (`STY-112` D12) and **missing-token
  refreshed-page screen** (`STY-112` D11).
- **Redemption `invitation_sign_in_cancelled` / `invitation_sign_in_failed` screens**
  (`STY-110` D16, `STY-112` D10): reuse the calm **"Open your invitation link again"**
  recovery card with no regular sign-in buttons (`Back to sign in` only when signed out;
  `BackToRoadmaps` when signed in).

## What does not change

- **Google Sheets mode (`VITE_DATA_SOURCE=sheets` or unset)**: shows no invitation
  acceptance page or copy; the route answers "Page not found".
- **Existing API-mode sign-in, refusals (`not_invited`, `person_disabled`,
  `entra_required`), `NoOrganisationPage`, `SignedInPage`, `AccountPage` and session
  warnings**: unchanged, except adding the new invitation callback refusal codes in
  `STY-112` (`D8`, `D10`), aligning `BackToRoadmaps` for 0-membership users and
  tightening `account.roles.viewer.summary` (`D7`, `D16`).
- **Authenticated workspace shell (`AppShell`, sidebar, header, footer, phase banner)**:
  unchanged.
- **Public site (`apps/public-site/`)**: untouched.

## Related

- [STY-112: Editor invitation acceptance and redemption flow](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md)
- [STY-110: Invitation create, list, revoke, lookup and OIDC redemption API](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md)
- [EPC-025: Tenant members and invitations](../backlog/EPC-025-tenant-members-and-invitations/README.md)
- [Tenant user management slice](../backlog/_archive/slices/tenant-user-management.md)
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
