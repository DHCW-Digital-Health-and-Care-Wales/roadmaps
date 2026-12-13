# STY-170: Assigned-roadmaps visibility on the Roadmap list and Account page

- **Status**: Needs grilling — UX designs settled (`D2`–`D9`, 2026-12-13: revised `1C`
  with `Assigned leads` replacing `Public product lead` on API-mode cards, and `2C`
  without `Not published` tags on `/account`); remaining details (`Q1`–`Q9`) ready for
  grilling from the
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
quickly on the Roadmap list (revised Design `1C`, `D7`, with `Assigned leads` replacing
`Public product lead` on API-mode cards for all roles, `D8`) and review them as read-only
links on their Account page (Design `2C` without `Not published` tags, `D9`), fulfilling
[Product Lead persona](../personas/product-lead.md) A15 while keeping peer roadmaps easy
to browse. The navigation sidebar and Google Sheets mode stay unchanged (`D2`, `D5`). Nine
detail questions (`Q1`–`Q9`, mirroring rows 4–12 of the
[UX analysis](../../analysis/assigned-roadmaps-visibility-ux-analysis.md#decisions-needed))
wait on grilling before acceptance scenarios are written.

## Scope

- **API-mode `RoadmapsPage` (`features/roadmaps/`, `i18n/`)**: retitles the page heading
  to `"Roadmaps"` (`D5`), shifts `+ Add a roadmap` and `Refresh` right-aligned onto the
  heading line on desktop (`D7`), adds a compact `size="sm"` (`32px`) joined `All
roadmaps (N)` | `Assigned to you (n)` view switch underneath (opening on `All roadmaps`,
  transient per visit, `D4`, `D7`), shows quiet green `Assigned to you` card tags in
  `All`, and replaces `Public product lead: …` in API-mode `RoadmapCard` footers with
  `Assigned leads: …` for every role via `useRoadmapAssignments` + `useRoadmapLeads`
  reconciliation (`D8`).
- **API-mode `AccountPage` (`features/auth/`, `i18n/`)**: uses Design `2C` (`D9`) —
  full-width `Profile and organisation` card placing `Assigned roadmaps` (read-only links
  without `Not published` tags + recourse hint, `D6`, `D9`) beside `Role`, with `Sign-in
methods` beside `Sessions` below and vertical layout headroom for `EPC-030` multi-tenant
  memberships; omitted for Admins and Viewers.
- **Untouched**: `NavigationSidebar` / `NavigationDrawer` (`D2`), Google Sheets mode
  (keeps `"Your roadmaps"` and `Public product lead: …` on cards), `Public product lead`
  on `Roadmap detail`, assignment write flows (`STY-168`, `STY-169`), and the public site.

## Open questions

Each remaining open question mirrors rows 4–12 of
[assigned-roadmaps-visibility-ux-analysis.md](../../analysis/assigned-roadmaps-visibility-ux-analysis.md#decisions-needed)
(rows 1–3 are settled in `D7`–`D9`) for grilling before acceptance scenarios are written:

- **Q1** (analysis #4): Should the `Assigned to you` view use a flat alphabetical list or
  keep family headings (`1C` vs `docs/GLOSSARY.md`)? _Example_: Carys leads 2 roadmaps in
  Citizen Services and 1 in Single Record and switches to `Assigned to you (3)`. Today the
  glossary defines the Roadmap list as grouped by family.
  - (a) **Flat alphabetical title order with family shown inline (recommended)** — drops
    sparse 1-card family headings in the assigned-only view and updates `docs/GLOSSARY.md`
    _Roadmap list_ to note that departure.
  - (b) **Keep family headings even in the assigned-only view (as in `1A2`)** — keeps
    glossary grouping unchanged at the cost of sparse headings for small counts.

- **Q2** (analysis #5): Should the selected `RoadmapsPage` view survive navigating into a
  roadmap and back within the same tab (`D4` "per visit" scope)? _Example_: Carys switches
  to `Assigned to you (3)`, opens `NHS Wales App`, and goes back to the Roadmap list.
  Today `RoadmapsPage` holds no filter state.
  - (a) **Keep the selected view in in-memory tab state across in-app navigation, resetting
    on full reload, sign-out or tenant change (keyed by active tenant slug beside
    `NavigationSearchProvider`) (recommended)** — saves a repeat click without adding URL
    params or `localStorage`, and clears cleanly when switching tenant.
  - (b) **Reset to `All roadmaps` every time `RoadmapsPage` unmounts** — simpler component
    state, but Carys lands back on `All roadmaps` after visiting a roadmap.

- **Q3** (analysis #6): How should `RoadmapsPage` behave for a Product Lead with zero
  assigned roadmaps (`1C3`)? _Example_: Nia Williams joins as a Product Lead with 0
  assigned roadmaps and opens `/#/dhcw/`. Today she sees all 12 roadmaps with no cue that
  she leads none.
  - (a) **Keep `Assigned to you (0)` in the view switch leading to a calm empty box with
    `Show all roadmaps` (`1C3`) (recommended)** — keeps the control discoverable and
    explains how to get assigned.
  - (b) **Hide the view switch at 0 assigned and show only a calm summary clause** —
    removes any empty-view click at the cost of hiding the control until Nia's first
    assignment.

- **Q4** (analysis #7): What copy should `AccountPage` show when a Product Lead has zero
  assigned roadmaps (`D6`, `2A2`, `2B2`)? _Example_: Nia Williams (0 assigned) opens
  `/account`. Today no assigned roadmaps block exists.
  - (a) **Show `"No roadmaps assigned to you yet"` + one-sentence recourse hint
    (recommended)** — keeps `"assigned"` wording consistent across both screens.
  - (b) **Reuse shipped `members.assignedRoadmaps.notLeading` (`"Not leading any roadmaps
yet"`) + recourse hint** — reuses an existing catalogue string at the cost of mixing
    `"leading"` beside `"Assigned roadmaps"`.

- **Q5** (analysis #8): Which phrasing should `RoadmapsPage` use for the self-cue and
  empty state? _Example_: Carys sees her editable cards beside `Assigned leads: …`. Today
  no self-cue exists.
  - (a) **Consistent `"assigned"` wording (`"Assigned to you"`, `"No roadmaps assigned to
you yet"`) (recommended)** — aligns with `Assigned leads` and `Assigned roadmaps`.
  - (b) **`"You lead this"` / `"Not leading any roadmaps yet"`** — shorter phrasing that
    reuses the existing Members string.

- **Q6** (analysis #9): Which link styling and truncation cap should `AccountPage`
  roadmap links use (`D9` removes `Not published` tags; `2C3` vs `STY-182`
  `AssignedRoadmapsCell`)? _Example_: Carys leads 5 roadmaps and opens `/account`. Today
  `Members` shows plain links capped at 3 with `Show all N`.
  - (a) **Family colour swatch + underlined title link, capped at 3 per organisation with
    `Show all N` (recommended)** — adds calm scannability while keeping `AccountPage`
    compact for leads with many products and multi-tenant `EPC-030` rows.
  - (b) **Plain underlined links only, capped at 3 (matching `Members`)** — minimal markup
    and exact reuse of `AssignedRoadmapsCell` styling without swatches.
  - (c) **Uncapped list with family colour swatch + underlined title link** — avoids a
    `Show all N` click, stretching the top card taller when a lead holds many products.

- **Q7** (analysis #10): Under Design `2C` (`D9`), should Admins and Viewers keep today's
  3-card `AccountPage` layout (`D6`)? _Example_: Gareth Davies (Admin) opens `/account`.
  Today he sees `Profile and organisation` beside `Sign-in methods` over full-width
  `Sessions`.
  - (a) **Keep `STY-109`'s 3-card layout unchanged for Admins and Viewers until `EPC-030`
    (recommended)** — zero change for roles that have no assigned-roadmaps block.
  - (b) **Use `2C`'s full-width top card (without the right-hand roadmaps column) for all
    roles** — one uniform grid across every role, slightly widening the top card for Admins
    and Viewers.

- **Q8** (analysis #11): When a Product Lead loses edit access mid-edit (`STY-181`),
  should that roadmap stay in `Assigned to you`? _Example_: Carys has `Assigned to you
(3)` selected, holds unpublished changes on `NHS Wales App`, and an Admin unassigns her so
  a refetch flips `canEdit` to `false`.
  - (a) **Filter strictly by `Roadmap.canEdit` (recommended)** — `NHS Wales App` drops out
    of `Assigned to you` while remaining reachable in `All roadmaps` and via the sidebar's
    unpublished-changes count so she can open it and discard.
  - (b) **Retain roadmaps with local pending edits in `Assigned to you` with a quiet cue**
    — keeps the roadmap visible inside the filtered view, at the cost of mixing an
    unassigned roadmap into `Assigned to you`.

- **Q9** (analysis #12): Under `D8`, how many names should `RoadmapCard`'s `Assigned
leads` line show before truncating? _Example_: a roadmap has 4 assigned leads and
  appears in the 375px phone grid. Today `Roadmap detail` caps inline names at 3
  (`NAMED_LEADS`).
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
- **D7** (owner, 2026-12-13, UX prototypes review): Journey 1 (`RoadmapsPage`) uses
  revised Design `1C` — `+ Add a roadmap` and `Refresh` right-aligned on the heading line
  on desktop (matching the Roadmap detail header), compact `size="sm"` (`32px`) joined
  `All roadmaps (N)` | `Assigned to you (n)` view switch underneath (extracting a shared
  segmented switch from `ItemsViewSwitch` without its narrow single-button collapse), and
  quiet green `Assigned to you` card tags in `All roadmaps`.
- **D8** (owner, 2026-12-13, UX prototypes review, resolves `D3`): on API-mode
  `RoadmapCard`, show `Assigned leads: …` for every role via `useRoadmapAssignments` (with
  `useRoadmapLeads` two-read reconciliation and `RoadmapsErrorState` warning alert on
  failure) and drop the `Public product lead: …` line from `RoadmapCard` (`Public product
lead` remains on `Roadmap detail` and on `RoadmapCard` in Google Sheets mode).
- **D9** (owner, 2026-12-13, UX prototypes review): Journey 2 (`AccountPage`) uses Design
  `2C` — full-width `Profile and organisation` card placing `Assigned roadmaps` beside
  `Role`, with `Sign-in methods` beside `Sessions` below (scaling vertically across
  multiple organisations under `EPC-030` as drawn in `2C2`/`2C3`), with no `Not published`
  tag on `AccountPage` roadmap links.
