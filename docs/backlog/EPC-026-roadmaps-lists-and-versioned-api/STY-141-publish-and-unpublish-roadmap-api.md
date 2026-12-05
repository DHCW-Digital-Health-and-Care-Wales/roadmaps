# STY-141: Publish and unpublish roadmap API

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-140` lands
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-140](STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md) (hard), [STY-137](STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard)
- **Binding ADRs**: ADR-015 §History, §Publication; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — two idempotent roadmap state routes reusing `STY-137`'s edit-right check, OpenAPI regeneration and role-by-route matrix

## Summary

Adds `POST /roadmaps/{roadmapId}/publish` and `POST /roadmaps/{roadmapId}/unpublish` so Admins and assigned Product Leads can publish or unpublish a roadmap without changing its draft content. Declares `roadmaps:publish` on both routes and enforces the shared roadmap edit-right check (`roadmaps:edit-any` or active assignment with `roadmaps:edit`) in the service, recording idempotent `'publish'` and `'unpublish'` change sets against `publications`. Regenerates OpenAPI and maps any new error codes in the editor's API error table.

## Why this is a placeholder

The owner agreed to separate `publications` schema/routines (`STY-140`) from the HTTP routes (`STY-141`) (2026-12-05). Exact response codes, already-published/already-unpublished idempotency and retired-roadmap refusal codes will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Add `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish` and `/unpublish` declaring `tenant_permission(Permission.ROADMAPS_PUBLISH)`, taking `Idempotency-Key`, and calling `STY-137`'s edit-right service check (refusing unassigned Product Leads with `403`, missing/retired roadmaps with `404`).
- Pin the roadmap's latest snapshot at or before its current revision in `publications` on publish, and clear the active publication on unpublish, signing off `'publish'` / `'unpublish'` change sets with replay support.
- Regenerate OpenAPI and `@roadmaps/api-types`, update the editor's API error table, and expand `CALL_SPECS` and the role-by-route matrix (including assigned vs unassigned Product Lead).

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): declare `tenant_permission(Permission.ROADMAPS_PUBLISH)` on both routes and invoke `STY-137`'s shared edit-right check in the service, matching `ADR-019` _Enforcement_.
