# STY-196: Find assigned roadmaps on the Roadmap list

- **Status**: Done — Product Leads tag and filter their assigned roadmaps on the Roadmap
  list, with Add and Refresh beside the title in both modes.
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-167 (hard), STY-168 (hard), STY-182 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — uses the existing roadmap list, permissions and item view switch
- **Delivered**: _(PR link in merge history)_

## Summary

Product Leads can spot the roadmaps they lead among all their organisation's products
and switch to an alphabetical view of just those roadmaps
([Product Lead persona](../../personas/product-lead.md) A15). They can return to that
view after opening a roadmap. Everyone gets the same desktop placement for Add and
Refresh in API and Google Sheets modes.

## Scope

Deliver revised Design `1C`'s list controls, tags, counts and empty states from
`Roadmap.canEdit` alone. Use a shared `SegmentedSwitch<T>` for the joined buttons,
retaining the single button on narrow item views. Keep the list selection in
`WorkspaceLayout` beside `NavigationSearchProvider`. Apply D21's shared failure wording
in both modes and document the flat view in the glossary. Card footers keep the public
lead until `STY-170` adds the assignments read.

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

### S5: Mid-edit access loss while narrowed to `Assigned to you` (`D16`)

**Given** a Product Lead viewing `Assigned to you` on `RoadmapsPage` while holding
unpublished changes on a roadmap
**When** a refetch returns `canEdit: false` for that roadmap
**Then** that roadmap leaves `Assigned to you` immediately (strictly filtered by
`Roadmap.canEdit`) and the switch count updates
**And** the roadmap stays reachable in `All roadmaps` and via the sidebar's
unpublished-changes count so the lead can open it and discard their pending edits.

### S8: Google Sheets mode header alignment and isolation (`D2`, `D5`, `D8`, `D19`, `D20`, `D21`)

**Given** the editor running in Google Sheets mode (`VITE_DATA_SOURCE=sheets` or unset)
**When** a user opens `RoadmapsPage`
**Then** `+ Add a roadmap` and `Refresh` sit right-aligned on the heading row on desktop
(matching API mode) and roadmaps failure alerts read `"Couldn't load the roadmaps"` /
`"Couldn't refresh the roadmaps"`
**And** the heading remains `"Your roadmaps"`, `RoadmapCard` continues showing
`Public product lead: …`, no view switch or `Assigned to you` tag appears, and
`NavigationSidebar` / `NavigationDrawer` remain unchanged in both modes.

### S10: Glossary documents the assigned-only Roadmap list view (`D10`)

**Given** the flat alphabetical `Assigned to you` view on `RoadmapsPage`
**When** a reader checks `docs/GLOSSARY.md` _Roadmap list_
**Then** the entry notes that the assigned-only view shows a flat alphabetical list with
product family names shown inline.

## Tests

Check the shared empty-state wording against D13 in both languages.

Cover the switch and card descriptions in component tests, and navigation, scope
resets, empty states, focus return and loss of access in page tests. Check that Admins
and Viewers see neither the switch nor tags (D19). Include callers of the shared
failure keys on detail and in the write hold.

Apply [STY-170 S9](../../EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#acceptance-criteria)
to this delivery's states. Include `copywriter`, English and Welsh catalogue parity,
fallback language, light and dark themes, 1280px, 375px and 320px reflow, aria
snapshots, focus tours, axe and before/after screenshots. Check both modes and
Welsh switch labels with three-digit counts.

## Decisions

- **D1** (owner, 2026-12-13, sizing split): take S1, S3, S5, S8 and S10 verbatim from
  [STY-170](../../EPC-027-editor-roadmap-editing-on-the-api/STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#decisions) D23.
  Record S9 evidence for this delivery's list states here. `STY-170` keeps D8's card
  change and the combined S9 checks. All other D-numbers refer to that record,
  including D2, D4–D5, D7, D10–D13, D16 and D19–D21.

## Starting point

Audited at `11ff330a`:

- `useTenantPermission` returns `true` for every permission in Google Sheets mode, so
  `roadmaps:edit && !roadmaps:edit-any` naturally evaluates to `false` in Sheets mode as
  well as for Admins.
- `useShell()` returns `"gate"` whenever no API session is held, unmounting
  `WorkspaceLayout` and any provider beside `NavigationSearchProvider` on sign-out.

## Out of scope

- Assigned lead names and reconciliation (`STY-170`), Account links (`STY-197`),
  assignment writes (`STY-168`, `STY-169`) and changes to the sidebar or drawer (D2).

## Delivery

### Departures

- **D10's family rule needs one check** (agent): `namesFamilies` over the whole list is
  false only when no roadmap has a family, so a card that names its family whenever it
  has one already omits it there. `AssignedRoadmaps` passes `showsFamily` and the card
  drops a `null` family; a break of a separate `namesFamilies` check left every test
  green, so it was not kept.
- **How the switch fits narrow screens** (agent): `SegmentedSwitch` is a wrapping flex
  row, so where its two buttons don't fit side by side (320px in Welsh with three-digit
  counts) the second wraps under the first and both take the full width. `useMeasure`
  only chooses which corners join (side by side, or top and bottom). `ItemsViewSwitch`
  uses it beside a section's heading with `shrink-0`, so it never wraps there, and keeps
  its narrow single button (D7).
- **"Loss of the switch"** (D11) also covers the list read with no roadmaps, which shows
  the empty state and no switch; a list still loading keeps the view.
- **Desktop placement from 640px** (`sm`, D7, D20): the breakpoint where Refresh gains its
  label, as on the Members page; below it the actions stay in a row under the count.
- **Title key** (D5): API mode's `roadmaps.titleApi` beside Sheets mode's `roadmaps.title`,
  picked by mode, as the `…Api` keys elsewhere are.
- **Empty panel** (D12, D13): the shipped centred `StatusPanel`, as `RoadmapsEmptyState`
  is, not the prototype's left-aligned box. Its recourse follows the read-only note's
  "Ask an assigned lead or an admin" (copywriter): "Ask an assigned lead or an admin to
  add you to a roadmap.", or with `roadmaps:create` "Add a roadmap, or ask an assigned
  lead or an admin to add you to one."
- **The `Assigned to you` list is named by its switch button** (`Assigned to you (n)`), as
  the prototype's `aria-labelledby` does.
- **API-mode aria snapshots are inline** in `tests/e2e/api/roadmap-list.spec.ts`: the API
  suite has no snapshot directory, and `structure.spec.ts` runs Sheets mode.
  `playwright.api.config.ts` now matches them exactly (`children: "deep-equal"`), as the
  Sheets suite's config does.
- **The copywriter's load-error example** (`references/patterns.md`) now reads "the
  roadmaps", as the skill asks a delivery to correct an example its copy makes false.
- **Card descriptions are tested at the page seam** (Tests): the card's `tagsAssigned`
  and `showsFamily` are reachable only from the API-mode list, which
  `roadmap-card.test.tsx` doesn't render (it renders Sheets mode), so
  `roadmaps-page-assigned.test.tsx` holds their exact descriptions with the gating that
  sets them; the switch has its component test.
- **The editor guide's pointer to the pressed-state holder** now names
  `segmented-switch.tsx`'s `holderClasses`, where the holder moved; the rule is
  unchanged.

### Contract for dependents

- `RoadmapCard` takes `tagsAssigned` (the green `Assigned to you` tag on a roadmap with
  `canEdit`, after `Not published`) and `showsFamily` (the family before the category, a
  line of its own below 640px, a long word broken rather than scroll the page);
  `RoadmapGrid` passes both, `RoadmapGroups` takes `tagsAssigned`. The footer still shows `Public product lead` for `STY-170` to replace.
- `useRoadmapListView()` (`features/roadmaps/list-view/`) gives `{ offered, view, choose }`;
  `RoadmapListViewProvider` sits inside `NavigationSearchProvider` in `WorkspaceLayout`.
  `offered` is `roadmaps:edit` without `roadmaps:edit-any`. Outside the provider it
  offers nothing rather than throwing: a sign-out renders the list page in the gate's
  frame for a moment on its way to sign-in.
- `RoadmapsPage` filters the assigned roadmaps by `Roadmap.canEdit` alone, for the
  switch's count and for `AssignedRoadmaps`
  (`features/roadmaps/components/assigned-roadmaps.tsx`), which takes them already
  filtered and sorts them; `STY-170`'s reconciliation leaves filtering to `canEdit`.
- `SegmentedSwitch<T>` (`features/roadmaps/components/segmented-switch.tsx`) takes two
  `choices`, each a `string` label with an optional icon, `id` and `ref`, and exports
  `holderClasses`.
- Catalogue keys: `roadmaps.titleApi`, `roadmaps.assignedToYou`, `roadmaps.listView.*`
  and `roadmaps.assigned.*`; `roadmaps.assigned.empty.title` is D13's shared "No
  roadmaps assigned to you yet" for `STY-197`. `roadmaps.loadFailed` and
  `roadmaps.refreshFailed` read "the roadmaps" in both modes, on the list, on Roadmap
  detail and in the write hold.
- The editor writes nothing new. The API contract, the data's format and what the public
  site reads are unchanged.

### Scenario evidence

- **S1, S3, S5, S8**: `roadmaps-page-assigned.test.tsx` (page) and
  `segmented-switch.test.tsx` (component) followed the code. Breaking each condition the
  change adds turned a test red: the view's reset on the role, an empty list, the tenant
  and the person; the tag's `canEdit`; `showsFamily`; the `canEdit` filter; the
  `roadmaps:create` recourse; focus on `All roadmaps`; no switch without roadmaps; and
  the API title. A hook that threw outside its provider failed
  `auth-notice.test.tsx`'s sign-out from the list, which now holds that case.
- **S1, S8 layout and S9**: `tests/e2e/api/roadmap-list.spec.ts` holds the 1280px
  placement, the stacked switch at 320px in Welsh with three-digit counts and no
  sideways scroll (red with `flex-nowrap`) in either view, an unspaced family name
  included (red without `wrap-anywhere` on the card's family), the focus fill on both
  buttons, and aria snapshots of every roadmap, only the reader's and none assigned.
  `tests/e2e/api/accessibility.spec.ts` runs axe on those three states in light and dark;
  `roadmaps.spec.ts` holds Sheets mode's actions on the title's row from 640px.
- **S10**: `docs/GLOSSARY.md` _Roadmap list_.
