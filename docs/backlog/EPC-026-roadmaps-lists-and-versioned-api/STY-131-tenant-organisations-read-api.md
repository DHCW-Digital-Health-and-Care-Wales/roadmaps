# STY-131: Tenant organisations read API

- **Status**: Proposed — grilled with owner (2026-12-05); `STY-130` done, ready once selected
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done), [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, Done)
- **Binding ADRs**: ADR-014, ADR-015, ADR-017 §Layering, §The contract with the editor, §STY-092 amendments, §STY-116 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — single read-only list endpoint following `GET /families` and `GET /categories`

## Summary

Exposes a tenant-scoped read endpoint returning active organisations so the editor's Families page and item forms can display and select NHS Wales bodies without hard-coding them. Any active member of the tenant can read the list in deterministic order (`national` entries first, then alphabetical by folded English name) while retired entries and other tenants' rows stay hidden. `GET /tags` is deliberately omitted from Sheets-mode parity because nothing in the editor calls it; tag creation lands separately when item editing is wired.

## Scope

API route, service method, repository query, OpenAPI export, `@roadmaps/api-types` regeneration, and real-PostgreSQL integration and authorisation-matrix tests. No write endpoints, no `GET /tags`, and no editor repository or UI wiring ([STY-133](../EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md)).

## Acceptance criteria

### S1: `GET /api/v1/tenants/{tenantSlug}/organisations` returns active tenant organisations in deterministic order

**Given** a signed-in member of `{tenantSlug}` (`Admin`, `Product Lead` or `Viewer`)
**When** they request `GET /api/v1/tenants/{tenantSlug}/organisations`
**Then** the endpoint returns `200 OK` (`Cache-Control: no-store`, standard `ADR-020` security headers, no CORS headers) with `{ "organisations": RoadmapOrganisationResponse[] }` where each item has required camelCase keys `{ "id": UUID, "code": str, "shortName": str, "name": { "en": str, "cy": str | null }, "national": bool }`
**And** the list includes only active (`retired_at IS NULL`) organisations belonging to `{tenantSlug}`, ordered deterministically by `national DESC, lower(btrim(name_en)) ASC, id ASC` (returning `{ "organisations": [] }` when the tenant has none)
**And** retired organisations and another tenant's organisations are never returned, and the handler runs read-only SQL with zero writes

### S2: Authorisation matrix, cross-tenant sweep and generated contract stay in step

**Given** the new `GET /api/v1/tenants/{tenantSlug}/organisations` route declared with `tenant_member()` on `PolicyAPIRoute`
**When** `test_authorisation.py` and `pnpm api:contract` run
**Then** `CALL_SPECS` covers the route (`200` for `Admin`, `Product Lead` and `Viewer`; `404` for ended members, non-members and unknown tenants; `401` for anonymous callers; zero domain writes on `GET`)
**And** `pnpm api:contract` updates `apps/api/openapi.json` and `packages/api-types/src/generated/` (`RoadmapOrganisationResponse`, `OrganisationsResponse`, `zOrganisationsResponse`) with zero drift (`pnpm api:openapi:check` and `pnpm api-types:check` pass)

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): omit `GET /tags` from Sheets-mode parity because the editor derives tag suggestions from the roadmap's own items and `POST /tags` (`STY-144`) matches existing tags by folded name on the server.
- **D2** (agent, 2026-12-05, grilling audit): order `GET /organisations` deterministically by `national DESC, lower(btrim(name_en)) ASC, id ASC` (consistent with `families` and `categories` ordering while leaving locale-aware display sorting to editor screens per `ADR-014`).

## Starting point

- Audited at `36f66795`: `apps/api/src/roadmaps_api/routes/lists.py`, `services/lists.py` and `repositories/lists.py` already hold `families` and `categories` with explicit keyword response constructors (`CHO-066`) and `LocalisedText` mapping (`localised()`). Add `organisations` beside them and add its `CALL_SPECS` entry to `apps/api/tests/integration/test_authorisation.py`.

## Out of scope

- `GET /tags` (deferred beyond parity per D1) and `POST /tags` ([STY-144](STY-144-tenant-tags-match-or-create-api.md)).
- Organisation creation, editing, retirement or reinstatement (post-parity `EPC-026`).
- Editor `ApiRoadmapRepository.listOrganisations` wiring ([STY-133](../EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md)).
