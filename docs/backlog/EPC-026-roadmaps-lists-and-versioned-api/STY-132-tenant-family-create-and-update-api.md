# STY-132: Tenant family create and update API

- **Status**: Proposed — grilled with owner (2026-12-05, Q4a, Q5A-a, Q5B-a); `STY-130` done, ready once selected
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done), [STY-131](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md) (preferred order, Done), [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, Done)
- **Binding ADRs**: ADR-013, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §History; ADR-017 §Layering, §Errors, §The contract with the editor, §STY-092 amendments, §STY-116 amendments, §STY-128 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — idempotent `'lists'` change-set writes, per-field optimistic conflict contract, OpenAPI regeneration and editor error-table mapping

## Summary

Adds Admin-only endpoints for creating a product family and renaming or recolouring an existing one within a tenant. Every write requires `lists:edit` and an `Idempotency-Key`, opens and signs off a `'lists'` change set and v2 snapshot, enforces reserved folded English names across active and retired families, and checks per-field base values on update so concurrent edits return structured field conflicts without echoing submitted values. Regenerates the OpenAPI contract and maps the new error codes in the editor's infrastructure error table. Editor UI wiring follows in `STY-134`.

## Scope

API routes (`POST /families`, `PATCH /families/{familyId}`), service and repository methods, new `409` `ErrorCode`s (`family.name_taken`, `family.conflict`), regenerated `apps/api/openapi.json` and `packages/api-types`, exhaustive `BY_CODE` entries in the editor's API error table (`infrastructure/` only), and real-PostgreSQL integration, concurrency and authorisation-matrix tests. Also states in its PR what family writes persist to the shared data source (`README.md`). No `ApiRoadmapRepository` or UI wiring ([STY-134](../EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)).

## Acceptance criteria

### S1: `POST /api/v1/tenants/{tenantSlug}/families` creates a family in a signed-off `'lists'` change set (Q4a, Q5A-a)

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and JSON body `{ "id": <UUID7>, "name": { "en": str, "cy": str | null }, "colour": "#rrggbb" }`
**When** `POST /api/v1/tenants/{tenantSlug}/families` runs
**Then** the API trims `name.en` and `name.cy` via `LocalisedTextRequest` (1..300 code points), validates lower-case `#rrggbb` `colour`, computes `request_hash` over canonical JSON including an operation tag (`"op": "family.create"`) and normalized body, opens a `'lists'` change set (`kind = 'list_change'`), inserts the `families` row, signs off the change set (recording `change_summaries` and a `schema_version = 2` `'lists'` snapshot), and returns `201 Created` (no `Location` header) carrying `RoadmapFamilyResponse`
**And**:

- **Exact replay**: repeating the same `Idempotency-Key` in `{tenantSlug}` by the same person with the identical normalized request writes nothing and returns `201 Created` with the family's current `(tenant_id, id)` row when `retired_at IS NULL`, or `404 request.not_found` if it was later retired
- **Reserved name taken**: if `lower(btrim(name.en))` collides with any active or retired family in `{tenantSlug}` (`uq_families_tenant_id_name_en_key`), nothing is committed and the API returns `409 Conflict` with `code = "family.name_taken"`, `params = {}`
- **Idempotency or `id` conflict**: reusing an `Idempotency-Key` with a different operation, payload, `id` or actor, or supplying a `UUID7` `id` already present in `families` in the same tenant or another tenant (`pk_families`, `uq_change_sets_tenant_id_idempotency_key`, or SQLSTATE `23505` with no constraint name), writes nothing and returns `409 Conflict` with `code = "request.idempotency_conflict"`, `params = {}` (uniform across same-tenant and cross-tenant `id` collisions, never `500`)

### S2: `PATCH /api/v1/tenants/{tenantSlug}/families/{familyId}` checks per-field bases, updates cleanly and preserves `name_cy` (Q4a, Q5A-a, Q5B-a)

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and JSON body `{ "nameEn"?: { "base": str, "value": str }, "colour"?: { "base": "#rrggbb", "value": "#rrggbb" } }` (at least one field required)
**When** `PATCH /api/v1/tenants/{tenantSlug}/families/{familyId}` runs
**Then** the API computes `request_hash` over canonical JSON including `"op": "family.update"`, `str(familyId)` and the normalized body (so a key cannot replay across different families or operations), opens a `'lists'` change set (evaluating exact replay first), and applies this precedence:

1. **Exact replay**: writes nothing and returns `200 OK` with the family's current row when active (`retired_at IS NULL`), or `404 request.not_found` if later retired
2. **Missing, cross-tenant or retired target**: if `(tenant_id, familyId)` does not exist or has `retired_at IS NOT NULL`, rolls back without committing a change set and returns `404 request.not_found`
3. **Per-field conflict check**: for each supplied field (`nameEn` compared to `family.name_en`, `colour` compared to `family.colour`), if `current != base` and `current != value`, collects `{ "field": "nameEn" | "colour", "current": current }` (returning only the server's current stored value, never echoing submitted `base` or `value` per `ADR-020`); if any field conflicts, rolls back without committing and returns `409 Conflict` with `code = "family.conflict"`, `params = { "conflicts": [...] }`
4. **Convergent no-op (Q5B-a)**: if no field conflicts and every supplied field's `value` already equals `current` (e.g. a co-Admin made the identical change), rolls back without committing an empty change set or bumping `'lists'` revision and returns `200 OK` with the current `RoadmapFamilyResponse`
5. **Update**: writes only changed columns (`name_en` and/or `colour`, plus `updated_at = now()`, leaving `name_cy` untouched), maps `uq_families_tenant_id_name_en_key` (active or retired collision) via `diag.constraint_name` to `409 family.name_taken` (`params = {}`) with rollback, signs off the `'lists'` change set (`change_summaries` + v2 snapshot) and returns `200 OK` with `RoadmapFamilyResponse`

### S3: Request validation, authorisation matrix, cross-tenant isolation and generated contracts stay in step (Q4a, Q5A-a)

**Given** `POST /families` and `PATCH /families/{familyId}` declared with `tenant_permission(Permission.LISTS_EDIT)` on `PolicyAPIRoute`
**When** validation tests, `test_authorisation.py`, `pnpm api:contract` and editor typecheck/tests run
**Then**:

- Both routes reject with `422 request.invalid` (never echoing submitted input): extra keys (`ApiRequestModel`), missing or non-UUID `Idempotency-Key`, non-`UUID7` `id` on `POST`, blank or `> 300`-code-point `name.en`/`name.cy`/`nameEn.base`/`nameEn.value`, non-`#rrggbb` (including uppercase) `colour`/`colour.base`/`colour.value`, non-UUID `familyId` path param, or an empty `PATCH` body omitting both `nameEn` and `colour`
- `CALL_SPECS` in `test_authorisation.py` covers both routes (`Admin`: `201` / `200`; `Product Lead` and `Viewer`: `403 authz.forbidden`; ended member, non-member and unknown tenant: `404`; anonymous: `401`; same-origin `403` and `auth.person_mismatch` `409` sweeps; cross-tenant sweep covering both `PATCH` with another tenant's `familyId` → `404` and `POST` with another tenant's `id` → `409 request.idempotency_conflict`, changing nothing)
- `pnpm api:contract` updates `apps/api/openapi.json` and `packages/api-types/src/generated/`, and `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` maps `family.name_taken` and `family.conflict` to non-retryable `unknown` with unit tests in `api-error.test.ts`

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): `PATCH /families/{familyId}` accepts per-field base values and returns structured per-field conflicts (`409`) to preserve Sheets-mode conflict review (`FamilyConflict`) while skipping `members-changed` because foreign keys keep roadmaps live.
- **D2** (owner, 2026-12-05, grilling Q4a, adopting Opus refinements): `POST /families` takes `{ id: UUID7, name: LocalisedTextRequest (1..300), colour: ^#[0-9a-f]{6}$ }`; `PATCH /families/{familyId}` uses `nameEn: { base, value }` and `colour: { base, value }` (at least one required; no custom `value != base` 422 validator; `name_cy` untouched in parity). Because `STY-130` (Q1a) caps `families.name_en` at 300 in PostgreSQL, `nameEn.base` shares `LocalisedTextValue` (1..300) cleanly.
- **D3** (owner, 2026-12-05, grilling Q5A-a & Q5B-a, adopting Opus's idempotency-binding refinement): `409 family.conflict` returns `{ conflicts: [{ field: "nameEn" | "colour", current }] }` only (never echoing submitted `base`/`value` per `ADR-020`); `'lists'` `request_hash` includes an operation tag and `PATCH`'s `familyId` (since `'lists'` change sets have `scope_id IS NULL`); and a convergent no-op (`current == value` for every supplied field) rolls back without committing an empty change set and returns `200 OK` (accepting that a later replay of that key re-evaluates against the current row).
- **D4** (review resolution, 2026-12-05): per-tenant family-row caps and write rate limits on `POST /families` are deferred beyond parity (accepted residual risk: the endpoint is restricted to audited tenant Admins with `lists:edit`, with few seats and no unauthenticated exposure; `ADR-020` _Decision_ covers edge limits for sign-in and public reads).

## Starting point

- Audited at `36f66795`:
  - `apps/api/src/roadmaps_api/services/roadmaps.py` (`conflict_code`) shows the exact `psycopg` `diag.constraint_name` classification pattern; reuse or share a small helper so `pk_families`, `uq_families_tenant_id_name_en_key`, `uq_change_sets_tenant_id_idempotency_key` and nameless `23505` map deterministically while any unknown `IntegrityError` re-raises as `500`.
  - Adding `ErrorCode.FAMILY_NAME_TAKEN` and `ErrorCode.FAMILY_CONFLICT` regenerates `@roadmaps/api-types` and immediately fails `apps/editor/src/infrastructure/roadmaps-api/api-error.ts`'s exhaustive `Record<ErrorCode, Mapping>` typecheck until mapped (`ADR-017` _Errors_). Map both to `{ kind: "unknown", retryable: false }` here while leaving `ApiRoadmapRepository.addFamily` / `changeFamily` stubbed for `STY-134`.
  - Unlike `POST /roadmaps` (which checks `_lock_choices` before `INSERT`), `POST /families` has no pre-insert checks after `open_lists_change_set`: do not pre-check `name_en` before `INSERT INTO families` so same-tenant and cross-tenant `id` collisions follow the identical `INSERT` / `pk_families` path with no cross-tenant oracle.
  - Flag the two `D3` clarifications (`'lists'` `request_hash` including `"op"` and path entity ID, and convergent no-op `PATCH` leaving no change set) for owner-approved amendment notes in `ADR-017` / `ADR-015` when this story delivers.

## Out of scope

- Editing Welsh family names (`nameCy`), retiring/reinstating families, and category or organisation write endpoints (post-parity `EPC-026`).
- Editor `ApiRoadmapRepository.addFamily`/`changeFamily` wiring and Admin Families E2E ([STY-134](../EPC-027-editor-roadmap-editing-on-the-api/STY-134-editor-api-family-add-change-wiring-tenant-holds-and-admin-e2e.md)).
