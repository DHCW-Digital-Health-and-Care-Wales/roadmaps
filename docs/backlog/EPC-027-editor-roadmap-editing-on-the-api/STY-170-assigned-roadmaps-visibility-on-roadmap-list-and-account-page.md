# STY-170: Assigned-roadmaps visibility on the Roadmap list and Account page

- **Status**: Placeholder — follow-on visibility work after core member and roadmap
  assignment management (`STY-168`, `STY-169`; owner, 2026-12-09)
- **Type**: Feature
- **Area**: Features/UI + i18n (en + cy)
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: STY-167 (hard), STY-168 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — builds on existing `RoadmapsPage`, `AccountPage` and
  `STY-168`'s cached assignments query

## Summary

Helps Product Leads with many products spot their own assigned roadmaps quickly in the
Roadmap list (`RoadmapsPage`) and review which roadmaps they lead from their `Account`
page, fulfilling [Product Lead persona](../personas/product-lead.md) A15 without expanding
the initial invitations-and-assignments delivery.

## Why this is a placeholder

The owner deliberately kept `RoadmapsPage` and `AccountPage` unchanged during the initial
tenant user management and roadmap assignment rollout (`STY-110`–`STY-113`,
`STY-166`–`STY-169`; owner, 2026-12-09, R1 #4a) so UX prototyping and delivery focus first
on invitation acceptance, `Members` and `RoadmapDetailPage`. Promote to `Needs grilling`
(with a quick `ux-prototypes` pass if needed) once `STY-168` and `STY-169` have landed.

## Rough shape of the work

_Not acceptance criteria._

- On `RoadmapsPage` in API mode (for Product Leads holding `roadmaps:edit`, not Admins who
  edit every roadmap or Viewers who edit none), provide a calm way to spot or filter to
  roadmaps assigned to the signed-in lead (using `Roadmap.canEdit` or `STY-168`'s cached
  assignments query) while keeping peer roadmaps easy to browse (`product-lead.md` A15).
- On `AccountPage` in API mode, list the roadmaps the signed-in Product Lead is currently
  assigned to (linked to each roadmap's detail page), with room for multi-tenant
  memberships once `EPC-030` arrives.
- Leave Google Sheets mode untouched and provide complete English and Welsh copy.

## Decisions

- **D1** (owner, 2026-12-09, grilling R1 #4a): record `RoadmapsPage` and `AccountPage`
  assigned-roadmaps visibility as a persistent follow-on `Placeholder` in `EPC-027` rather
  than widening the initial Members and Roadmap detail UX prototypes.
