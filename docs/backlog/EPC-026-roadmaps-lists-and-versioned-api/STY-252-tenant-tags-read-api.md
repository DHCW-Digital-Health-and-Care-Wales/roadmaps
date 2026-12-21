# STY-252: Tenant tags read API

- **Status**: Proposed — active non-retired draft-referenced visibility (Q4(a) narrowed to drafts only, D2), `{ id, name }` ordered by distinct roadmap count descending then name (Q1(c) / Q2(a), D3–D4), active-only reads (Q3(a), D5) and S1–S2 SQL/test pins (D6) settled; starts once `CHO-082` lands
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-144](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (hard, Done), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (hard — sole entry bound on unpaged `GET /tags`, capping ordinary API tag growth at `10,000` entries; an over-cap `roadmaps-import-sheets` migration can start higher under `CHO-082` D7)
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
`tenant_id` filtering (no `begin_one_snapshot`, no new database index, zero new
`ErrorCode`s so `api-error.ts` stays unchanged, and zero Alembic migration), regenerated
OpenAPI (`apps/api/openapi.json`) and `@roadmaps/api-types`, and real-PostgreSQL
integration, ordering, visibility, cross-tenant isolation and `test_authorisation.py`
matrix tests (seeding active attached tags in both tenants). Strictly read-only: writes
nothing to the shared data source and leaves `PublicReadService` and the public site
unchanged (`README.md`). No editor UI wiring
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

Follow `apps/api/AGENTS.md` seams: real-PostgreSQL 18 integration tests (extending
`test_tenant_lists_read.py` or a sibling suite) proving:

- **Deduplication & ordering**: an active tag on several items across one or more
  non-retired roadmaps appears once; results order by distinct non-retired roadmap count
  descending (including a tag used on many items of 1 roadmap ranking _below_ a tag used
  on 1 item across 2 roadmaps), then `lower(btrim(name_en))` (case- and
  outer-space-insensitive), then `id`, returning Welsh `name.cy` when set and `null` when
  absent
- **Drafts-only visibility & `ADR-019`**: a tag on both a non-retired and a retired
  roadmap appears (with only non-retired roadmaps counted); a tag referenced only by a
  retired roadmap is absent for `Viewer`, unassigned `Product Lead`, assigned `Product
Lead` and `Admin`; orphan active tags (e.g. from an abandoned or conflicted save), tags
  referenced only in the caller's own or another person's private scratch, retired tags
  (`retired_at IS NOT NULL`) still attached to a non-retired item, and active tags
  removed from every non-retired shared draft even while still named by a pinned active
  publication are all absent
- **Empty tenant, headers & queryless parity**: empty tenant (and tenant holding only
  orphan or retired tags) answers `200 OK` `{ "tags": [] }` with strict `RESPONSE_HEADERS`
  and no `access-control-*` headers; unknown query parameters such as
  `?includeRetired=true` are ignored (matching `GET /families`)
- **Cross-tenant isolation & authorisation matrix**: another tenant's active attached tags
  never appear (explicit `tenant_id` filter plus forced RLS); `test_authorisation.py`
  `CALL_SPECS` seeds active tags attached to non-retired items in both Tenant A and
  Tenant B (so sweeps are non-vacuous), covering `Admin`/`Product Lead`/`Viewer` `200`,
  ended/non-member/unknown `404`, anonymous `401`, read-only `GET` zero-write and
  cross-tenant sweeps

## Decisions

- **D1** (owner, 2026-12-19, `CHO-082` grilling R3 #1b, with Opus): Add a tenant-wide tag
  read endpoint so Product Leads see and reuse existing tags across all roadmaps in the
  organisation (`STY-253`), reducing tag proliferation and laying groundwork for future
  tenant-wide tag search (`IDA-010`).
- **D2** (owner, 2026-12-21, grilling R1 #1 & R2 #1a, with Opus): Resolves Q4 — narrow
  `GET /tags` to **active (`retired_at IS NULL`) tags referenced by at least one item on
  a non-retired shared draft** (`item_tags` joined to `roadmaps` with
  `retired_at IS NULL`), returning the same list for every `tenant_member()` (including
  Leads assigned to retired roadmaps). Drops the pinned-publication JSONB branch so tags
  removed from drafts (such as fixed typos) vanish from suggestions immediately without
  waiting for republication and `GET /tags` stays a single relational query with no
  snapshot JSONB decompression or v1/malformed parsing. Matches `ADR-019` (every member
  already reads non-retired drafts; retired roadmaps and private scratches never leak)
  with no `ADR-015`/`ADR-019` amendment needed. **Accepted residuals**: (1) **hidden
  canonical spelling** — an abandoned save or removed tag leaves its row in `public.tags`
  (tags are retired, never deleted, per `ADR-015` Option 15 so past snapshots stay
  readable), so a Lead later typing the same name in different case gets no suggestion
  and adopts the stored casing on Save via `POST /tags` (`200`) until `IDA-005` adds tag
  rename; (2) **invisible quota consumption** — unreferenced rows still count toward
  `CHO-082`'s `10,000` cap, so `409 tag.limit_reached` can fire when `GET /tags` lists
  fewer tags (`IDA-005`'s future Admin management read must show unused and retired tags);
  (3) existing `STY-144` `POST /tags` still lets a `tags:edit` holder confirm a guessed
  exact name, and a Lead (`roadmaps:create` / assigned `roadmaps:edit`) can still attach
  many tags via saves (`SCRATCH_MAX_ITEMS = 500`, `SCRATCH_MAX_LINKS = 100`), though
  drafts-only makes any bloat visible on a roadmap and removable. Changes: S1.
- **D3** (owner, 2026-12-21, grilling R2 #2c, with Opus): Resolves Q1 (new option `(c)`) —
  keep `RoadmapTagResponse { id, name }` unchanged (no `usageCount` field, no second tag
  wire model) and order `GET /tags` by **distinct non-retired roadmaps referencing the
  tag descending**, then `lower(btrim(name_en))`, then `id`
  (`COUNT(DISTINCT it.roadmap_id) DESC, lower(btrim(t.name_en)), t.id`). Ranks widely
  shared organisation tags above rare near-duplicates (e.g. `"Cyber security"` on 12
  roadmaps above `"Cyber resilience"` on 1) and surfaces common themes on brand-new
  roadmaps without letting one item-heavy roadmap outrank cross-organisation tags or
  mixing local unsaved item counts with saved organisation counts in `TagsField`. Fits
  `STY-253` Q1(a) (_"in `STY-252`'s order"_) and removes `STY-253` Q1(b)'s `usageCount`
  wire dependency; adding a visible count or dedicated `GET /tags/{tagId}/usage` later
  remains backward-compatible. Changes: S1.
- **D4** (owner, 2026-12-21, grilling R1 #3a & R2 #2c, with Opus): Resolves Q2(a) — return
  all matching active tags in one response with no query parameters, ordered per D3
  (updating Q2(a)'s original A–Z-only sort). Keeps synchronous client-side canonical
  spelling matching (`spelt()` in `item-tags.ts`) working across every tag, keeps
  over-cap `roadmaps-import-sheets` imports fully readable (`CHO-082` D7), and keeps
  caller-typed search text out of URLs and edge request logs (`ADR-018` / `TM-15`).
  Uncompressed JSON is ~5–80 kB for 50–800 short tags (~2.7 MB ASCII / ~8.7 MB 4-byte
  UTF-8 worst-case at `CHO-082`'s 10,000 cap); server-side filtering/pagination or a
  dedicated `IDA-010` search endpoint can be added backward-compatibly if sizes or
  latency warrant it later. Changes: S1.
- **D5** (owner, 2026-12-21, grilling R1 #4a, with Opus): Resolves Q3(a) — keep `GET /tags`
  active-only (`retired_at IS NULL`) with `RoadmapTagResponse` unchanged (no `retiredAt`,
  no `?includeRetired=true`), matching `STY-244` D7 and `GET /families`. Items,
  scratches, snapshots and `roadmap.conflict` already embed full `RoadmapTagResponse`
  inline (active or retired), no API route retires a tag until `IDA-005`, and `IDA-005`'s
  Admin management read (`lists:edit`) needs unreferenced retired tags too. Unknown query
  parameters (including `?includeRetired=true`) are ignored, matching `GET /families`;
  `STY-244` is dropped from `Depends on`. Changes: S1.
- **D6** (agent, 2026-12-21, grilling R1–R2 audit with Opus): Pins S1–S2 placement, SQL,
  transaction and cross-record contracts:
  - Mount `GET /tags` (`TagsResponse { tags: list[RoadmapTagResponse] }`) in
    `routes/lists.py` beside `GET /families`, `GET /categories` and `GET /organisations`
    (with `POST /tags` staying in `routes/tags.py`, mirroring `families`), backed by
    `ListsService.list_tags` in `services/lists.py` and a single relational query in
    `TenantListsRepository` (`repositories/lists.py`) joining `tags`
    (`tenant_id = :tenant_id`, `retired_at IS NULL`) to a grouped subquery over
    `item_tags` + `roadmaps` (`r.retired_at IS NULL`, `GROUP BY it.tag_id`,
    `COUNT(DISTINCT it.roadmap_id)` — omitting `roadmap_items` because `item_tags`
    carries `roadmap_id` via composite FK).
  - Do not call `begin_one_snapshot` (one SQL statement already sees one MVCC snapshot,
    matching `list_families`, `list_categories` and `list_organisations`); do not add a
    `(tenant_id, tag_id)` index on `item_tags` (a whole-tenant hash join suits this read;
    add the index only if `IDA-005` adds a per-tag usage query); add zero new
    `ErrorCode`s (`api-error.ts` untouched) and zero Alembic migration (`roadmaps_app`
    already holds `SELECT` on `tags`, `item_tags` and `roadmaps`).
  - Strictly read-only: writes nothing to the shared data source and leaves
    `PublicReadService` and the public site unchanged (`README.md`).
  - `test_authorisation.py` must attach active tags to non-retired items in both Tenant A
    and Tenant B (existing `tag_b_id` is seeded unattached) so `CALL_SPECS` and
    cross-tenant sweeps cannot pass vacuously on `[]`.
  - Cross-record cache rule recorded in `STY-253` D2: because `ScratchSyncController`
    (`save.ts`) calls `resolveTags` (`POST /tags`) before `saveDraft`/`saveAndPublish`,
    `STY-253` must invalidate the tenant tags query cache after any committed Save or
    Save and publish that may change item tags (including saves confirmed by
    reconciliation), never when `resolveTags` resolves.

## Starting point

Audited at `26cd610bf`:

- `routes/lists.py` already defines `RoadmapTagResponse`, `tag_response` and the other
  three tenant list `GET` routes (`GET /families`, `GET /categories`,
  `GET /organisations`); `services/lists.py` already defines `RoadmapTag`, `tag_entry`
  and `ListsService`; `repositories/lists.py` holds `TenantListsRepository`.
- `ItemTag` (`models.py:1211`, `0010_roadmap_items.py:173`) carries `roadmap_id` with a
  composite FK `(tenant_id, roadmap_id, item_id) -> roadmap_items(tenant_id, roadmap_id, id)`
  and `uq_item_tags_tenant_id_item_id_tag_id`; `roadmaps_app` already holds `SELECT` on
  `tags`, `item_tags` and `roadmaps` (`test_schema_and_privileges.py:110-115`), so zero
  Alembic migration is needed.
- `test_tenant_lists_read.py` holds the existing real-PostgreSQL list read integration
  tests; `test_authorisation.py:279` currently seeds `tag_b_id` without attaching it to an
  item on Tenant B — attach active tags to non-retired items in both Tenant A and
  Tenant B when adding `("GET", "/api/v1/tenants/{tenantSlug}/tags")` to `CALL_SPECS`.

## Out of scope

- Editor tenant-wide tag suggestion wiring ([STY-253](../EPC-027-editor-roadmap-editing-on-the-api/STY-253-editor-api-tenant-wide-tag-suggestions.md)).
- Tag rename, retire and reinstate ([IDA-005](../../ideas/IDA-005-rename-retire-and-reinstate-tags.md)).
- Searching or filtering roadmaps and items by tag across the tenant ([IDA-010](../../ideas/IDA-010-search-and-filter-by-tags-across-an-organisation.md)).
