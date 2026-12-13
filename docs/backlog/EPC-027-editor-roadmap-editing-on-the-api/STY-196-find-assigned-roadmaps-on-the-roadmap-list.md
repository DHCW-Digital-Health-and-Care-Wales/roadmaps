# STY-196: Find assigned roadmaps on the Roadmap list

- **Status**: Proposed — Ready to implement independently of the Account page.
- **Type**: Feature
- **Area**: Features/UI + Routing + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-167 (hard), STY-168 (hard), STY-182 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — uses the existing roadmap list, permissions and item view switch
- **Delivered**: _(PR link in merge history)_

## Summary

Product Leads can spot the roadmaps they lead among all their organisation's products
and switch to an alphabetical view of just those roadmaps
([Product Lead persona](../personas/product-lead.md) A15). They can return to that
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

Apply [STY-170 S9](STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#acceptance-criteria)
to this delivery's states. Include `copywriter`, English and Welsh catalogue parity,
fallback language, light and dark themes, 1280px, 375px and 320px reflow, aria
snapshots, focus tours, axe and before/after screenshots. Check both modes and
Welsh switch labels with three-digit counts.

## Decisions

- **D1** (owner, 2026-12-13, sizing split): take S1, S3, S5, S8 and S10 verbatim from
  [STY-170](STY-170-assigned-roadmaps-visibility-on-roadmap-list-and-account-page.md#decisions) D23.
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
