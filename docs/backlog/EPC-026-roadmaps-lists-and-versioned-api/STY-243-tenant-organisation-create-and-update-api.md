# STY-243: Tenant organisation create and update API

- **Status**: Needs grilling — hard-blocked on DEF-065; code mutability and folded-code character rules await owner answers (Q1, Q4)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md) (hard — must resolve code-uniqueness contract before organisation writes admit codes), [CHO-101](../chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md) (hard), [CHO-080](../chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md) (hard), [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) (hard — moves `'lists'` snapshots to `schema_version = 4`), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (hard), [STY-242](STY-242-tenant-category-create-and-update-api.md) (hard — reuses shared `FieldChange[T]` and usage-query pattern), [STY-131](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md) (hard, Done), [STY-175](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-175-guard-roadmap-writes-against-access-changes.md) (hard, Done); UX prototype pass (`shared-lists-ux-analysis`) completes before grilling
- **Binding ADRs**: ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §History, §STY-130 and STY-132 amendments, §STY-166 amendments; ADR-017 §Layering, §Errors, §The contract with the editor, §STY-128 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — multi-field idempotent `'lists'` writes, public-site code compatibility, blast-radius usage read, access-race guard and contract regeneration
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin add new organisations, update their English and optional Welsh full names, short name, national flag (and code, if Q1 permits), and check affected draft and published roadmaps and items through `lists:edit`-guarded endpoints. Every write signs off a `'lists'` change set (`schema_version = 4` once `CHO-134` lands), guards against concurrent access changes, enforces `CHO-082`'s `200`-organisation cap, reserves folded English names and public-site-safe codes across active and retired entries, and returns per-field conflicts. Hard-blocked on `DEF-065` so no written code can fail public-site sync. Retiring lives in `STY-244`; editor UI in `STY-246`. Code mutability and folded-code rules await grilling (Q1, Q4).

## Scope

API routes (`POST /organisations`, `PATCH /organisations/{organisationId}`, `GET /organisations/{organisationId}/usage`), service and repository methods reusing `STY-242`'s shared `FieldChange[T]` / conflict helpers and inheriting `CHO-101`'s membership guard, `DEF-065`'s settled code contract (including a shared cross-language vector fixture if `DEF-065` keeps code-derived filter IDs), `CHO-080`'s settled invisible-character rule (`wire.VISIBLE_TEXT`) and `CHO-082`'s `200`-entry active-plus-retired organisation cap via `refuse_past_cap`, new `409` `ErrorCode`s (`organisation.name_taken`, `organisation.code_taken`, `organisation.conflict`, `organisation.limit_reached`), regenerated OpenAPI and `@roadmaps/api-types`, exhaustive `BY_CODE` mappings in the editor's infrastructure error table, and real-PostgreSQL integration, concurrency and authorisation-matrix tests. State in the PR what organisation writes persist to the shared data source (`README.md`, confirming the public site reads live list rows through the API and is unaffected by `CHO-134`'s `schema_version = 4` `'lists'` snapshots). No editor UI wiring ([STY-246](../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)).

## Acceptance criteria

### S1: `POST /api/v1/tenants/{tenantSlug}/organisations` creates an organisation in a signed-off `'lists'` change set

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and JSON body `{ "id": <UUID7>, "code": str, "shortName": str, "name": { "en": str, "cy": str | null }, "national": bool }`
**When** `POST /api/v1/tenants/{tenantSlug}/organisations` runs
**Then** the API validates and normalises `code` under one settled rule (trimmed, 1..32 code points, applying `CHO-080`'s settled invisible-character rule, `DEF-065`'s settled uniqueness/format rule and Q4's settled rule — backed by a shared cross-language vector fixture if `DEF-065` keeps code-derived public-site filter IDs), `shortName` (1..100, trimmed, whitespace-collapsed, applying `CHO-080`'s settled rule, English-only per `ADR-014`), `name` (`ListNameRequest`, 1..300) and `national` (plain boolean, multiple or zero allowed per `STY-130` D2), hashes canonical JSON tagged with `"op": "organisation.create"` and the normalised body, opens a `'lists'` change set (`kind = 'list_change'`), holds the caller's active membership `FOR SHARE` (`hold_caller_membership`), checks exact replay first, enforces `CHO-082`'s `200`-entry active-plus-retired organisation cap under the `'lists'` lock via `refuse_past_cap` (rolling back with `409 organisation.limit_reached`, `params = {}`), inserts the `organisations` row, signs off the `'lists'` change set (`change_summaries` + `schema_version = 4` snapshot per `CHO-134`), and returns `201 Created` (no `Location` header) carrying `RoadmapOrganisationResponse`
**And**:

- **Exact replay**: repeating the same `Idempotency-Key` in `{tenantSlug}` by the same person with the identical normalised request writes nothing and returns `201 Created` with the organisation's current `(tenant_id, id)` row when `retired_at IS NULL`, or `404 request.not_found` if it was later retired
- **Reserved name or code taken**: colliding with any active or retired organisation's folded English name (`uq_organisations_tenant_id_name_en_key`) rolls back and returns `409 organisation.name_taken` (`params = {}`); colliding with any active or retired organisation's code (`DEF-065`'s settled uniqueness constraint) rolls back and returns `409 organisation.code_taken` (`params = {}`)
- **Idempotency or `id` conflict**: reusing an `Idempotency-Key` with another operation, payload, `id` or actor, or supplying a `UUID7` `id` already present in `organisations` in the same tenant or another tenant (`pk_organisations`, `uq_organisations_tenant_id_id`, `uq_change_sets_tenant_id_idempotency_key` or nameless `23505`), writes nothing and returns `409 request.idempotency_conflict` (`params = {}`, uniform across same-tenant and cross-tenant `id` collisions, never `500`)

### S2: `PATCH /api/v1/tenants/{tenantSlug}/organisations/{organisationId}` checks per-field bases and updates cleanly

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and a non-empty per-field change body (`shortName`, `nameEn`, `nameCy`, `national`, plus `code` if Q1 chooses (b), each `{ base, value }`, with `nameCy.value: null` clearing the Welsh full name and `""` refused `422`)
**When** `PATCH /api/v1/tenants/{tenantSlug}/organisations/{organisationId}` runs
**Then** the API hashes canonical JSON including `"op": "organisation.update"`, `str(organisationId)` and the normalised body, opens a `'lists'` change set, holds the caller's active membership `FOR SHARE`, and applies this precedence (via `STY-242`'s shared `FieldChange[T]` helpers):

1. **Missing, cross-tenant or retired target**: if `(tenant_id, organisationId)` does not exist or has `retired_at IS NOT NULL`, rolls back with no change set and returns `404 request.not_found`
2. **Exact replay**: writes nothing and returns `200 OK` with the organisation's current active row
3. **Per-field conflict check**: for each supplied field, if `current != base` and `current != value`, collects `{ "field": ..., "current": current }` (returning only stored server values, never echoing submitted `base` or `value` per `ADR-017` extending `ADR-020`); if any field conflicts, rolls back with no change set and returns `409 organisation.conflict` with `params = { "conflicts": [...] }`
4. **Convergent no-op**: if no field conflicts and every supplied field's `value` already equals `current`, rolls back without committing an empty change set or bumping `'lists'` revision and returns `200 OK` with the current `RoadmapOrganisationResponse`
5. **Update**: writes only changed columns plus `updated_at = now()`, maps name and code uniqueness violations across active and retired entries to `409 organisation.name_taken` / `409 organisation.code_taken` with rollback, signs off the `'lists'` change set (`change_summaries` + `schema_version = 4` snapshot per `CHO-134`) and returns `200 OK` with `RoadmapOrganisationResponse`

### S3: `GET /api/v1/tenants/{tenantSlug}/organisations/{organisationId}/usage` reports draft and pinned-publication blast radius

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`
**When** they call `GET /api/v1/tenants/{tenantSlug}/organisations/{organisationId}/usage`
**Then**:

- The API first verifies `(tenant_id, organisationId)` exists in `{tenantSlug}` and returns `404 request.not_found` before counting if missing or belonging to another tenant
- For an existing organisation (active or retired), an advisory read-only query (no lock, `Cache-Control: no-store`, never exposing item text) returns:
  - the IDs of non-retired roadmaps whose current shared-draft items reference `organisationId` (`item_organisations`), plus the count of those draft items
  - the IDs of non-retired roadmaps whose active publication's pinned snapshot references `organisationId` (via `publications` where `ended_at IS NULL` and `snapshots.content->'items'`), plus the count of those published items
- Retired roadmaps and private scratches are excluded

### S4: Request validation, concurrent access-change races, authorisation matrix, cross-tenant isolation and generated contracts stay in step

**Given** every new route declared with `tenant_permission(Permission.LISTS_EDIT)` on `PolicyAPIRoute`
**When** validation tests, concurrent access-change tests, `test_authorisation.py`, `pnpm api:contract` and editor typecheck/tests run
**Then**:

- Invalid requests return `422 request.invalid` without echoing submitted input (extra keys, missing/malformed `Idempotency-Key`, non-`UUID7` `id` on `POST`, blank/`""`, over-bound `code` `> 32` / `shortName` `> 100` / `name.*` `> 300`, values failing `CHO-080`'s settled rule, code failing `DEF-065` / Q4's public-site rule, non-UUID `organisationId`, or an empty `PATCH` body naming no field)
- A concurrent membership end or role change interleaving with `POST` or `PATCH` on real PostgreSQL connections either completes before the access change or rolls back (`404` / `403`) writing nothing
- `CALL_SPECS` covers `POST /organisations`, `PATCH /organisations/{organisationId}` and `GET /organisations/{organisationId}/usage` across all shipped roles, ended members, non-members, anonymous callers, same-origin, `auth.person_mismatch` and cross-tenant sweeps
- `pnpm api:contract` updates OpenAPI and `@roadmaps/api-types` with zero drift, and the editor's API error table maps every new `ErrorCode` with unit tests

## Tests

Follow `apps/api/AGENTS.md` seams: pure unit tests for code validation and wire models (sharing a cross-language vector fixture mirroring `fixtures/short-names/vectors.json` with `apps/public-site`'s `organisationId()`, plus real-PostgreSQL tests proving the database `CHECK` and uniqueness index refuse every vector the public site refuses, if `DEF-065` keeps code-derived filter IDs and Q4 chooses (a)), real-PostgreSQL 18 integration tests for `POST`, `PATCH`, `GET …/usage` (including a published roadmap whose shared draft removed the organisation while its pinned active publication still references it, excluding soft-ended predecessor publications, retired roadmaps and private scratches), `CHO-082`'s `200`-organisation active-plus-retired cap check (`409 organisation.limit_reached`), concurrent two-Admin name/code/field races and concurrent access-change races, `test_authorisation.py` matrix and sweeps, and `api-error.test.ts` in the editor.

## Open questions

- **Q1**: Should `PATCH /organisations/{organisationId}` allow changing an organisation's `code`, or keep `code` immutable after creation? _Deferred to `STY-243` story grilling by owner (2026-12-18). Example: changing `"CAVUHB"` breaks stakeholder `?org=cavuhb` bookmarks **and** silently moves Cardiff and Vale out of `apps/public-site`'s `BUILT_IN_GROUPS` ("Health Boards") into "Other NHS Wales bodies"; conversely, immutable `code` means fixing a mistyped code requires retiring the typo (leaving it reserved) and adding a new row._
  - (a) Keep `code` immutable on `PATCH` (matching immutable category `key` in `STY-242` — recommended by Opus review) — protects public-site filter links and `BUILT_IN_GROUPS` matching by construction; display names (`shortName`, `nameEn`, `nameCy`) and `national` stay editable.
  - (b) Allow changing `code` on `PATCH` (enforcing `DEF-065`'s uniqueness/format rule and warning in `STY-246` Q4 about both broken bookmarks and public-site regrouping) — lets Admins fix typos or NHS Wales body renamings without retiring and recreating the row; `roadmaps_app` already holds `UPDATE (code)`.
- **Q4**: Should `POST` (and `PATCH` if Q1 allows editing `code`) refuse an organisation `code` with no letters or digits after folding (e.g. `"---"` or `"&"`), matching the public site's snapshot schema alongside `DEF-065`? _Example: `btrim(code) <> ''` admits `"---"` today, which causes every API sync of the public site to fail closed._
  - (a) Yes — enforce at least one ASCII letter or digit after folding (matching `organisationId(code) !== ""`) alongside `DEF-065`'s uniqueness rule in the API validator and PostgreSQL `CHECK` (recommended) — guarantees every organisation the API accepts can sync cleanly to the public site.
  - (b) Defer character-content rules to `DEF-065` alone — only valid if `DEF-065` stops deriving public-site filter IDs from `code`.

## Decisions

- **D1** (owner, 2026-12-18): Support optional `nameCy: { base: str | null, value: str | null }` on `PATCH /organisations/{organisationId}` now (`shortName` stays English-only per `ADR-014`). Resolves former Q3; updates S2.
- **D2** (owner, 2026-12-18): Include `lists:edit`-gated `GET /organisations/{organisationId}/usage` (`Cache-Control: no-store`, `404` before counting) covering both active drafts and pinned active-publication snapshots, excluding retired roadmaps and private scratches. Resolves former Q2; updates S3.
- **D3** (owner, 2026-12-18): Defer organisation `code` mutability (Q1) to `STY-243` story grilling.
- **D4** (owner, 2026-12-18): Hard-sequence after `CHO-101`, `CHO-080`, `CHO-082`, `DEF-065` and `STY-242` (reusing `STY-242`'s generic `FieldChange[T]` helpers and usage-query pattern).
- **D5** (owner, 2026-12-19, `CHO-082` grilling D1–D4 & R3 #1b): `POST /organisations` enforces `CHO-082`'s `200`-entry active-plus-retired cap via the shared `refuse_past_cap` helper (`409 organisation.limit_reached`, `params = {}`), checked after `is_replay` and before `INSERT`; `PATCH /organisations` stays unblocked at or over cap; `'lists'` snapshots are `schema_version = 4` once `CHO-134` lands ahead of `CHO-082`.

## Starting point

Audited at `803f2b719`:

- `organisations` already has forced RLS, `roadmaps_app` `SELECT`/`INSERT` and `UPDATE (code, short_name, name_en, name_cy, national, retired_at, updated_at)`, `record_lists_change_summary` (`entity_type = 'organisation'`, allow-list `code`, `short_name`, `name_en`, `name_cy`, `national`, `retired_at`) and `schema_version = 3` `'lists'` snapshots (`0008_organisations_and_tags.py`, `0015_site_reader_categories.sql`).
- `apps/public-site/scripts/roadmap-schema.ts` rejects both an empty `organisationId(code)` (NFKD accent-folded `[a-z0-9]`) and any two published codes producing the same `organisationId` ([DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)); `apps/public-site/src/lib/organisations.ts` matches `BUILT_IN_GROUPS` by folded `code`.
- `snapshots.content` in v2 roadmap snapshots stores `items[].organisation_ids` as UUID arrays (`apps/api/src/roadmaps_api/roadmap_snapshot.py:70`), and `roadmaps_app` already holds `SELECT` on `publications` and `snapshots` (`test_schema_and_privileges.py:112,121`).
- `PublicReadService` resolves current `organisations` rows onto published v2 snapshots (`ADR-015` Option 2), so any organisation change goes live on the public site's next update without republishing individual roadmaps. Note in the PR's _What the editor writes_ statement that the public-site lists contract is unchanged (`schema_version = 4` `'lists'` snapshots after `CHO-134`).
- Call `hold_caller_membership` right after `ListsChangeSetRepository.open` (`CHO-101`), and do not pre-check `name_en`/`code` before `INSERT` on `POST` so same-tenant and cross-tenant `id` collisions follow the identical `pk_organisations` path.

## Out of scope

- Triaging and fixing the code-uniqueness mismatch itself ([DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)).
- Retiring and reinstating organisations ([STY-244](STY-244-tenant-category-and-organisation-retire-reinstate-api.md)).
- Welsh short names (`ADR-014` settles `shortName` as English-only).
- Custom public-site organisation filter groups (`IDA-006`; non-built-in organisations appear under All Wales when `national = true` or Other NHS Wales bodies when `false`).
- Editor repository wiring and Admin Organisations UI ([STY-246](../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)).
