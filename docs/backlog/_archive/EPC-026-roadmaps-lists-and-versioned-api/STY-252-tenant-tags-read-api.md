# STY-252: Tenant tags read API

- **Status**: Done
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-144](STY-144-tenant-tags-match-or-create-api.md) (hard, Done), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (hard, Done — bounds ordinary API tag growth at `10,000` entries; an over-cap `roadmaps-import-sheets` migration can start higher under `CHO-082` D7)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §Tenancy; ADR-017 §Layering, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Lets any active member of a tenant read the organisation's shared active tags currently
used on non-retired shared drafts through `GET /api/v1/tenants/{tenantSlug}/tags`
(`tenant_member()`), returning `{ "tags": [{ id, name }, ...] }` (`RoadmapTagResponse`,
active-only, no query parameters) ordered by how many distinct non-retired roadmaps use
each tag (descending), then `lower(btrim(name_en)), id` (D2–D5). This lets the editor
suggest existing tags across every roadmap in the organisation (`STY-253`) with widely
shared themes ranked first — reducing accidental near-duplicates and laying the read-API
foundation for future tenant-wide tag search (`IDA-010`). Ordinary API tag growth is
bounded by `CHO-082`'s `10,000`-tag ceiling (an over-cap `roadmaps-import-sheets`
migration can start higher under `CHO-082` D7). Tag renaming, retiring and cross-roadmap
item search stay out of scope (`IDA-005`, `IDA-010`).

## Scope

API route `GET /api/v1/tenants/{tenantSlug}/tags` (`PolicyAPIRoute`, `tenant_member()`,
no query parameters) in `routes/lists.py` (`TagsResponse { tags: list[RoadmapTagResponse] }`),
`ListsService.list_tags` in `services/lists.py`, and a single relational query in
`TenantListsRepository` (`repositories/lists.py`) under forced tenant RLS with explicit
`tenant_id` filtering across `tags`, `item_tags` and `roadmaps` (no `begin_one_snapshot`,
no new database index, zero new `ErrorCode`s so `api-error.ts` stays unchanged, and zero
Alembic migration), regenerated OpenAPI (`apps/api/openapi.json`) and
`@roadmaps/api-types`, and real-PostgreSQL integration, ordering, visibility, dual-tenant
response-body isolation and `test_authorisation.py` matrix tests. Strictly read-only:
writes nothing to the shared data source and leaves `PublicReadService` and the public
site unchanged (`README.md`). No editor UI wiring
([STY-253](../../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).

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

Follow `apps/api/AGENTS.md` seams: real-PostgreSQL 18 integration tests (extending
`test_tenant_lists_read.py` or a sibling suite, using test-local fixtures so existing
revision-sensitive fixtures stay untouched) proving:

- **Deduplication & ordering**: an active tag on several items across one or more
  non-retired roadmaps appears once; results order by distinct non-retired roadmap count
  descending (a tag on many items of 1 roadmap ranks _below_ a tag on 1 item across 2
  roadmaps), breaking equal roadmap counts by `lower(btrim(name_en))` (case- and
  outer-space-insensitive; `tags.id` stays in SQL `ORDER BY` as a defensive total-order
  tie-breaker even though `uq_tags_tenant_id_name_en_key` prevents folded-name ties on
  valid rows), returning Welsh `name.cy` when set and `null` when absent
- **Drafts-only visibility & `ADR-019`**: prove retired roadmaps are excluded from the
  rank count by placing tag `"Alpha"` on 1 non-retired + 2 retired roadmaps and tag
  `"Beta"` on 2 non-retired roadmaps and asserting `"Beta"` ranks above `"Alpha"`; a tag
  referenced only by a retired roadmap is absent for `Viewer`, unassigned `Product Lead`,
  assigned `Product Lead` and `Admin`; orphan active tags (e.g. from an abandoned or
  conflicted save), tags referenced only in the caller's own or another person's private
  scratch, retired tags (`retired_at IS NOT NULL`) still attached to a non-retired item,
  and active tags removed from every non-retired shared draft even while still named by a
  pinned active publication are all absent
- **Empty tenant, headers & queryless parity**: empty tenant (and tenant holding only
  orphan or retired tags) answers `200 OK` `{ "tags": [] }` with strict `RESPONSE_HEADERS`
  and no `access-control-*` headers; unknown query parameters such as
  `?includeRetired=true` are ignored (matching `GET /families`)
- **Response-body cross-tenant isolation & authorisation matrix**: a dual-tenant member
  reading Tenant A and Tenant B (each with distinct active attached tags in test-local
  fixtures) receives the exact expected tags for each tenant (failing both an always-empty
  `[]` response and any foreign-tag leak, under explicit `tenant_id` predicates plus
  forced RLS), plus an explicit unknown-tenant slug `404` check (alongside
  `test_authorisation.py`'s tenant dependency test); `test_authorisation.py` `CALL_SPECS`
  covers `Admin`/`Product Lead`/`Viewer` `200`, ended/non-member `404`, anonymous `401`,
  read-only `GET` zero-write and cross-tenant `404` sweeps without mutating
  `ROADMAP_A_ID`

## Decisions

- **D1** (owner, 2026-12-19, `CHO-082` grilling R3 #1b, with Opus): Add a tenant-wide tag
  read endpoint so Product Leads see and reuse existing tags across all roadmaps in the
  organisation (`STY-253`), reducing tag proliferation and laying groundwork for future
  tenant-wide tag search (`IDA-010`).
- **D2** (owner, 2026-12-21, grilling R1 #1 & R2 #1a, with Opus): Return only active
  (`retired_at IS NULL`) tags referenced by at least one item on a non-retired shared
  draft (`item_tags` + `roadmaps` where `retired_at IS NULL`), identically for every
  `tenant_member()` — dropping pinned-publication JSONB reads so fixed draft typos vanish
  immediately and keeping `ADR-019` intact with no ADR amendment. _Accepted residuals:_
  (1) abandoned/removed tags stay in `public.tags` (retired, never hard-deleted per
  `ADR-015` Option 15 so past snapshots stay readable), so a Lead typing a hidden tag in
  different case adopts its stored casing on Save via `POST /tags` (`200`) until
  `IDA-005` adds rename; (2) unreferenced rows still count toward `CHO-082`'s `10,000`
  cap (so `IDA-005`'s Admin view will need unused and retired tags); (3) existing
  `STY-144` `POST /tags` reveals an exact matched tag's `{ id, name }` (`200`) or
  `tag.retired` to `tags:edit` holders, and a `roadmaps:create` Lead can still attach
  many tags or inflate a tag's rank across created roadmaps (`SCRATCH_MAX_ITEMS = 500`,
  `SCRATCH_MAX_LINKS = 100`), attributable via `change_sets` and removable on the
  roadmaps. Changes: S1.
- **D3** (owner, 2026-12-21, grilling R2 #2c, with Opus): Keep `RoadmapTagResponse { id, name }`
  unchanged (no `usageCount` field) and order `GET /tags` by distinct non-retired
  roadmaps descending, then `lower(btrim(name_en))`, then `id`
  (`COUNT(DISTINCT it.roadmap_id) DESC, lower(btrim(t.name_en)), t.id`). Surfaces widely
  shared themes above rare near-duplicates without letting one item-heavy roadmap
  outrank cross-organisation tags or mixing unsaved local counts with saved org counts in
  `TagsField`, fitting `STY-253` D3 (_"in `STY-252`'s order"_). Changes: S1.
- **D4** (owner, 2026-12-21, grilling R1 #3a & R2 #2c, with Opus): Return all matching
  active tags in one unpaged response with no query parameters, ordered per D3. Preserves
  synchronous client-side `spelt()` matching for normalised tags in `TagsField`
  (imported uncollapsed-whitespace tags are normalised at import time per `STY-253` D5), keeps over-cap
  `roadmaps-import-sheets` imports readable (`CHO-082` D7), and keeps search text out of
  URLs and edge logs (`ADR-018`, analogous to `TM-15`). Uncompressed JSON is ~5–80 kB for
  50–800 short tags (~2.7 MB ASCII / ~8.7 MB unescaped 4-byte UTF-8, higher with JSON
  escaping, at `CHO-082`'s 10,000 cap); server-side optimisation stays additive later.
  Changes: S1.
- **D5** (owner, 2026-12-21, grilling R1 #4a, with Opus): Stay active-only
  (`retired_at IS NULL`) with `RoadmapTagResponse` unchanged (no `retiredAt`, no
  `?includeRetired=true`), matching `STY-244` D7 and `GET /families`; items, scratches,
  snapshots and `roadmap.conflict` already embed full tags inline, and `IDA-005` needs
  unreferenced retired tags too. Unknown query parameters are ignored (matching
  `GET /families`); `STY-244` is dropped from `Depends on`. Changes: S1.
- **D6** (agent, 2026-12-21, grilling R1–R2 audit with Opus): Mount `GET /tags`
  (`TagsResponse { tags: list[RoadmapTagResponse] }`) in `routes/lists.py` (`ListsService`
  - `TenantListsRepository`), running one relational SQL query with explicit `tenant_id`
    predicates on every table (`t.tenant_id = :tenant_id`, `it.tenant_id = :tenant_id`,
    `r.tenant_id = :tenant_id`, joining `roadmaps` `ON r.tenant_id = it.tenant_id AND r.id = it.roadmap_id AND r.retired_at IS NULL`,
    omitting `roadmap_items` via `item_tags`'s composite FK). No `begin_one_snapshot`
    (single statement), no new `item_tags` index (revisit if tenant `item_tags` volume
    grows; accepted availability residual: aggregate work scales with tenant `item_tags`
    rows rather than the 10,000-tag output cap, bounded by the 10 s `statement_timeout` —
    record an `EXPLAIN` check in Delivery), zero new `ErrorCode`s, zero Alembic migration,
    strictly read-only (`README.md`). Cache invalidation after committed saves (not
    `resolveTags`) is pinned in `STY-253` D2 and D6.

## Starting point

Audited at `26cd610bf`:

- `routes/lists.py`, `services/lists.py` and `repositories/lists.py` already hold
  `RoadmapTagResponse` / `RoadmapTag` / `tag_response` / `tag_entry` and the three
  existing list `GET` routes.
- `ItemTag` (`models.py:1248`, composite FK helper `:1209`; `0010_roadmap_items.py:199-232`)
  carries `roadmap_id` directly, and `roadmaps_app` holds `SELECT` on `tags`, `item_tags`
  and `roadmaps` (`test_schema_and_privileges.py:110-118`), so zero migration is needed.
- Extend `test_tenant_lists_read.py` (or a sibling test file) with test-local fixtures
  for ordering, visibility and dual-tenant response-body isolation; add `GET /tags` to
  `test_authorisation.py` `CALL_SPECS` without modifying `ROADMAP_A_ID` (which existing
  scratch and snapshot-revision tests depend on).

## Out of scope

- Editor tenant-wide tag suggestion wiring ([STY-253](../../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).
- Tag rename, retire and reinstate ([IDA-005](../../../ideas/IDA-005-rename-retire-and-reinstate-tags.md)).
- Searching or filtering roadmaps and items by tag across the tenant ([IDA-010](../../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)).

## Delivery

### Departures

None.

### Shared contract changes

- `GET /api/v1/tenants/{tenantSlug}/tags` answers `{ "tags": [{ id, name }, …] }`. OpenAPI and
  `@roadmaps/api-types` gain the route and `TagsResponse`; `RoadmapTagResponse` and the public
  API's document (`openapi-public.json`) are unchanged. No client calls it until `STY-253`.
- The route only reads. It writes nothing to the shared data source, and `PublicReadService`,
  the public site and what the editor writes to a spreadsheet are unchanged (`README.md`,
  _What the editor writes_). There is no migration, index, `ErrorCode` or change to ADR-015.

### `EXPLAIN` check (D6)

The query was run with `EXPLAIN (ANALYZE)` on 2026-12-24, on local PostgreSQL 18 as the
application's login under tenant row-level security. Every row but the first was generated in a
throwaway copy of the seeded database.

| Active tags, roadmaps not retired, `item_tags` rows | Beside it in the table        | Execution | How `item_tags` is read                             |
| --------------------------------------------------- | ----------------------------- | --------- | --------------------------------------------------- |
| 10, 15, 162 (`dhcw` as seeded)                      | The other seeded tenants      | 0.5 ms    | Sequential scan                                     |
| 10, 15, 162                                         | A tenant of 2.5 million rows  | 1 ms      | Index scan of the tenant's rows                     |
| 800, 100, 15,162                                    | A tenant of the same size     | 29 ms     | Sequential scan                                     |
| 800, 100, 15,162                                    | A tenant of 2.5 million rows  | 29 ms     | Index scan of the tenant's rows                     |
| 9,999, 500, 250,162                                 | A tenant of the same size     | 0.27 s    | Parallel sequential scan, its sort spilling to disk |
| 9,996, 493, 2.5 million                             | The seeded tenants, all small | 2.7 s     | The same, its sort spilling about 140 MB to disk    |

So the time follows the tenant's own `item_tags` rows, as D6 accepts: the planner leaves another
tenant's rows unread, through the index of `uq_item_tags_tenant_id_id`, once they are most of
the table. It is about a second for each million rows, which the `10,000`-tag cap does not bound,
so the 10 s `statement_timeout` would be met near nine million. No index was added.

### Contract for dependents

- **`STY-253`**: the order is the API's, so keep it rather than sorting again. A tag taken off
  its last item leaves the list when the Save commits, and one newly made by `POST /tags` joins
  it only when a Save puts it on an item. `name.cy` is `null` where the tag has no Welsh name:
  the editor sends none, but `POST /tags`, an import or the seeder may set one. The answer holds
  no count and nothing about retired tags.

### Scenario evidence

| Scenario             | Held by                                                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅                | `test_tenant_tags_read.py` (order and one row a tag; drafts only, the same for a Viewer, an unassigned and an assigned Product Lead and an Admin; an empty tenant and one using no active tag; headers; `?includeRetired=true`) |
| S2 ✅, authorisation | `test_authorisation.py` (the route in `CALL_SPECS`)                                                                                                                                                                             |
| S2 ✅, isolation     | `test_tenant_tags_read.py` (a member of two tenants; an unknown tenant; the query's own tenant filters, apart from row-level security)                                                                                          |
| S2 ✅, contract      | `pnpm api:contract:check`                                                                                                                                                                                                       |
