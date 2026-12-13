# STY-170: See assigned leads on roadmap cards

- **Status**: Done — Every API-mode card names its assigned leads, the two reads reconciled
  both ways, with Roadmap detail sharing the same helper.
- **Type**: Feature
- **Area**: Domain + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-167 (hard), STY-168 (hard), STY-182 (hard), STY-196 (hard), STY-197 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — builds on the existing roadmaps and assignments queries
- **Delivered**: _(PR link in merge history)_

## Summary

Every member can see who leads each roadmap on the API-mode Roadmap list. If the
list and the assigned names disagree, the editor checks both again. Product Leads
can still find the roadmaps they can edit when names are unavailable. Google Sheets
cards and Roadmap detail keep the public product lead.

## Scope

Replace the API card footer using one list-level assignments hook. Share a pure
bidirectional reconciliation helper in `domain/assignments/` with `useRoadmapLeads`
on Roadmap detail. Handle loading, joint refresh, session checks and error precedence
on the list. Complete S9 across both pages after the list and Account deliveries.

## Acceptance criteria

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

## Tests

Cover both disagreement directions in the domain helper and on Roadmap detail.
Test the card footer, name cap, API order, skeleton and accessible description at
the component seam. Exercise joint refresh, one re-read across affected cards,
session checks, cached failures, alert precedence and continued filtering on the
page. Verify D21's shared wording from `STY-196` and Sheets isolation.

Complete the Playwright look checks and screenshot evidence in S9 across the
combined states, including the switch and Account focus tours.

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
- **D23** (owner, 2026-12-13, sizing split): [STY-196](STY-196-find-assigned-roadmaps-on-the-roadmap-list.md)
  takes S1, S3, S5, S8 and S10, including D21's shared list failure copy.
  [STY-197](STY-197-see-assigned-roadmaps-on-account.md) takes S6 and S7 independently.
  Each covers its own S9 states. Keep S2, S4 and the combined S9 here after both.
  D1–D22 remain the decision record for all three stories.
- **D24** (owner, 2026-12-13, amends `D13` and `STY-197` S6, following
  [STY-168](STY-168-editor-roadmap-detail-assignments-and-read-only-cue.md#decisions)
  D15): the inline `Manage leads` button has been removed from `Roadmap detail`, leaving
  `More` › `Assigned leads` as the sole entry point. On `AccountPage`, the `>= 1`-assigned
  recourse hint directs Product Leads to open a roadmap and choose `Assigned leads` from
  its `More` menu (or ask an admin), superseding the earlier draft copy in
  `assigned-roadmaps-visibility-ux-analysis.md`; the `0`-assigned recourse hint still
  avoids naming the `More` › `Assigned leads` menu item (while still inviting the reader
  to ask an admin or an assigned lead).

## Starting point

Audited at `11ff330a`:

- `useTenantPermission` returns `true` for every permission in Google Sheets mode, so
  `roadmaps:edit && !roadmaps:edit-any` naturally evaluates to `false` in Sheets mode as
  well as for Admins; gate the `RoadmapCard` footer swap on `useRoadmapAssignments`'s
  `available`, not on `mode`.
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

## Delivery

### Departures

- **The shared helper is `reconcileLeads(leads, canEdit, reader)`** in
  `domain/assignments/roadmap-assignments.ts` (D22): `disagrees` is
  `!editsAny && canEdit !== named`, and the leads it gives never include the reader on a
  roadmap they may not change. The once-until-they-agree re-read is `useLeadsCheck`
  (`features/roadmaps/hooks/use-leads-check.ts`), which replaces `useRoadmapLeads`'
  private check and runs once for each roadmap per disagreement, keyed by tenant, so a
  card that disagrees later gets its own check and the reads still can't loop. A check
  under way is never started again when one read settles some of its roadmaps first,
  and a later check joins reads under way rather than cancelling them.
- **The list hook is `useRoadmapsWithLeads`** (`features/roadmaps/hooks/`). It excludes
  `roadmaps:edit-any` from reconciliation with `useTenantPermission` rather than
  `useEditsAssignedOnly`, since the exclusion is `edit-any` alone: a Viewer whom the
  assignments still name on a read-only roadmap is checked and left unnamed, as on
  Roadmap detail. The switch and tags keep `useEditsAssignedOnly` through
  `RoadmapListViewProvider`, unchanged (D19).
- **The leads alert reuses `roadmaps.assignedLeads.loadFailed`** ("Couldn't load the
  assigned leads") for a failed first read and a failed refresh alike, as Roadmap
  detail does. It shows only while the roadmaps have no problem of their own, an expired
  session included, so `unauthenticated` needs no filter of its own, and only while
  roadmaps are listed, since with none no card would name leads. Each alert's Retry
  reads its own query; Refresh reads both.
- **The list's roadmaps read now checks the session on a refused read** (403 or 404,
  `refusedRead`), as Members and Account do; it did not before.
- **`AccountPage` is unchanged**: S9's Account states were delivered by `STY-197` and
  their specs were run again here.

### Contract for dependents

- `reconcileLeads`, `LeadsReader` (`personId`, `editsAny`) and `ReconciledLeads`
  (`leads`, `disagrees`) in `domain/assignments/roadmap-assignments.ts`.
- `useLeadsCheck(disagreeingIds, tenantSlug)` gives the roadmaps whose check is still to
  answer.
- `useRoadmapsWithLeads()` gives `roadmaps`, `problem`, `fetching`, `retry`, `refresh`,
  `refreshing` and `leads` (`of(roadmap)`, `problem`, `fetching`, `retry`, or `null`
  where the scope has no assignments).
- `RoadmapCard` takes `leads?: CardLeads` (`loading`, `read` with `leads` and
  `personId`, or `unread`); left out, it shows the public product lead. `RoadmapGrid`,
  `RoadmapGroups` and `AssignedRoadmaps` pass `leadsOf` through.
- `leadName` and `leadNames` (`features/roadmaps/lead-names.ts`) name a lead, the reader
  marked "(you)", and a roadmap's leads under a cap or "None", for the card, Roadmap
  detail's line and the Assigned leads panel alike.
- Catalogue key `roadmaps.facts.assignedLeads` ("Assigned leads: {{names}}").
- The editor writes nothing new. The API contract, the data's format and what the public
  site reads are unchanged.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2       | `roadmap-card-leads.test.tsx` (component: the line in place of the public product lead and in the link's description, the two-name cap in API order with `(you)` unhoisted, `None`, Welsh, the public product lead kept without `leads`); `roadmaps-page-leads.test.tsx` (`names them on every card to …` for a Product Lead, an Admin and a Viewer, with the switch and tags only for the first); Roadmap detail's 3-name cap and public product lead unchanged in `roadmap-detail-page-assigned-leads.test.tsx`                                                                                                                                                                                                                                                                                                                                                |
| S4       | `roadmap-assignments.test.ts` (`reconcileLeads`, both directions and `edit-any`, red before the helper existed); `roadmap-detail-page-assigned-leads.test.tsx` (the reverse direction's two tests, red before `useRoadmapLeads` used the helper); `roadmaps-page-leads.test.tsx` (one re-read across disagreeing cards, skeletons only on those cards, settling on agreement, no check for an Admin, joint Refresh and busy state, session checks on a refused read of either, first-read failure with the switch and tags working, cached leads under a failed refresh, the roadmaps alert alone when both fail, the expired alert alone, no leads alert with no roadmap listed, one check kept under way when a read settles some cards first and a later check joining the assignments read under way); D21's copy in `roadmaps-page.test.tsx` from `STY-196` |
| S4 red   | Breaking each condition the list hook adds turned a page test red: the alert precedence, either read's session check, Refresh reading both, busy while either reads, the re-read, the per-card skeleton while checking, the skeleton on the first read, the `edit-any` exclusion, the check under way held apart from a new one, and joining rather than cancelling a read under way (the last two, and the leads alert with no roadmap listed, red before their review fixes). Breaking the card's cap, the product lead swap, `(you)`, the description and the skeleton turned a component test red                                                                                                                                                                                                                                                            |
| S9       | `tests/e2e/api/roadmap-list.spec.ts` (the 320px Welsh reflow with two leads named on a card; an aria snapshot of the list with the leads alert); `tests/e2e/api/accessibility.spec.ts` (axe in both themes on the list with its leads and on the list whose leads couldn't be read); STY-196's switch focus and reflow specs and STY-197's `account.spec.ts` run again unchanged; Sheets isolation in `roadmap-card.test.tsx`, `roadmaps.spec.ts` and `structure.spec.ts`                                                                                                                                                                                                                                                                                                                                                                                        |
