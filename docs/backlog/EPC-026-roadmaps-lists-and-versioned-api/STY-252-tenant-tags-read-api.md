# STY-252: Tenant tags read API

- **Status**: Needs grilling — usage counts, whole-list vs filtered/paged reads and retired-entry parity await owner answers (Q1–Q3)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-144](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (hard, Done), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (hard — bounds a tenant's tag list at `10,000` entries), [STY-244](STY-244-tenant-category-and-organisation-retire-reinstate-api.md) (preferred order — aligns optional retired-entry read query contract if Q3 adopts it)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §Tenancy; ADR-017 §Layering, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — tenant-scoped read route on `TenantListsRepository`, authz matrix entry and OpenAPI/client regeneration
- **Delivered**: _(PR link in merge history)_

## Summary

Lets any active member of a tenant read the organisation's shared tags through
`GET /api/v1/tenants/{tenantSlug}/tags` (`tenant_member()`), so the editor can suggest
existing tags across every roadmap in the organisation (`STY-253`) instead of only the
current roadmap — reducing accidental near-duplicates and laying the read-API foundation
for future tenant-wide tag search (`IDA-010`). Bounded by `CHO-082`'s `10,000`-tag ceiling.
Tag renaming, retiring and cross-roadmap item search stay out of scope (`IDA-005`,
`IDA-010`). Usage counts, whole-list vs paged/filtered reads and retired-tag parity await
grilling (Q1–Q3).

## Scope

API route `GET /api/v1/tenants/{tenantSlug}/tags` (`PolicyAPIRoute`, `tenant_member()`),
read service and `TenantListsRepository` method under forced tenant RLS with explicit
`tenant_id` filtering, regenerated OpenAPI (`apps/api/openapi.json`) and
`@roadmaps/api-types`, and real-PostgreSQL integration, ordering, cross-tenant isolation
and `test_authorisation.py` matrix tests. No editor UI wiring
([STY-253](../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).

## Acceptance criteria

### S1: `GET /api/v1/tenants/{tenantSlug}/tags` returns the tenant's active tags deterministically

**Given** a signed-in active member of `{tenantSlug}` (`Admin`, `Product Lead` or `Viewer`)
**When** they call `GET /api/v1/tenants/{tenantSlug}/tags`
**Then** the API returns `200 OK` (`Cache-Control: no-store`, strict API headers per
`ADR-020`) carrying `{ "tags": [...] }` of the tenant's active (`retired_at IS NULL`) tags
shaped and ordered as Q1–Q3 settle, excluding other tenants' tags and retired tags by
default, and returning `{ "tags": [] }` when the tenant has no active tags

### S2: Authorisation matrix, cross-tenant isolation and generated contracts stay in step

**Given** `GET /api/v1/tenants/{tenantSlug}/tags` declared with `tenant_member()` on
`PolicyAPIRoute`
**When** `test_authorisation.py`, cross-tenant sweeps and `pnpm api:contract` run
**Then**:

- `Admin`, `Product Lead` and `Viewer` receive `200 OK`; ended members, non-members and
  unknown tenants receive `404 request.not_found`; anonymous callers receive `401
auth.unauthenticated`; `auth.person_mismatch` receives `409`
- Another tenant's tags never appear in the response (enforced by explicit `tenant_id`
  filter plus forced RLS)
- `pnpm api:contract` updates OpenAPI and `@roadmaps/api-types` with zero drift

## Tests

Follow `apps/api/AGENTS.md` seams: real-PostgreSQL 18 integration tests for active
filtering, deterministic ordering (and usage counts excluding retired roadmaps and
private scratches if Q1 chooses (b)), empty tenant, cross-tenant isolation and
`test_authorisation.py` `CALL_SPECS` matrix and sweeps.

## Open questions

- **Q1**: Should each entry in `GET /tags` carry only `{ id, name }` (`RoadmapTagResponse`),
  or also a tenant-wide active-draft item count (`usageCount`)? _Example: when a Product
  Lead opens Tags on a new roadmap, `"Accessibility"` (used on 42 items across the
  organisation) could rank above `"Legacy pilot 2024"` (used once)._
  - (a) Return `{ id, name }` (`RoadmapTagResponse`, matching `GET /families`,
    `GET /categories` and `GET /organisations`) (recommended) — reuses the existing wire
    model with a single cheap index scan on `tags`, letting the editor show the current
    roadmap's counts first and alphabetise other tenant tags.
  - (b) Include `usageCount` (count of items on non-retired shared drafts referencing the
    tag, excluding private scratches) — enables organisation-wide popularity ranking now
    and anticipates `IDA-005` / `IDA-010`, at the cost of a join over `item_tags` +
    `roadmaps` on every read.
- **Q2**: With `CHO-082` capping a tenant at `10,000` tags, should `GET /tags` return all
  active tags in one response or add server-side query/pagination parameters (`?q=`,
  `?limit=`)? _Example: a tenant with 800 active tags sends ~80 kB JSON once and caches it
  in TanStack Query; a tenant at the 10,000 abuse ceiling would send ~1 MB._
  - (a) Return the tenant's active tags in one response, sorted by `lower(btrim(name_en)),
id` (matching `GET /families` and `GET /categories`) (recommended) — simplest contract
    for instant client-side filtering and exact case-insensitive spelling matching in
    `TagsField` (`addTags` / `spelt`), well under typical sizes for hundreds or low
    thousands of tags; pagination/search can be added backward-compatibly when `IDA-010`
    arrives if needed.
  - (b) Add optional `?q=` substring search and cursor/`limit` pagination from the start —
    bounds every response payload even near 10,000 tags, at the cost of round-trip
    typeahead latency and breaking client-side exact-spelling matching across unseen pages.
- **Q3**: Should `GET /tags` stay active-only for now, or also support `?includeRetired=true`
  and `retiredAt` matching `STY-244` Q1?
  - (a) Active-only for now (`RoadmapTagResponse` unchanged), adding retired reads when
    `IDA-005` introduces tag retirement (recommended) — avoids exposing an unused query
    parameter before any route can retire a tag.
  - (b) Add `retiredAt` and `?includeRetired=true` now (matching `STY-244` Q1 if `(a)` is
    chosen) — keeps all four list read endpoints uniform from day one.

## Decisions

- **D1** (owner, 2026-12-19, `CHO-082` grilling R3 #1b, with Opus): Add a tenant-wide tag
  read endpoint so Product Leads see and reuse existing tags across all roadmaps in the
  organisation (`STY-253`), reducing tag proliferation and laying groundwork for future
  tenant-wide tag search (`IDA-010`).

## Out of scope

- Editor tenant-wide tag suggestion wiring ([STY-253](../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).
- Tag rename, retire and reinstate ([IDA-005](../../ideas/IDA-005-rename-retire-and-reinstate-tags.md)).
- Searching or filtering roadmaps and items by tag across the tenant ([IDA-010](../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)).
