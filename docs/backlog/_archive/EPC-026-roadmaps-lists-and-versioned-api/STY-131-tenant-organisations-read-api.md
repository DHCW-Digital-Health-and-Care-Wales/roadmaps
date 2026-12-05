# STY-131: Tenant organisations read API

- **Status**: Done — `GET /api/v1/tenants/{tenantSlug}/organisations` serves any member the
  tenant's active organisations, national first, with its generated contract
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-130](STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done), [STY-128](STY-128-families-categories-and-create-roadmap-api.md) (hard, Done)
- **Binding ADRs**: ADR-014, ADR-015, ADR-017 §Layering, §The contract with the editor, §STY-092 amendments, §STY-116 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — single read-only list endpoint following `GET /families` and `GET /categories`
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/444

## Summary

Exposes a tenant-scoped read endpoint returning active organisations so the editor's Families page and item forms can display and select NHS Wales bodies without hard-coding them. Any active member of the tenant can read the list in deterministic order (`national` entries first, then alphabetical by folded English name) while retired entries and other tenants' rows stay hidden. `GET /tags` is deliberately omitted from Sheets-mode parity because nothing in the editor calls it; tag creation lands separately when item editing is wired.

## Scope

API route, service method, repository query, OpenAPI export, `@roadmaps/api-types` regeneration, and real-PostgreSQL integration and authorisation-matrix tests. No write endpoints, no `GET /tags`, and no editor repository or UI wiring ([STY-133](../../EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md)).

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

- `GET /tags` (deferred beyond parity per D1) and `POST /tags` ([STY-144](../../EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md)).
- Organisation creation, editing, retirement or reinstatement (post-parity `EPC-026`).
- Editor `ApiRoadmapRepository.listOrganisations` wiring ([STY-133](../../EPC-027-editor-roadmap-editing-on-the-api/STY-133-editor-api-organisations-read-admin-only-families-gating-and-e2e.md)).

## Delivery

### Departures

- **Tie-breaker and folding unseen under the cluster's collation** (agent, S1): the
  folded English name is unique in a tenant (`uq_organisations_tenant_id_name_en_key`), so
  the `id` tie-breaker orders no reachable pair; and PostgreSQL's `en_US.utf8` collation,
  which the local and CI clusters use, already orders ignoring case and spaces at its
  first level, so dropping `lower` or `btrim` leaves the route test green. Both stay in
  the statement as D2 sets, so the order holds under any collation; the route test holds
  the national-first order, the folded-name order the collation shows, and the filters.
- **One ordering for the lists** (agent, S1): `TenantListsRepository._active` takes the
  leading order keys (organisations' `national DESC`) and ends every list on
  `lower(btrim(name_en)), id`, so `GET /families` and `GET /categories` gain the same
  unreachable `id` tie-breaker; their order is unchanged.
- **Seeding helper** (agent): `tests/seeding.organisation` takes an optional `name_en`, so
  a test can set the name it orders by.

### Contract for dependents

- `GET /api/v1/tenants/{tenantSlug}/organisations` answers `200` with
  `zOrganisationsResponse` (`organisations`: each `id`, `code`, `shortName`, `name` as
  `{ en, cy }` and `national`) to any member (`tenant_member()`), active organisations
  only, by `national DESC, lower(btrim(name_en)), id`; `{ "organisations": [] }` when the
  tenant has none. The order is the API's, not a display order: the editor's screens sort
  as ADR-014 sets (`STY-133`).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_tenant_lists_read.py` (`test_a_member_lists_the_tenant_s_active_organisations_national_first_by_name`: body, order, retired and other tenant's rows absent, `ADR-020` headers, no CORS header; `test_a_member_of_a_tenant_without_organisations_lists_none`), red on `404` before the route existed; dropping `national DESC` or the `retired_at IS NULL` filter turns it red |
| S1, S2   | `apps/api/tests/integration/test_authorisation.py` (`CALL_SPECS` entry: `200` for each shipped role, `404` for ended members, non-members and unknown tenants, `401` anonymous, the cross-tenant sweep and zero domain writes)                                                                                                                                                                                 |
| S2       | `pnpm api:contract`, then `pnpm api:openapi:check` and `pnpm api-types:check` with no drift (`RoadmapOrganisationResponse`, `OrganisationsResponse`, `zOrganisationsResponse`)                                                                                                                                                                                                                                 |
