# STY-242: Tenant category create and update API

- **Status**: Needs grilling — key derivation (Q1) awaits owner answer; Q4 settled and `GET /families/{id}/usage` added in `shared-lists-ux-analysis` (2026-12-21)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [CHO-101](../chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md) (hard), [CHO-080](../chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md) (hard), [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) (hard — moves `'lists'` snapshots to `schema_version = 4`), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (hard), [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, Done), [STY-157](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md) (hard, Done), [STY-175](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-175-guard-roadmap-writes-against-access-changes.md) (hard, Done); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-013, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §History, §STY-130 and STY-132 amendments, §STY-157 amendments, §STY-166 amendments; ADR-017 §Layering, §Errors, §The contract with the editor, §STY-128 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin add new categories, update their English and optional Welsh names, and check draft and published roadmap usage for categories and families through `lists:edit`-guarded endpoints. Every write signs off a `'lists'` change set (`schema_version = 4` once `CHO-134` lands) with access-race guards, enforces `CHO-082`'s `200`-category cap, reserves folded names and immutable keys across active and retired categories, and reports per-field conflicts. Also extracts shared conflict helpers and adds optional Welsh updates to family patches. Reordering is deferred (`IDA-002`); retiring lives in `STY-244`, editor UI in `STY-245`. Key derivation awaits grilling (Q1).

## Scope

API routes (`POST /categories`, `PATCH /categories/{categoryId}`, `GET /categories/{categoryId}/usage`, `GET /families/{familyId}/usage` per D6, plus optional `nameCy` on `PATCH /families/{familyId}`), shared generic `FieldChange[T]` / conflict / `_listed` helpers extracted from `services/families.py`, service and repository methods inheriting `CHO-080`'s settled invisible-character rule, `CHO-082`'s `200`-entry active-plus-retired category cap via `refuse_past_cap` and `CHO-101`'s `hold_caller_membership`, new `409` `ErrorCode`s (`category.name_taken`, `category.conflict`, `category.limit_reached`, plus `category.key_taken` only if Q1 refuses collisions), regenerated OpenAPI and `@roadmaps/api-types`, exhaustive `BY_CODE` mappings in the editor's infrastructure error table, and real-PostgreSQL integration, concurrency and authorisation-matrix tests. State in the PR what category writes persist to the shared data source (`README.md`, confirming the public site reads live list rows through the API and is unaffected by `CHO-134`'s `schema_version = 4` `'lists'` snapshots). No editor UI wiring ([STY-245](../EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md)).

## Acceptance criteria

### S1: `POST /api/v1/tenants/{tenantSlug}/categories` creates a category with an immutable `key` and appended `position` in a signed-off `'lists'` change set

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and JSON body `{ "id": <UUID7>, "name": { "en": str, "cy": str | null } }`
**When** `POST /api/v1/tenants/{tenantSlug}/categories` runs
**Then** the API normalises `name.en` and `name.cy` via `ListNameRequest` (trimmed, internal whitespace collapsed, 1..300 code points, applying `CHO-080`'s settled invisible-character rule), computes `request_hash` over canonical JSON tagged with `"op": "category.create"` and the normalised body, opens a `'lists'` change set (`kind = 'list_change'`), holds the caller's active membership `FOR SHARE` (`hold_caller_membership`), checks exact replay first, enforces `CHO-082`'s `200`-entry active-plus-retired category cap under the `'lists'` lock via `refuse_past_cap` (rolling back with `409 category.limit_reached`, `params = {}`), derives an immutable `key` matching `^[a-z0-9]+(?:-[a-z0-9]+)*$` (`<= 64` chars, per Q1) and appends `position = max(position) + 1` (or `1` when the tenant has no categories), inserts the `categories` row, signs off the `'lists'` change set (`change_summaries` + `schema_version = 4` snapshot per `CHO-134`), and returns `201 Created` (no `Location` header) carrying `RoadmapCategoryResponse`
**And**:

- **Exact replay**: repeating the same `Idempotency-Key` in `{tenantSlug}` by the same person with the identical normalised request writes nothing and returns `201 Created` with the category's current `(tenant_id, id)` row when `retired_at IS NULL`, or `404 request.not_found` if it was later retired
- **Reserved name taken**: if `lower(btrim(name.en))` collides with any active or retired category in `{tenantSlug}` (`uq_categories_tenant_id_name_en_key`), nothing is committed and the API returns `409 Conflict` with `code = "category.name_taken"`, `params = {}`
- **Idempotency or `id` conflict**: reusing an `Idempotency-Key` with another operation, payload, `id` or actor, or supplying a `UUID7` `id` already present in `categories` in the same tenant or another tenant (`pk_categories`, `uq_categories_tenant_id_id`, `uq_change_sets_tenant_id_idempotency_key` or nameless `23505`), writes nothing and returns `409 Conflict` with `code = "request.idempotency_conflict"`, `params = {}` (uniform across same-tenant and cross-tenant `id` collisions, never `500`)

### S2: `PATCH /api/v1/tenants/{tenantSlug}/categories/{categoryId}` checks per-field bases, updates English and optional Welsh names and keeps `key` immutable

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and a non-empty per-field change body (`nameEn: { base: str, value: str }` and/or `nameCy: { base: str | null, value: str | null }`, where `value: null` clears the Welsh name and `""` is refused `422` via `ListNameValue`)
**When** `PATCH /api/v1/tenants/{tenantSlug}/categories/{categoryId}` runs
**Then** the API hashes canonical JSON including `"op": "category.update"`, `str(categoryId)` and the normalised body, opens a `'lists'` change set, holds the caller's active membership `FOR SHARE`, and applies this precedence:

1. **Missing, cross-tenant or retired target**: if `(tenant_id, categoryId)` does not exist or has `retired_at IS NOT NULL`, rolls back with no change set and returns `404 request.not_found`
2. **Exact replay**: writes nothing and returns `200 OK` with the category's current active row
3. **Per-field conflict check**: for each supplied field, if `current != base` and `current != value`, collects `{ "field": ..., "current": current }` (returning only stored server values, never echoing submitted `base` or `value` per `ADR-017` extending `ADR-020`); if any field conflicts, rolls back with no change set and returns `409 Conflict` with `code = "category.conflict"`, `params = { "conflicts": [...] }`
4. **Convergent no-op**: if no field conflicts and every supplied field's `value` already equals `current`, rolls back without committing an empty change set or bumping `'lists'` revision and returns `200 OK` with the current `RoadmapCategoryResponse`
5. **Update**: writes only changed mutable columns plus `updated_at = now()`, leaves `key` unchanged (and `name_cy` untouched when not supplied), maps `uq_categories_tenant_id_name_en_key` (active or retired collision) to `409 category.name_taken` (`params = {}`) with rollback, signs off the `'lists'` change set (`change_summaries` + `schema_version = 4` snapshot per `CHO-134`) and returns `200 OK` with `RoadmapCategoryResponse`

### S3: Request validation, concurrent access-change races, authorisation matrix, cross-tenant isolation and generated contracts stay in step

**Given** every new route declared with `tenant_permission(Permission.LISTS_EDIT)` on `PolicyAPIRoute`
**When** validation tests, concurrent access-change tests, `test_authorisation.py`, `pnpm api:contract` and editor typecheck/tests run
**Then**:

- Write routes reject invalid requests with `422 request.invalid` without echoing submitted input (extra keys, missing/malformed `Idempotency-Key`, non-`UUID7` `id` on `POST`, blank/`""` or `> 300`-code-point names or names failing `CHO-080`'s settled rule, non-UUID `categoryId`, or an empty `PATCH` body naming no field)
- A concurrent membership end or role change interleaving with `POST` or `PATCH` on real PostgreSQL connections either lets the list write finish before the access change commits or refuses the list write (`404` / `403`) with zero rows or change sets written
- `CALL_SPECS` covers every new route (`POST /categories`, `PATCH /categories/{categoryId}`, `GET /categories/{categoryId}/usage`): `Admin` allowed; `Product Lead` and `Viewer` refused `403 authz.forbidden`; ended member, non-member and unknown tenant `404`; anonymous `401`; same-origin `403`, `auth.person_mismatch` `409` and cross-tenant sweeps covering `PATCH` / `GET …/usage` foreign `categoryId` → `404` and `POST` foreign `id` → `409 request.idempotency_conflict`
- `pnpm api:contract` updates OpenAPI and `@roadmaps/api-types` with zero drift, and the editor's API error table maps every new `ErrorCode` with unit tests

### S4: `GET /api/v1/tenants/{tenantSlug}/categories/{categoryId}/usage` reports draft and pinned-publication blast radius (owner, 2026-12-18)

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`
**When** they call `GET /api/v1/tenants/{tenantSlug}/categories/{categoryId}/usage`
**Then**:

- The API first verifies `(tenant_id, categoryId)` exists in `{tenantSlug}` and returns `404 request.not_found` before counting if missing or belonging to another tenant
- For an existing category (active or retired), one advisory read-only query (taking no lock, returning `Cache-Control: no-store`) returns:
  - the IDs of non-retired roadmaps whose current shared draft references `categoryId` (`roadmaps.category_id`)
  - the IDs of non-retired roadmaps whose active publication's pinned snapshot references `categoryId` (`publications` where `ended_at IS NULL` joined to `snapshots.content->>'category_id'`)
- Retired roadmaps and private scratches are excluded

### S5: Shared generic conflict helpers and optional `nameCy` on `PATCH /families/{familyId}` (owner, 2026-12-18)

**Given** `services/families.py`'s existing `FieldChange` / `FieldConflict` / `_listed` helpers and `PATCH /api/v1/tenants/{tenantSlug}/families/{familyId}`
**When** the shared list-change helpers are extracted and `PATCH /families/{familyId}` is called with optional `nameCy: { base: str | null, value: str | null }`
**Then**:

- Generic `FieldChange[T]` (supporting `str`, `str | None` and `bool` for `STY-243`), conflict planning and listed-or-`404` helpers live in a shared lists module reused by families, categories and organisations rather than duplicated across services
- `PATCH /families/{familyId}` supports setting, changing and clearing `name_cy` (`value: null` clears, `""` refused `422`), checks per-field conflicts on `nameCy`, records `name_cy` in `change_summaries` and signs off the `'lists'` change set, while existing English-only callers stay backward-compatible

### S6: `GET /api/v1/tenants/{tenantSlug}/families/{familyId}/usage` reports draft and pinned-publication blast radius (owner, 2026-12-21)

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`
**When** they call `GET /api/v1/tenants/{tenantSlug}/families/{familyId}/usage`
**Then**:

- The API first verifies `(tenant_id, familyId)` exists in `{tenantSlug}` and returns `404 request.not_found` before counting if missing or belonging to another tenant
- For an existing family (active or retired), one advisory read-only query (taking no lock, returning `Cache-Control: no-store`) returns:
  - the IDs of non-retired roadmaps whose current shared draft references `familyId` (`roadmaps.family_id`)
  - the IDs of non-retired roadmaps whose active publication's pinned snapshot references `familyId` (`publications` where `ended_at IS NULL` joined to `snapshots.content->>'family_id'`)
- Retired roadmaps and private scratches are excluded, and `CALL_SPECS` covers `GET /families/{familyId}/usage` alongside S3

## Tests

Follow `apps/api/AGENTS.md` seams: pure unit tests for key derivation, generic `FieldChange[T]` conflict logic and wire validation, real-PostgreSQL 18 integration tests for `POST`/`PATCH /categories`, `PATCH /families` `nameCy`, `GET /categories/{id}/usage` and `GET /families/{id}/usage` (including a published roadmap whose shared draft moved to another category or family so only its pinned active publication still names that ID, excluding soft-ended predecessor publications, retired roadmaps and private scratches), replay, retired-name reservation, `CHO-082`'s `200`-category active-plus-retired cap check (`409 category.limit_reached`), concurrent two-Admin races and concurrent membership-end/role-change races, `test_authorisation.py` matrix and sweeps, and `api-error.test.ts` in the editor.

## Open questions

- **Q1**: How should `POST /categories` derive a new category's immutable `key` from `name.en`, what happens on collision with another category in the tenant, and should auto-derived keys avoid DHCW's six `BUILT_IN_CATEGORY_KEYS`? _Note: pair this decision with [STY-243 Q2](STY-243-tenant-organisation-create-and-update-api.md#open-questions) so category and organisation key derivation follow one consistent rule (`DEF-065` D1). Example: a non-DHCW tenant creates `"GP & Community Services"` — if its derived key is `gp-community-services`, the public site gives it DHCW's built-in icon and catalogue description; similarly if DHCW renames a built-in category, its old key keeps that catalogue description._
  - (a) Fold Latin accents to ASCII like `short_name_slug` (`Ŵŷ` → `wy`, fallback `category`, base truncated to 54 chars), append `-2`, `-3`, … on tenant collision under the `'lists'` lock, and decide whether built-in keys are reserved away from new derived keys or accepted deliberately (recommended) — preserves readable Welsh/accented slugs and never blocks a distinct English name because of a retired key; no extra conflict code needed.
  - (b) Mirror migration `0015`'s ASCII-only regex (`[^a-z0-9]+` → `-`, fallback `category`, `-2`/`-3` suffix on collision) — matches the backfill verbatim, but drops accented letters (`Café` → `caf`).
  - (c) Refuse derived-key collisions with `409 category.key_taken` (or accept a caller-supplied `key`) — avoids numeric suffixes in public-site section anchors, at the cost of refusing some distinct names or exposing technical keys in Admin forms.

## Decisions

- **D1** (owner, 2026-12-18): Support optional `nameCy: { base: str | null, value: str | null }` on `PATCH /categories/{categoryId}` and `PATCH /families/{familyId}` now (reference-list names are short official English/Welsh pairs, distinct from deferred Welsh roadmap-prose editing). Resolves former Q2; updates S2, adds S5.
- **D2** (owner, 2026-12-18): Append new categories at `max(position) + 1` and defer category reordering (`position` `UPDATE` grant and reorder endpoint) to `IDA-002` and custom looks/descriptions to `IDA-003`. Resolves former Q3.
- **D3** (owner, 2026-12-18): Add `lists:edit`-gated `GET /categories/{categoryId}/usage` (`Cache-Control: no-store`, `404` before counting) covering both active drafts and pinned active-publication snapshots, excluding retired roadmaps and private scratches. Adds S4.
- **D4** (owner, 2026-12-18): Sequence `CHO-101`, `CHO-080` and `CHO-082` ahead of `STY-242` as hard dependencies so `POST`/`PATCH` inherit membership `FOR SHARE` locking, `CHO-080`'s `wire.VISIBLE_TEXT` rule and `CHO-082`'s list cap; extract shared generic `FieldChange[T]` helpers instead of copying `services/families.py`. Adds S5.
- **D5** (owner, 2026-12-19, `CHO-082` grilling D1–D4 & R3 #1b): `POST /categories` enforces `CHO-082`'s `200`-entry active-plus-retired cap via the shared `refuse_past_cap` helper (`409 category.limit_reached`, `params = {}`), checked after `is_replay` and before key derivation/`INSERT`; `PATCH /categories` stays unblocked at or over cap; `'lists'` snapshots are `schema_version = 4` once `CHO-134` lands ahead of `CHO-082`.
- **D6** (owner, 2026-12-21, [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design)): Add `lists:edit`-gated `GET /api/v1/tenants/{tenantSlug}/families/{familyId}/usage` alongside S4 (`Cache-Control: no-store`, `404` before counting, returning separate non-retired shared-draft and pinned active-publication roadmap IDs, excluding retired roadmaps and private scratches, covered in `CALL_SPECS` and integration tests) so `STY-248`'s family rename confirmation reports published-only family references accurately. Adds S6. Resolves former Q4(a): keep `GET /categories` / `RoadmapCategoryResponse` as `{ id, name }` sorted alphabetically (with client locale sorting in Welsh) and keep internal `key` hidden from Admin UI until `IDA-002`.

## Starting point

Audited at `803f2b719`:

- `categories` already has forced RLS, `roadmaps_app` `SELECT`/`INSERT` (every column) and column-scoped `UPDATE (name_en, name_cy, retired_at, updated_at)`, `record_lists_change_summary` (`entity_type = 'category'`, allow-list `key`, `position`, `name_en`, `name_cy`, `retired_at`) and `schema_version = 3` `'lists'` snapshots (`0004_families_and_categories.py`, `0015_site_reader_categories.py`, `0015_site_reader_categories.sql`). `roadmaps_app` holds no `UPDATE` on `categories.key` or `categories.position`, so zero Alembic migration is needed.
- `snapshots.content` in v2 roadmap snapshots stores `category_id` as a UUID (`apps/api/src/roadmaps_api/roadmap_snapshot.py:81`), and `roadmaps_app` already holds `SELECT` on `publications` and `snapshots` (`test_schema_and_privileges.py:112,121`), so `S4`'s pinned-publication usage query needs no privilege migration.
- `FieldChange` and `FieldConflict` in `services/families.py:52-71` are typed `str`; generalise them to `FieldChange[T]` (`str`, `str | None`, `bool`) so `PATCH /families`, `PATCH /categories` and `PATCH /organisations` share one conflict planner (`S5`).
- `POST /categories` must not pre-check `name_en` before `INSERT` if it would create a cross-tenant `id` oracle; deriving a collision-free `key` under the `'lists'` lock queries `categories.key` strictly within `tenant_id` (under forced RLS), leaving `pk_categories` to guard `id` uniformly across same-tenant and cross-tenant collisions.
- `PATCH` uses `wire.LocalisedTextValue` for `base` (trimmed only) and `wire.ListNameValue` for `value` (collapsed, `>= 1` char, inheriting `CHO-080`'s settled rule, nullable for `nameCy`), and calls `hold_caller_membership` right after `ListsChangeSetRepository.open` (`CHO-101`).
- Any category rename takes effect on the public site's next read without republishing individual roadmaps (`PublicReadService` resolves current list rows onto pinned snapshots); note in the PR's _What the editor writes_ statement that the public-site lists contract is unchanged (`schema_version = 4` `'lists'` snapshots after `CHO-134`).

## Out of scope

- Category reordering (`IDA-002`) and custom category icons, colours or descriptions (`IDA-003`).
- Retiring and reinstating categories ([STY-244](STY-244-tenant-category-and-organisation-retire-reinstate-api.md)).
- Editor repository wiring and Admin Categories UI ([STY-245](../EPC-027-editor-roadmap-editing-on-the-api/STY-245-editor-api-category-add-and-change-for-tenant-admins.md)).
