# STY-138: Editor API-mode roadmap items read, matchRoadmapToLists and item-viewing E2E

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-137` lands
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-137](../EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard), [STY-133](STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md) (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-011, ADR-014, ADR-015, ADR-017 §The contract with the editor
- **Suggested model**: Sonnet — wires `listRoadmapItems` and `matchRoadmapToLists`, handles details line pairing and Welsh flags, updates `FakeApi` and adds viewing E2E

## Summary

Brings `/#/$tenantSlug/roadmaps/$roadmapId` online in API mode by wiring `ApiRoadmapRepository.listRoadmapItems` against `GET /roadmaps/{id}/items`, mapping nested bilingual details, alphabetically sorted tags and NHS Wales organisations while setting `hasWelshTags: false`, `hasWelshDetails: false`, `writtenHorizon: null` and `unknownOrganisationCodes: []` so `ADR-015` rules hold. Also resolves `matchRoadmapToLists` cleanly with one re-read (never reachable in API mode because foreign keys prevent drift). Detail-page role/assignment read-only gating follows in `STY-139`.

## Why this is a placeholder

Split from detail-page role/assignment gating (`STY-139`) so item-read mapping, details pairing and viewing E2E land cleanly on their own (owner, 2026-12-05). Exact details English/Welsh line-pairing rules and `roadmap.revision` caching will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Implement `ApiRoadmapRepository.listRoadmapItems` using generated `@roadmaps/api-types` schemas: map `id` (UUID), `placement`, `title`, optional text fields, alphabetically sorted `tags`, `organisationIds`, and parse `details_en`/`details_cy` into `RoadmapItemDetail[]` (pairing Welsh lines only when line counts and nesting levels match, otherwise `cy: null`), with `hasWelshTags: false`, `hasWelshDetails: false`, `writtenHorizon: null`, `unknownOrganisationCodes: []`.
- Implement `ApiRoadmapRepository.matchRoadmapToLists` as one `listRoadmaps()` re-read returning `roadmap-not-found` or `changed(current)` (never writing, since `outOfStep` is always `false`).
- Update `FakeApi` (`GET /roadmaps/{id}/items`) and add a full-stack Playwright E2E journey verifying a seeded roadmap's detail page renders cards, compact view, jump-to menu, details, tags and organisations.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): wire `matchRoadmapToLists` here as a read-only re-read with zero backend work, and set `hasWelshTags: false` / `hasWelshDetails: false` so Welsh list names and details do not lock API-mode editing (`ADR-015`).
