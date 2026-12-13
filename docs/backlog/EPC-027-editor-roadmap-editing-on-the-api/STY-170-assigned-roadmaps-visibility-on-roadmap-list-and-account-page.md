# STY-170: Assigned-roadmaps visibility on the Roadmap list and Account page

- **Status**: Needs grilling — Step 1 scope narrowed (`D2`–`D6`, 2026-12-13); awaiting
  owner design selection from the
  [UX analysis](../../analysis/assigned-roadmaps-visibility-ux-analysis.md)
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-167 (hard), STY-168 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — builds on existing Roadmap list, Account page and
  cached roadmaps/assignments queries

## Summary

Helps Product Leads in organisations with many products spot their own assigned roadmaps
quickly on the Roadmap list and review them as read-only links on their Account page,
fulfilling [Product Lead persona](../personas/product-lead.md) A15 while keeping peer
roadmaps easy to browse. The navigation sidebar and Google Sheets mode stay unchanged
(`D2`, `D5`). Alternative desktop and phone designs are ready in the
[UX analysis](../../analysis/assigned-roadmaps-visibility-ux-analysis.md) and wait on the
owner's decisions (`Q1`–`Q12`) before acceptance scenarios are written.

## Scope

- **API-mode `RoadmapsPage` (`features/roadmaps/`, `i18n/`)**: retitles the page heading
  to `"Roadmaps"` (`D5`), opens showing all roadmaps (or assigned-first with peers
  visible) with any filter transient per visit (`D4`), and adds a calm way for Product
  Leads (`roadmaps:edit` without `roadmaps:edit-any`) to spot or filter to their assigned
  roadmaps (plus optional all-roles assigned-lead names on cards pending `Q2`).
- **API-mode `AccountPage` (`features/auth/`, `i18n/`)**: lists a Product Lead's assigned
  roadmaps as read-only links to each roadmap's detail page with a recourse hint for
  co-lead/self-unassign/admin changes (`D6`) and structural layout headroom for `EPC-030`
  multi-tenant memberships; omitted for Admins and Viewers.
- **Untouched**: `NavigationSidebar` / `NavigationDrawer` (`D2`), Google Sheets mode
  (keeps `"Your roadmaps"`), assignment write flows (`STY-168`, `STY-169`), and the public
  site.

## Open questions

Each question mirrors its row in
[assigned-roadmaps-visibility-ux-analysis.md](../../analysis/assigned-roadmaps-visibility-ux-analysis.md#decisions-needed)
for the owner to settle before acceptance scenarios are written:

- **Q1**: Which interaction model should `RoadmapsPage` use for Journey 1 (`D4`)?
  _Example_: Carys Evans leads 3 of 12 DHCW roadmaps across 2 families and opens `/#/dhcw/`.
  Today she sees all 12 roadmaps grouped by family with no cue showing which 3 she can edit.
  - (a) **`1C` — Joined view switch (`All roadmaps (N)` | `Assigned to you (n)`, extracting
    a shared segmented switch from `ItemsViewSwitch`) + quiet `Assigned to you` card tag in
    `All` (recommended)** — adds a joined `role="group"` (`aria-pressed`) switch below the
    toolbar (no new Tabs primitive, keeping both buttons visible at 375px) and a calm green
    card tag in `All`, switching to a flat grid of her 3 roadmaps on click.
  - (b) **`1B` — Split overview (`Assigned to you` pinned above `Other roadmaps`)** — puts
    her 3 roadmaps at the top immediately with zero clicks and moves her other 9 peer
    roadmaps under `Other roadmaps`, splitting families that span both.
  - (c) **`1A` — Inline card tag + toolbar toggle** — adds a count clause (`· 3 assigned to
you`) and a pressed-state filter button beside `Add a roadmap` and `Refresh`, keeping
    family headings when filtered.

- **Q2**: Should `RoadmapCard` show assigned leads only to Product Leads or to every role
  (`D3`, explored across `1A4`, `1B3`, `1C4`, `1C5`)? _Example_: Gareth Davies (Admin) and
  Huw Owen (Viewer) open `/#/dhcw/`. Today `RoadmapCard` shows only the public free-text
  `Public product lead: …` line.
  - (a) **Option 2a — Self-only via `Roadmap.canEdit` for Product Leads (recommended)** —
    keeps Admins and Viewers on today's clean cards with zero extra API call or failure
    state (they continue seeing every roadmap's assigned leads on `Members` and `Roadmap
detail`).
  - (b) **Option 2b — Show `Assigned leads: …` on every `RoadmapCard` for all roles** —
    adds a `useRoadmapAssignments` read on `RoadmapsPage`, `useRoadmapLeads` two-read
    reconciliation, a second lead line in every card footer, and an independent
    `RoadmapsErrorState` warning alert if the assignments read fails.

- **Q3**: Which `AccountPage` layout should Journey 2 use for `Assigned roadmaps` and
  `EPC-030` headroom (`D6`)? _Example_: Carys Evans opens `/account` to check which roadmaps
  she leads. Today she sees `Profile and organisation` beside `Sign-in methods` over a
  full-width `Sessions` card, with no roadmap list.
  - (a) **`2C` — Full-width `Profile and organisation` card (role beside `Assigned
roadmaps`) over `Sign-in methods` | `Sessions` (recommended)** — moves `Profile and
organisation` full-width at the top and pairs `Sign-in methods` beside `Sessions`
    below, giving each future `EPC-030` membership its own row (noting `EPC-030` will still
    add per-tenant reads when a person leads roadmaps in multiple organisations).
  - (b) **`2B` — Dedicated full-width `Assigned roadmaps` card** — keeps the existing top
    row untouched and inserts a full-width card above `Sessions` with 2-column compact
    linked rows; separates roadmaps from the membership card when `EPC-030` arrives.
  - (c) **`2A` — Inline inside existing left `Profile and organisation` card** — keeps the
    exact 3-card grid and appends `Assigned roadmaps` below `Role`, stretching the left
    card taller than `Sign-in methods`.

- **Q4**: Should the `Assigned to you` view use a flat alphabetical list or keep family
  headings (`1B` / `1C` vs `docs/GLOSSARY.md`)? _Example_: Carys leads 2 roadmaps in Citizen
  Services and 1 in Single Record and switches to `Assigned to you (3)`. Today the glossary
  defines the Roadmap list as grouped by family.
  - (a) **Flat alphabetical title order with family shown inline (recommended)** — drops
    sparse 1-card family headings in the assigned-only view and updates `docs/GLOSSARY.md`
    _Roadmap list_ to note that departure.
  - (b) **Keep family headings even in the assigned-only view (as in `1A2`)** — keeps
    glossary grouping unchanged at the cost of sparse headings for small counts.

- **Q5**: Should the selected `RoadmapsPage` view survive navigating into a roadmap and
  back within the same tab (`D4` "per visit" scope)? _Example_: Carys switches to `Assigned
to you (3)`, opens `NHS Wales App`, and goes back to the Roadmap list. Today
  `RoadmapsPage` holds no filter state.
  - (a) **Keep the selected view in in-memory tab state across in-app navigation, resetting
    on full reload, sign-out or tenant change (keyed by active tenant slug beside
    `NavigationSearchProvider`) (recommended)** — saves a repeat click without adding URL
    params or `localStorage`, and clears cleanly when switching tenant.
  - (b) **Reset to `All roadmaps` every time `RoadmapsPage` unmounts** — simpler component
    state, but Carys lands back on `All roadmaps` after visiting a roadmap.

- **Q6**: How should `RoadmapsPage` behave for a Product Lead with zero assigned roadmaps
  (`1A3`, `1B2`, `1C3`)? _Example_: Nia Williams joins as a Product Lead with 0 assigned
  roadmaps and opens `/#/dhcw/`. Today she sees all 12 roadmaps with no cue that she leads
  none.
  - (a) **Match the chosen Journey 1 model (recommended)** — in `1C` keep `Assigned to you
(0)` leading to a calm empty box with `Show all roadmaps`; in `1B` show a compact calm
    inset note above all 12 roadmaps; in `1A` omit the toggle and add a calm summary clause.
  - (b) **Hide the view switch, toggle or split at 0 assigned and show only a calm summary
    clause** — removes any empty-view click at the cost of hiding the control until Nia's
    first assignment.

- **Q7**: What copy should `AccountPage` show when a Product Lead has zero assigned roadmaps
  (`D6`, `2A2`, `2B2`)? _Example_: Nia Williams (0 assigned) opens `/account`. Today no
  assigned roadmaps block exists.
  - (a) **Show `"No roadmaps assigned to you yet"` + one-sentence recourse hint (and
    optional `Show all roadmaps` link in `2B`) (recommended)** — keeps `"assigned"` wording
    consistent across both screens.
  - (b) **Reuse shipped `members.assignedRoadmaps.notLeading` (`"Not leading any roadmaps
yet"`) + recourse hint** — reuses an existing catalogue string at the cost of mixing
    `"leading"` beside `"Assigned roadmaps"`.

- **Q8**: Which phrasing should `RoadmapsPage` use for the self-cue and empty state?
  _Example_: Carys sees her own cards beside `Public product lead: Citizen Services team`.
  Today no self-cue exists.
  - (a) **Consistent `"assigned"` wording (`"Assigned to you"`, `"N assigned to you"`,
    `"No roadmaps assigned to you yet"`) (recommended)** — aligns with `Assigned leads` and
    `Assigned roadmaps` without colliding with `Public product lead`.
  - (b) **`"You lead this"` / `"Not leading any roadmaps yet"`** — shorter, more informal
    phrasing that shares `"lead"` with the free-text public field.

- **Q9**: Which metadata and truncation cap should `AccountPage` roadmap links use (`2A3` vs
  `2B1`)? _Example_: Carys leads 5 roadmaps (including unpublished `Patient messaging`) and
  opens `/account`. Today `Members` shows plain links capped at 3 with `Show all N`.
  - (a) **Family colour swatch + title link + `Not published` badge (when unpublished),
    capped at 3 with `Show all N` in `2A`/`2C` (recommended)** — adds calm scannability
    while keeping `AccountPage` compact for leads with many products.
  - (b) **Plain links only, capped at 3 (matching `Members`)** — minimal markup and exact
    reuse of `AssignedRoadmapsCell` styling without status tags.
  - (c) **Uncapped full list with family name and `Unpublished changes` badge (as in `2B1`)**
    — richest status overview, best suited if `2B` is chosen.

- **Q10**: If `2C` is chosen, should Admins and Viewers keep today's 3-card `AccountPage`
  layout (`D6`)? _Example_: Gareth Davies (Admin) opens `/account`. Today he sees `Profile
and organisation` beside `Sign-in methods` over full-width `Sessions`.
  - (a) **Keep `STY-109`'s 3-card layout unchanged for Admins and Viewers until `EPC-030`
    (recommended)** — zero change for roles that have no assigned-roadmaps block.
  - (b) **Use `2C`'s full-width top card (without the right-hand roadmaps column) for all
    roles** — one uniform grid across every role, slightly widening the top card for Admins
    and Viewers.

- **Q11**: When a Product Lead loses edit access mid-edit (`STY-181`), should that roadmap
  stay in `Assigned to you`? _Example_: Carys has `Assigned to you (3)` selected, holds
  unpublished changes on `NHS Wales App`, and an Admin unassigns her so a refetch flips
  `canEdit` to `false`.
  - (a) **Filter strictly by `Roadmap.canEdit` (recommended)** — `NHS Wales App` drops out
    of `Assigned to you` while remaining reachable in `All roadmaps` and via the sidebar's
    unpublished-changes count so she can open it and discard.
  - (b) **Retain roadmaps with local pending edits in `Assigned to you` with a quiet cue**
    — keeps the roadmap visible inside the filtered view, at the cost of mixing an
    unassigned roadmap into `Assigned to you`.

- **Q12**: If Option 2b is chosen, how many names should `RoadmapCard`'s `Assigned leads`
  line show before truncating? _Example_: a roadmap has 4 assigned leads and appears in the
  375px phone grid. Today `Roadmap detail` caps inline names at 3 (`NAMED_LEADS`).
  - (a) **Cap at 2 names via `formatNameList` (`"Carys Evans, Rhys Pritchard and 2
others"`) (recommended)** — keeps card footers compact at 375px.
  - (b) **Cap at 3 names (matching `Roadmap detail`)** — uniform cap across both screens,
    wrapping slightly taller on phone cards.

## Decisions

- **D1** (owner, 2026-12-09, grilling R1 #4a): record `RoadmapsPage` and `AccountPage`
  assigned-roadmaps visibility as a persistent follow-on `Placeholder` in `EPC-027` rather
  than widening the initial Members and Roadmap detail UX prototypes.
- **D2** (owner, 2026-12-13, UX prototypes Step 1 #1a): keep `NavigationSidebar` and
  `NavigationDrawer` unchanged; `STY-170` covers `RoadmapsPage` and `AccountPage` only.
- **D3** (owner, 2026-12-13, UX prototypes Step 1 #2c): leave `RoadmapCard` assigned-lead
  visibility open to explore in the prototypes — compare Product-Lead-only `Roadmap.canEdit`
  against showing assigned-lead names on every card for all roles (`useRoadmapAssignments`).
- **D4** (owner, 2026-12-13, UX prototypes Step 1 #3a): open `RoadmapsPage` showing all
  roadmaps (or assigned-first with peer roadmaps still visible), with any filter transient
  per visit (reset on reload, no URL parameter or `localStorage`).
- **D5** (owner, 2026-12-13, UX prototypes Step 1 #4a): allow API mode to title
  `RoadmapsPage` `"Roadmaps"` (and matching Welsh), leaving Google Sheets mode's `"Your
roadmaps"` untouched.
- **D6** (owner, 2026-12-13, UX prototypes Step 1 #5a): on `AccountPage`, show the
  assigned-roadmaps list for Product Leads (`roadmaps:edit` without `roadmaps:edit-any`)
  only, as read-only links to each roadmap's detail page, with a hint about where to
  change assignments or unassign themselves (omitting the section for Admins and Viewers).
