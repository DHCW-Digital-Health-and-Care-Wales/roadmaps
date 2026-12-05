# STY-137: Roadmap items read API, shared edit-right check and caller capability hints

- **Status**: Placeholder — Sheets-mode parity split agreed with owner (2026-12-05);
  promoted to `Needs grilling` once `STY-136` lands
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-136](STY-136-deterministic-roadmap-item-seed-factories-and-seeded-items.md) (hard), [STY-131](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md) (preferred order, Done)
- **Binding ADRs**: ADR-011, ADR-014, ADR-015, ADR-017 §Layering, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — read-only items endpoint, shared edit-right service check, `RoadmapResponse` capability flags and OpenAPI regeneration

## Summary

Adds the endpoint to read a roadmap's items in placement and position order alongside the roadmap's current revision from the same transaction, resolving each item's tags alphabetically and returning its linked organisation IDs. Introduces a single reusable service check for whether the signed-in caller may edit a roadmap (`roadmaps:edit-any` or active `roadmap_assignments` with `roadmaps:edit`) and exposes `canEdit` and `canPublish` hints on `RoadmapResponse` so the editor can hide unavailable editing controls cleanly while the API remains authoritative.

## Why this is a placeholder

The owner agreed the bite-sized Sheets-mode parity skeleton (2026-12-05). Exact response envelope (whether `GET /items` returns `revision` alone or also the roadmap summary), details format on the wire and retired-roadmap 404 cases will be grilled before implementation.

## Rough shape of the work

_Not acceptance criteria._

- Extract one shared service function checking whether a caller may edit a roadmap (`roadmaps:edit-any` or active assignment + `roadmaps:edit`) for reuse across `GET /items`, publish/unpublish (`STY-141`), scratch (`STY-143`) and save (`STY-147`).
- Add `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items` (`tenant_member()`, enforcing `ADR-019` retired visibility -> `404`), returning `revision` and items ordered by `(placement, position)` with tags sorted alphabetically by `lower(btrim(name_en))` and `organisationIds`.
- Add `canEdit` and `canPublish` booleans to `RoadmapResponse` (`GET /roadmaps` and `POST /roadmaps`).
- Regenerate OpenAPI and `@roadmaps/api-types`, and cover the route in the authorisation matrix and cross-tenant 404 sweep.

## Decisions

- **D1** (owner, 2026-12-05, parity planning): return each item's tags sorted alphabetically by English name (`item_tags` has no order column).
- **D2** (owner, 2026-12-05, parity planning after consulting Opus): centralise the roadmap edit-right check in one service helper here so later write routes reuse it identically.
