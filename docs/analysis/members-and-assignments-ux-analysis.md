# Members, invitations and roadmap assignments — UX analysis

- **Date**: 2026-12-10
- **Question**: how should the Roadmap Editor's API-mode `Members` page (`/$tenantSlug/members`)
  and `Roadmap detail` page (`/$tenantSlug/roadmaps/$roadmapId`) present tenant member
  management, one-time invitation link hand-offs, roadmap assignments (distinct from the
  public free-text _Product lead_), co-lead/self-unassign controls and quiet read-only cues
  across `STY-113`, `STY-168` and `STY-169` — and should `STY-169` stay separate or fold
  into `STY-168`?
- **Scope**: `STY-113` (`EPC-025` Members & invitations), `STY-168` (`EPC-027` Roadmap
  detail assignments, co-lead/self-unassign, mid-edit `403` recovery and quiet read-only
  cue) and `STY-169` (`EPC-027` Members-page roadmap assignments) in one shared DHCW
  sample world, grounded in `ADR-018`, `ADR-019`, `STY-108`/`STY-109`'s settled shell
  (`Members` utility link directly beneath `Families, categories and organisations`,
  `STY-113` D3), and the owner's Step 1 answers (`STY-113` D5, `STY-168` D2). Base
  `770af05c`. Only documents and one prototype page were added; no application code was
  changed. The prototype uses `mock.css`'s workspace sidebar shell (`.ab.wide`,
  `.dev.wide`), `CHO-100`'s compact assembler and `apps/editor/src/styles/globals.css`
  semantic tokens, verified against live API-mode captures.
- **Prototypes**: one self-contained page of **frames**,
  [`members-and-assignments-ux-prototypes.html`](members-and-assignments-ux-analysis/members-and-assignments-ux-prototypes.html).
  The frames shape fits because every decision is about screen structure, information
  hierarchy, separating _Assigned lead_ from public _Product lead_, quiet read-only cues
  and whether Members-page assignment controls earn their own story rather than fine
  keyboard/touch editing inside a single control. Nine designs across three journeys (3, 3
  and 3), **38 desktop-and-phone artboards** (`76` frames) in total, each frame stamped
  with its automatic `<journey><design><screen><D|M>` screen code (`1A1D`–`3C4M`; e.g.
  `1B4` for an artboard, `1B4M` for its phone frame).
- **Sample world**: invented for Thursday 10 December 2026 (`10 Rhagfyr 2026`), extending
  the DHCW cast from
  [API-mode sign-in and Account UX analysis](api-sign-in-and-account-ux-analysis.md).
  Tenant: `Digital Health and Care Wales` (slug `dhcw`; Welsh
  `Iechyd a Gofal Digidol Cymru`). Six active roadmaps (`1 not published`) across three
  families — **Citizen Services** (`NHS Wales App` Live, public free-text Product lead
  `Citizen Services team` [planted mismatch against assigned leads], assigned to Carys
  Evans & Rhys Pritchard; `Patient messaging` Beta · Not published, assigned to Carys
  Evans), **Medicines & Diagnostics** (`Electronic prescribing` Live, assigned to Rhys
  Pritchard; `Pathology results` Beta, public free-text Product lead `Diagnostics
programme`, **0 assigned leads** [planted empty-leads case]), and **Single Record**
  (`Shared care record` Live, assigned to Carys Evans; `Community nursing notes`
  Discovery, public free-text Product lead `Community Services`, **0 assigned
  leads**). Six active members sorted alphabetically
  (`2 Admins, 3 Product leads, 1 Viewer`, **5 active assignments**): **Bethan Hughes**
  (Admin, last signed in `9 December 2026`), **Carys Evans** (Product lead, `10 December
2026`, 3 roadmaps), **Gareth Davies** (Admin, `10 December 2026`), **Huw Owen** (Viewer,
  `18 November 2026`, 0 assignments — role changes off `roadmaps:edit` soft-end active
  assignments in the same transaction under amended `ADR-019` Option 15), **Nia Williams** (newly joined Product
  lead, `10 December 2026`, **0 roadmaps** — planted `"Not leading any roadmaps yet"` cue
  per `STY-169` D1) and **Rhys Pritchard** (Product lead, `4 December 2026`, 2 roadmaps).
  Sole-Admin last-admin guard moment (`1C2`) shows 5 active members (`1 Admin, 3
Product leads, 1 Viewer`, Bethan Hughes previously removed). Pending invitations (Admin
  only): active pending (`owen.thomas@wales.nhs.uk`, Product lead, expires `14 December
2026`, and newly invited `sian.morgan@wales.nhs.uk`, Product lead, expires `17 December
2026`, link using `STY-112` D5's `/#/invitations/accept?token=…` shape with signed
  ready-to-paste message), a recently expired unredeemed row (`rhian.jones@wales.nhs.uk`,
  Product lead, `Expired 8 December 2026`, shown inline for up to 30 days with `Re-invite`
  and `Dismiss` in `2A3`), a platform-issued pending Admin row
  (`eleri.hughes@wales.nhs.uk`, `Issued by a platform administrator · Expires 16 December
2026`, no `Revoke`/`Dismiss` in `2A3`), `0` in the omitted state with `"No pending
invitations"` folded into the Admin summary line (`2A6`) and the confirmed-empty box
  (`2B3`), and an independent retryable failed-load alert (`2B4`) that never claims `0`. On `NHS Wales App`,
  Carys holds `2 unpublished changes` (`Hospital appointment reminders` and `Repeat
prescription status updates`, both marked `Changed` with the shipped `Publish` /
  `Discard` bar) during the self-unassign (`3A3`) and mid-edit `403` (`3A6`, `3C3`)
  moments. Welsh check (`1C3`, drawn with 1C's cards on desktop and phone) reuses
  `apps/editor/src/i18n/locales/cy.ts` verbatim (`Iechyd a Gofal Digidol Cymru`, `Golygydd
Mapiau Trywydd`, `Mapiau Trywydd`, `Sefydliad`, `Chwilio`, `Pob map trywydd`, `Cau
popeth`, `Teuluoedd, categorïau a sefydliadau`, `Adnewyddu`, `Heb ei gyhoeddi`,
  `Gweinyddwr`, `Arweinydd cynnyrch`, `Gwyliwr`) plus **draft Welsh** for prototype
  measurement (`Aelodau`, `Pobl yn eich sefydliad a'r mapiau trywydd y maent yn eu
harwain.`, `6 aelod`, `Mapiau trywydd:`, `Pob map trywydd (Gweinyddwr)`, `Darllen yn
unig`, `Dim mapiau trywydd wedi'u neilltuo eto`, `(chi)`).

## Settled design

_Settled 2026-12-10; see [Outcome](#outcome) for the decision table. Rejected options stay
below._

- **Members directory (`1B`, `STY-113` + `STY-169`)**: 5-column desktop table (3 for
  non-Admins; stacked phone cards, and for an Admin wherever the table's tags would wrap,
  `DEF-083`; `Assigned roadmaps` added in `STY-169` with plain links
  and `"Show all N"` after 3; Admin-only `"Account disabled"` badge; no role chips);
  `Manage` opens a `512px` right panel (`SidePanel`, phone sheet)
  with pinned `Save changes` / `Cancel`, family-grouped filterable checklist (`>= 8`
  active roadmaps), hidden checklist with inline warning when leaving `roadmaps:edit` (and
  self-demotion guard), sole-Admin guard (`1C2`), and secondary `Remove member` → red
  `AlertDialog` (`"can no longer be published"`).
- **Invitations (`2A` hybrid, `STY-110`/`112`/`113`)**: `512px` right Invite panel
  validating provider domains via `GET /api/v1/auth/providers`, single-role radios
  (`Product lead`, `Viewer`, `Admin`), duplicate refusal and active-member warning, Step 2
  one-time link and signed ready-to-paste message (English default and
  `"Bilingual (Welsh & English)"` checkbox) with `disablePointerDismissal`;
  `Pending invitations` shown above `Members` when `> 0` (`Re-invite`, `Revoke`, 30-day
  `Expired` rows, platform rows without `Revoke`/`Dismiss`, retryable load error; folded
  into summary when `0`).
- **Roadmap detail assignments & read-only cues (`3A` hybrid, `STY-168` / `ADR-019`)**:
  inline `Assigned leads` row (capped at 3 via `formatNameList`) and `Assigned leads (n)`
  in `More ▾`, **Manage** from STY-306 (`canManageLeads`), opening a `512px` right panel with immediate writes,
  native `<select>` (`"Choose a product lead"` placeholder) and pinned `Done`;
  `"Public product lead"` label in both modes; role-aware quiet read-only cues; Admin
  (`"can no longer be published"`) vs self-unassign (`"discards them"`, last-lead notice);
  mid-edit `403` recovery via `PublishOutcomeNotice` / `PublishedStateNotice` with a
  Discard-only `PendingBar`; leaving `roadmaps:edit` soft-ends assignments in-tx.
- **Decisions live in**: `STY-110`–`113`, `STY-167`–`169` and `ADR-019`.

## Readers and where they are

Three internal NHS Wales personas share these two screens (DHCW first; nothing one tenant
holds is visible to another, `ADR-015`):

- **Tenant Admin** ([tenant-admin.md](../backlog/personas/tenant-admin.md)): typically a
  dual-hatted senior Product Lead or delivery manager doing occasional, bursty access
  housekeeping (~15–30 minutes a month; T1, T2). Desktop-primary with phone supported for
  urgent revocations and leaver removals (T2). Needs to invite colleagues and hand off a
  one-time link (plus an optional ready-to-paste message stating the 7-day expiry and
  invited email; T3), assign roadmaps cleanly once a new Product Lead joins, change roles
  or remove leavers without accidental lock-out (`ADR-019` Option 10), and see who leads a
  roadmap before stepping in with `roadmaps:edit-any` (T4).
- **Product Lead** ([product-lead.md](../backlog/personas/product-lead.md)): spends ~30
  minutes a week updating public roadmaps (A1), desktop-primary with phone for quick
  checks (A2). Leads one or more products, often with co-leads (A12). Needs to add
  eligible co-leads and step off a roadmap cleanly (`ADR-019` Options 7, 16), never
  confuse edit-access _Assigned leads_ with the public free-text _Product lead_, and read
  unassigned peer roadmaps calmly knowing who can add them as a co-lead (A15).
- **Viewer** ([viewer.md](../backlog/personas/viewer.md)): visits occasionally, often from
  a shared roadmap link before a governance or communications review (V1, V2),
  desktop-primary with phone supported. Checks who leads each product on `Roadmap detail`
  and `Members` without seeing emails, last sign-in times, pending invitations, dormant
  assignments or noisy disabled edit buttons (V1, V3, `ADR-019` Option 9).

Every screen holds English and Welsh copy (`ADR-008`), keeping `Mapiau Trywydd` on one
line at 375px (`1C3`).

## Journeys covered

| Group                                                                    | Journeys                                                                                                                                                                                                                                                                                                                                                                                                                                    | Stories                                                                                                  |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1. Members directory, member management and roadmap assignments          | Admin directory (names, roles, emails, last sign-in, assigned roadmaps, newly joined Product Lead cue); role change (soft-ending active assignments in the same transaction when leaving `roadmaps:edit`), roadmap assign/unassign, member removal confirmation, last-admin guard; calm read-only directory; Welsh check                                                                                                                    | `STY-178` S1, `STY-113` (S3, S4, D1, D3, D4, D6), `STY-182` S1, `STY-169` (S2–S3, D1–D3), `STY-168` (D3) |
| 2. Inviting a member, one-time link hand-off and pending invitations     | Invite by work email (with provider-configured domain validation, e.g. `@wales.nhs.uk`) + single role (no provider selector while one provider is enabled, `STY-113` D5); duplicate pending email refusal; one-time link hand-off (`Copy link` primary + selectable field + visible signed ready-to-paste message); pending & 30-day expired rows (`Re-invite`, `Revoke`, `Dismiss`, platform-issued rows), folded zero state & failed load | `STY-179` S2, `STY-113` (S3, S4, D1, D4, D5, D6), `STY-110` (D8)                                         |
| 3. Roadmap detail: assigned leads, co-lead/self-unassign & read-only cue | Separating _Assigned leads_ from `"Public product lead"` (both modes); quiet inline row + `More ▾` entry opening `512px` right-hand side panel; Admin assign/unassign (including zero leads); assigned Product Lead co-lead add & self-unassign (clearing local edits with plain wording, `STY-168` D2); role-aware quiet `!canEdit` cues; minimal mid-edit `403` recovery                                                                  | `STY-180` S1, `STY-181` S3, `STY-168` (S2, S4, D1–D4), `STY-167` (D2), `STY-111` (D3)                    |

Persona assumptions relied on: Tenant Admin T1, T2, T3, T4; Product Lead A1, A2, A12, A15;
Viewer V1, V2, V3.

**Excluded** (and why):

- **Invitation acceptance & OIDC redemption (`STY-112`)**: covered separately in Prototype 1
  (`invitation-acceptance-ux-analysis`, header-only gate shell).
- **Assigned-roadmaps visibility on `RoadmapsPage` and `AccountPage`**
  was deferred by the owner on 2026-12-09 and later split into `STY-196`, `STY-197`
  and `STY-170` (see the [assigned-roadmaps analysis](assigned-roadmaps-visibility-ux-analysis.md#outcome)).
- **Pre-assigning roadmaps at invite time**: excluded (`STY-110` D6, `STY-169` D1 — two-step
  invite then assign).
- **Six-monthly member access review (`STY-114`) and ask-for-access (`STY-094`)**: later
  `EPC-025` stories (the Admin `Last sign-in` column leaves clean room for `STY-114`).
- **Multi-tenant organisation switching (`EPC-030`)**, **live server scratch / shared draft
  vs publish** and **retired roadmaps (`STY-048`)**: later epics/stories.
- **Google Sheets mode** and **public site (`apps/public-site/`)**: untouched.

## What every design shares

- **Settled API-mode shell (`STY-108` / `STY-109` Design 1A, `STY-113` D3)**: navy sidebar
  (`256px`) with quiet `Organisation / Digital Health and Care Wales` band, top-right
  `English` + named Account button (`32px` icon-only on phone), and the new **`Members`**
  utility link directly beneath `Families, categories and organisations` (`Aelodau` beneath
  `Teuluoedd, categorïau a sefydliadau` in Welsh).
- **DHCW visual system (`ADR-010`)**: semantic tokens from `globals.css` only (carrying
  over to dark theme automatically), square bordered cards/tables, centred `AlertDialog`
  for destructive confirmations (no corner `×`, red `.btn.dg` reserved strictly for
  destructive confirm actions), and calm secondary actions on resting pages.
- **Voice, shipped strings and zero jargon (`copywriter`, `docs/GLOSSARY.md`, `STY-168`
  D2)**: plain British English in sentence case. Shipped role summaries from
  `apps/editor/src/i18n/locales/en.ts` (`325–340`) and shipped `Publish` / `Discard`
  pending-bar labels (`pending-bar.tsx`) are reused verbatim across every model. UI copy
  says **"organisation"** (or names **Digital Health and Care Wales**) and **"unpublished
  changes"** — never `"server scratch"`, `"raw links aren't stored"`, `"OIDC"`, `"token
hash"`, `"403"`, `"authz.forbidden"`, `"RLS"` or `"tenantSlug"`.
- **Strict permission scoping (`ADR-019` Options 7, 9, 10, 15, 16)**:
  - Non-Admins (`!members:manage`) never see emails, last sign-in dates, pending
    invitations, dormant assignments or admin controls.
  - Only `roadmaps:edit` members appear in lead-assignment pickers (never Admins or
    Viewers); assigned Product Leads can add co-leads and unassign themselves, never
    unassign another lead.
  - Read-only cues match what each caller can actually ask for: a Viewer (`3A4`) is
    directed to an admin only (an assigned lead cannot promote a Viewer to Product lead),
    whereas an unassigned Product Lead (`3C3`, `3C4`) is directed to an assigned
    lead or an admin.
  - Sole-Admin guard blocks demotion or self-removal with plain guidance advising two
    Admins (`1C2`).
  - Invite form holds a single-role picker (`STY-113` D1) and hides sign-in provider while
    only one provider is enabled (`STY-113` D5).
- **Immediate access writes, nothing published to the public site**: every invite, revoke,
  role change, removal and roadmap assignment takes effect immediately as an access change
  and never modifies public roadmap content or the public free-text `"Product lead"` field.

## 1. Members directory, member management and roadmap assignments

Gareth Davies (Admin) opens `/#/dhcw/members` to review DHCW's 6 members, notice newly
joined Product Lead **Nia Williams** (`0 roadmaps`), optionally clear demoted Viewer **Huw
Owen's** dormant assignment, change roles or remove leavers. Carys Evans (Product lead) and
Huw Owen (Viewer) open the same URL to see who is in DHCW and who leads each product
without emails, last sign-in dates, pending invitations or admin buttons. Designs **1A**
and **1B** include full interactive Members-page assignment controls (`STY-169`); Design
**1C** keeps `Members` display-only for assignments to let the owner judge whether
`STY-169` stays separate or folds into `STY-168`.

| Design                                                                              | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Strengths                                                                                                                                                                                                                                                                                                                                                   | Risks                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A. Inline expandable member cards (matching `FamiliesPage`)                         | Stacked DHCW bordered cards with role filter chips (`All (6)`, `Admins (2)`, `Product leads (3)`, `Viewers (1)`). Clicking `Manage` or Nia's `Assign roadmaps` expands an inline form inside that card (one open at a time, mirroring `ChangeFamilyForm`) with a single `Save changes` button covering role and roadmap checklist, plus `Remove member`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Matches `FamiliesPage`'s exact interaction idiom; zero overlay scrims; works identically on desktop and phone. Nia's blue-bordered cue and primary `Assign roadmaps` button make the two-step invite→assign follow-up unmistakable.                                                                                                                         | Tall page once an organisation grows past ~15 members (each card takes ~110px vertically); role + 6-roadmap checklist expanded inline pushes lower members far down on phone.                                      |
| **B. Scannable member table with `Manage member` side panel (`1B1`–`1B7`, agreed)** | Desktop shows a clean 5-column table (`Member`, `Role`, `Assigned roadmaps`, `Last sign-in`, `Actions`; 3 columns for non-Admins, `1B7`) collapsing to stacked cards on 375px phone, with plain roadmap links (no `Not published` tag), inline `"Show all N"` truncation after 3 roadmaps (`1B3`) and a consistent `Manage` button on every row (`1B1`). Clicking `Manage` opens a `512px` right-hand dialog (`DialogContent position="right"`, bottom sheet on phone) with pinned header and `Save changes` / `Cancel` footer, family-grouped roadmap checklist (`1B2`), `"Filter roadmaps"` + bounded scroll box at 30+ roadmaps (`1B4`; threshold amended to `>= 8` active roadmaps in `STY-169` D9), hidden checklist + quiet note for Viewers/Admins (`1B5`; no dormant rows after the `ADR-019` Option 15 amendment, plus a one-line inline note when changing an assigned Product Lead's role), and calm secondary `Remove member` opening the red `AlertDialog` (`1B6`). | Most scannable layout on desktop (fits all 6 members cleanly above the fold while keeping `Last sign-in` aligned in one column for future `STY-114` six-monthly access reviews). Unified pinned `Save changes` / `Cancel` footer matches `FormDialog`; bounded filterable checklist scales cleanly to 30+ roadmaps while keeping `Remove member` reachable. | Slightly heavier UI surface than `1C` (introduces a member side panel, justifying keeping `STY-169` as its own follow-on story after `STY-113` and `STY-168`).                                                     |
| C. Lightweight directory — read-only links, assign on `Roadmap detail` (`STY-168`)  | `Members` handles roles and removals (`Change role` / `Remove` per card) and shows each Product Lead's assigned roadmaps as read-only links only. Nia's cue links out (`Assign from a roadmap →`) and Huw's dormant note links out (`Clear on roadmap →`, reaching `Community nursing notes` in `3A5`). Also shows sole-Admin guard (`1C2`) and Welsh card width check (`1C3`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Simplest `Members` page and single place to learn assignment editing; makes `STY-169` small enough to fold into `STY-168` (or a small read-only extension to `STY-113`) provided `Roadmap detail` also carries Admin dormant cleanup (`3A5`). Zero duplicate assignment pickers across two screens.                                                         | When onboarding a new Product Lead who will lead 2–3 roadmaps (like Nia), the Admin has to visit 2–3 separate roadmap pages in turn instead of ticking them in one place right after they accept their invitation. |

**Selected for Journey 1 (owner grilling, 2026-12-10; recorded in `STY-113` D6, `STY-169` D2–D3)**: **Design `1B`** (`1B1`–`1B7`) —
keeping **`STY-169` separate** after `STY-113` and `STY-168` — with no `Not published` tag
on Members roadmap links, inline `"Show all N"` truncation after 3 roadmaps (`1B3`),
consistent `Manage` button on every row (`1B1`), no ellipsis on action buttons (`Remove
member`), calm secondary `Remove member` in the panel opening the solid-red
`AlertDialog` (`1B6`), unified `Save changes` / `Cancel` in the pinned `DialogFooter`
(`1B2`, `1B4`, `1B5`), roadmap picker hidden with a quiet explanation for Viewers/Admins
(`1B5`; no dormant `Clear` rows because role changes leaving `roadmaps:edit` soft-end
assignments in the same transaction under amended `ADR-019` Option 15, with a one-line
inline note when changing an assigned Product Lead's role), no role filter chips in
`STY-113`, and family-grouped bounded filterable checklist for 30+ roadmaps (`1B4`;
threshold amended to `>= 8` active roadmaps in `STY-169` D9).
Borrows `1C`'s sole-Admin last-admin guard (`1C2`).

## 2. Inviting a member, one-time link hand-off and pending invitations

Gareth Davies invites `sian.morgan@wales.nhs.uk` as a **Product lead** (single-role picker
per `STY-113` D1; no provider selector while one provider is enabled per `STY-113` D5),
copies the one-time link or optional ready-to-paste message snippet (`tenant-admin.md` T3),
spots a duplicate pending email (`owen.thomas@wales.nhs.uk`, `STY-110` D8), handles an
empty list or failed read cleanly, and revokes an unredeemed invitation. Non-Admins never
see any part of this journey.

| Design                                                                                                         | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Strengths                                                                                                                                                                                                                                                                                                                                                                                                                                        | Risks                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Right-hand Invite side panel + `Pending invitations` section above Members (`2A1`–`2A6`, agreed hybrid)** | `+ Invite a member` opens a `512px` right-hand `DialogContent position="right"` (bottom sheet on phone, pinned header/footer, matching `1B`'s `Manage member`): Step 1 (`2A1`) holds work email with provider-configured domain hint/validation (`@wales.nhs.uk` in production via `GET /api/v1/auth/providers`, `*.example` in `local_mock`) + single-role radio cards with tightened Viewer summary; Step 2 (`2A2`, `disablePointerDismissal`) shows `"Invitation created"` with primary `Copy link`, selectable URL field, 7-day / email-bound banner, and a visible ready-to-paste message signed with the Admin's display name (`Copy message`, no toggles). `Pending invitations` sits above `Members` whenever `count > 0` (`2A3`) with active pending rows (`Re-invite` → confirm `AlertDialog` `2A4` → atomic reissue to Step 2; `Revoke` → red `AlertDialog` `2A5`), 30-day expired unredeemed rows (`Expired` badge, one-click `Re-invite` straight to Step 2, one-click `Dismiss`), and platform-issued rows (`Issued by a platform administrator`, no `Revoke`/`Dismiss`). Omitted when `0`, folding `"No pending invitations"` into the Admin summary line (`2A6`). | Unified `512px` right-hand drawer idiom across both `Manage` and `Invite` on `Members` (full viewport height so Step 2 fits cleanly); native `disablePointerDismissal` prevents accidental outside-click loss of the one-time link; visible `Pending invitations` above `Members` keeps active and recently expired links impossible to miss while folding `"No pending invitations"` into the summary line confirms `0` with zero extra height. | Active pending `Re-invite` adds one small atomic reissue endpoint in `STY-110` (`POST …/invitations/{id}/reissue`), and `AuthProvidersResponse` gains per-provider allowed email domain(s). |
| B. Inline Invite card + persistent hand-off panel above Pending invitations                                    | `+ Invite a member` expands an inline form at the top of `Members` directly above `Pending invitations` and the 6-member table (so duplicate pending emails like `owen.thomas@wales.nhs.uk` are visible right below, `2B1`). Submitting turns the card into a dismissible green hand-off panel (`2B2`). Also draws a confirmed-empty `Pending invitations (0)` box (`2B3`) separately from a retryable failed-load alert (`2B4`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Lets the Admin see existing pending invitations right beneath the form (great for revoking a duplicate first, `2B1`) and keeps the copied link visible while checking the rest of the page. Zero modal scrims.                                                                                                                                                                                                                                   | Easier to scroll past or click a sidebar link before noticing the link is shown only once; pushes the main `Members` table far down the page while open (`2B1`, `2B2`).                     |
| C. Tabbed `Members (6)` / `Pending invitations (2)` + Invite side panel                                        | Separates `Members` and `Pending invitations` into two tabs for Admins (non-Admins see no tabs at all), and opens `+ Invite a member` in a right-hand `Sheet` (matching Design 1B) with `Link & message` / `Link only` toggle (`2C1`, `2C2`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Keeps the `Members` tab completely free of pending-invitation clutter and gives the Invite flow the exact same side-panel rhythm as `Manage member` (1B).                                                                                                                                                                                                                                                                                        | Hides pending invitations behind a tab, so an occasional Admin (15–30 min/month, T2) may forget an old unredeemed link is still sitting there unless they notice the `(2)` badge.           |

**Selected for Journey 2 (owner grilling, 2026-12-10; recorded in `STY-110` D8, `STY-113` D6, `STY-112` D7)**: **Design `2A` refined hybrid (`2A1`–`2A6`)** — `512px` right-hand `DialogContent position="right"` Invite side panel (bottom sheet on phone, pinned header/footer, matching `1B`) + visible `Pending invitations` section above `Members` when `count > 0` (no tabs). When `0`, the section is omitted and `"No pending invitations"` folds into the Admin summary line (`6 members · No pending invitations · 2 Admins, 3 Product leads, 1 Viewer`, `2A6`; never shown to non-Admins or on failed load, which uses `2B4`'s retryable error alert). Step 1 enforces provider-configured allowed email domains via `GET /api/v1/auth/providers` (`GOOGLE_ALLOWED_HD` → exact `@wales.nhs.uk` in DHCW production; `*.example` in `local_mock`), refuses duplicate pending emails (`invitation.already_pending`, `2B1`) and uses the tightened Viewer summary (`"including unpublished roadmaps"`). Step 2 removes `2C`'s redundant toggles, shows the ready-to-paste message straight away signed `"Thanks,\n<signed-in displayName>"`, and sets native Base UI `disablePointerDismissal` so stray outside clicks cannot lose the one-time link while `Done` / `×` / Escape close cleanly. `Pending invitations` (`2A3`) shows active pending rows (`Re-invite` → `AlertDialog` `2A4` → atomic `STY-110` reissue to Step 2; `Revoke` → solid-red `AlertDialog` `2A5`), recently expired unredeemed rows for up to 30 days (`Expired` badge, one-click `Re-invite` straight to Step 2, one-click `Dismiss` revoking without a red dialog, hidden automatically once superseded), and platform-issued rows (`"Issued by a platform administrator · Expires/Expired …"`, no `Revoke`/`Dismiss`).

## 3. Roadmap detail: assigned leads, co-lead/self-unassign and quiet read-only cue

On `/#/dhcw/roadmaps/nhs-wales-app`, the public free-text field reads `"Citizen Services
team"` while **Carys Evans** and **Rhys Pritchard** hold active edit assignments. Carys
needs to add **Nia Williams** as a co-lead or unassign herself (clearing her 2 local
unpublished changes after a plain-language confirmation, `STY-168` D2), never able to
unassign Rhys (`ADR-019` Option 7). Gareth (Admin) needs to see who leads the roadmap
before stepping in (T4), assign/unassign anyone, and handle roadmaps with zero assigned
leads (`Community nursing notes`, `3A5`). Huw (Viewer) and Nia
(unassigned Product Lead on `Pathology results`, 0 assigned leads) need a calm read-only
view replacing today's generic `roadmaps.readOnly` sentence (`en.ts:502`) with role-aware
guidance naming who can help, without disabled buttons or `"access denied"`.

| Design                                                                                                  | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Strengths                                                                                                                                                                                                                                                                                                                                                                    | Risks                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. Quiet `Assigned leads` row + `More ▾` entry + right-hand side panel (`3A1`–`3A6`, agreed hybrid)** | Labels the free-text field `"Public product lead"` across all editor surfaces in both API and Sheets mode, adds one quiet internal access row directly beneath (`[users] Assigned leads: Carys Evans (you), Rhys Pritchard · Manage leads`) AND puts `Assigned leads (n)` in `More ▾` for editors (`canEdit`, `3A1`; read-only keeps standalone `Refresh`, `3A4`). Both open a `512px` right-hand `DialogContent position="right"` side panel (bottom sheet on phone, pinned header + `Done` footer, matching `1B`/`2A`) with immediate per-action writes, native `<select>` picker, `"Shown on the public site"` + `Edit product details` shortcut (`3A2`, `3A5`), self-unassign confirmation (`3A3`), Viewer read-only cue (`3A4`), and minimal mid-edit `403` recovery reusing shipped `PublishOutcomeNotice` + Discard-only `PendingBar` (`3A6`). | **Immediately visible without clicking** (T4, A12, V1) AND still reachable via `More ▾` once the header sticks; unifies all three Prototype 2 management flows onto one `512px` right-hand `DialogContent position="right"` pattern; zero new banner UI for the rare mid-edit `403` case; eliminating dormant assignments via amended `ADR-019` Option 15 keeps `3A5` clean. | Adds one compact line (~24px on desktop; 2–3 lines on 375px phone, scrolling away once stuck); renaming `"Product lead"` to `"Public product lead"` touches two shared editor keys across API and Sheets mode tests.                       |
| B. `Assigned leads (2)` disclosure beside `Product details` + inline controls                           | Keeps the exact resting header height of today's app by placing `Assigned leads (2) ▾` right beside `Product details ▾`. Opening it reveals a left-bordered inline panel (`border-l-4`, identical to `ProductDetails`) with inline `Assign` / `Unassign` controls (`3B1`), Admin unassign confirmation (`3B2`) and zero-leads read-only cue for an unassigned Product Lead (`3B3`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Zero resting vertical height added on desktop for editors; reuses `ProductDetails`'s exact `Collapsible` component and visual rhythm. Works cleanly on phone without a modal.                                                                                                                                                                                                | Hides _who_ leads the roadmap behind a click for Admins and co-leads (weaker for T4 "see who is assigned before stepping in"); putting `Assigned leads` right next to `Product lead` on the same facts line blurs public vs internal data. |
| C. `More` menu + right-hand `Assigned leads` side panel (original comparison)                           | Keeps the resting header identical to today for editors and puts `Assigned leads (2)` inside `More ▾` (`3C1`), opening a right-hand `Sheet` (`3C2`) that separates `"Who can edit this roadmap"` from `"Shown on the public site"` (with a shortcut to `Edit product details`). Also illustrates the earlier top-banner `403` recovery (`3C3`) and post-self-unassign notice (`3C4`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Zero extra controls or lines in the resting `RoadmapHeader`; side panel gives the cleanest two-section explanation of internal edit access vs public text and pairs smoothly with 1B's side panel.                                                                                                                                                                           | Least discoverable when used alone — an Admin stepping in (T4) or a Product Lead wanting to add a co-lead must know to open `More ▾` first, and a phone editor sees only `… ▾`.                                                            |

**Selected for Journey 3 (owner grilling, 2026-12-10; recorded in `STY-168` D4, `STY-167` D2, `STY-111` D3, `STY-169` D3 and `ADR-019` Option 15 amendment)**: **Design `3A` refined hybrid (`3A1`–`3A6`)** — `3A`'s quiet inline `Assigned leads` row under public facts **plus** `Assigned leads (n)` inside `More ▾` for editors (`canManageLeads`, refining `canEdit` per `STY-168` D9; read-only callers keep standalone `Refresh`), both opening a `512px` right-hand `DialogContent position="right"` side panel (bottom sheet on phone, pinned header and `Done` footer, matching `1B`/`2A`) with immediate per-action writes (`Add co-lead` / `Assign` via native `<select>`, centred solid-red `AlertDialog` confirmations for `Unassign` / `Unassign myself`) and `3C`'s `"Shown on the public site"` block with an `"Edit product details"` shortcut. The editor's free-text field label becomes `"Public product lead"` across all surfaces (`RoadmapFacts`, `RoadmapCard`, `Edit product details`, `Add a roadmap`, publish/conflict review) in **both API and Sheets mode** (public site untouched). `roadmaps.readOnly` is replaced in API mode by role-aware quiet cues (`3A4`, `3B3`, `3A6`/`3C4`). Admin unassign confirmation states unpublished changes `"can no longer be published"` (`3B2`, matching `1B6`); self-unassign keeps `"discards them"` (`3A3`, `STY-168` D2), uses the last-lead sentence when sole lead, and lands on `3C4`'s dismissible status notice. Mid-edit `403` (`3A6`) takes the minimal safe path: reuse shipped `PublishOutcomeNotice` in `PinnedFoot` (no new banner UI), invalidate roadmaps & assignments queries on `forbidden`, tighten the API-mode publish-forbidden line, keep `Changed` tags visible and hide `Publish` in `PendingBar` while `!roadmap.canEdit` so only `Discard` stays visible. Changing a member's role off `roadmaps:edit` (Product Lead → Viewer or Admin) soft-ends active assignments in the same `'access'` transaction (amending `ADR-019` Option 15; preserving scratch/unpublished edits when promoting to Admin via `roadmaps:edit-any`), eliminating dormant assignment UI completely.

## Decisions needed

| #   | Decision                                                                                                                                                                                       | Options                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Journey 1 — `Members` page layout & assignments (`STY-169` Q1)** — **agreed (`1B`)**                                                                                                         | **Agreed: `1B`** (`1B1`–`1B7`) — scannable table (cards on phone), no `Not published` tags, `"Show all N"` truncation after 3 roadmaps (`1B3`), consistent `Manage` buttons, calm secondary `Remove member` (`1B2` → red confirm in `1B6`), hidden picker for Viewers/Admins (`1B5`), and `4a` bounded filterable checklist (`1B4`)                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2   | **Whether `STY-169` stays separate or folds into `STY-168` (`STY-168` Q3 / `STY-169` Q2)** — **agreed (separate)**                                                                             | **Agreed: (a) Keep `STY-169` separate** (interactive `Manage member` roadmap assignment controls + onboarding E2E earn their own story after `STY-113` and `STY-168`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 3   | **Saving role vs roadmap assignments in `Manage member` (`1B2`, `1B4`, `1B5`)** — **agreed (unified footer)**                                                                                  | **Agreed: unified `Save changes` + `Cancel` pinned in `DialogFooter`** (runs role `PATCH` first when changed, then added/removed assignment `PUT`/`DELETE` calls, keeping the panel open with a clear error banner on partial failure)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 4   | **Journey 2 — Invite flow & `Pending invitations` pattern (`STY-179` S2, `STY-113` S3, D6)** — **agreed (`2A` refined hybrid)**                                                                | **Agreed: `2A` refined hybrid (`2A1`–`2A6`)** — `512px` right-hand `DialogContent position="right"` Invite side panel (matching `1B`, bottom sheet on phone, pinned header/footer, no `Link & message`/`Link only` toggles, visible message signed with signed-in Admin's name, `disablePointerDismissal` on Step 2) + visible `Pending invitations` section above `Members` (no tabs), provider-configured email domain validation (`@wales.nhs.uk` via `GET /api/v1/auth/providers` & `GOOGLE_ALLOWED_HD`; `*.example` in `local_mock`), active pending `Re-invite` (confirm `AlertDialog` `2A4` → atomic `STY-110` reissue) + `Revoke` (`2A5`), 30-day inline `Expired` rows (one-click `Re-invite` + `Dismiss`), and platform-issued rows without `Revoke`/`Dismiss` |
| 5   | **`Pending invitations` placement & zero state (`STY-113` D6)** — **agreed (above `Members`, folded zero state)**                                                                              | **Agreed: Above `Members` when `count > 0`, omitted when `0` with `"No pending invitations"` folded into the Admin summary line (`6 members · No pending invitations · 2 Admins, 3 Product leads, 1 Viewer`, `2A6`; never shown to non-Admins or on failed load, which renders `2B4`)**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 6   | **Journey 3 — `Roadmap detail` assigned leads & co-lead controls (`STY-168` Q1, D4)** — **agreed (`3A` + `3C` hybrid + `More ▾`)**                                                             | **Agreed: `3A` refined hybrid (`3A1`–`3A6`)** — quiet inline `Assigned leads` row under public facts + `Assigned leads (n)` in `More ▾` for editors (`canManageLeads`, `STY-168` D9), both opening a `512px` right-hand `DialogContent position="right"` side panel (pinned header + `Done` footer, immediate per-action writes, native `<select>` picker, `"Shown on the public site"` + `Edit product details` shortcut); minimal mid-edit `403` recovery reusing shipped `PublishOutcomeNotice` + Discard-only `PendingBar` (`3A6`); last-lead self-unassign sentence + `3C4` status notice                                                                                                                                                                           |
| 7   | **Role filter chips on `Members` (`1A1`)** — **agreed (omit)**                                                                                                                                 | **Agreed: (a) Omit in `STY-113`**, keeping the `6 members · 2 Admins, 3 Product leads, 1 Viewer` summary line (`1B1`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 8   | **Header & field copy: `"Public product lead"` label (both API & Sheets mode) and replacing `roadmaps.readOnly` (`en.ts:502`) with role-aware cues (`3A1`, `3A4`, `3A6`, `3B3`)** — **agreed** | **Agreed**: rename `"Product lead"` → `"Public product lead"` (`"Public product lead: {{name}}"`) across all editor surfaces (`RoadmapFacts`, `RoadmapCard`, `Edit product details`, `Add a roadmap`, publish/conflict review) in **both API and Sheets mode** (public site untouched); replace `roadmaps.readOnly` in API mode with role-aware quiet cues pointing Viewers to an admin only and unassigned Product Leads to assigned lead(s) or an admin                                                                                                                                                                                                                                                                                                                |
| 9   | **Admin-side unassign & member-removal confirmation wording (`3B2`, `1B6`, `STY-168` D4)** — **agreed (`"can no longer be published"`)**                                                       | **Agreed: (a)** Tell the Admin that any unpublished changes the person has on the roadmap `"can no longer be published"` (truthful under `STY-139` and matching `1B6`, narrowing `STY-168` S2), while self-unassign keeps `"discards them"` (`3A3`, `STY-168` D2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 10  | **Upstream rule — Admin self-removal & self-demotion when ≥2 enabled Admins exist (`STY-111` D7, `1C2`)** — **agreed (allow)**                                                                 | **Agreed (`STY-111` D7)**: allow Admin self-removal and self-demotion with explicit confirmation when another enabled Admin exists, blocking only the last enabled Admin (`409 member.last_admin`, matching `ADR-019` Option 10)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 11  | **Upstream rule — Whether disabled Admins count in the last-admin guard (`STY-111` D8, `1C2`)** — **agreed (enabled only + `management.disabled`)**                                            | **Agreed (`STY-111` D8)**: count enabled Admins only in the last-admin guard, keep disabled members listed and mutable, and expose boolean `management.disabled` to `members:manage` callers so `1C2` counts enabled Admins accurately                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 12  | **Upstream rule — Active assignments when a member is removed (`STY-111` D9, `1B6`)** — **agreed (soft-end)**                                                                                  | **Agreed (`STY-111` D9)**: soft-end the removed member's active roadmap assignments in the same `'access'` change set so they disappear from `Assigned leads` immediately and do not silently return if re-invited (aligning with Decision 13's role-change soft-end)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 13  | **Dormant assignments on role change (`STY-167` Q4, D2; `STY-111` D3; `ADR-019` Option 15 amendment)** — **agreed (eliminate dormant rows)**                                                   | **Agreed (change of plan)**: whenever a role change leaves `roadmaps:edit` (Product Lead → Viewer or Product Lead → Admin), soft-end all of that member's active `roadmap_assignments` in the same `'access'` transaction (deleting server scratch via `STY-166` only when the new role also lacks `roadmaps:edit-any`, so promoting to Admin preserves unpublished edits). Eliminates dormant rows and all `"Previous assignments"` / `Clear` UI from `1B1`, `1B5` and `3A5`; adds a one-line inline note in `Manage member` (`1B2`) when changing an assigned Product Lead's role                                                                                                                                                                                      |
| 14  | **Re-inviting an already-pending email (`STY-110` Q1, D8; `2B1`, `2A4`)** — **agreed (refuse on Invite form + explicit `Re-invite` on list)**                                                  | **Agreed: (a) Refuse duplicate pending email on Invite form with `invitation.already_pending` (`2B1`), paired with an explicit `Re-invite` action on pending (`AlertDialog` confirm `2A4` → atomic reissue) and 30-day expired rows (one-click to Step 2)**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 15  | **Shipped Viewer role summary phrasing (`en.ts:338`, `cy.ts:299`; `STY-113` D6, `STY-112` D7)** — **agreed (tighten)**                                                                         | **Agreed: (a) Tighten `account.roles.viewer.summary` to `"View all your organisation's roadmaps, including unpublished roadmaps"` (and matching Welsh in `cy.ts:299`) across `AccountPage`, `STY-112` previews, `Manage member` and `Invite a member`**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Outcome

On 2026-12-10, the owner settled all three journeys across Prototype 2, and the prototype
page (`members-and-assignments-ux-prototypes.html`) was updated so the settled designs
(`1B`, `2A` hybrid and `3A` hybrid) sit cleanly beside the comparison alternatives:

- **Journey 1 — Design `1B` (`1B1`–`1B7`, keeping `STY-169` separate):** scannable 5-column
  desktop table (3 columns for non-Admins, `1B7`; stacked cards on phone — `STY-113` D12
  omits the `Assigned roadmaps` column until `STY-169` D2 inserts column 3 while keeping
  the final subtitle, and renders disabled active members with an Admin-only
  `"Account disabled"` warning badge), plain roadmap
  links with no `Not published` tag, inline `"Show all N"` truncation after 3 roadmaps
  (`1B3`), consistent `Manage` buttons (`1B1`), no ellipses on action buttons, `512px`
  right-hand `DialogContent position="right"` `Manage member` side panel (bottom sheet on
  phone) with unified pinned `Save changes` / `Cancel` footer (`1B2`; sequential fail-fast
  over an intent-toggle map with direct-unassign `AlertDialog` confirmation per `STY-169`
  D6–D7), family-grouped bounded filterable checklist (amended during `STY-169` D9 from
  `30+` in `1B4` to `>= 8` active roadmaps so typical 8–29 roadmap organisations are
  searchable while keeping `Remove member` reachable), hidden checklist + quiet note for
  Viewers/Admins (`1B5`, with no dormant rows, a one-line inline warning with exact active
  count when changing an assigned Product Lead's role, and a self-demotion guard hiding the
  checklist when an Admin demotes themselves to a `roadmaps:edit` role lacking
  `assignments:manage` per `STY-169` D10), calm secondary `Remove member` opening the
  centred solid-red `AlertDialog` (`1B6`, `"can no longer be published"`), no role filter
  chips, and `1C2`'s sole-Admin guard.
- **Journey 2 — Design `2A` refined hybrid (`2A1`–`2A6`):** `512px` right-hand
  `DialogContent position="right"` Invite side panel (matching `1B`, bottom sheet on phone)
  with provider-configured email domain validation via `GET /api/v1/auth/providers`
  (`@wales.nhs.uk` in production, `*.example` in `local_mock`), single-role radio cards with
  tightened Viewer summary (`2A1`, `Product lead`, `Viewer`, `Admin` order shared with
  `Manage member` per `STY-113` D16), duplicate-email refusal (`2B1`) plus a non-blocking
  active-member email warning (`STY-113` D13), Step 2 one-time link +
  visible signed ready-to-paste message (English-only by default regardless of UI language
  with a subtle `"Bilingual (Welsh & English)"` checkbox switching to Welsh first, `---`,
  then English below per `STY-113` D17) and native `disablePointerDismissal`
  (`2A2`), and visible `Pending invitations` above `Members` when `count > 0` (`2A3` active
  `Re-invite` confirm `2A4` → atomic `STY-110` reissue, `Revoke` `2A5`, 30-day `Expired`
  rows with one-click `Re-invite`/`Dismiss`, platform-issued rows without `Revoke`/`Dismiss`;
  omitted when `0` with `"No pending invitations"` folded into the Admin summary line `2A6`,
  and retryable error `2B4` on failed load).
- **Journey 3 — Design `3A` refined hybrid (`3A1`–`3A6`):** quiet inline `Assigned leads`
  row under public facts (capped at 3 visible names via `formatNameList` per `STY-168` D9;
  side panel shows all) **plus** `Assigned leads (n)` inside `More ▾` for editors
  (`canManageLeads`, `3A1`; read-only keeps standalone `Refresh`, `3A4`), both opening a
  `512px` right-hand `DialogContent position="right"` `Assigned leads` side panel (`3A2`,
  `3A5`) with immediate per-action writes, native `<select>` lead picker (always showing a
  `"Choose a product lead"` placeholder even with 1 candidate per `STY-168` D10), pinned
  `Done` footer and `"Shown on the public site"` + `Edit product details` shortcut (when
  `roadmap.canEdit`); `"Public product lead"` label across all editor surfaces in both API
  and Sheets mode; role-aware quiet read-only cues replacing `roadmaps.readOnly` in API
  mode (`3A4`, `3B3`, `3A6`/`3C4`, keeping `roadmaps.readOnly` as failed-read fallback);
  `"can no longer be published"` on Admin unassign (`3B2`) vs `"discards them"` on
  self-unassign (`3A3`, with last-lead sentence and `3C4` status notice); minimal mid-edit
  `403` recovery reusing shipped `PublishOutcomeNotice` / `PublishedStateNotice` +
  Discard-only `PendingBar` (`3A6`, `STY-168` D8); and role changes leaving
  `roadmaps:edit` soft-ending active assignments in the same `'access'` transaction
  (`ADR-019` Option 15 amendment, preserving scratch/unpublished edits on promotion to
  Admin).

| Decisions    | Where they landed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 2, 3, 7   | Settled in [STY-113](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md#decisions) (`D6`), [STY-168](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions) (`D3`) and [STY-169](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md#decisions) (`D2`)                                                                                                                                                                                                                                                                                        |
| 4, 5, 14, 15 | Settled in [STY-110](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions) (`D8`), [STY-112](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-112-editor-invitation-acceptance-and-redemption-flow.md#decisions) (`D7`) and [STY-113](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md#decisions) (`D6`)                                                                                                                                                                                                                                                                            |
| 6, 8, 9      | Settled in [STY-168](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions) (`D4`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 13           | Settled in [ADR-019](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md#sty-111--sty-167-amendments-2026-12-10), [STY-111](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-111-tenant-members-list-role-changes-and-membership-removal-api.md#decisions) (`D3`), [STY-167](../backlog/_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-167-roadmap-assignments-api.md#decisions) (`D2`), [STY-168](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions) (`D4`) and [STY-169](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md#decisions) (`D3`) |
| 10, 11, 12   | Settled in [STY-111](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-111-tenant-members-list-role-changes-and-membership-removal-api.md#decisions) (`D7`–`D9`) and [STY-113](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md#decisions) (`D8`)                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Not yet drawn

- **Per-design moments shown in a sibling design (rather than repeated on every model)**:
  - `1A`: member removal confirmation (`1B6`), sole-Admin guard (`1C2`),
    Welsh check (`1C3`).
  - `1B`: sole-Admin guard (`1C2`), Welsh check on table columns (`1C3`
    checks cards), Admin role state inside `Manage member` (same pattern as Viewer `1B5`
    with `"Admins can edit and publish every roadmap without being assigned."`), and
    expanded `"Show fewer"` state of `"Show all 8"` (`1B3`).
  - `1C`: `Change role` inline/modal form (follows `1B2`'s role picker) and
    `Remove` confirmation (`1B6`).
  - `2A`: inline duplicate-email refusal (`2B1`) and failed load of `Pending invitations`
    (`2B4`).
  - `2B`: revoke confirmation (`2A3`).
  - `2C`: Invite side panel Step 1 form (follows `2A1` inside `2C`'s side panel)
    and revoke confirmation (`2A3`).
  - `3A`: post-self-unassign notice (`3C4`), Admin unassign confirmation (`3B2`),
    zero-leads read-only cue for an unassigned Product Lead (`3B3`).
  - `3B`: assigned Product Lead co-lead add & self-unassign (`3A2`–`3A3`),
    Viewer read-only cue (`3A4`), mid-edit `403` recovery (`3A6`, `3C3`),
    and post-self-unassign notice (`3C4`).
  - `3C`: self-unassign confirmation (`3A3`), Viewer read-only cue (`3A4`),
    Admin assign/unassign (`3A5`, `3B1`–`3B2`), and zero-leads read-only cue (`3B3`).
- **Idempotent invitation retry returning metadata without a raw link (`STY-110` S1/D1)**:
  if an invitation succeeds on the server after a dropped network response and a retry
  returns metadata without the one-time link, the dialog shows a plain recovery notice
  telling the Admin to revoke the pending invitation and create a new link — with no empty
  or unusable `Copy link` control.
- **Failed load of the `Members` list itself (`STY-113` S4)** and **assignments read
  failure on `Roadmap detail` (`STY-168` S4)**: both follow the retryable error alert
  pattern in `2B4` and `RoadmapsErrorState`, without asserting zero members/leads or
  blocking roadmap reading.
- **Role-change inline warning in `Manage member` (`1B2`, `STY-169` D3)** and
  **self-unassign confirmation as the _last_ assigned lead (`STY-168` D4)**: changing an
  assigned Product Lead to Viewer or Admin shows a one-line inline note before `Save
changes` noting their N active roadmap assignments will be removed straight away (adding
  `"and any unpublished changes they have on roadmaps can no longer be published"` for
  Viewer only); self-unassign as the last lead uses the exact same `AlertDialog` as `3A3`,
  swapping `"Rhys Pritchard will remain an assigned lead."` for `"No product leads will be
assigned — only admins will be able to edit this roadmap until a lead is assigned."`
- **Dark theme artboards**: every frame uses `apps/editor/src/styles/globals.css` semantic
  tokens (zero hardcoded colours), so dark mode follows automatically via `.dark` and will
  be verified with light/dark captures during `STY-113`, `STY-168` and `STY-169` delivery.
- **Loading skeletons & expired-session (`401`) dialogs on `Members` and `Roadmap detail`
  assignments**: reuse `FamiliesPage`'s `Skeleton` pattern and `STY-109`'s settled Design
  4A `ReconnectDialog` (`api-sign-in-and-account-ux-analysis.md`).
- **Post-revoke, post-role-change and post-assign inline outcome notices on `Members`**:
  follow `3C4` and `ListOutcomeNotice`.
- **Zero active roadmaps empty state inside the assignment checklist (`STY-169` S3)**:
  follows the calm bordered empty-state pattern (`2B3`).
- **Welsh review of drawn draft strings & glossary update**: draft Welsh strings and new
  `STY-113` / `STY-168` / `STY-169` keys go through `copywriter` and full `cy.ts` parity
  at build time (human Welsh review before launch per `ADR-008`). Adding the _Assigned
  lead_ entry to `docs/GLOSSARY.md` during `STY-168` will also reconcile the existing
  _Assignment_ entry's `Avoid: lead (as a permission)` note.

## What does not change

- **Google Sheets mode (`VITE_DATA_SOURCE=sheets` or unset)**: never shows the `Members`
  sidebar link, `/$tenantSlug/members` route, assigned leads, co-lead controls or
  read-only cues (the editor's free-text field label alone updates to `"Public product
lead"` in both API and Sheets mode per `STY-168` D4, since it truthfully describes the
  public field in both).
- **App shell, `AccountMenu`, `AccountPage`, `RoadmapsPage` and `FamiliesPage`**: stay
  unchanged here apart from the reserved `Members` sidebar/drawer slot (`STY-113` D3)
  and the shared `"Public product lead"` label on `RoadmapCard`. Assignment cues follow
  in `STY-196`, `STY-197` and `STY-170`.
- **Shipped pending-edit behaviour (`STY-139`)**: item `Changed` tags stay intact on a
  mid-edit `403`, reusing `PublishOutcomeNotice` in `PinnedFoot` while hiding `Publish` in
  `PendingBar` when `!roadmap.canEdit` so only `Discard` stays visible (`3A6`).
- **Public roadmap data & public site (`apps/public-site/`)**: completely untouched;
  changing assigned leads never edits the public free-text `"Product lead"` field or
  publishes a roadmap change.
- **Invitation acceptance flow (`STY-112`)**: stays in its own header-only gate shell
  (Prototype 1).

## Related

- [Tenant user management slice](../backlog/_archive/slices/tenant-user-management.md)
- [EPC-025: Tenant members and invitations](../backlog/EPC-025-tenant-members-and-invitations/README.md)
  and
  [STY-113: Editor members and invitations management](../backlog/_archive/EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md)
- [EPC-027: Editor roadmap editing on the API](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [STY-168: Editor roadmap detail assignments, co-lead controls and quiet read-only cue](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md),
  [STY-169: Editor Members-page roadmap assignments](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-169-editor-members-page-roadmap-assignments.md)
  and
  [STY-170: See assigned leads on roadmap cards](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md)
- [API-mode sign-in and Account UX analysis](api-sign-in-and-account-ux-analysis.md)
- [ADR-008: Internationalisation — English and Welsh](../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-010: Align the UI with the DHCW design system](../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [ADR-018: Sign in through the API with a server-side session](../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019: Authorise every route from a permission catalogue in code](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
- [Tenant Admin persona](../backlog/personas/tenant-admin.md),
  [Product Lead persona](../backlog/personas/product-lead.md),
  [Viewer persona](../backlog/personas/viewer.md)
- [Prototypes HTML page](members-and-assignments-ux-analysis/members-and-assignments-ux-prototypes.html)
