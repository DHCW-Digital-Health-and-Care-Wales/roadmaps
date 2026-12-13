# Assigned-roadmaps visibility on the Roadmap list and Account page — UX analysis

- **Date**: 2026-12-13
- **Question**: how should the Roadmap Editor's API-mode Roadmap list (`/$tenantSlug/`) and
  Account page (`/account`) help Product Leads with many products spot and review the
  roadmaps they are assigned to while keeping peer roadmaps calm and easy to browse
  (`STY-170`, `product-lead.md` A15) — and should `RoadmapCard` stay self-only via
  `Roadmap.canEdit` or also list assigned leads for Admins, Product Leads and Viewers via
  `useRoadmapAssignments` (`STY-170` D3)?
- **Scope**: `STY-170` (`EPC-027`) across `RoadmapsPage` (`/$tenantSlug/`) and
  `AccountPage` (`/account`) in API mode, grounded in `ADR-008`, `ADR-010`, `ADR-019`
  (§What members and assigned leads may do), `STY-109` Design 3B (`AccountPage`),
  `STY-180` / `STY-168` / `STY-182` / `STY-169` (roadmap assignments), and the owner's
  Step 1 scope decisions (`STY-170` `D2`–`D6`, 2026-12-13): `NavigationSidebar` /
  `NavigationDrawer` stays unchanged (`D2`), `RoadmapsPage` opens showing all roadmaps (or
  assigned-first with peer roadmaps visible) with any filter transient per visit (`D4`),
  the API-mode `RoadmapsPage` heading reads `"Roadmaps"` leaving Sheets mode's `"Your
roadmaps"` untouched (`D5`), `AccountPage` shows read-only links plus a recourse hint
  for Product Leads (`roadmaps:edit` without `roadmaps:edit-any`) only (`D6`), and
  `RoadmapCard` assigned-lead visibility stays open to explore across designs (`D3`).
  Base `800bba80`. Only documents and one prototype page were added; no application code
  and no correction to the `ux-prototypes` skill's `mock.css` or starter were needed (the
  page's shared stylesheet uses `mock.css`'s `.ab.wide` / `.dev.wide` workspace shell and
  `apps/editor/src/styles/globals.css` semantic tokens, verified against live API-mode
  captures at 1280px and 375px).
- **Prototypes**: one self-contained page of **frames**,
  [`assigned-roadmaps-visibility-ux-prototypes.html`](assigned-roadmaps-visibility-ux-analysis/assigned-roadmaps-visibility-ux-prototypes.html).
  The frames shape fits because every decision is about screen structure, visual scanning
  hierarchy, card density (`D3` Option 2a vs Option 2b), `AccountPage` placement with
  `EPC-030` multi-tenant headroom, and calm empty/error states rather than keyboard/touch
  editing inside one control. Six designs across two journeys (3 and 3), **22
  desktop-and-phone artboards** (`44` frames) in total, each frame stamped with its
  automatic `<journey><design><screen><D|M>` screen code (`1A1D`–`2C3M`; e.g. `1C2` for an
  artboard, `1C2M` for its phone frame).
- **Sample world**: invented for Sunday 13 December 2026 (`13 Rhagfyr 2026`), extending
  the DHCW cast from
  [Members, invitations and roadmap assignments UX analysis](members-and-assignments-ux-analysis.md)
  to **12 active roadmaps** (`2 not published`) across four product families plus
  `No product family`, so the "many products" pain point (`product-lead.md` A15) is
  genuinely tested. Tenant: `Digital Health and Care Wales` (slug `dhcw`; Welsh `Iechyd a
Gofal Digidol Cymru`). Families and roadmaps: **Citizen Services** (`Appointment
booking` Beta, assigned to Dafydd Owen; `NHS Wales App` Live, public free-text Product
  lead `Citizen Services team` [planted mismatch vs assigned leads], assigned to Carys
  Evans & Rhys Pritchard, carrying `2 unpublished changes` for Carys; `Patient messaging`
  Beta · `Not published`, assigned to Carys Evans), **Data & Analytics** (`Cancer
informatics` Live, assigned to Rhys Pritchard; `National Data Resource` Live, **0
  assigned leads**), **Medicines & Diagnostics** (`Electronic prescribing` Live, assigned
  to Rhys Pritchard; `Pathology results` Beta, **0 assigned leads**; `Radiology requests`
  Discovery, assigned to Rhys Pritchard), **Single Record** (`Community nursing notes`
  Discovery, **0 assigned leads**; `Hospital discharge summaries` Live, assigned to Dafydd
  Owen; `Shared care record` Live, assigned to Carys Evans), and **No product family**
  (`Welsh Clinical Portal` Live · `Not published`, assigned to Dafydd Owen). Signed-in
  readers: **Carys Evans** (`carys.evans@wales.nhs.uk`, Google, last signed in `13
December 2026 at 09:14`, **Product lead**, **3 assigned roadmaps** across 2 families,
  `1 not published`, `1 roadmap has unpublished changes` in the sidebar and `Unpublished
changes` on `NHS Wales App`; **9 other roadmaps** across 5 groups); **Nia Williams**
  (`nia.williams@wales.nhs.uk`, Google, `13 December 2026 at 08:40`, **Product lead**,
  **0 assigned roadmaps**, 0 unpublished changes); **Gareth Davies** (**Admin**,
  `roadmaps:edit-any`, 0 assignments); **Huw Owen** (**Viewer**, read-only, 0
  assignments). Two explicitly named variant moments test scaling: **`2A3`** (many
  roadmaps: Carys assigned to **5** of the 12 roadmaps — `Appointment booking`, `NHS Wales
App`, `Patient messaging`, `Shared care record`, `Welsh Clinical Portal` — capped at 3 +
  `Show all 5`) and **`2C2`** (illustrative `EPC-030` multi-tenant headroom: Carys in two
  organisations — `Digital Health and Care Wales` as Product lead with her 3 roadmaps, and
  `Cardiff and Vale University Health Board` as Viewer with no assigned-roadmaps block).
  Welsh width checks (`1C6`, `2C3`) reuse `apps/editor/src/i18n/locales/cy.ts` verbatim
  (`Iechyd a Gofal Digidol Cymru`, `Golygydd Mapiau Trywydd`, `Mapiau Trywydd`,
  `Sefydliad`, `Chwilio`, `Pob map trywydd`, `1 map trywydd â newidiadau heb eu cyhoeddi`,
  `Cau pob un`, `Teuluoedd, categorïau a sefydliadau`, `Aelodau`, `12 o fapiau trywydd, 2
heb eu cyhoeddi`, `Ychwanegu map trywydd`, `Adnewyddu`, `Heb ei gyhoeddi`, `Newidiadau
heb eu cyhoeddi`, `Arweinydd cynnyrch cyhoeddus: …`, `Diweddarwyd …`, `Cyfrif`, `Yn ôl
i'r mapiau trywydd`, `Proffil a sefydliad`, `Rôl`, `Arweinydd cynnyrch`, `Mapiau trywydd
a neilltuwyd`, `Ffyrdd o fewngofnodi`, `Sesiynau`, `Allgofnodi`, `Allgofnodi ym
mhobman`) plus **draft Welsh** for new `STY-170` prototype strings (`Mapiau trywydd`
  page heading, `Neilltuwyd i chi`, `Neilltuwyd i chi (3)`, `Gwasanaethau Dinasyddion`,
  `Data a Dadansoddeg`, `Meddyginiaethau a Diagnosteg`, `Cofnod Sengl`, and the Account
  recourse hint `Agorwch fap trywydd a dewiswch Rheoli arweinwyr i ychwanegu cyd-arweinydd
neu ddad-neilltuo eich hun, neu gofynnwch i weinyddwr newid eich neilltuadau.`).

## Readers and where they are

Three internal NHS Wales personas use these two screens (DHCW first; nothing one tenant
holds is visible to another, `ADR-015`):

- **Product Lead** ([product-lead.md](../backlog/personas/product-lead.md)): the primary
  reader for `STY-170`. Spends about 30 minutes a week updating public roadmaps (A1),
  desktop-primary with phone as a secondary device for quick checks (A2). Often leads
  multiple products with co-leads (A12). In a tenant with many products, needs to spot
  their assigned roadmaps quickly in the Roadmap list and review them on their Account
  page while browsing peer roadmaps calmly without disabled-control clutter (A15).
- **Tenant Admin** ([tenant-admin.md](../backlog/personas/tenant-admin.md)): a dual-hatted
  senior lead or delivery manager who lands on the same Roadmap list (T1, T2) and can edit
  every roadmap via `roadmaps:edit-any`. Bears on open question `D3` (Option 2b): seeing
  who is assigned before stepping in on a roadmap (T4) is already available on `Members`
  and `Roadmap detail`, and Option 2b explores whether surfacing it on `RoadmapCard`
  earns its card density. `AccountPage` stays unchanged for Admins (`D6`).
- **Viewer** ([viewer.md](../backlog/personas/viewer.md)): visits occasionally on desktop
  or phone to review drafts and check who leads a product (V1, V2), expecting calm
  read-only screens with no disabled clutter (V3). Bears on open question `D3` (Option 2b)
  on `RoadmapsPage`; `AccountPage` stays unchanged for Viewers (`D6`).

Every screen holds English and Welsh copy (`ADR-008`), keeping `Mapiau Trywydd` on one
line at 375px (`1C6M`, `2C3M`).

## Journeys covered

| Group                                                         | Journeys                                                                                                                                                                                                                                                                                                                          | Stories                                                                       |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1. Finding and browsing assigned roadmaps on the Roadmap list | Spot assigned roadmaps among 12 products; filter or scan to own roadmaps while keeping peer roadmaps calm and browsable; handle 0-assigned newly joined Product Lead; compare Option 2a (self-only `Roadmap.canEdit`) vs Option 2b (all-roles `Assigned leads` on cards + independent failed-load alert); Welsh 375px width check | `STY-170` (`D1`–`D5`), building on `STY-117`, `STY-139`, `STY-180`, `STY-168` |
| 2. Reviewing assigned roadmaps on the Account page            | Review currently assigned roadmaps as read-only links to each roadmap's detail page with a recourse hint for co-lead/self-unassign/admin changes; handle 0-assigned lead, many roadmaps (>3), failed roadmaps read (`Retry`), `EPC-030` multi-tenant headroom, and Welsh 375px width check                                        | `STY-170` (`D1`, `D6`), building on `STY-109` (3B), `STY-182`, `EPC-030`      |

Persona assumptions relied on: Product Lead A1, A2, A4, A9, A10, A12, A14, A15; Tenant
Admin T1, T2, T4; Viewer V1, V2, V3.

**Excluded** (and why):

- **Navigation sidebar & phone drawer (`NavigationSidebar`, `NavigationDrawer`)**:
  excluded by owner decision `D2` (`STY-170` covers `RoadmapsPage` and `AccountPage`
  only).
- **Assignment management / self-unassign controls on `RoadmapsPage` or `AccountPage`**:
  excluded by `D6` (stays on `Roadmap detail` `STY-168` and `Members` `STY-169`, where
  co-leads and unpublished changes are visible before confirming).
- **Admin & Viewer assigned-roadmaps blocks on `AccountPage`**: omitted by `D6` (their
  existing role summary already states their access).
- **Retired roadmaps (`STY-048`)**: deferred to later `EPC-027` stories; `GET /roadmaps`
  returns active roadmaps only.
- **Multi-tenant organisation switcher & `/` picker (`EPC-030`)**: separate epic
  (`AccountPage` designs only preserve structural headroom for multiple memberships).
- **Google Sheets mode** and **public site (`apps/public-site/`)**: untouched (Sheets mode
  keeps `"Your roadmaps"` per `D5`).

## What every design shares

- **Settled API-mode workspace shell (`STY-109` Design 1A, `STY-113` D3)**: unchanged
  256px navy sidebar with `Organisation / Digital Health and Care Wales`, search,
  collapsible families, `1 roadmap has unpublished changes` (when Carys holds pending
  edits), `Families, categories and organisations` and `Members`, plus the header (`Roadmap
Editor` on desktop, icon-only controls beside one-line `Roadmaps` / `Mapiau Trywydd` on
  375px phone).
- **DHCW visual system & two-column desktop grid (`ADR-010`, `CardGrid`)**: semantic
  tokens from `apps/editor/src/styles/globals.css` only (zero hardcoded colour literals;
  dark theme follows automatically), square bordered cards with `--shadow-card-bar`,
  2-column desktop card grid beside the open 256px sidebar (`@xl:grid-cols-2`), and
  single-column stacking at 375px.
- **Calm peer visibility & zero jargon (`product-lead.md` A15, `copywriter`,
  `docs/GLOSSARY.md`)**: unassigned peer cards carry no `"View only"` tag, lock icon or
  disabled styling. Badge roles stay distinct: neutral grey for product status (`Live`,
  `Beta`), outlined white for `Not published`, info blue for `Unpublished changes`, and
  calm DHCW green (`--status-success-*`) for `Assigned to you`. Plain British English in
  sentence case; no `"canEdit"`, `"RLS"`, `"tenantSlug"` or permission names.
- **Permission-gated visibility (`ADR-019`)**: checks test `roadmaps:edit` without
  `roadmaps:edit-any` (`useTenantPermission`), never role names. Option 2a uses
  `Roadmap.canEdit` from the already-mounted `useRoadmaps()` query with zero extra API
  requests; Option 2b additionally reads `useRoadmapAssignments` (`STY-180`) and handles
  independent failure with a retryable alert without falsely claiming `None`.
- **No writes & transient list filtering (`D4`, `D6`)**: `STY-170` changes no stored data
  and publishes nothing. Any `RoadmapsPage` filter resets on reload (no URL parameter or
  `localStorage`), and `RoadmapsPage` opens showing all roadmaps (or assigned-first with
  peer roadmaps visible below).

## 1. Finding and browsing assigned roadmaps on the Roadmap list

Carys Evans (Product lead) opens `/#/dhcw/` with 30 minutes to update her roadmaps. DHCW
now holds 12 active roadmaps across 4 product families and `No product family`; Carys leads
3 (`NHS Wales App` with 2 unpublished changes, `Patient messaging` not published, and
`Shared care record`) while browsing 9 peer roadmaps calmly. Nia Williams (newly joined
Product lead, 0 assigned) opens the same page and must see all 12 peer roadmaps without
hitting an empty home screen or noisy alarm. Each of the three interaction models below
also includes an **Option 2b** comparison frame (`1A4` Admin Gareth Davies, `1B3` Product
Lead Carys Evans, `1C4` Viewer Huw Owen and `1C5` independent failed-load alert) so the
owner can decide `D3` (Option 2a self-only vs Option 2b all-roles assigned leads on cards)
independently of the interaction model.

| Design                                                               | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Strengths                                                                                                                                                                                                                                                                                                                                                            | Risks                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Inline badge & toolbar toggle (`1A1`–`1A4`)                       | Keeps the exact family-grouped grid. Adds `· You lead 3` (`· Not leading any roadmaps yet` for Nia, `1A3`) to the count line, a quiet green `Assigned to you` badge on editable cards, and a right-aligned `Assigned to you (3)` pressed-state toggle (`aria-pressed`, green active state in `1A2`, omitted at 0 assigned) on the toolbar beside `+ Add a roadmap` and `Refresh`. Filtered (`1A2`), keeps family headings for matching families and offers `Show all 12 roadmaps`.                                                                              | Smallest change to `RoadmapsPage`; preserves every family grouping in both all and filtered states; zero extra vertical band on desktop (`1A1D`).                                                                                                                                                                                                                    | Mixes a view filter into the action toolbar beside `+ Add a roadmap` and `Refresh` — on 375px phone (`1A1M`, `1A2M`) it wraps onto a second row that reads like a third action button. When filtered to 3 roadmaps across 2 families (`1A2`), family headings feel sparse for a 2+1 split.              |
| B. Split overview (Assigned above Other) (`1B1`–`1B3`)               | Zero clicks to spot own roadmaps: pins an `Assigned to you (3)` flat 2-column grid (title-sorted, showing `Family · Category` inline on each card with no repetitive `Assigned to you` badge) above a horizontal rule and `Other roadmaps (9)` grouped by family (`1B1`). For Nia (0 assigned, `1B2`), replaces the top section with a compact calm inset note above all 12 roadmaps grouped by family.                                                                                                                                                         | Zero interaction needed on arrival — Carys's 3 roadmaps are immediately above the fold on desktop and phone (`1B1`), with zero extra badges on her cards and all 9 peer roadmaps calmly below on the same scrollable page.                                                                                                                                           | Splits a product family across two parts of the page (`Citizen Services` has 2 cards at the top and `Appointment booking` under `Other roadmaps`), which can surprise leads scanning by family. For a lead assigned to 6–8 products, peer roadmaps get pushed well below the fold on desktop and phone. |
| **C. Segmented view bar (`All` \| `Assigned to you`) (`1C1`–`1C6`)** | Adds a DHCW underline tab bar (`role="tablist"`: `All roadmaps (12)` \| `Assigned to you (3)`) directly beneath the action toolbar, opening on `All roadmaps (12)` (`D4`, `1C1`) with quiet green `Assigned to you` tags on editable cards. Switching to `Assigned to you (3)` (`1C2`) shows a clean flat title-sorted 2-column grid with `Family · Category` inline (no repetitive `Assigned to you` badges). For Nia (`1C3`), `Assigned to you (0)` opens a calm empty box with `Show all roadmaps` and `+ Add a roadmap`. Tested in Welsh at 375px (`1C6M`). | Cleanly separates _actions_ (`+ Add a roadmap`, `Refresh`) from _view mode_ (`All` \| `Assigned to you`); keeps every family intact in `All roadmaps` while giving a crisp, uncluttered flat grid in `Assigned to you`; scales cleanly from 0 to 10+ assigned roadmaps without pushing peers down; both tabs fit on one line at 375px in English and Welsh (`1C6M`). | Costs ~42px of vertical height above the first card compared with `1A`, and takes one click to filter compared with `1B`'s zero-click split (mitigated by the quiet green `Assigned to you` tag already spotting Carys's roadmaps inside `All roadmaps`).                                               |

**Recommendation**: **Design `1C` (Segmented view bar)** paired with **`D3` Option 2a
(self-only `Roadmap.canEdit`, Product Leads only)**.

- **`1C` over `1A` and `1B`**: `1C` gives the cleanest separation between page actions and
  view switching, keeps families intact in `All roadmaps`, avoids sparse 1-card family
  headings in `Assigned to you`, handles both 0 and many assigned roadmaps cleanly, and
  holds its layout on 375px phone in Welsh (`1C6M`). (If zero-click visibility for small
  assignment counts matters more than keeping families whole, `1B` is the clear
  alternative.)
- **`D3` Option 2a over Option 2b**: comparing `1A1` / `1C1` with `1A4` / `1B3` / `1C4`
  shows that adding `Assigned leads: …` to every `RoadmapCard` footer stacks two similar
  lead lines (`Public product lead: Citizen Services team` directly over `Assigned leads:
Carys Evans and Rhys Pritchard`), increases card height across the whole grid, and adds
  a second network read (`useRoadmapAssignments`) plus an independent error alert (`1C5`)
  to the editor's home screen — while Admins and Viewers already see every roadmap's
  assigned leads cleanly on `Members` (`STY-182`) and `Roadmap detail` (`STY-180`).
  Option 2b remains a clean orthogonal add-on if grid-level lead lookup for Admins/Viewers
  is worth the denser cards and extra read.

## 2. Reviewing assigned roadmaps on the Account page

Carys Evans or Nia Williams opens `/account` from the header `AccountMenu` inside the
authenticated workspace shell to check their role and which roadmaps they are currently
assigned to (`D6`), and to see where to add a co-lead, unassign themselves or ask an
admin to change assignments. Admins (Gareth Davies) and Viewers (Huw Owen) keep today's
shipped `AccountPage` unchanged (`D6`). All three designs read `Roadmap.canEdit` from the
`useRoadmaps()` query that `WorkspaceLayout` already mounts (no extra API call), handle
0-assigned leads and a failed roadmaps read (`Retry`), and leave structural headroom for
`EPC-030` multi-tenant memberships.

| Design                                                                            | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Strengths                                                                                                                                                                                                                                                                                                                                                                                                | Risks                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Inline inside `Profile and organisation` card (`2A1`–`2A3`)                    | Keeps `STY-109`'s exact 3-card grid (`Profile and organisation` \| `Sign-in methods` / `Sessions`) and appends a rule-separated `Assigned roadmaps (3)` block below `Role` inside the left card: swatch + plain underlined links (+ `Not published` tag where applicable), capped at 3 with `Show all 5` (`2A3`, mirroring `Members` `STY-182`), and the one-sentence recourse hint.                                                                     | Minimal structural change to `account-page.tsx`; keeps assigned roadmaps directly tied to the organisation membership they belong to; zero extra cards on desktop or phone.                                                                                                                                                                                                                              | Stretches the left card taller than `Sign-in methods` on desktop (`2A1D`, `2A3D`), leaving noticeable white space in `Sign-in methods`; requires truncating at 3 (`2A3`) to keep card height contained; when `EPC-030` adds a second organisation, stacking multiple orgs + roadmaps inside a half-width column gets cramped.            |
| B. Dedicated full-width `Assigned roadmaps` card (`2B1`–`2B3`)                    | Keeps the top 2-column row (`Profile and organisation` \| `Sign-in methods`) balanced exactly as shipped, and inserts a full-width (`md:col-span-2`) `Assigned roadmaps (3)` card above `Sessions` (`2B1`) with an active-organisation subtitle, 2-column compact linked rows (swatch, title link, family, `Not published` / `Unpublished changes`), and the recourse hint. Omitted for Admins/Viewers. Shows Nia empty (`2B2`) and failed load (`2B3`). | Balanced top row on desktop; generous width for 2-column linked rows (no 3-item cap needed for typical lead counts); clean drop-in card that simply omits for Admins/Viewers and isolates a failed roadmaps read (`2B3`) without cluttering the Profile card.                                                                                                                                            | Decouples assigned roadmaps from the organisation membership card above it — once `EPC-030` introduces multi-tenant memberships, organisations would either repeat across two separate cards or require a layout change. Slightly heavier card chrome on a calm settings page (borders inside borders on `2B1`).                         |
| **C. Full-width `Profile and organisation` card (`EPC-030`-first) (`2C1`–`2C3`)** | Promotes `Profile and organisation` to a full-width top card with a two-column inner split for each membership (left: organisation name, `Role` and summary; right: `Assigned roadmaps (3)` links + recourse hint, omitted cleanly for Admin/Viewer memberships), placing `Sign-in methods` and `Sessions` side by side below (`2C1`). `2C2` proves zero-rework `EPC-030` scaling across 2 organisations; `2C3` verifies Welsh at 1280px and 375px.      | Best visual balance above the fold on 1280px desktop (`Sign-in methods` and `Sessions` sit evenly side by side below); binds each organisation's role and its assigned roadmaps directly together; scales seamlessly from 1 organisation today (`2C1`) to multiple NHS Wales organisations in `EPC-030` (`2C2`) without moving a single card; clean single-column stack on 375px phone (`2C1M`, `2C3M`). | Slightly reorders the existing `AccountPage` grid compared with `STY-109` (puts `Sign-in methods` and `Sessions` side by side instead of full-width `Sessions`), and needs a decision on whether Admins/Viewers keep `STY-109`'s 3-card layout unchanged (`D6`) or share the full-width top card without the right-hand roadmaps column. |

**Recommendation**: **Design `2C` (Full-width `Profile and organisation` card)** — keeping
`STY-109`'s 3-card layout untouched for Admins and Viewers until `EPC-030` introduces
multiple memberships (or adopting `2C`'s single-column top card uniformly if you prefer
one grid across all roles), and borrowing `2B3`'s retryable error alert inside the
right-hand roadmaps column if `useRoadmaps()` fails on `/account`. (If minimal diff to
today's `AccountPage` grid is preferred over `EPC-030` headroom, `2B` is the cleanest
alternative.)

## Decisions needed

Each row lists a choice for the owner before `STY-170` moves from `Needs grilling` to
`Proposed` (covering open question `D3`, design selection and every drawing rule the
sample sheet and trace surfaced).

| #   | Decision                                                                                                                        | Options                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Journey 1 — `RoadmapsPage` interaction model** (`STY-170` Rough shape, `D4`)                                                  | **(a) `1C` — Segmented view bar (`All roadmaps (N)` \| `Assigned to you (n)`) with quiet `Assigned to you` card tag in `All` (recommended)**; (b) `1B` — Split overview (`Assigned to you` pinned above `Other roadmaps`); (c) `1A` — Inline card tag + toolbar toggle                                                                             |
| 2   | **`RoadmapsPage` card assigned-lead visibility (`STY-170` `D3` — explored across `1A4`, `1B3`, `1C4`, `1C5`)**                  | **(a) Option 2a — Product Leads only via `Roadmap.canEdit` (no extra API call, Admins/Viewers see today's clean cards unchanged) (recommended)**; (b) Option 2b — Show `Assigned leads: …` on every `RoadmapCard` for all roles via `useRoadmapAssignments` (with `1C5`'s retryable error alert on failure)                                        |
| 3   | **Journey 2 — `AccountPage` layout & `EPC-030` headroom** (`STY-170` Rough shape, `D6`)                                         | **(a) `2C` — Full-width `Profile and organisation` card (role beside `Assigned roadmaps`) over `Sign-in methods` \| `Sessions` (recommended)**; (b) `2B` — Dedicated full-width `Assigned roadmaps` card between top row and `Sessions`; (c) `2A` — Inline inside existing left `Profile and organisation` card                                    |
| 4   | **Zero-assigned Product Lead cue on `RoadmapsPage`** (rule chosen per model: `1A3`, `1B2`, `1C3`)                               | **(a) Match the chosen Journey 1 model (`1C`: keep `Assigned to you (0)` tab with calm empty state `1C3`; `1B`: compact inset note `1B2`; `1A`: omit toggle + calm summary clause `1A3`) (recommended)**; (b) Hide the filter/tab/split altogether when assigned count is `0` and show only the calm summary clause                                |
| 5   | **Self-cue badge and tab wording on `RoadmapsPage`** (drawing rule; `GLOSSARY.md` _Assignment_ / _Assigned lead_)               | **(a) `"Assigned to you"` (Welsh draft `"Neilltuwyd i chi"`) — aligns directly with `Assigned leads` and `Assigned roadmaps` (recommended)**; (b) `"You lead this"` / `"Your roadmaps"`                                                                                                                                                            |
| 6   | **Metadata & truncation cap on `AccountPage` roadmap links** (drawing rule: `2A3` vs `2B1` vs `STY-182` `AssignedRoadmapsCell`) | **(a) Family colour swatch + title link + `Not published` badge (when unpublished), capped at 3 with `Show all N` in `2A`/`2C` (recommended)**; (b) Plain links only (matching `Members`, no swatch or `Not published` badge); (c) Uncapped full list with family name and `Unpublished changes` badge as in `2B1`                                 |
| 7   | **If `2C` is chosen: layout for Admins and Viewers on `AccountPage`** (`D6`)                                                    | **(a) Keep `STY-109`'s 3-card layout unchanged for Admins and Viewers until `EPC-030` (recommended)**; (b) Use `2C`'s full-width top card (without the right-hand roadmaps column) for all roles so every user sees one consistent Account grid                                                                                                    |
| 8   | **Mid-edit access loss (`STY-181`) while `RoadmapsPage` is filtered to `Assigned to you`** (trace edge case)                    | **(a) Filter strictly by `Roadmap.canEdit` — a roadmap whose edit access was just lost drops out of `Assigned to you` while staying visible in `All roadmaps` and in the sidebar's unpublished-changes count so the lead can open it and discard (recommended)**; (b) Keep roadmaps with local pending edits in `Assigned to you` with a quiet cue |
| 9   | **If Option 2b is chosen: max names on `RoadmapCard`'s `Assigned leads` line** (drawing rule; `STY-168` D9 `formatNameList`)    | **(a) Cap at 2 names (`"Carys Evans, Rhys Pritchard and 1 other"`), keeping card footers compact on 375px phone (recommended)**; (b) Cap at 3 names (matching `Roadmap detail`)                                                                                                                                                                    |

## Not yet drawn

- **Dark theme artboards**: every frame uses `apps/editor/src/styles/globals.css` semantic
  tokens (zero hardcoded colour literals), so dark mode follows via `.dark` and will be
  verified with light and dark captures during `STY-170` delivery (`screenshots.md`).
- **Loading skeletons on `RoadmapsPage` and `AccountPage`**: `RoadmapsPage` reuses
  shipped `RoadmapGridSkeleton` (hiding the filter/tabs until the roadmaps list loads);
  `AccountPage`'s `Assigned roadmaps` area renders two `Skeleton` lines while
  `useRoadmaps()` is pending, matching `Members`' `AssignedRoadmapsCell`.
- **Expired-session states**: `AccountPage` already renders `AccountExpired` (`STY-109`)
  whenever `state.status === "expired"`; `RoadmapsPage` already keeps cached roadmaps (and
  their cached `canEdit` flags) visible under the `Reconnect` prompt.
- **`RoadmapsPage` roadmaps-list error and zero-roadmaps empty states**: reuse shipped
  `RoadmapsErrorState` and `RoadmapsEmptyState` unchanged (no filter/tabs shown when the
  tenant has 0 roadmaps or when `useRoadmaps()` fails with no cached data).
- **Zero-membership `/account` screen**: continues rendering inside `HeaderOnlyShell` with
  `"You aren't a member of an organisation yet."` and no assigned-roadmaps block.
- **Expanded `Show fewer` state in `2A3` / `2C` (`> 3` assigned roadmaps)**: mirrors
  `Members`' `AssignedRoadmapsCell` (`Show all N` / `Show fewer` with accessible names
  per WCAG 2.5.3).
- **`2A` / `2C` failed roadmaps read alert**: reuses `2B3`'s exact retryable `alert e`
  pattern (`Couldn't load your assigned roadmaps` + `Retry`) inside the inline / right-hand
  roadmaps block.
- **Welsh review of draft strings**: new `STY-170` English and Welsh keys go through
  `copywriter` and full `cy.ts` catalogue parity (all six Welsh CLDR plural forms for
  every count) at build time, with human Welsh review before launch per `ADR-008`.

## What does not change

- **Google Sheets mode (`VITE_DATA_SOURCE=sheets` or unset)**: `RoadmapsPage` keeps its
  `"Your roadmaps"` heading (`D5`), shows no assigned-roadmaps badge, filter, tabs or
  split, and has no `/account` page.
- **Navigation sidebar and phone drawer (`NavigationSidebar`, `NavigationDrawer`)**:
  unchanged (`D2`) — search, collapsible families, `Close all`, draggable width, 64px
  rail and unpublished-changes narrowing stay as shipped.
- **Admin and Viewer `AccountPage` (`D6`)**: no assigned-roadmaps block is shown to
  Admins (`roadmaps:edit-any`) or Viewers (no `roadmaps:edit`).
- **Assignment management flows (`STY-168`, `STY-169`)**: adding co-leads, self-unassigning
  and Admin assignment checklists stay on `Roadmap detail` and `Members` — `STY-170` adds
  no writes.
- **Public roadmap data and public site (`apps/public-site/`)**: completely untouched.

## Related

- [EPC-027: Editor roadmap editing on the API](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md)
  and
  [STY-170: Assigned-roadmaps visibility on the Roadmap list and Account page](../backlog/EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md)
- [EPC-030: Multi-tenant organisation switching and onboarding UX](../backlog/EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)
- [Members, invitations and roadmap assignments UX analysis](members-and-assignments-ux-analysis.md)
- [API-mode sign-in and Account UX analysis](api-sign-in-and-account-ux-analysis.md)
- [Page headers UX analysis](page-headers-ux-analysis.md)
- [ADR-008: Internationalisation — English and Welsh](../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-010: Align the UI with the DHCW design system](../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [ADR-019: The API authorises every route by a declared policy](../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md)
- [Product Lead persona](../backlog/personas/product-lead.md),
  [Tenant Admin persona](../backlog/personas/tenant-admin.md),
  [Viewer persona](../backlog/personas/viewer.md)
- [Prototypes HTML page](assigned-roadmaps-visibility-ux-analysis/assigned-roadmaps-visibility-ux-prototypes.html)
