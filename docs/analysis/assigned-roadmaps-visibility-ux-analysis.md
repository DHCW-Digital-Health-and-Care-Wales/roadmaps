# Assigned-roadmaps visibility on the Roadmap list and Account page — UX analysis

- **Date**: 2026-12-13
- **Question**: how should the Roadmap Editor's API-mode Roadmap list (`/$tenantSlug/`) and
  Account page (`/account`) help Product Leads with many products spot and review the
  roadmaps they are assigned to while keeping peer roadmaps calm and easy to browse
  (`STY-170`, `product-lead.md` A15) — and should `RoadmapCard` stay self-only via
  `Roadmap.canEdit` or also list assigned leads for Admins, Product Leads and Viewers via
  `useRoadmapAssignments` (`STY-170` D3)?
- **Scope**: `STY-196`, `STY-197` and `STY-170` (`EPC-027`) across `RoadmapsPage` (`/$tenantSlug/`) and
  `AccountPage` (`/account`) in API mode, grounded in `ADR-008`, `ADR-010`, `ADR-019`
  (§What members and assigned leads may do), `STY-109` Design 3B (`AccountPage`),
  `STY-180` / `STY-168` / `STY-182` / `STY-169` (roadmap assignments), and the owner's
  Step 1 scope decisions (`STY-170` `D2`–`D6`, 2026-12-13): `NavigationSidebar` /
  `NavigationDrawer` stays unchanged (`D2`), `RoadmapsPage` opens showing all roadmaps (or
  assigned-first with peer roadmaps visible) with any filter transient per visit (`D4`),
  the API-mode `RoadmapsPage` heading reads `"Roadmaps"` leaving Sheets mode's `"Your
roadmaps"` untouched (`D5`), `AccountPage` shows read-only links plus a recourse hint
  for Product Leads (`roadmaps:edit` without `roadmaps:edit-any`) only (`D6`), and
  `RoadmapCard` assigned-lead visibility was explored across designs (`D3`, subsequently
  resolved by `D8`). Base `800bba80`. Only documents and one prototype page were added; no
  application code
  and no correction to the `ux-prototypes` skill's `mock.css` or starter were needed (the
  page's shared stylesheet uses `mock.css`'s `.ab.wide` / `.dev.wide` workspace shell and
  `apps/editor/src/styles/globals.css` semantic tokens, verified against live API-mode
  captures at 1280px and 375px).
- **Prototypes**: one self-contained page of **frames**,
  [`assigned-roadmaps-visibility-ux-prototypes.html`](assigned-roadmaps-visibility-ux-analysis/assigned-roadmaps-visibility-ux-prototypes.html).
  The frames shape fits because every decision is about screen structure, visual scanning
  hierarchy, card density (`D3` Option 2a vs Option 2b), `AccountPage` placement with
  `EPC-030` multi-tenant structural headroom, and calm empty/error states rather than
  keyboard/touch editing inside one control. Six designs across two journeys (3 and 3),
  **23 desktop-and-phone artboards** (`46` frames) in total, each frame stamped with its
  automatic `<journey><design><screen><D|M>` screen code (`1A1D`–`2C4M`; e.g. `1C2` for an
  artboard, `1C2M` for its phone frame).
- **Sample world**: invented for Sunday 13 December 2026 (`13 Rhagfyr 2026`), extending
  the DHCW cast from
  [Members, invitations and roadmap assignments UX analysis](members-and-assignments-ux-analysis.md)
  to **12 active roadmaps** (`2 not published`) across four product families plus
  `No product family`, so the "many products" pain point (`product-lead.md` A15) is
  genuinely tested. Tenant: `Digital Health and Care Wales` (slug `dhcw`; Welsh `Iechyd a
Gofal Digidol Cymru`). Prototype family swatches use `globals.css` semantic tokens
  (`--link-hover`, `--status-success-border`, `--link`, `--destructive`, `--border`) so
  the prototype stylesheet carries zero colour literals; in the app `RoadmapSwatch`
  renders each family's stored `#rrggbb` data colour unchanged across themes per `ADR-010`.
  Families and roadmaps: **Citizen Services** (`Appointment booking` Beta, assigned to
  Dafydd Owen; `NHS Wales App` Live, public free-text Product lead `Citizen Services team`
  [planted mismatch vs assigned leads], assigned to Carys Evans & Rhys Pritchard, carrying
  `2 unpublished changes` in Carys's active session; `Patient messaging` Beta · `Not
published`, assigned to Carys Evans), **Data & Analytics** (`Cancer informatics` Live,
  assigned to Rhys Pritchard; `National Data Resource` Live, **0 assigned leads**),
  **Medicines & Diagnostics** (`Electronic prescribing` Live, assigned to Rhys Pritchard;
  `Pathology results` Beta, **0 assigned leads**; `Radiology requests` Discovery, assigned
  to Rhys Pritchard), **Single Record** (`Community nursing notes` Discovery, **0 assigned
  leads**; `Hospital discharge summaries` Live, assigned to Dafydd Owen; `Shared care
record` Live, assigned to Carys Evans), and **No product family** (`Welsh Clinical
Portal` Live · `Not published`, assigned to Dafydd Owen). Signed-in readers: **Carys
  Evans** (`carys.evans@wales.nhs.uk`, Google, last signed in `13 December 2026 at 09:14`,
  **Product lead**, **3 assigned roadmaps** across 2 families, `1 not published`, `1
roadmap has unpublished changes` in the sidebar and `Unpublished changes` on `NHS Wales
App`; **9 other roadmaps** across 5 groups); **Nia Williams**
  (`nia.williams@wales.nhs.uk`, Google, `13 December 2026 at 08:40`, **Product lead**,
  **0 assigned roadmaps**, 0 unpublished changes); **Gareth Davies** (**Admin**,
  `roadmaps:edit-any`, 0 assignments); **Huw Owen** (**Viewer**, read-only, 0
  assignments). Four explicitly named variant moments test scaling and failures:
  **`2A3`** (many roadmaps: Carys assigned to **5** of the 12 roadmaps — `Appointment
booking`, `NHS Wales App`, `Patient messaging`, `Shared care record`, `Welsh Clinical
Portal` — capped at 3 + `Show all 5`), **`2B3`** (fresh-tab initial-load failure on
  `/account`: Carys opens `/account` directly in a new tab with **0 pending edits** and
  `useRoadmaps()` failing with no cached list, so the sidebar renders pages-only per
  `RoadmapNavigation` S4), **`2C2`** (`EPC-030` multi-tenant layout: Carys as Product lead
  in **two** organisations — `Digital Health and Care Wales` [`Current`, 3 roadmaps] and
  `Cardiff and Vale University Health Board` [2 roadmaps: `Cardiology waiting list`,
  `Outpatient triage`]), and **`2C3`** (`EPC-030` 3-organisation stress test: DHCW [`Current`, Product lead, 5 roadmaps capped at 3 + `Show all 5`], Cardiff and
  Vale UHB [Product lead, isolated retryable error panel], and Swansea Bay University
  Health Board [Viewer, single-column row]). Welsh width checks (`1C6`, `2C4`) reuse
  `apps/editor/src/i18n/locales/cy.ts` verbatim (`Iechyd a Gofal Digidol Cymru`, `Golygydd
Mapiau Trywydd`, `Mapiau Trywydd`, `Sefydliad`, `Chwilio`, `Pob map trywydd`, `1 map
trywydd â newidiadau heb eu cyhoeddi`, `Cau pob un`, `Teuluoedd, categorïau a
sefydliadau`, `Aelodau`, `12 o fapiau trywydd, 2 heb eu cyhoeddi`, `Ychwanegu map
trywydd`, `Adnewyddu`, `Heb ei gyhoeddi`, `Newidiadau heb eu cyhoeddi`, `Arweinwyr
penodedig: …`, `Dim`, `… (chi)`, `Diweddarwyd …`, `Cyfrif`, `Yn ôl i'r mapiau trywydd`, `Proffil
a sefydliad`, `Rôl`, `Arweinydd cynnyrch`, `Mapiau trywydd a neilltuwyd`, `Ffyrdd o
fewngofnodi`, `Sesiynau`, `Allgofnodi`, `Allgofnodi ym mhobman`), sample-world Welsh
  tenant content (`Roadmap.family` `LocalisedText` data, not `cy.ts` keys: `Gwasanaethau
Dinasyddion`, `Data a Dadansoddeg`, `Meddyginiaethau a Diagnosteg`, `Cofnod Sengl`), and
  **draft Welsh UI strings** for the three stories’ catalogue keys (`Mapiau trywydd`,
  `Neilltuwyd i chi`, `Neilltuwyd i chi (3)`, `Golwg mapiau trywydd`, and the Account
  recourse hint `Agorwch fap trywydd a dewiswch Rheoli arweinwyr i ychwanegu cyd-arweinydd
neu ddad-neilltuo eich hun, neu gofynnwch i weinyddwr newid eich neilltuadau.`).

## Settled design

_Settled 2026-12-13 in `STY-170` D2–D22. D23 assigns the list filter to `STY-196`,
Account to `STY-197` and card footers and combined checks to `STY-170`. See
[Outcome](#outcome)._

- **Journey 1 — `RoadmapsPage` (revised Design `1C`, `D4`, `D5`, `D7`, `D8`, `D10`–`D13`,
  `D16`–`D21`)**: API mode retitles the page `"Roadmaps"` (Sheets keeps `"Your roadmaps"`),
  right-aligns `+ Add a roadmap` and `Refresh` on the heading row on desktop in both modes,
  and aligns `roadmaps.loadFailed` / `refreshFailed` to `"the roadmaps"` in both modes. For
  Product Leads (`roadmaps:edit` without `roadmaps:edit-any`), a compact `size="sm"`
  (`32px`) joined `All roadmaps (N)` | `Assigned to you (n)` switch (extracted
  `SegmentedSwitch<T>`) sits beneath, opening on `All roadmaps` (persisting across in-app
  navigation in an in-memory provider beside `NavigationSearchProvider`), with quiet green
  `Assigned to you` tags in `All`, a flat alphabetical `Assigned to you` view with inline
  family (updating `docs/GLOSSARY.md` _Roadmap list_), strict `Roadmap.canEdit` filtering,
  and `Assigned to you (0)` leading to a calm empty panel. API-mode `RoadmapCard` footers
  replace `Public product lead: …` with `Assigned leads: …` (capped at 2 names in API
  order, inline `aria-hidden` `Skeleton` while loading/reconciling) for every role via one
  list-level bidirectional reconciliation hook and single-alert `RoadmapsErrorState`.
- **Journey 2 — `AccountPage` (Design `2C`, `D6`, `D9`, `D13`–`D15`, `D22`)**: unified `2C`
  grid across all roles — full-width `Profile and organisation` over `Sign-in methods`
  beside `Sessions`. Product Leads see `Assigned roadmaps (n)` beside `Role` as plain
  underlined links (no swatches, no `Not published` / `Unpublished changes` tags), capped
  at 3 via a `RoadmapLinkList` shared with `Members`, split `>=1` / `0`-assigned recourse
  hints, and `RoadmapsErrorState` (`titleAs="div"` on initial failure); Admins and Viewers
  omit the right-hand column. `EPC-030` adds multi-tenant reads and per-org headings later.
- **Untouched (`D2`, `D6`)**: `NavigationSidebar` / `NavigationDrawer`, assignment writes
  (`STY-168`, `STY-169`), Google Sheets assignment UI, and the public site.

## Readers and where they are

Three internal NHS Wales personas use these two screens (DHCW first; nothing one tenant
holds is visible to another, `ADR-015`):

- **Product Lead** ([product-lead.md](../backlog/personas/product-lead.md)): the primary
  reader for all three stories. Spends about 30 minutes a week updating public roadmaps (A1),
  desktop-primary with phone as a secondary device for quick checks (A2). Often leads
  multiple products with co-leads (A12). In a tenant with many products, needs to spot
  their assigned roadmaps quickly in the Roadmap list and review them on their Account
  page while browsing peer roadmaps calmly without disabled-control clutter (A15).
- **Tenant Admin** ([tenant-admin.md](../backlog/personas/tenant-admin.md)): a dual-hatted
  senior lead or delivery manager who lands on the same Roadmap list (T1, T2) and can edit
  every roadmap via `roadmaps:edit-any`. Informed `D3` (resolved by `D8`, Option 2b):
  seeing who is assigned before stepping in on a roadmap (T4) is now surfaced directly on
  API-mode `RoadmapCard` footers in place of `Public product lead`. On `AccountPage`,
  Admins share `2C`'s unified card grid (`D15`) with no `Assigned roadmaps` column (`D6`).
- **Viewer** ([viewer.md](../backlog/personas/viewer.md)): visits occasionally on desktop
  or phone to review drafts and check who leads a product (V1, V2), expecting calm
  read-only screens with no disabled clutter (V3). Informed `D3` (resolved by `D8`) on
  `RoadmapsPage`; on `AccountPage`, Viewers share `2C`'s unified card grid (`D15`) with no
  `Assigned roadmaps` column (`D6`).

Every screen holds English and Welsh copy (`ADR-008`), keeping `Mapiau Trywydd` on one
line at 375px (`1C6M`, `2C4M`).

## Journeys covered

| Group                                                         | Journeys                                                                                                                                                                                                                                                                                                                          | Stories                                                                          |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1. Finding and browsing assigned roadmaps on the Roadmap list | Spot assigned roadmaps among 12 products; filter or scan to own roadmaps while keeping peer roadmaps calm and browsable; handle 0-assigned newly joined Product Lead; compare Option 2a (self-only `Roadmap.canEdit`) vs Option 2b (all-roles `Assigned leads` on cards + independent failed-load alert); Welsh 375px width check | `STY-196` and `STY-170`, building on `STY-117`, `STY-139`, `STY-180`, `STY-168`  |
| 2. Reviewing assigned roadmaps on the Account page            | Review currently assigned roadmaps as read-only links to each roadmap's detail page with a recourse hint for co-lead/self-unassign/admin changes; handle 0-assigned lead, many roadmaps (>3), fresh-tab initial-load failure (`Retry`), `EPC-030` multi-tenant layout headroom, and Welsh 375px width check                       | `STY-197` on `STY-109` (3B) and `STY-182`, then `STY-170` S9, ahead of `EPC-030` |

Persona assumptions relied on: Product Lead A1, A2, A4, A9, A10, A12, A14, A15; Tenant
Admin T1, T2, T4; Viewer V1, V2, V3.

**Excluded** (and why):

- **Navigation sidebar & phone drawer (`NavigationSidebar`, `NavigationDrawer`)**:
  excluded by owner decision `D2` (the three stories cover only the Roadmap
  list and Account journeys).
- **Assignment management / self-unassign controls on `RoadmapsPage` or `AccountPage`**:
  excluded by `D6` (stays on `Roadmap detail` `STY-168` and `Members` `STY-169`, where
  co-leads and unpublished changes are visible before confirming).
- **Admin & Viewer assigned-roadmaps blocks on `AccountPage`**: omitted by `D6` (their
  existing role summary already states their access).
- **Retired roadmaps (`STY-048`)**: deferred to later `EPC-027` stories; `GET /roadmaps`
  returns active roadmaps only.
- **Multi-tenant organisation switcher, `/` picker & multi-tenant `/account` fetches
  (`EPC-030`)**: separate epic (`AccountPage` designs only preserve structural layout
  headroom; cross-tenant reads arrive with `EPC-030`).
- **Google Sheets mode assignment UI** and **public site (`apps/public-site/`)**: untouched
  (Sheets mode adopts the shared right-aligned desktop header layout per `D20` and `"the
roadmaps"` failure copy per `D21`, while keeping `"Your roadmaps"` per `D5`, `Public
product lead: …` per `D8`, and zero assignment UI per `D19`).

## What every design shares

- **Settled API-mode workspace shell (`STY-109` Design 1A, `STY-113` D3)**: unchanged
  256px navy sidebar with `Organisation / Digital Health and Care Wales`, search,
  collapsible families, `1 roadmap has unpublished changes` (when Carys holds pending
  edits), `Families, categories and organisations` and `Members`, plus the header (`Roadmap
Editor` on desktop, icon-only controls beside one-line `Roadmaps` / `Mapiau Trywydd` on
  375px phone).
- **DHCW visual system & two-column desktop grid (`ADR-010`, `CardGrid`)**: semantic
  tokens from `apps/editor/src/styles/globals.css` only, square bordered cards with
  `--shadow-card-bar`, 2-column desktop card grid beside the open 256px sidebar
  (`@xl:grid-cols-2`), and single-column stacking at 375px.
- **Calm peer visibility & consistent vocabulary (`product-lead.md` A15, `copywriter`,
  `docs/GLOSSARY.md`)**: unassigned peer cards carry no `"View only"` tag, lock icon or
  disabled styling. Badge roles stay distinct: neutral grey for product status (`Live`,
  `Beta`), outlined white for `Not published`, info blue for `Unpublished changes`, and
  calm DHCW green (`--status-success-*`) for `Assigned to you`. Plain British English in
  sentence case using consistent `"assigned"` phrasing (avoiding `"You lead N"` beside
  `"Public product lead: …"`), and zero internal jargon (`"canEdit"`, `"RLS"`,
  `"tenantSlug"`).
- **Permission-gated visibility & reconciliation (`ADR-019`, `STY-180`)**: checks test
  `roadmaps:edit` without `roadmaps:edit-any` (`useTenantPermission`), never role names.
  Option 2a uses `Roadmap.canEdit` from the already-mounted `useRoadmaps()` query with
  zero extra API requests for the single active workspace tenant; Option 2b additionally
  reads `useRoadmapAssignments` (`STY-180`) and reuses `useRoadmapLeads`'s reconciliation
  rule so a card never shows `"Carys Evans (you)"` when `Roadmap.canEdit` is `false`
  (re-reading both queries once until they agree).
- **Shipped error-state behaviour (`RoadmapsErrorState`)**: `1C5`, `2B3` and `2C3`
  illustrate the `network` error kind (`WifiOffIcon`); delivery reuses
  `RoadmapsErrorState` and `useFailureMessages()`, varying icon, copy and `Retry`
  availability by `AppErrorKind` (`network`, `forbidden`, `rate-limited`, `invalid-data`,
  etc.) using the shipped failure strings (dropping `1C5`'s prototype-only reassurance
  sentence unless added through `copywriter`). `1C5` (assignments read beside loaded
  roadmaps) uses `variant="alert"` with `subject="assignments"` (`warning` tone). `2B3` /
  `2C3` (initial `/account` load with nothing cached) use `variant="panel"` (`destructive`
  tone, adding `"div"` to `RoadmapsErrorState`'s `titleAs` so the panel title stays compact
  beneath `2C`'s `<h3>` `Assigned roadmaps` heading without triggering `AlertTitle`'s
  `text-heading-m` heading scale, `STY-170` `D22`, and reusing `"Couldn't load the assigned
roadmaps"` / a copywriter-approved Account key, `D21`). When a background refetch fails
  while cached roadmaps exist, `AccountPage` uses `variant="alert"` (`warning` tone,
  `roadmaps.refreshFailed`) above the cached roadmaps.
- **No writes & transient list filtering (`D4`, `D6`)**: the three stories change no stored
  data and publish nothing. Any `RoadmapsPage` filter resets on full reload (no URL parameter
  or `localStorage`), and `RoadmapsPage` opens showing all roadmaps (or assigned-first
  with peer roadmaps visible below).

## 1. Finding and browsing assigned roadmaps on the Roadmap list

Carys Evans (Product lead) opens `/#/dhcw/` with 30 minutes to update her roadmaps. DHCW
holds 12 active roadmaps across 4 product families and `No product family`; Carys is
assigned to 3 (`NHS Wales App` with 2 unpublished changes, `Patient messaging` not
published, and `Shared care record`) while browsing 9 peer roadmaps calmly. Nia Williams
(newly joined Product lead, 0 assigned) opens the same page and must see all 12 peer
roadmaps without hitting an empty home screen or noisy alarm. Each of the three
interaction models below also includes an **Option 2b** comparison frame (`1A4` Admin
Gareth Davies, `1B3` Product Lead Carys Evans, `1C4` Viewer Huw Owen and `1C5`
independent failed-load alert) originally drawn to weigh `D3` (now resolved by `D8` in
revised `1C`).

| Design                                                                                                           | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Strengths                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Risks                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A. Inline badge & toolbar toggle (`1A1`–`1A4`)                                                                   | Keeps the exact family-grouped grid. Adds `· 3 assigned to you` (`· No roadmaps assigned to you yet` for Nia, `1A3`) to the count line, a quiet green `Assigned to you` badge on editable cards, and a right-aligned `Assigned to you (3)` pressed-state toggle (`aria-pressed`, green active state in `1A2`, omitted at 0 assigned) on the toolbar beside `+ Add a roadmap` and `Refresh`. Filtered (`1A2`), keeps family headings for matching families and offers `Show all 12 roadmaps`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Smallest change to `RoadmapsPage`; preserves every family grouping in both all and filtered states (zero departure from `docs/GLOSSARY.md` _Roadmap list_); zero extra vertical band on desktop (`1A1D`).                                                                                                                                                                                                                                                                                                                                                  | Mixes a view filter into the action toolbar beside `+ Add a roadmap` and `Refresh` — on 375px phone (`1A1M`, `1A2M`) it wraps onto a second row that reads like a third action button. When filtered to 3 roadmaps across 2 families (`1A2`), family headings feel sparse for a 2+1 split.                                                                                                                                                       |
| B. Split overview (Assigned above Other) (`1B1`–`1B3`)                                                           | Zero clicks to spot own roadmaps: pins an `Assigned to you (3)` flat 2-column grid (title-sorted, showing family inline above/beside category with no repetitive `Assigned to you` badge) above a horizontal rule and `Other roadmaps (9)` grouped under nested `<h3>` family headings (`1B1`). For Nia (0 assigned, `1B2`), replaces the top section with a compact calm inset note above all 12 roadmaps grouped by family.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Zero interaction needed on arrival — Carys's 3 roadmaps are immediately above the fold on desktop and phone (`1B1`), with zero extra badges on her cards and all 9 peer roadmaps calmly below on the same scrollable page; nested `<h3>` family headings keep screen-reader structure clear.                                                                                                                                                                                                                                                               | Splits a product family across two parts of the page (`Citizen Services` has 2 cards at the top and `Appointment booking` under `Other roadmaps`), which can surprise leads scanning by family. For a lead assigned to 6–8 products, peer roadmaps get pushed well below the fold on desktop and phone.                                                                                                                                          |
| **C. Joined view switch (`All` \| `Assigned to you`), aligned header & `Assigned leads` on cards (`1C1`–`1C6`)** | Matches the Roadmap detail header by placing `+ Add a roadmap` and `Refresh` right-aligned on the same line as the `Roadmaps` heading on desktop (stacking cleanly on 375px phone), and places the joined `role="group"` + `aria-pressed` view switch (`All roadmaps (12)` \| `Assigned to you (3)`) directly beneath at the compact `size="sm"` (`32px`) height of `ItemsViewSwitch` on Roadmap detail pages (extracted into a shared segmented switch without the narrow single-button collapse). Opens on `All roadmaps (12)` (`D4`, `1C1`) with quiet green `Assigned to you` tags on editable cards. Replaces `Public product lead: …` in the API-mode card footer with `Assigned leads: …` (Option 2b via `useRoadmapAssignments` + `useRoadmapLeads` reconciliation) for all roles (`1C1`, `1C2`, `1C4`, `1C6`; Sheets mode keeps `Public product lead`). Switching to `Assigned to you (3)` (`1C2`) shows a flat title-sorted 2-column grid with family inline (stacked above category on phone, `1C2M`). `1C3` shows Nia's calm empty box with `Show all roadmaps`; `1C5` shows the warning alert when assignments fail while `All`/`Assigned` still works. Tested in Welsh at 375px (`1C6M`). | Reclaims the vertical band above the first card by putting actions beside the heading and shrinking the view switch to `32px`; cleanly separates _actions_ (top right) from _view mode_ (under the heading); replaces `Public product lead` with `Assigned leads` on API-mode cards so every role sees who leads each roadmap with **zero card-height bloat** and no confusing double-lead-line collision; matches `ItemsViewSwitch` with no new `Tabs` primitive; keeps families intact in `All roadmaps` and fits on one row at 375px in Welsh (`1C6M`). | Requires extracting the joined two-button switch from `ItemsViewSwitch`, adding `useRoadmapAssignments` + `useRoadmapLeads` reconciliation and its independent warning alert (`1C5`) to `RoadmapsPage`, and keeping `Public product lead` on `Roadmap detail` (and on `RoadmapCard` in Google Sheets mode only). Flat title-sorted ordering in `Assigned to you` is a documented departure from `docs/GLOSSARY.md` _Roadmap list_ (Decision #4). |

**Settled direction (owner, 2026-12-13, `STY-170` `D7`, `D8`)**: **Design `1C` revised** — right-aligned
`+ Add a roadmap` and `Refresh` on the heading row, compact `size="sm"` (`32px`) joined
view switch underneath, and `Assigned leads: …` replacing `Public product lead: …` on
API-mode `RoadmapCard` footers (`Public product lead` remains on `Roadmap detail` and in
Google Sheets mode).

- **Why revised `1C` improves on the initial `1C` + Option 2a recommendation**: moving
  `+ Add a roadmap` and `Refresh` beside the heading (matching `RoadmapHeader` and
  `MembersPage`) and sizing the view switch to `32px` removes the vertical height penalty;
  dropping `Public product lead: …` from API-mode cards removes the double-lead-line
  collision and card-height bloat that previously weighed against Option 2b, giving
  Admins, Product Leads and Viewers assigned-lead visibility across the grid cleanly.
  (`1A` and `1B` remain below for comparison.)

## 2. Reviewing assigned roadmaps on the Account page

Carys Evans or Nia Williams opens `/account` from the header `AccountMenu` inside the
authenticated workspace shell to check their role and which roadmaps they are currently
assigned to (`D6`), and to see where to add a co-lead, unassign themselves or ask an
admin to change assignments. Admins (Gareth Davies) and Viewers (Huw Owen) share `2C`'s
unified card grid (`D15`) with the `Assigned roadmaps` column omitted (`D6`). In today's single-tenant UI, all three designs
read `Roadmap.canEdit` from the active workspace's already-mounted `useRoadmaps()` query
(`RootLayout` sets `RoadmapScopeContext` from `useWorkspaceTenant()`, falling back to
`memberships[0]` on `/account`) — requiring no extra API call today, while noting below
what `EPC-030` will need once a person leads roadmaps in multiple organisations.

| Design                                                                            | Idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Strengths                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Risks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Inline inside `Profile and organisation` card (`2A1`–`2A3`)                    | Keeps `STY-109`'s exact 3-card grid (`Profile and organisation` \| `Sign-in methods` / `Sessions`) and appends a rule-separated `Assigned roadmaps (3)` block below `Role` inside the left card: swatch + plain underlined links (no `Not published` tag, `D9`), capped at 3 with `Show all 5` (`2A3`, mirroring `Members` `STY-182`), and the one-sentence recourse hint.                                                                                                                                                                                                                                                                                                                                                                                                                 | Minimal structural change to `account-page.tsx`; keeps assigned roadmaps directly tied to the organisation membership they belong to; zero extra cards on desktop or phone.                                                                                                                                                                                                                                                                                                                                                              | Stretches the left card taller than `Sign-in methods` on desktop (`2A1D`, `2A3D`), leaving noticeable white space in `Sign-in methods`; requires truncating at 3 (`2A3`) to keep card height contained; when `EPC-030` adds a second organisation, stacking multiple orgs + roadmaps inside a half-width column gets cramped.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| B. Dedicated full-width `Assigned roadmaps` card (`2B1`–`2B3`)                    | Keeps the top 2-column row (`Profile and organisation` \| `Sign-in methods`) balanced exactly as shipped, and inserts a full-width (`md:col-span-2`) `Assigned roadmaps (3)` card above `Sessions` (`2B1`) with an active-organisation subtitle, 2-column compact linked rows (swatch, title link, family, `Unpublished changes`), and the recourse hint. Omitted for Admins/Viewers. Shows Nia empty (`2B2`) and fresh-tab initial-load failure (`2B3`).                                                                                                                                                                                                                                                                                                                                  | Balanced top row on desktop; generous width for 2-column linked rows (no 3-item cap needed for typical lead counts); clean drop-in card that omits for Admins/Viewers and isolates a failed roadmaps read (`2B3`) without altering the Profile card.                                                                                                                                                                                                                                                                                     | Decouples assigned roadmaps from the organisation membership card above it — once `EPC-030` adds multi-tenant memberships, organisations either repeat across two separate cards or need a layout rework. Slightly heavier card chrome on a calm settings page (bordered rows inside a bordered card, `2B1`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **C. Full-width `Profile and organisation` card (`EPC-030`-first) (`2C1`–`2C4`)** | Promotes `Profile and organisation` to a full-width top card with a two-column inner split for each membership (left: organisation name + calm `Current` badge when 2+ tenants, `Role` and summary; right: `Assigned roadmaps (n)` swatch + underlined links with no `Not published` tag [`D9`], capped at 3 per org, omitted cleanly for Admin/Viewer memberships), placing `Sign-in methods` and `Sessions` side by side below (`2C1`). When 2+ memberships exist, the card label pluralises to `Profile and organisations` and a single shared recourse note sits at the foot of the card (`2C2` shows Carys as Product lead in 2 tenants; `2C3` shows 3 tenants with a 5-roadmap cap, an isolated per-tenant error panel, and a Viewer row). `2C4` verifies Welsh at 1280px and 375px. | Best visual balance above the fold on 1280px desktop (`Sign-in methods` and `Sessions` stay evenly paired below regardless of tenant count); binds each organisation's role and its assigned roadmaps directly together; scales cleanly to 2–3+ tenants including multiple Product Lead memberships (`2C2`) and mixed roles with per-tenant error isolation (`2C3`) without reflowing other cards; clicking any roadmap link routes directly to `/#/$tenantSlug/roadmaps/$id`; clean single-column stack on 375px phone (`2C1M`–`2C4M`). | Slightly reorders the existing `AccountPage` grid compared with `STY-109` (puts `Sign-in methods` and `Sessions` side by side instead of full-width `Sessions`). **Multi-tenant data & heading cost deferred to `EPC-030`**: today's `useRoadmaps()` only fetches the single active workspace tenant (`memberships[0]` on `/account`), so `EPC-030` will issue one tenant-scoped `GET /api/v1/tenants/{tenantSlug}/roadmaps` per Product Lead membership (skipping Admin/Viewer orgs), each with its own loading skeleton and isolated error panel (`2C3`), and should promote each organisation name to an `<h3>` heading (nesting `Assigned roadmaps` beneath it or naming it per org) so screen-reader heading navigation distinguishes repeated `Assigned roadmaps` blocks across tenants. |

**Settled direction (owner, 2026-12-13, `STY-170` `D9`, `D14`, `D15`, `D22`)**: **Design
`2C` (Full-width `Profile and organisation` card) across all roles, with plain underlined
links capped at 3 (no swatches, no `Not published` tags)** — omitting the right-hand
`Assigned roadmaps` column for Admins and Viewers (`D6`, `D15`), extracting a shared
`RoadmapLinkList` with `Members` (`D14`), and reusing `RoadmapsErrorState`
(`variant="panel"`, `titleAs="div"` on an initial-load failure, and `variant="alert"` above
cached roadmaps on a failed background refetch) inside the right-hand roadmaps column if
`useRoadmaps()` fails on `/account`. `2C2` and `2C3` show how multi-tenant memberships
stack inside the same top card once `EPC-030` lands.

## Decisions needed

All rows below are settled in `STY-170` (`D7`–`D17`, with `D18`–`D22` settling loading,
permission gating, Sheets-mode header/copy alignment and error-title details on
2026-12-13).

| #   | Decision                                                                                                                               | Options                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Journey 1 — `RoadmapsPage` interaction model** (`STY-170` `D4`, **settled `D7`**)                                                    | **(a) `1C` revised — Right-aligned `+ Add a roadmap` + `Refresh` on heading row + compact `size="sm"` joined view switch (`All roadmaps (N)` \| `Assigned to you (n)`) below + quiet `Assigned to you` card tag in `All` (settled `D7`, 2026-12-13)**; (b) `1B` — Split overview (`Assigned to you` pinned above `Other roadmaps`); (c) `1A` — Inline card tag + toolbar toggle                                                                          |
| 2   | **`RoadmapsPage` card assigned-lead visibility (`STY-170` `D3`, settled `D8`)**                                                        | **(a) Option 2b replacing `Public product lead` on API-mode cards — Show `Assigned leads: …` on every `RoadmapCard` for all roles via `useRoadmapAssignments` (with `useRoadmapLeads` reconciliation and `RoadmapsErrorState` warning alert on failure), dropping `Public product lead` from API-mode cards while keeping it on `Roadmap detail` and in Google Sheets mode (settled `D8`, 2026-12-13)**; (b) Option 2a — Self-only via `Roadmap.canEdit` |
| 3   | **Journey 2 — `AccountPage` layout & `EPC-030` headroom** (`STY-170` `D6`, **settled `D9`**)                                           | **(a) `2C` — Full-width `Profile and organisation` card (role beside `Assigned roadmaps`, no `Not published` tags, scaling across 2–3+ tenants in `2C2`/`2C3`) over `Sign-in methods` \| `Sessions`, noting `EPC-030` will add per-tenant reads (settled `D9`, 2026-12-13)**; (b) `2B` — Dedicated full-width `Assigned roadmaps` card; (c) `2A` — Inline inside existing left `Profile and organisation` card                                           |
| 4   | **Grouping in `Assigned to you` view (`1B` / `1C` departure from `docs/GLOSSARY.md` _Roadmap list_, settled `D10`)**                   | **(a) Flat alphabetical title order with inline family name (`1B1`, `1C2`), updating `docs/GLOSSARY.md` _Roadmap list_ to note the assigned-only view (settled `D10`, 2026-12-13)**; (b) Keep family headings even in the filtered/split assigned view (as in `1A2`, no glossary change)                                                                                                                                                                 |
| 5   | **Returning to `RoadmapsPage` within the same tab (`STY-170` `D4` "per visit" scope, settled `D11`)**                                  | **(a) Keep the selected view in an in-memory provider beside `NavigationSearchProvider` across in-app navigation, resetting on full reload, sign-out, person/tenant change or switch loss (settled `D11`, 2026-12-13)**; (b) Reset to `All roadmaps` every time `RoadmapsPage` unmounts and remounts                                                                                                                                                     |
| 6   | **Zero-assigned Product Lead behaviour on `RoadmapsPage`** (`STY-170` `D12`, `1C3`)                                                    | **(a) Keep `Assigned to you (0)` in the view switch leading to a calm empty box with `Show all roadmaps` (`1C3`) (settled `D12`, 2026-12-13)**; (b) Hide the view switch when assigned count is `0` and show only a calm summary clause                                                                                                                                                                                                                  |
| 7   | **Zero-assigned empty state & recourse hint on `AccountPage`** (`STY-170` `D6`, `D13`, `2A2`)                                          | **(a) Show `"No roadmaps assigned to you yet"` + distinct 0-assigned recourse hint (settled `D13`, 2026-12-13)**; (b) Reuse shipped `members.assignedRoadmaps.notLeading` (`"Not leading any roadmaps yet"`) + recourse hint                                                                                                                                                                                                                             |
| 8   | **Self-cue & empty wording on `RoadmapsPage`** (`STY-170` `D13`, `GLOSSARY.md` _Assignment_ / _Assigned lead_)                         | **(a) Consistent `"assigned"` wording — `"Assigned to you"`, `"No roadmaps assigned to you yet"` — aligning with `Assigned leads` and `Assigned roadmaps` (settled `D13`, 2026-12-13)**; (b) `"You lead this"` / shipped `"Not leading any roadmaps yet"`                                                                                                                                                                                                |
| 9   | **Link styling & truncation cap on `AccountPage` (`STY-170` `D14`, `D9` drops `Not published` tags; `2C3` vs `AssignedRoadmapsCell`)** | (a) Family colour swatch + underlined title link, capped at 3 per organisation with `Show all N`; **(b) Plain underlined links only, capped at 3 via shared `RoadmapLinkList` matching `Members` (no swatch; settled `D14`, 2026-12-13)**; (c) Uncapped list with family colour swatch + underlined title link                                                                                                                                           |
| 10  | **Layout for Admins and Viewers on `AccountPage` under `2C`** (`STY-170` `D6`, `D9`, `D15`)                                            | (a) Keep `STY-109`'s 3-card layout unchanged for Admins and Viewers until `EPC-030`; **(b) Use `2C`'s unified full-width top card (without the right-hand roadmaps column) over `Sign-in methods` \| `Sessions` for all roles (settled `D15`, 2026-12-13)**                                                                                                                                                                                              |
| 11  | **Mid-edit access loss (`STY-181`) while `RoadmapsPage` is narrowed to `Assigned to you`** (`STY-170` `D16`)                           | **(a) Filter strictly by `Roadmap.canEdit` — a roadmap whose edit access was just lost drops out of `Assigned to you` while staying visible in `All roadmaps` and in the sidebar's unpublished-changes count so the lead can open it and discard (settled `D16`, 2026-12-13)**; (b) Keep roadmaps with local pending edits in `Assigned to you` with a quiet cue                                                                                         |
| 12  | **Max names on `RoadmapCard`'s `Assigned leads` line** (`STY-170` `D8`, `D17`; `STY-168` D9 `formatNameList`)                          | **(a) Cap at 2 names in API alphabetical order (`"Carys Evans, Rhys Pritchard and 2 others"` for 4 leads), keeping card footers compact on 375px phone (settled `D17`, 2026-12-13)**; (b) Cap at 3 names (matching `Roadmap detail`)                                                                                                                                                                                                                     |

## Not yet drawn

- **Dark theme artboards**: every frame uses `apps/editor/src/styles/globals.css` semantic
  tokens (zero hardcoded colour literals), so dark mode follows via `.dark` and will be
  verified with light and dark captures in each delivery (`screenshots.md`).
- **Loading skeletons on `RoadmapsPage` and `AccountPage`**: `RoadmapsPage` reuses
  shipped `RoadmapGridSkeleton` (hiding the view switch/filter until the roadmaps list
  loads); while `useRoadmapAssignments` (`D8`) is in flight after roadmaps load (or while
  reconciling a disagreeing card), each affected `RoadmapCard` footer renders a single
  inline `aria-hidden` `Skeleton` (no per-card `role="status"`, omitted from
  `aria-describedby`, never claiming `None`, settled `D18`). `AccountPage`'s `Assigned
roadmaps` area renders a single `Skeleton` placeholder plus screen-reader loading text
  matching `Members`' `AssignedRoadmapsCell`.
- **Cached-list refetch error on `AccountPage`**: `2B3` / `2C3` show initial-load failures
  with nothing cached. When `useRoadmaps()` already holds cached roadmaps in the tab and a
  background refetch fails, TanStack Query keeps the cached list — so the sidebar and
  `AccountPage` keep showing the cached roadmaps beneath `RoadmapsErrorState`
  (`variant="alert"`), matching `RoadmapsPage`.
- **Non-network error kinds (`RoadmapsErrorState`)**: `1C5`, `2B3` and `2C3` depict
  `network` (`WifiOffIcon`); delivery reuses `RoadmapsErrorState` (`variant="alert"` with
  `subject="assignments"` for `1C5`, `variant="panel"` with `titleAs="div"` inside `2C`
  for initial-load failure per `D22`, and `variant="alert"` above cached roadmaps) and
  `useFailureMessages()`, so `forbidden`, `rate-limited`, `invalid-data` and other
  `AppErrorKind` values render their own shipped icon, copy and Retry rule.
- **Expired-session states**: `AccountPage` already renders `AccountExpired` (`STY-109`)
  whenever `state.status === "expired"`; `RoadmapsPage` already keeps cached roadmaps (and
  their cached `canEdit` flags) visible under the `Reconnect` prompt.
- **`RoadmapsPage` roadmaps-list error and zero-roadmaps empty states**: reuse shipped
  `RoadmapsErrorState` (with `D21`'s `"the roadmaps"` titles) and `RoadmapsEmptyState`,
  showing no view switch or filter when the tenant has 0 roadmaps or when `useRoadmaps()`
  fails with no cached data.
- **Zero-membership `/account` screen**: continues rendering inside `HeaderOnlyShell` with
  `"You aren't a member of an organisation yet."` and no assigned-roadmaps block.
- **Expanded `Show fewer` state in `2A3` / `2C` (`> 3` assigned roadmaps)**: mirrors
  `Members`' `AssignedRoadmapsCell` via shared `RoadmapLinkList` (`D14`, plain underlined
  links without swatches; `Show all N` / `Show fewer` with Account-specific accessible
  names per WCAG 2.5.3).
- **`2A` / `2C` failed roadmaps read state**: reuses `RoadmapsErrorState`
  (`variant="panel"` with `titleAs="div"` on an initial-load failure per `D22`, and
  `variant="alert"` above cached roadmaps on a failed background refetch) inside the
  right-hand roadmaps block.
- **Welsh review of draft strings**: each delivery’s new English and Welsh keys go through
  `copywriter` and full `cy.ts` catalogue parity (all six Welsh CLDR plural forms for
  every count) at build time, with human Welsh review before launch per `ADR-008`.

## What does not change

- **Google Sheets mode assignment UI (`VITE_DATA_SOURCE=sheets` or unset)**: `RoadmapsPage`
  adopts the shared right-aligned desktop header layout (`D20`) and `"the roadmaps"`
  failure copy (`D21`), while keeping its `"Your roadmaps"` heading (`D5`), `Public product
lead: …` on cards (`D8`), zero assigned-roadmaps badge/view switch (`D19`), and no
  `/account` page.
- **Navigation sidebar and phone drawer (`NavigationSidebar`, `NavigationDrawer`)**:
  unchanged (`D2`) — search, collapsible families, `Close all`, draggable width, 64px
  rail and unpublished-changes narrowing stay as shipped.
- **Admin and Viewer `AccountPage` assigned-roadmaps section (`D6`, `D15`)**: Admins and
  Viewers share `2C`'s unified card grid (`D15`) with no `Assigned roadmaps` column (`D6`).
- **Assignment management flows (`STY-168`, `STY-169`)**: adding co-leads, self-unassigning
  and Admin assignment checklists stay on `Roadmap detail` and `Members`. The three stories add
  no writes.
- **Public roadmap data and public site (`apps/public-site/`)**: completely untouched.

## Outcome

All owner scope, design and grilling decisions (`D2`–`D22`, 2026-12-13) are recorded in
[STY-170](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md),
which retains S2, S4 and S9. Under the owner’s sizing split (D23),
[STY-196](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-196-find-assigned-roadmaps-on-the-roadmap-list.md)
takes S1, S3, S5, S8 and S10, and
[STY-197](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-197-see-assigned-roadmaps-on-account.md)
takes S6 and S7. Each delivery covers its own S9 states before `STY-170` completes
the checks across both pages.

- **Journey 1 (`D4`, `D5`, `D7`, `D8`, `D10`–`D13`, `D16`–`D21`)**: revised Design `1C`
  (right-aligned `+ Add a roadmap` + `Refresh` on the heading line in both modes, `"the
roadmaps"` failure copy in both modes, compact `size="sm"` joined view switch for Product
  Leads persisting across in-app navigation, flat alphabetical `Assigned to you` view with
  inline family updating `docs/GLOSSARY.md`, `Assigned to you (0)` calm empty box, strict
  `canEdit` filtering, quiet green `Assigned to you` tags in `All`, and `Assigned leads`
  capped at 2 names replacing `Public product lead` on API-mode cards with inline skeleton
  loading and bidirectional reconciliation).
- **Journey 2 (`D6`, `D9`, `D13`–`D15`, `D22`)**: Design `2C` unified across all roles
  (full-width `Profile and organisation` card over `Sign-in methods` | `Sessions`, plain
  underlined links capped at 3 via shared `RoadmapLinkList` with no swatches or `Not
published` tags, split `>=1` / `0`-assigned recourse hints, `titleAs="div"` error panels;
  multi-tenant per-org reads and org heading hierarchy deferred to `EPC-030`).

## Related

- [EPC-027: Editor roadmap editing on the API](../backlog/EPC-027-editor-roadmap-editing-on-the-api/README.md)
  and
  [STY-170: See assigned leads on roadmap cards](../backlog/_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md)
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
