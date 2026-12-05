# STY-139: Role- and assignment-aware read-only gating on the roadmap detail page

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-138` lands
- **Type**: Feature
- **Area**: Domain + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-138](STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md) (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — threads `canEdit`/`canPublish` capability hints through `RoadmapDetailPage` and adds Viewer/unassigned Product Lead E2E

## Summary

Makes the roadmap detail page role- and assignment-aware in API mode using `STY-137`'s `canEdit` and `canPublish` capability hints (while Sheets mode keeps every control visible as before). Viewers and Product Leads not assigned to a roadmap see a clean read-only view without Edit, Add an item, Quick add, Move, Reorder, Remove or Publish/Unpublish buttons, and while editing endpoints (`STY-149`) have not yet landed, keeps unbacked edit controls appropriately gated so users cannot queue edits they cannot save.

## Why this is a placeholder

Split from `STY-138` (owner, 2026-12-05) so UI capability gating and multi-role E2E stay focused and easy to review. Exact gating of edit controls before `STY-149` and any read-only notice copy will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Thread optional API capability flags (`canEdit`, `canPublish`, defaulting to `true` in Sheets mode) from `ApiRoadmapRepository` through `Roadmap` (or a thin capability helper) into `RoadmapDetailPage`, `RoadmapHeader`, `RoadmapItems`, `RoadmapItemCard`, `CompactItemRow` and `EditableProductDetails`.
- Hide edit/add/quick-add/move/reorder/remove controls when `!canEdit` (and until `STY-149` lands in API mode so users cannot build unpublishable pending edits during `STY-142`), and hide Publish/Unpublish when `!canPublish`.
- Add component tests and full-stack Playwright E2E proving Viewer (`Huw Thomas`) and unassigned Product Lead see a clean read-only detail page, while an Admin and assigned Product Lead see publish controls.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): keep API-mode roadmap/item edit controls gated off until `STY-149` wires `publishRoadmapChanges` so users cannot build pending edits that fail with `not-implemented` when publishing in `STY-142`.
