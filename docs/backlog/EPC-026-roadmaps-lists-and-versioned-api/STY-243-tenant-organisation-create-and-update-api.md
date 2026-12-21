# STY-243: Tenant organisation create and update API

- **Status**: Needs grilling — hard-blocked on DEF-065 (`Proposed`); key derivation (Q2) awaits owner answer; Q1 settled (editable bilingual `abbreviation`) in `shared-lists-ux-analysis` (2026-12-21; former Q4 closed as moot by DEF-065)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md) (hard — adds immutable `organisations.key`, renames `code` to optional bilingual `abbreviation` with `en`/`cy` displayed uniqueness, and promotes `short_name` to bilingual), [CHO-101](../chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md) (hard), [CHO-080](../chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md) (hard), [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) (hard — moves `'lists'` snapshots to `schema_version = 4`), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (hard), [STY-242](STY-242-tenant-category-create-and-update-api.md) (hard — reuses shared `FieldChange[T]`, key-derivation rule and usage-query pattern), [STY-131](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md) (hard, Done), [STY-175](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-175-guard-roadmap-writes-against-access-changes.md) (hard, Done); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §History, §STY-130 and STY-132 amendments, §STY-166 amendments; ADR-017 §Layering, §Errors, §The contract with the editor, §STY-128 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin add new organisations, update their bilingual full names, bilingual short names, national flag and optional bilingual abbreviations (D7), and check affected draft and published roadmaps and items through `lists:edit`-guarded endpoints. Every write signs off a `'lists'` change set (`schema_version = 4` once `CHO-134` lands), guards against concurrent access changes, derives an immutable public-site `key` on create (per Q2, paired with `STY-242` Q1), enforces `CHO-082`'s `200`-organisation cap, reserves folded English names, immutable keys and per-language displayed abbreviations across active and retired entries, and returns per-field conflicts. Retiring lives in `STY-244`; editor UI in `STY-246`. Key derivation awaits grilling (Q2).

## Scope

API routes (`POST /organisations`, `PATCH /organisations/{organisationId}`, `GET /organisations/{organisationId}/usage`), service and repository methods reusing `STY-242`'s shared `FieldChange[T]` / conflict / key-derivation helpers and inheriting `CHO-101`'s membership guard, `DEF-065`'s immutable `organisations.key`, optional bilingual `abbreviation` and bilingual `shortName` schema, `CHO-080`'s settled invisible-character rule (`wire.VISIBLE_TEXT` across `name`, `shortName` and `abbreviation`) and `CHO-082`'s `200`-entry active-plus-retired organisation cap via `refuse_past_cap`, new `409` `ErrorCode`s (`organisation.name_taken`, `organisation.abbreviation_taken`, `organisation.conflict`, `organisation.limit_reached`, plus `organisation.key_taken` only if Q2 refuses key collisions), regenerated OpenAPI and `@roadmaps/api-types`, exhaustive `BY_CODE` mappings in the editor's infrastructure error table, and real-PostgreSQL integration, concurrency and authorisation-matrix tests. State in the PR what organisation writes persist to the shared data source (`README.md`, confirming the public site reads live list rows through the API and is unaffected by `CHO-134`'s `schema_version = 4` `'lists'` snapshots). No editor UI wiring ([STY-246](../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)).

## Acceptance criteria

### S1: `POST /api/v1/tenants/{tenantSlug}/organisations` creates an organisation with an immutable `key` in a signed-off `'lists'` change set

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and JSON body `{ "id": <UUID7>, "abbreviation": { "en": str, "cy": str | null } | null, "shortName": { "en": str, "cy": str | null }, "name": { "en": str, "cy": str | null }, "national": bool }`
**When** `POST /api/v1/tenants/{tenantSlug}/organisations` runs
**Then** the API validates and normalises `abbreviation` (optional `{ en, cy } | null`, each trimmed, 1..32 code points, Welsh only beside English, applying `CHO-080`'s `wire.VISIBLE_TEXT`), `shortName` (`{ en, cy }`, each trimmed, whitespace-collapsed, 1..100 code points, applying `wire.VISIBLE_TEXT`), `name` (`ListNameRequest`, 1..300 code points, applying `wire.VISIBLE_TEXT`) and `national` (plain boolean, multiple or zero allowed per `STY-130` D2), hashes canonical JSON tagged with `"op": "organisation.create"` and the normalised body, opens a `'lists'` change set (`kind = 'list_change'`), holds the caller's active membership `FOR SHARE` (`hold_caller_membership`), checks exact replay first, enforces `CHO-082`'s `200`-entry active-plus-retired organisation cap under the `'lists'` lock via `refuse_past_cap` (rolling back with `409 organisation.limit_reached`, `params = {}`), derives an immutable ASCII `key` matching `^[a-z0-9]+(?:-[a-z0-9]+)*$` (`<= 64` chars, per Q2 paired with `STY-242` Q1 under the `'lists'` lock), inserts the `organisations` row, signs off the `'lists'` change set (`change_summaries` + `schema_version = 4` snapshot per `CHO-134`), and returns `201 Created` (no `Location` header) carrying `RoadmapOrganisationResponse` (exposing `key` only if `STY-242` Q4 exposes category `key`)
**And**:

- **Exact replay**: repeating the same `Idempotency-Key` in `{tenantSlug}` by the same person with the identical normalised request writes nothing and returns `201 Created` with the organisation's current `(tenant_id, id)` row when `retired_at IS NULL`, or `404 request.not_found` if it was later retired
- **Reserved name or abbreviation taken**: colliding with any active or retired organisation's folded English name (`uq_organisations_tenant_id_name_en_key`) rolls back and returns `409 organisation.name_taken` (`params = {}`); colliding with any active or retired organisation's English or Welsh displayed abbreviation (`uq_organisations_tenant_id_abbreviation_en_key` or `uq_organisations_tenant_id_abbreviation_cy_key`) rolls back and returns `409 organisation.abbreviation_taken` with `params: { "language": "en" | "cy" }` (D7)
- **Idempotency or `id` conflict**: reusing an `Idempotency-Key` with another operation, payload, `id` or actor, or supplying a `UUID7` `id` already present in `organisations` in the same tenant or another tenant (`pk_organisations`, `uq_organisations_tenant_id_id`, `uq_change_sets_tenant_id_idempotency_key` or nameless `23505`), writes nothing and returns `409 request.idempotency_conflict` (`params = {}`, uniform across same-tenant and cross-tenant `id` collisions, never `500`)

### S2: `PATCH /api/v1/tenants/{tenantSlug}/organisations/{organisationId}` checks per-field bases, keeps `key` immutable and updates cleanly

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and a non-empty per-field change body (`shortNameEn`, `shortNameCy`, `nameEn`, `nameCy`, `national`, plus `abbreviationEn` and `abbreviationCy` if Q1 chooses (a), each `{ base, value }`, with nullable `.value: null` clearing optional Welsh or abbreviation values while enforcing `abbreviation_cy` cannot remain set when `abbreviation_en` is cleared, and `""` refused `422`)
**When** `PATCH /api/v1/tenants/{tenantSlug}/organisations/{organisationId}` runs
**Then** the API hashes canonical JSON including `"op": "organisation.update"`, `str(organisationId)` and the normalised body, opens a `'lists'` change set, holds the caller's active membership `FOR SHARE`, and applies this precedence (via `STY-242`'s shared `FieldChange[T]` helpers):

1. **Missing, cross-tenant or retired target**: if `(tenant_id, organisationId)` does not exist or has `retired_at IS NOT NULL`, rolls back with no change set and returns `404 request.not_found`
2. **Exact replay**: writes nothing and returns `200 OK` with the organisation's current active row
3. **Per-field conflict check**: for each supplied field, if `current != base` and `current != value`, collects `{ "field": ..., "current": current }` (returning only stored server values, never echoing submitted `base` or `value` per `ADR-017` extending `ADR-020`); if any field conflicts, rolls back with no change set and returns `409 organisation.conflict` with `params = { "conflicts": [...] }`
4. **Convergent no-op**: if no field conflicts and every supplied field's `value` already equals `current`, rolls back without committing an empty change set or bumping `'lists'` revision and returns `200 OK` with the current `RoadmapOrganisationResponse`
5. **Update**: writes only changed mutable columns plus `updated_at = now()`, leaves `key` unchanged, maps name and displayed-abbreviation uniqueness violations across active and retired entries to `409 organisation.name_taken` / `409 organisation.abbreviation_taken` with rollback, signs off the `'lists'` change set (`change_summaries` + `schema_version = 4` snapshot per `CHO-134`) and returns `200 OK` with `RoadmapOrganisationResponse`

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

- Invalid requests return `422 request.invalid` without echoing submitted input (extra keys, missing/malformed `Idempotency-Key`, non-`UUID7` `id` on `POST`, blank/`""`, over-bound `abbreviation.*` `> 32` / `shortName.*` `> 100` / `name.*` `> 300`, `abbreviation.cy` set without `abbreviation.en`, values failing `CHO-080`'s `wire.VISIBLE_TEXT`, non-UUID `organisationId`, or an empty `PATCH` body naming no field)
- A concurrent membership end or role change interleaving with `POST` or `PATCH` on real PostgreSQL connections either completes before the access change or rolls back (`404` / `403`) writing nothing
- `CALL_SPECS` covers `POST /organisations`, `PATCH /organisations/{organisationId}` and `GET /organisations/{organisationId}/usage` across all shipped roles, ended members, non-members, anonymous callers, same-origin, `auth.person_mismatch` and cross-tenant sweeps
- `pnpm api:contract` updates OpenAPI and `@roadmaps/api-types` with zero drift, and the editor's API error table maps every new `ErrorCode` with unit tests

## Tests

Follow `apps/api/AGENTS.md` seams: pure unit tests for key derivation, bilingual `abbreviation` / `shortName` / `name` wire validation (including `abbreviation_cy`-without-`en` refusal and `CHO-080` `VISIBLE_TEXT`), real-PostgreSQL 18 integration tests for `POST`, `PATCH`, `GET …/usage` (including a published roadmap whose shared draft removed the organisation while its pinned active publication still references it, excluding soft-ended predecessor publications, retired roadmaps and private scratches), English and Welsh displayed-abbreviation uniqueness across active and retired rows (`uq_organisations_tenant_id_abbreviation_en_key` and `uq_organisations_tenant_id_abbreviation_cy_key`, including same-org identical `en`/`cy` allowed and cross-org `cy`-vs-fallback `en` refused), `CHO-082`'s `200`-organisation active-plus-retired cap check (`409 organisation.limit_reached`), concurrent two-Admin name/abbreviation/field races and concurrent access-change races, `test_authorisation.py` matrix and sweeps, and `api-error.test.ts` in the editor.

## Open questions

- **Q2**: How should `POST /organisations` derive a new organisation's immutable `key` (source-field priority, separator folding, empty-derivation fallback, 64-character suffix room and `BUILT_IN_GROUPS` collisions), paired with [STY-242 Q1](STY-242-tenant-category-create-and-update-api.md#open-questions)? _Example: an Admin creates `"Môn Clinical Network"` (no abbreviation) or `"P&I Wales"`, or a non-DHCW tenant creates an organisation whose derived key would equal `cavuhb` or `heiw`, which `apps/public-site`'s `BUILT_IN_GROUPS` places under Health Boards / Special Health Authorities._
  - (a) Derive from `abbreviation.en` when set, else `shortName.en`, else `name.en`, using `STY-242` Q1's slug rule (Latin accent fold like `short_name_slug`, hyphenating separators, fallback `'organisation'` when empty — e.g. emoji-only input — base truncated to 54 chars to leave room for `-2`/`-3` collision suffixes under the `'lists'` lock), and decide alongside `STY-242` Q1 whether to reserve the 14 `BUILT_IN_GROUPS` keys away from newly derived keys (recommended) — one shared slugger with categories, readable `?org=` links and never blocks valid names.
  - (b) Strip separators instead of hyphenating (matching `DEF-065`'s built-in backfill, so `"P&I"` → `pi`), with fallback `'organisation'` and `-2`/`-3` suffixes — keeps short acronyms compact, at the cost of diverging from `categories.key` and `short_name_slug`.
  - (c) Refuse derived-key collisions with `409 organisation.key_taken` (or accept a caller-supplied `key`) — avoids numeric suffixes, at the cost of refusing distinct names or exposing technical keys in Admin forms.

## Decisions

- **D1** (owner, 2026-12-18): Support optional `nameCy: { base: str | null, value: str | null }` on `PATCH /organisations/{organisationId}` now (`shortName` initially stayed English-only, later promoted to bilingual in D6). Resolves former Q3; updates S2.
- **D2** (owner, 2026-12-18): Include `lists:edit`-gated `GET /organisations/{organisationId}/usage` (`Cache-Control: no-store`, `404` before counting) covering both active drafts and pinned active-publication snapshots, excluding retired roadmaps and private scratches. Resolves former Q2; updates S3.
- **D3** (owner, 2026-12-18): Defer organisation `code` (now `abbreviation`, per D6) mutability (Q1) to `STY-243` story grilling.
- **D4** (owner, 2026-12-18): Hard-sequence after `CHO-101`, `CHO-080`, `CHO-082`, `DEF-065` and `STY-242` (reusing `STY-242`'s generic `FieldChange[T]` helpers and usage-query pattern).
- **D5** (owner, 2026-12-19, `CHO-082` grilling D1–D4 & R3 #1b): `POST /organisations` enforces `CHO-082`'s `200`-entry active-plus-retired cap via the shared `refuse_past_cap` helper (`409 organisation.limit_reached`, `params = {}`), checked after `is_replay` and before `INSERT`; `PATCH /organisations` stays unblocked at or over cap; `'lists'` snapshots are `schema_version = 4` once `CHO-134` lands ahead of `CHO-082`.
- **D6** (owner, 2026-12-20 & 2026-12-21, `DEF-065` grilling D1–D4, with Opus): Adopts [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)'s settled organisation model: immutable ASCII `organisations.key` (derived once on `POST` per Q2 paired with `STY-242` Q1, exposed on tenant `GET` only if `STY-242` Q4 exposes category `key`), `code` renamed to optional bilingual `abbreviation` (`{ en, cy } | null`, with `en` and `coalesce(cy, en)` partial unique indexes mapped to one `409 organisation.abbreviation_taken`, optionally carrying `params: { language: "en" | "cy" }` if `STY-246` targets the specific input), and bilingual `shortName` (`{ en, cy }`), with `CHO-080`'s `wire.VISIBLE_TEXT` applied to `name.{en,cy}`, `shortName.{en,cy}` and `abbreviation.{en,cy}`. Closes former Q4 (empty folded code) and removes the cross-language folding vector fixture as moot, and flips Q1's recommendation to (a) editable `abbreviation`.
- **D7** (owner, 2026-12-21, [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q1(a) — `PATCH /organisations/{organisationId}` allows editing and clearing optional bilingual `abbreviation` (`abbreviationEn` and `abbreviationCy`, enforcing `abbreviation_cy` cannot remain when `abbreviation_en` is cleared). Also includes `params: { "language": "en" | "cy" }` on `409 organisation.abbreviation_taken` so `STY-246` focuses the offending input. Keeps `key` hidden from tenant `GET` per `STY-242` D6.

## Starting point

Audited at `803f2b719` (updated for `DEF-065` `Proposed` at `263eb5cc2`):

- Once `DEF-065` lands, `organisations` has forced RLS, immutable `key` (`UNIQUE (tenant_id, key)`, no `UPDATE` grant for `roadmaps_app`), `roadmaps_app` `SELECT`/`INSERT` and `UPDATE (abbreviation_en, abbreviation_cy, short_name_en, short_name_cy, name_en, name_cy, national, retired_at, updated_at)`, partial unique indexes `uq_organisations_tenant_id_abbreviation_en_key` and `uq_organisations_tenant_id_abbreviation_cy_key`, updated `record_lists_change_summary` (`entity_type = 'organisation'`) and `schema_version = 4` `'lists'` snapshots (after `CHO-134`).
- `apps/public-site` keys `?org=` URLs, `BUILT_IN_GROUPS` and `item.organisations` off immutable `org.key` (`DEF-065` S2), so any display-label edit syncs cleanly by construction.
- `snapshots.content` in v2 roadmap snapshots stores `items[].organisation_ids` as UUID arrays (`apps/api/src/roadmaps_api/roadmap_snapshot.py:70`), and `roadmaps_app` already holds `SELECT` on `publications` and `snapshots` (`test_schema_and_privileges.py:112,121`).
- `PublicReadService` resolves current `organisations` rows onto published v2 snapshots (`ADR-015` Option 2), so any organisation change goes live on the public site's next update without republishing individual roadmaps. Note in the PR's _What the editor writes_ statement that the public-site lists contract is unchanged (`schema_version = 4` `'lists'` snapshots after `CHO-134`).
- Call `hold_caller_membership` right after `ListsChangeSetRepository.open` (`CHO-101`), and do not pre-check `name_en` or `abbreviation_*` before `INSERT` on `POST` so same-tenant and cross-tenant `id` collisions follow the identical `pk_organisations` path (deriving a collision-free `key` under the `'lists'` lock queries `organisations.key` strictly within `tenant_id` under forced RLS, matching `STY-242`).

## Out of scope

- Adding `organisations.key`, renaming `code` to optional bilingual `abbreviation` and promoting `short_name` to bilingual ([DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)).
- Retiring and reinstating organisations ([STY-244](STY-244-tenant-category-and-organisation-retire-reinstate-api.md)).
- Custom public-site organisation filter groups (`IDA-006`; non-built-in organisations appear under All Wales when `national = true` or Other NHS Wales bodies when `false`).
- Editor repository wiring and Admin Organisations UI ([STY-246](../EPC-027-editor-roadmap-editing-on-the-api/STY-246-editor-api-organisation-add-and-change-for-tenant-admins.md)).
