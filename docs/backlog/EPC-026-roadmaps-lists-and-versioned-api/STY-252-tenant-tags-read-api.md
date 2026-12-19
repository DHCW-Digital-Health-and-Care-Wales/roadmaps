# STY-252: Tenant tags read API

- **Status**: Needs grilling — usage counts, whole-list vs filtered/paged reads, retired-entry parity and tag visibility vs `ADR-019` await owner answers (Q1–Q4)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-144](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (hard, Done), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (hard — bounds ordinary API tag growth at `10,000` entries; an over-cap `roadmaps-import-sheets` migration can start higher under `CHO-082` D7), [STY-244](STY-244-tenant-category-and-organisation-retire-reinstate-api.md) (preferred order — aligns optional retired-entry read query contract if Q3 adopts it)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §Tenancy; ADR-017 §Layering, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — tenant-scoped read route on `TenantListsRepository`, authz matrix entry and OpenAPI/client regeneration
- **Delivered**: _(PR link in merge history)_

## Summary

Lets any active member of a tenant read the organisation's shared tags through
`GET /api/v1/tenants/{tenantSlug}/tags` (`tenant_member()`), so the editor can suggest
existing tags across every roadmap in the organisation (`STY-253`) instead of only the
current roadmap — reducing accidental near-duplicates and laying the read-API foundation
for future tenant-wide tag search (`IDA-010`). Ordinary API tag growth is bounded by
`CHO-082`'s `10,000`-tag ceiling (an over-cap `roadmaps-import-sheets` migration can start
higher under `CHO-082` D7). Tag renaming, retiring and cross-roadmap item search stay out
of scope (`IDA-005`, `IDA-010`). Usage counts, whole-list vs paged/filtered reads,
retired-tag parity and visibility against `ADR-019` await grilling (Q1–Q4).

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
shaped, filtered and ordered as Q1–Q4 settle, excluding other tenants' tags and retired
tags by default, and returning `{ "tags": [] }` when no active tags match

### S2: Authorisation matrix, cross-tenant isolation and generated contracts stay in step

**Given** `GET /api/v1/tenants/{tenantSlug}/tags` declared with `tenant_member()` on
`PolicyAPIRoute`
**When** `test_authorisation.py`, cross-tenant sweeps and `pnpm api:contract` run
**Then**:

- `Admin`, `Product Lead` and `Viewer` receive `200 OK`; ended members, non-members and
  unknown tenants receive `404 request.not_found`; anonymous callers receive
  `401 auth.unauthenticated` (safe `GET` routes do not run `require_asserted_person`,
  matching `GET /families`, `GET /categories` and `GET /organisations`)
- Another tenant's tags never appear in the response (enforced by explicit `tenant_id`
  filter plus forced RLS)
- `pnpm api:contract` updates OpenAPI and `@roadmaps/api-types` with zero drift

## Tests

Follow `apps/api/AGENTS.md` seams: real-PostgreSQL 18 integration tests for active
filtering, deterministic ordering (plus usage counts excluding retired roadmaps and
private scratches if Q1 chooses (b), and if Q4 chooses (a) a `Viewer` visibility test
asserting orphan tags from discarded scratches and retired-roadmap-only tags are absent
while a tag referenced only by a pinned active publication's snapshot JSONB is returned),
empty tenant, cross-tenant isolation and `test_authorisation.py` `CALL_SPECS` matrix and
sweeps.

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
- **Q2**: With `CHO-082` capping ordinary API growth at `10,000` tags (and an over-cap
  `roadmaps-import-sheets` migration able to start higher under `CHO-082` D7), should
  `GET /tags` return all matching active tags in one response or add server-side
  query/pagination parameters (`?q=`, `?limit=`)? _Example: a tenant with 800 short active
  tags sends ~80 kB JSON once; at the 10,000 ceiling with max-length 100-code-point
  English and Welsh names (`0008_organisations_and_tags.py`), a full response is roughly
  3 MB in ASCII and up to ~9 MB with 4-byte UTF-8 characters, and `GET /tags` is
  `no-store` and refetched after saves that create tags._
  - (a) Return matching active tags in one response, sorted by
    `lower(btrim(name_en)), id` (matching `GET /families` and `GET /categories`)
    (recommended) — simplest contract for instant client-side filtering and exact
    case-insensitive spelling matching in `TagsField` (`addTags` / `spelt`), small in
    normal use (hundreds to low thousands of short tags); pagination/search can be added
    backward-compatibly if a tenant approaches worst-case sizes or when `IDA-010`
    arrives.
  - (b) Add optional `?q=` substring search (bounded query length and `LIKE` wildcards
    escaped; note that while the application access log names only the route template per
    `ADR-018` / `apps/api/AGENTS.md`, edge request logs retain URL query strings, so
    choosing `(b)` requires either recording `q` as a bounded exception in `ADR-018` or
    carrying the search text outside the URL) and bounded cursor/`limit` pagination from
    the start — bounds every response payload even at worst-case 10,000-entry or
    over-cap-import sizes, at the cost of round-trip typeahead latency and breaking
    client-side exact-spelling matching across unseen pages.
- **Q3**: Should `GET /tags` stay active-only for now, or also support `?includeRetired=true`
  and `retiredAt` matching `STY-244` Q1?
  - (a) Active-only for now (`RoadmapTagResponse` unchanged), adding retired reads when
    `IDA-005` introduces tag retirement (recommended) — avoids exposing an unused query
    parameter before any route can retire a tag.
  - (b) Add `retiredAt` and `?includeRetired=true` now (matching `STY-244` Q1 if `(a)` is
    chosen) — keeps all four list read endpoints uniform from day one.
- **Q4**: Should `GET /tags` return every active row in `public.tags`, or only active tags
  referenced by an item on at least one non-retired shared draft or pinned active
  publication? _Example: a Product Lead types an unannounced programme name as a tag,
  Save resolves it via `POST /tags`, a co-lead's save conflicts, and the Lead discards
  their scratch; or a tag is used only on a retired roadmap (`ADR-019` restricts retired
  roadmaps to assigned leads and `roadmaps:edit-any` and keeps private scratches
  owner-only). Because no route retires or renames tags yet (`IDA-005`), returning every
  `tags` row exposes those labels permanently to Viewers and unassigned Leads, and lets
  any `tags:edit` holder inject up to 10,000 arbitrary strings into every Lead's Tags
  field via direct `POST /tags`._
  - (a) Return only active tags referenced by an item on at least one non-retired shared
    draft (`roadmaps.retired_at IS NULL` via `roadmap_items` + `item_tags`) or pinned
    active publication (reading referenced tag IDs from the pinned snapshot JSONB)
    (recommended) — closes tag-list enumeration for every member and all access for
    Viewers, prevents discarded scratch labels and retired-only roadmap tags from leaking
    or polluting other Leads' Tags fields via unassigned `POST /tags`, while `POST /tags`
    match-or-create still prevents exact-spelling duplicates on Save (accepted residual:
    existing `STY-144` `POST /tags` still lets a `tags:edit` holder confirm a guessed
    exact name).
  - (b) Return every active row in `public.tags` — simpler single-table scan and lets
    newly minted tags appear immediately, at the cost of explicitly recording "every
    tenant tag name is visible to every tenant member from creation" as a named residual
    in `STY-252` Decisions and an `ADR-015`/`ADR-019` note.

## Decisions

- **D1** (owner, 2026-12-19, `CHO-082` grilling R3 #1b, with Opus): Add a tenant-wide tag
  read endpoint so Product Leads see and reuse existing tags across all roadmaps in the
  organisation (`STY-253`), reducing tag proliferation and laying groundwork for future
  tenant-wide tag search (`IDA-010`).

## Out of scope

- Editor tenant-wide tag suggestion wiring ([STY-253](../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).
- Tag rename, retire and reinstate ([IDA-005](../../ideas/IDA-005-rename-retire-and-reinstate-tags.md)).
- Searching or filtering roadmaps and items by tag across the tenant ([IDA-010](../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)).
