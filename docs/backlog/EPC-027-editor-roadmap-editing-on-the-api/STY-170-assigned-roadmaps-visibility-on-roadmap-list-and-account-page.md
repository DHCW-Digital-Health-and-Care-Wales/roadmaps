# STY-170: Assigned-roadmaps visibility on the Roadmap list and Account page

- **Status**: Proposed — all UX designs and grilling decisions settled (`D1`–`D22`); ready
  to implement
- **Type**: Feature
- **Area**: Domain + Features/UI + Routing + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-167 (hard), STY-168 (hard), STY-182 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — builds on existing Roadmap list, Account page and
  cached roadmaps/assignments queries
- **Delivered**: _(PR link in merge history)_

## Summary

Helps Product Leads with many products spot their assigned roadmaps quickly on the
Roadmap list — right-aligned desktop header actions, a compact joined `All roadmaps` |
`Assigned to you` view switch, quiet green `Assigned to you` card tags in `All`, and
`Assigned leads` replacing `Public product lead` on API-mode cards for every role — and
review them as read-only plain links (capped at 3) on their Account page inside a unified
full-width `Profile and organisation` card across all roles, fulfilling
[Product Lead persona](../personas/product-lead.md) A15. Deliberately leaves the
navigation sidebar, assignment write flows, Google Sheets assignment UI, and multi-tenant
`EPC-030` reads untouched.

## Scope

- **Domain (`domain/assignments/`)**: pure bidirectional two-read reconciliation helper
  comparing `Roadmap.canEdit` against `useRoadmapAssignments` for Product Leads, shared by
  `RoadmapsPage` and `useRoadmapLeads` (`RoadmapDetailPage`).
- **Roadmaps & shared UI (`features/assignments/`, `features/roadmaps/`, `routes/`)**:
  extract generic `SegmentedSwitch<T>` from `ItemsViewSwitch`; retitle API-mode
  `RoadmapsPage` to `"Roadmaps"` (`D5`); right-align `+ Add a roadmap` and `Refresh` on
  the heading row on desktop in both modes (`D7`, `D20`); add an in-memory view provider
  beside `NavigationSearchProvider` in `WorkspaceLayout` (`D11`); add the Product-Lead-only
  view switch, flat alphabetical `Assigned to you` grid with inline family, 0-assigned
  empty box, and `Assigned to you` tags in `All` (`D10`, `D12`, `D13`, `D19`); add one
  list-level assignments hook with bidirectional reconciliation, inline `Skeleton` loading,
  joint `Refresh`, `403` session check, single-alert precedence, and `Assigned leads: …`
  (capped at 2 names) replacing `Public product lead: …` on API-mode `RoadmapCard` footers
  for all roles (`D8`, `D17`, `D18`, `D22`).
- **Account & Members (`features/members/`, `features/auth/`)**: extract shared
  `RoadmapLinkList` (plain underlined links capped at 3 with `Show all N` / `Show fewer`)
  from `AssignedRoadmapsCell`; adopt Design `2C`'s unified grid on `AccountPage` for every
  role (`D9`, `D15`); render `<MembershipRoadmaps membership={tenant}>` beside `Role` for
  Product Leads with split `>=1` / `0`-assigned recourse hints, loading skeleton, and
  `RoadmapsErrorState` (`titleAs="div"` and an assigned-roadmaps title via `LoadSubject`
  on initial failure, `variant="alert"` on cached refetch failure, `403` session check)
  (`D6`, `D13`, `D14`, `D21`, `D22`).
- **Copy & docs (`i18n/`, `docs/GLOSSARY.md`)**: English and Welsh strings (all six Welsh
  CLDR plural forms) via `copywriter`, aligning `roadmaps.loadFailed` and
  `roadmaps.refreshFailed` to `"the roadmaps"` in both modes (`D21`), and noting the
  assigned-only flat view in `docs/GLOSSARY.md` _Roadmap list_ (`D10`).

## Acceptance criteria

### S1: Product Lead spots and filters assigned roadmaps on the API-mode Roadmap list (`D4`, `D5`, `D7`, `D10`, `D11`, `D13`, `D19`)

**Given** a signed-in Product Lead (`roadmaps:edit` without `roadmaps:edit-any`) in API
mode with at least one assigned roadmap among multiple tenant roadmaps
**When** they open `/$tenantSlug/`
**Then** the heading reads `"Roadmaps"` with `+ Add a roadmap` (when `roadmaps:create` is
held) and `Refresh` right-aligned on the heading line on desktop, and a compact
`size="sm"` (`32px`) joined `role="group"` view switch (`All roadmaps (N)` |
`Assigned to you (n)`) sits directly beneath, opening on `All roadmaps`
**And** in `All roadmaps`, roadmaps stay grouped by product family and each roadmap with
`canEdit: true` shows a quiet green (`success`) `Assigned to you` tag, while unassigned
peer cards carry no `"View only"` tag, lock icon or disabled styling
**And** choosing `Assigned to you (n)` switches to a flat alphabetical list in
`titleOrder(language)` with a filtered summary count line, omits the repetitive
`Assigned to you` card tag, and shows each roadmap's product family inline (omitted when
`family === null` or when `!namesFamilies` over the full tenant list, and included in the
card link's `aria-describedby` with `useContent()`'s `lang`)
**And** navigating into a roadmap and back within the same tab preserves the selected
view, while a full page reload, sign-out, person change, tenant change, or role change
that removes the switch resets the view to `All roadmaps`.

### S2: Every API-mode role sees `Assigned leads` replacing `Public product lead` on cards (`D8`, `D17`, `D19`)

**Given** a signed-in Admin, Product Lead or Viewer on API-mode `RoadmapsPage`
**When** `useRoadmaps()` and `useRoadmapAssignments()` have resolved
**Then** every `RoadmapCard` footer replaces `Public product lead: …` with
`Assigned leads: …` naming at most 2 leads via `formatNameList` in API alphabetical order
(marking the signed-in reader `(you)` where present without hoisting them ahead of
alphabetical order, or showing `None` when 0 leads are assigned)
**And** Admins (`roadmaps:edit-any`) and Viewers (without `roadmaps:edit`) see no view
switch and no `Assigned to you` card tags
**And** `Public product lead` remains on `Roadmap detail`, whose `Assigned leads` line
keeps its 3-name cap (`D17`).

### S3: Zero-assigned Product Lead and zero-roadmap tenant on `RoadmapsPage` (`D12`, `D13`)

**Given** a signed-in Product Lead with 0 assigned roadmaps in a tenant that has at least
one active roadmap
**When** they open `/$tenantSlug/` and select `Assigned to you (0)`
**Then** `All roadmaps` remains the initial view with `Assigned to you (0)` visible in the
view switch, and choosing `Assigned to you (0)` shows a calm empty panel reading
`"No roadmaps assigned to you yet"`, a recourse line (including `"Add a roadmap, or …"`
only when `roadmaps:create` is held), and a `Show all roadmaps` button
**And** pressing `Show all roadmaps` returns to `All roadmaps` and moves focus to the
`All roadmaps` switch button
**And** when the tenant has 0 roadmaps total, `RoadmapsEmptyState` renders with no view
switch.

### S4: Two-read reconciliation, loading skeletons, refresh and failure states on `RoadmapsPage` (`D8`, `D18`, `D21`, `D22`)

**Given** an API-mode `RoadmapsPage` reading both `useRoadmaps()` and
`useRoadmapAssignments()` through one list-level hook
**When** assignments are loading, disagree with `Roadmap.canEdit`, are refreshed, or fail
**Then** while `useRoadmapAssignments()` is initially pending (or while specific cards are
re-checking a disagreement), those cards show a single inline `aria-hidden` `Skeleton` in
the footer (no per-card `role="status"`, omitted from `aria-describedby`, never claiming
`None`)
**And** when `Roadmap.canEdit` and `useRoadmapAssignments()` disagree in either direction
for a Product Lead (`canEdit !== named`, excluding `roadmaps:edit-any`), one list-level
re-read invalidates both queries once until they agree (using the same pure domain helper
as `useRoadmapLeads` on `Roadmap detail`); if they still disagree, tags/filtering follow
`canEdit` and the footer renders assignments as read without inventing `(you)` or showing
the reader on a read-only card
**And** `Refresh` refetches both queries (showing busy while either is in flight), a `403`
from either triggers `useSessionCheck`, an initial assignments load failure shows
`RoadmapsErrorState` (`variant="alert"`, `subject="assignments"`) and omits `Assigned
leads` on cards while the view switch and `Assigned to you` tags still work, a failed
background refetch keeps cached leads beneath that warning alert, and when both reads fail
simultaneously only the roadmaps alert renders (`unauthenticated` suppressed on
assignments)
**And** roadmaps load and refresh failures read `"Couldn't load the roadmaps"` and
`"Couldn't refresh the roadmaps"` (and matching Welsh).

### S5: Mid-edit access loss while narrowed to `Assigned to you` (`D16`)

**Given** a Product Lead viewing `Assigned to you` on `RoadmapsPage` while holding
unpublished changes on a roadmap
**When** a refetch returns `canEdit: false` for that roadmap
**Then** that roadmap leaves `Assigned to you` immediately (strictly filtered by
`Roadmap.canEdit`) and the switch count updates
**And** the roadmap stays reachable in `All roadmaps` and via the sidebar's
unpublished-changes count so the lead can open it and discard their pending edits.

### S6: Unified Design `2C` Account page with read-only assigned roadmaps for Product Leads (`D6`, `D9`, `D13`, `D14`, `D15`, `D22`)

**Given** a signed-in member opening `/account` in API mode
**When** the page renders with an active tenant membership
**Then** every role uses Design `2C`'s unified grid: full-width `Profile and organisation`
card over `Sign-in methods` beside `Sessions`
**And** for a Product Lead (`roadmaps:edit` without `roadmaps:edit-any`), `Assigned
roadmaps (n)` sits beside `Role` inside `Profile and organisation` (via a per-membership
component deriving links and permissions from `membership.tenantSlug`), listing editable
roadmaps (`canEdit: true`) in `titleOrder(language)` as plain underlined links without
colour swatches, `Not published` tags or `Unpublished changes` tags, capped at 3 with
`Show all N` / `Show fewer` via a `RoadmapLinkList` shared with `Members` (using
Account-specific accessible toggle names)
**And** with 1 or more assigned roadmaps the recourse hint explains opening a roadmap and
choosing `Manage leads` (or asking an admin), whereas with 0 assigned roadmaps the section
shows `"No roadmaps assigned to you yet"` and a distinct recourse hint asking an admin or
assigned lead (including adding one from the roadmap list only when `roadmaps:create` is
held, never mentioning `Manage leads`)
**And** for Admins and Viewers, the right-hand `Assigned roadmaps` column is omitted.

### S7: `AccountPage` loading, error, expired-session and zero-membership states (`D6`, `D9`, `D21`, `D22`)

**Given** a Product Lead opening `/account` in API mode
**When** `useRoadmaps()` is loading, fails initially, fails on background refetch, returns
`403`, or the session is expired / has zero memberships
**Then** an initial load shows a `Skeleton` plus screen-reader loading text inside `Assigned
roadmaps`
**And** an initial failure with nothing cached renders `RoadmapsErrorState`
(`variant="panel"`, `titleAs="div"`, titled `"Couldn't load the assigned roadmaps"` or a
copywriter-approved Account key per `D21`, with a Retry action when retryable and no
heading larger than `<h3>Assigned roadmaps</h3>`), a failed background refetch renders
`variant="alert"` above cached roadmaps, a `403` calls `useSessionCheck`, and
`unauthenticated` is filtered out
**And** an expired session continues rendering `AccountExpired`, and a zero-membership
account stays in `HeaderOnlyShell` with no assigned-roadmaps block.

### S8: Google Sheets mode header alignment and isolation (`D2`, `D5`, `D8`, `D19`, `D20`, `D21`)

**Given** the editor running in Google Sheets mode (`VITE_DATA_SOURCE=sheets` or unset)
**When** a user opens `RoadmapsPage`
**Then** `+ Add a roadmap` and `Refresh` sit right-aligned on the heading row on desktop
(matching API mode) and roadmaps failure alerts read `"Couldn't load the roadmaps"` /
`"Couldn't refresh the roadmaps"`
**And** the heading remains `"Your roadmaps"`, `RoadmapCard` continues showing
`Public product lead: …`, no view switch or `Assigned to you` tag appears, and
`NavigationSidebar` / `NavigationDrawer` remain unchanged in both modes.

### S9: Accessible English and Welsh states, reflow and look checks (`ADR-008`, `ADR-010`, `D7`, `D9`, `D15`, `D20`)

**Given** desktop (1280px), phone (375px) and narrow reflow (320px) layouts in English and
Welsh, in light and dark themes
**When** `RoadmapsPage` and `AccountPage` render across their settled states
**Then** every new string passes `copywriter` with full English and Welsh catalogue parity
(including all six Welsh CLDR plural forms), roadmap and family content marks English
fallback language via `<ContentText>` / `lang`, `SegmentedSwitch` preserves
`focus-visible:focus-fill` via its non-focusable `holderClasses` wrapper and stacks
cleanly without horizontal overflow at 320px even with Welsh labels and 3-digit counts,
aria structure snapshots and focus-indicator tours pass with zero axe violations, and the
PR publishes before/after screenshots for API mode (Product Lead, Admin/Viewer `/account`)
and Google Sheets mode.

### S10: Glossary documents the assigned-only Roadmap list view (`D10`)

**Given** the flat alphabetical `Assigned to you` view on `RoadmapsPage`
**When** a reader checks `docs/GLOSSARY.md` _Roadmap list_
**Then** the entry notes that the assigned-only view shows a flat alphabetical list with
product family names shown inline.

## Tests

Follow the seams in `apps/editor/AGENTS.md` and `apps/editor/tests/e2e/AGENTS.md`:

- **Unit & component seams (Vitest)**: bidirectional reconciliation helper in
  `domain/assignments/`, `SegmentedSwitch`, `RoadmapLinkList`, `RoadmapCard` (API vs
  Sheets footer, inline family + `lang` + `aria-describedby`, 2-name cap in API order,
  loading skeleton, `Assigned to you` tag), `RoadmapsPage` (S1–S5, S8), `AccountPage`
  (S6–S7), and `useRoadmapLeads` (reverse-direction reconciliation on `Roadmap detail`).
- **E2E seams (Playwright)**: API-mode and Sheets-mode look checks (updated aria structure
  snapshots, focus-indicator tours covering `SegmentedSwitch` and `AccountPage`), axe
  scans, and 375px / 320px Welsh reflow checks — things jsdom cannot observe.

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
- **D10** (owner, 2026-12-13, grilling R1 #1a): `Assigned to you` uses flat alphabetical
  title order (`titleOrder(language)`) with inline product family (omitted when
  `family === null` or `!namesFamilies` over the full tenant list; included in
  `aria-describedby` with `useContent()`'s `lang`) and updates `docs/GLOSSARY.md`
  _Roadmap list_.
- **D11** (owner, 2026-12-13, grilling R1 #2a): keep the selected `RoadmapsPage` view in
  an in-memory context provider beside `NavigationSearchProvider` inside `WorkspaceLayout`
  (storing `{ tenantSlug, personId, view }` and deriving `"all"` on scope or permission
  change — not `HeldState` or `history.state`), resetting on full reload, sign-out, person
  change, tenant change, or loss of the switch.
- **D12** (owner, 2026-12-13, grilling R1 #3a): keep `Assigned to you (0)` in the view
  switch for a 0-assigned Product Lead, opening a calm empty box (gating `"Add a roadmap,
or …"` on `roadmaps:create`) with `Show all roadmaps` moving focus to the `All roadmaps`
  switch button.
- **D13** (owner, 2026-12-13, grilling R1 #4a): use consistent `"assigned"` wording across
  both screens (`"Assigned to you"` on the switch and `All` card tags, omitted on cards
  inside `Assigned to you`; `"No roadmaps assigned to you yet"` on both empty states) and
  use a distinct 0-assigned recourse hint on `AccountPage` (never naming `Manage leads`,
  gating the add-roadmap clause on `roadmaps:create`).
- **D14** (owner, 2026-12-13, grilling R1 #5a): `AccountPage` renders plain underlined
  links capped at 3 with `Show all N` / `Show fewer` (no swatches, no `Not published` or
  `Unpublished changes` tags), extracted into a shared `RoadmapLinkList` used by both
  `Members` (`AssignedRoadmapsCell`) and `AccountPage` with Account-specific accessible
  toggle names.
- **D15** (owner, 2026-12-13, grilling R1 #6a): use Design `2C`'s unified grid on
  `AccountPage` for every role — full-width `Profile and organisation` (omitting the
  right-hand `Assigned roadmaps` column for Admins and Viewers) over `Sign-in methods`
  beside `Sessions`.
- **D16** (owner, 2026-12-13, grilling R1 #7a): filter `Assigned to you` (and `/account`)
  strictly by `Roadmap.canEdit` on mid-edit access loss (`STY-181`).
- **D17** (owner, 2026-12-13, grilling R1 #8a): cap `RoadmapCard`'s `Assigned leads` line
  at 2 names (`CARD_NAMED_LEADS = { max: 2 }`) via `formatNameList` in API alphabetical
  order (no hoisting `(you)`; `Roadmap detail` keeps `NAMED_LEADS = { max: 3 }`).
- **D18** (owner, 2026-12-13, grilling R1 #9a): while `useRoadmapAssignments` is initially
  pending (or while specific cards are reconciling), show a single inline `aria-hidden`
  `Skeleton` in the `RoadmapCard` footer (no per-card `role="status"`, omitted from
  `aria-describedby`, never claiming `None`; omit the line on initial-load failure).
- **D19** (owner, 2026-12-13, grilling R1 #10a): show the `RoadmapsPage` view switch and
  `Assigned to you` card tag only when holding `roadmaps:edit` without `roadmaps:edit-any`
  (Product Leads; automatically false for Admins, Viewers, and Google Sheets mode).
- **D20** (owner, 2026-12-13, grilling R1 #11a): apply `D7`'s right-aligned `+ Add a
roadmap` and `Refresh` desktop header layout to `RoadmapsPage` in both API and Google
  Sheets mode, keeping `"Your roadmaps"`, `Public product lead: …` and zero assignment UI
  in Sheets mode.
- **D21** (owner, 2026-12-13, grilling R1 #12a): update `roadmaps.loadFailed` and
  `roadmaps.refreshFailed` to `"Couldn't load the roadmaps"` / `"Couldn't refresh the
roadmaps"` (and Welsh equivalents) across both API and Google Sheets mode (no mode fork);
  use `"Couldn't load the assigned roadmaps"` (or a copywriter-approved Account equivalent)
  inside `AccountPage`'s `Assigned roadmaps` failure panel.
- **D22** (agent, 2026-12-13, confirmed in grilling R1): reconcile both directions
  (`canEdit !== named`, excluding `roadmaps:edit-any`) through one list-level hook and a
  shared `domain/assignments/` helper (fixing `useRoadmapLeads`'s single-direction gap too);
  add `"div"` to `RoadmapsErrorState`'s `titleAs` instead of `"h4"` (since `AlertTitle`
  styles headings at `text-heading-m`, larger than `<h3>Assigned roadmaps</h3>`); pass
  `membership` explicitly to `<MembershipRoadmaps>` for `EPC-030` readiness.

## Starting point

Audited at `11ff330a`:

- `AlertTitle` (`apps/editor/src/components/ui/alert.tsx`) renders any heading element at
  `text-heading-m` and already accepts `as="div"` (`text-body-xs font-bold`), so adding
  `"div"` to `RoadmapsErrorState`'s `titleAs` avoids heading-scale customisation (`D22`).
- `useTenantPermission` returns `true` for every permission in Google Sheets mode, so
  `roadmaps:edit && !roadmaps:edit-any` naturally evaluates to `false` in Sheets mode as
  well as for Admins; gate the `RoadmapCard` footer swap on `useRoadmapAssignments`'s
  `available`, not on `mode`.
- `useShell()` returns `"gate"` whenever no API session is held, unmounting
  `WorkspaceLayout` and any provider beside `NavigationSearchProvider` on sign-out.
- `useWorkspaceTenant()` falls back to `memberships[0]` on `/account` (outside
  `/$tenantSlug/`); building Account links from `membership.tenantSlug` (exporting
  `tenantLinks` from `workspace-links.ts` or adding a per-tenant helper) keeps
  `AccountPage` ready for `EPC-030` multi-tenant memberships while reading the already-mounted
  `useRoadmaps()` cache today.
- `useRoadmapLeads` currently checks only `!roadmap.canEdit && named`; extracting
  bidirectional reconciliation to `domain/assignments/` keeps `Roadmap detail` and
  `RoadmapsPage` aligned.

## Out of scope

- **Navigation sidebar and phone drawer (`NavigationSidebar`, `NavigationDrawer`)**:
  unchanged (`D2`).
- **Assignment write flows** (adding co-leads, self-unassigning, Admin checklists): stay
  on `Roadmap detail` (`STY-168`) and `Members` (`STY-169`).
- **Retired roadmaps** (`STY-048`): deferred to later `EPC-027` stories.
- **Multi-tenant per-organisation `/account` reads, organisation `<h3>` headings and
  tenant switcher**: `EPC-030`.
- **Public site (`apps/public-site/`)**: untouched.
