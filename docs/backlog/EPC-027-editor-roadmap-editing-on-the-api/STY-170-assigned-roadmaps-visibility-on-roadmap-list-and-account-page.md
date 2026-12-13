# STY-170: Assigned-roadmaps visibility on the Roadmap list and Account page

- **Status**: Needs grilling — Step 1 scope narrowed (`D2`–`D6`, 2026-12-13); awaiting
  owner selection from the
  [UX analysis](../../analysis/assigned-roadmaps-visibility-ux-analysis.md)
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-167 (hard), STY-168 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — builds on existing `RoadmapsPage`, `AccountPage` and
  `STY-180`'s cached assignments query

## Summary

Helps Product Leads with many products spot their own assigned roadmaps quickly in the
Roadmap list (`RoadmapsPage`) and review which roadmaps they lead from their `Account`
page, fulfilling [Product Lead persona](../personas/product-lead.md) A15 without expanding
the initial invitations-and-assignments delivery.

## Open questions

UX prototypes are ready in the
[assigned-roadmaps visibility UX analysis](../../analysis/assigned-roadmaps-visibility-ux-analysis.md#decisions-needed)
for the owner to settle before acceptance scenarios are written:

- **Q1**: `RoadmapsPage` interaction model (`1C` segmented view bar recommended, vs `1B`
  split overview or `1A` inline badge + toolbar toggle).
- **Q2**: `RoadmapCard` assigned-lead visibility (`D3`: Option 2a self-only
  `Roadmap.canEdit` recommended, vs Option 2b all-roles `Assigned leads` via
  `useRoadmapAssignments`).
- **Q3**: `AccountPage` layout & `EPC-030` headroom (`2C` full-width `Profile and
organisation` card recommended, vs `2B` dedicated `Assigned roadmaps` card or `2A`
  inline inside the existing left card), plus the remaining drawing rules (#4–#9 in the
  analysis).

## Rough shape of the work

_Not acceptance criteria; settled into scenarios once the owner picks from the
[assigned-roadmaps visibility UX analysis](../../analysis/assigned-roadmaps-visibility-ux-analysis.md)._

- On `RoadmapsPage` in API mode, provide a calm way for Product Leads (`roadmaps:edit`,
  not `roadmaps:edit-any`) to spot or filter to roadmaps assigned to them while keeping
  peer roadmaps easy to browse (`product-lead.md` A15), opening on all roadmaps (or
  assigned-first with peers visible) with any filter transient per visit (`D4`), and
  retitling the API-mode page heading to `"Roadmaps"` (`D5`). Whether `RoadmapCard` also
  shows assigned-lead names for all roles (`useRoadmapAssignments`) or stays self-only
  (`Roadmap.canEdit`) stays open to explore in the UX prototypes (`D3`).
- On `AccountPage` in API mode, list the roadmaps the signed-in Product Lead
  (`roadmaps:edit` without `roadmaps:edit-any`) is currently assigned to as read-only
  links to each roadmap's detail page, with a calm hint explaining where to change
  assignments or unassign themselves (`D6`) and room for multi-tenant memberships once
  `EPC-030` arrives. Omit the block for Admins and Viewers.
- Keep `NavigationSidebar` / `NavigationDrawer` (`D2`) and Google Sheets mode untouched,
  and provide complete English and Welsh copy.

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
