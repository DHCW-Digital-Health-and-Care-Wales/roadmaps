# STY-133: Editor API-mode organisations read, Admin-only Families page gating and read-only E2E

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` alongside `STY-130`
- **Type**: Feature
- **Area**: Infrastructure + Features/UI + E2E
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](README.md)
- **Depends on**: [STY-131](../EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md) (hard), [STY-129](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md) (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-013, ADR-014, ADR-017 §The contract with the editor, ADR-019 §What members and assigned leads may do
- **Suggested model**: Sonnet — wires `listOrganisations`, gates Families write buttons on `lists:edit`, updates `FakeApi` and adds read-only E2E

## Summary

Brings `/#/$tenantSlug/families` online in API mode for every tenant member by wiring `ApiRoadmapRepository.listOrganisations` against `GET /organisations` and gating the "Add a family" and "Change" buttons on `lists:edit` (`ADR-019`). Product Leads and Viewers now see the tenant's families, categories and NHS Wales organisations cleanly read-only instead of the `"Not available yet"` panel, while Sheets mode remains unchanged. Wiring the Admin family write mutations follows in `STY-134`.

## Why this is a placeholder

The owner agreed the bite-sized Sheets-mode parity skeleton (2026-12-05), separating read-only `/families` wiring and `lists:edit` gating (`STY-133`) from family write mutations and tenant-scoped holds (`STY-134`). Exact read-only copy/affordances and `not-available.spec.ts` adjustments will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Implement `ApiRoadmapRepository.listOrganisations` parsing the generated `@roadmaps/api-types` schema and mapping to `Organisation[]`, with unit/MSW tests.
- Gate Add and Change controls in `FamiliesSection` using `useTenantPermission("lists:edit")` (returning `true` in Sheets mode; hiding them for Product Leads and Viewers in API mode per `ADR-019`).
- Update `FakeApi` (`GET /organisations`) and `not-available.spec.ts`, and add a full-stack Playwright E2E journey verifying `/#/$tenantSlug/families` renders families, categories and organisations read-only for a Product Lead / Viewer.

## Decisions

- **D1** (owner, 2026-12-05, parity planning): split read-only `/families` wiring and `lists:edit` gating (`STY-133`) from Admin write wiring (`STY-134`) so each editor PR stays compact.
