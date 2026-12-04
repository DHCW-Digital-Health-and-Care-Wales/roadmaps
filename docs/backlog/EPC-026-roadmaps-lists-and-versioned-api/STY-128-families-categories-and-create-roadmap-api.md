# STY-128: Tenant families and categories read API and roadmap creation API

- **Status**: Proposed — grilled with the owner on 2026-12-04 (`R1 #4a, #5a, #9a, #10a`, `R2 #3a, #4a, #6a`)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md) (hard, must be on the default branch)
- **Binding ADRs**: ADR-009, ADR-013, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §People, access and permissions, §History, §STY-115 and STY-116 amendments, §STY-127 and STY-128 amendments; ADR-017 §Layering, §Errors, §The contract with the editor, §STY-092 amendments, §STY-116 amendments, §STY-128 amendments; ADR-018 §Sessions; ADR-019 §The catalogue and the shipped roles, §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — multi-scope transactional write with `FOR SHARE` list locking, `ADR-015` lock ordering, `Idempotency-Key` replay, `diag.constraint_name` conflict mapping, OpenAPI regeneration and 100% branch coverage

## Summary

Exposes read-only endpoints for a tenant's active product families and categories so the editor can offer live grouping choices, and adds the authenticated endpoint to create a new unpublished roadmap on PostgreSQL. Validates short names, derives public slugs on the server against a shared cross-language vector suite, locks chosen list entries against concurrent retirement, records an idempotent `'create'` change set and snapshot, and automatically assigns a creator holding `roadmaps:edit` in the same transaction while leaving Admins unassigned. Regenerates the OpenAPI contract and TypeScript schemas and maps the new error codes in the editor's infrastructure table.

## Scope

API routes, services and repositories for listing active families and categories and creating a roadmap, shared `LocalisedTextRequest` wire model, `Idempotency-Key` request header validation, server short-name validation and slug derivation with shared Python/TypeScript test vectors, new `409` `ErrorCode`s, regenerated OpenAPI and `@roadmaps/api-types`, and exhaustive `BY_CODE` mapping in the editor's error table (`infrastructure/` only). No editor repository or UI wiring (`STY-129`). Also states in its PR what roadmap creation writes to the shared data source (`README.md`).

## Acceptance criteria

### S1: `GET /api/v1/tenants/{tenantSlug}/families` and `/categories` return active tenant entries in alphabetical order (R1 #5a, R2 #3a)

**Given** a signed-in member of `{tenantSlug}` (`Admin`, `Product Lead` or `Viewer`)
**When** they request `GET /api/v1/tenants/{tenantSlug}/families` or `GET /api/v1/tenants/{tenantSlug}/categories`
**Then** each endpoint returns `200 OK` (`Cache-Control: no-store`, standard `ADR-020` security headers, no CORS headers) with `{ "families": RoadmapFamilyResponse[] }` or `{ "categories": RoadmapCategoryResponse[] }` (reusing `RoadmapFamilyResponse` and `RoadmapCategoryResponse`), containing only active (`retired_at IS NULL`) rows of `{tenantSlug}` ordered by `lower(btrim(name_en)) ASC`
**And** retired entries and entries of another tenant are never returned, and both handlers run read-only SQL with zero writes

### S2: `POST /api/v1/tenants/{tenantSlug}/roadmaps` creates an unpublished roadmap, builds its snapshot and auto-assigns a creator holding `roadmaps:edit` (R1 #4a, #9a, #10a, R2 #4a)

**Given** a signed-in member holding `Permission.ROADMAPS_CREATE` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id`, `Idempotency-Key: <UUID>` and JSON body `{ id: <UUID7>, shortName, title: { en, cy }, familyId, categoryId, productLead }`
**When** `POST /api/v1/tenants/{tenantSlug}/roadmaps` runs
**Then** the API trims `title.en`, `title.cy` (`None` when omitted or `null`), `shortName` (NFC-normalised) and `productLead` (`None` when omitted or `null`; non-blank when set), derives `slug` on the server from `shortName` (never accepting a client-supplied `slug`), opens a `'roadmap'` change set of `kind = 'create'` (so an exact replay short-circuits before list checks), locks any non-null `familyId` / `categoryId` row in `{tenantSlug}` with `retired_at IS NULL` using `SELECT … FOR SHARE` (rolling back the transaction when unlisted or retired so no change set persists), inserts the new `roadmaps` row with `published = false` and `revision = 1`, signs off the `'create'` change set (recording its `change_summaries` row and `schema_version = 1` `snapshots` row), and returns `201 Created` (with no `Location` header) carrying `RoadmapResponse`
**And** when the caller's role in `{tenantSlug}` holds `Permission.ROADMAPS_EDIT` (such as `Product Lead`), the same transaction first calls `lock_tenant_scope('access')` **before** opening the `'roadmap'` change set (`ADR-015` lock order: tenant scope before roadmap advisory lock), generates a shared `batch_ref` UUIDv7, opens and signs off the `'create'` change set with `batch_ref`, and then opens and signs off an `'access'` change set (`idempotency_key = "<Idempotency-Key>:access"`, same `request_hash` and `batch_ref`) inserting an active `roadmap_assignments` row for `(tenant_id, roadmap_id, person_id)`
**And** when the caller holds `Permission.ROADMAPS_CREATE` without `Permission.ROADMAPS_EDIT` (such as `Admin`, covered by `roadmaps:edit-any`), no `'access'` change set or `roadmap_assignments` row is written (`batch_ref` is `NULL`)

### S3: Idempotent replay and domain/idempotency conflicts return deterministic answers (R1 #10a, R2 #4a, #6a)

**Given** `POST /api/v1/tenants/{tenantSlug}/roadmaps`
**When** a request replays a committed key or hits a domain or key/ID conflict
**Then**:

- **Exact replay**: repeating the same `Idempotency-Key` in `{tenantSlug}` by the same person with the identical normalized request body (`request_hash` over canonical JSON of `{ id, shortName, title, familyId, categoryId, productLead }`) writes nothing (opening neither a new `'create'` nor a second `'access'` change set) and returns `201 Created` with the roadmap's **current** `RoadmapResponse` looked up by `(tenant_id, id)` when `retired_at IS NULL`, or when `retired_at IS NOT NULL` and the caller holds `Permission.ROADMAPS_EDIT_ANY` or is an active assigned lead holding `Permission.ROADMAPS_EDIT` — returning `404 request.not_found` if the roadmap was later retired and the caller is neither (`ADR-019` _What members and assigned leads may do_, R2 #6a)
- **Short name / slug in use**: if `slug` is already used by an active or retired roadmap in `{tenantSlug}` (including a concurrent create hitting `uq_roadmaps_tenant_id_slug`), nothing is committed and the API returns `409 Conflict` with `code = "roadmap.short_name_taken"` and `params = {}`
- **Unlisted or retired choice**: if a non-null `familyId` or `categoryId` (or both) does not exist in `{tenantSlug}`, is retired (`retired_at IS NOT NULL`), or belongs to another tenant, nothing is committed and the API returns `409 Conflict` with `code = "roadmap.choice_not_listed"` and `params = { "fields": [...] }` (`"familyId"`, `"categoryId"`, or `["familyId", "categoryId"]` in that order)
- **Idempotency or `id` conflict**: reusing an `Idempotency-Key` in `{tenantSlug}` with a different payload, `id`, scope, kind or actor, **or** supplying a `UUID7` `id` that already exists in `roadmaps` (in the same tenant under another key via `open_roadmap_change_set`'s SQLSTATE `23505` guard, or in another tenant via `pk_roadmaps`, classified on the server via `psycopg` `diag.constraint_name` and SQLSTATE `23505`), writes nothing and returns `409 Conflict` with `code = "request.idempotency_conflict"` and `params = {}` (never `500`, and returning the same response for same-tenant and cross-tenant `id` collisions)

### S4: Request validation, shared slug vectors, authorisation matrix and generated contracts stay in step (R1 #9a, #10a, R2 #4a)

**Given** `POST /api/v1/tenants/{tenantSlug}/roadmaps` and the two `GET` list routes
**When** validation, cross-language vector tests, `test_authorisation.py` and `pnpm api:contract` run
**Then** `POST /roadmaps` rejects with `422 request.invalid` (never echoing submitted values): extra keys (`ApiRequestModel`), missing or non-UUID `Idempotency-Key` header, non-`UUID7` `id`, blank or `> 300`-char `title.en`, blank or `> 300`-char `title.cy` (when non-null), blank or `> 200`-char `productLead` (when non-null), or `shortName` that is blank, `> 100` Unicode code points, contains any character outside Unicode letters/numbers/spaces/hyphens, or folds to an empty `slug`
**And** a shared JSON fixture of short-name validation and `slug` derivation vectors (covering accents/combining marks like `"Môn"`, `"Ŵ"`, `"ß"`, trimming, final `"roadmap"` handling where applicable, hyphens, digits, astral characters and boundary lengths, with per-side length expectations at astral boundaries where the server bounds `<= 100` Unicode code points and the editor's `checkShortName` bounds `<= 100` UTF-16 code units) is asserted by both `pytest` and `vitest` (`shortNameAddress` / `checkShortName`) so server and editor slug rules cannot drift
**And** `CALL_SPECS` in `apps/api/tests/integration/test_authorisation.py` covers all three routes (`GET /families` and `GET /categories`: `200` for `Admin`, `Product Lead` and `Viewer`; `POST /roadmaps`: `201` for `Admin` and `Product Lead`, `403 authz.forbidden` for `Viewer`; `404` for ended members, non-members and unknown tenants; `401` for anonymous; `403` same-origin guard and `409 auth.person_mismatch` person guard on `POST`)
**And** `pnpm api:contract` updates `apps/api/openapi.json` and `packages/api-types/src/generated/` (keeping `packages/api-types` purely generated), `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` maps `roadmap.short_name_taken`, `roadmap.choice_not_listed` and `request.idempotency_conflict` to non-retryable `unknown` and preserves `envelope.data.params` on `ApiError.params` (`Readonly<Record<string, unknown>> | undefined`, never interpolated into `message`), and both API and editor typecheck/lint/test gates pass

## Decisions

- **D1** (owner, 2026-12-04, grilling R1 #5a & R2 #3a, with Opus consultation): Expose `GET /families` and `GET /categories` (`tenant_member()`) returning active (`retired_at IS NULL`) rows ordered by `lower(btrim(name_en)) ASC`, reusing `RoadmapFamilyResponse` and `RoadmapCategoryResponse`.
- **D2** (owner, 2026-12-04, grilling R1 #4a, with Opus consultation): Auto-assign a creator on `POST /roadmaps` when their role in `{tenantSlug}` holds `Permission.ROADMAPS_EDIT` (not `Admin`s), locking `'access'` before opening `'create'` (`ADR-015` lock order) and recording `'create'` then `<Idempotency-Key>:access` with a shared `batch_ref`.
- **D3** (owner, 2026-12-04, grilling R1 #9a & R2 #4a, with Opus consultation): Accept `title: LocalisedTextRequest` (`{ en, cy }`, `<= 300` chars), `productLead: str | None = None` (`<= 200` chars, non-blank when non-null; `ApiRoadmapRepository` sends `null` when empty), and `shortName: str` (`<= 100` code points via native Pydantic `max_length=100`), deriving `slug` on the server verified against a shared Vitest/pytest vector table, and locking chosen active `families`/`categories` rows `FOR SHARE`.
- **D4** (owner, 2026-12-04, grilling R1 #10a & R2 #4a, #6a, with Opus consultation; `ADR-019` retired-roadmap replay check added from Round 1 security review): Require `Idempotency-Key: UUID` header (`ADR-017` _STY-128 amendments_) and `id: UUID7` body; return `201 Created` (no `Location` header) on both initial creation and replay (reading the current `(tenant_id, id)` row subject to `ADR-019`'s retired-roadmap visibility check); map domain/key/PK conflicts via `diag.constraint_name` and SQLSTATE `23505` to `409` codes `roadmap.short_name_taken`, `roadmap.choice_not_listed` (`params: { fields }`) and `request.idempotency_conflict`; and expose `ApiError.params` in `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` alongside its `BY_CODE` entries.

## Starting point

- Audited at `74f0d773`: adding new `ErrorCode` members regenerates `packages/api-types`, which immediately fails `apps/editor/src/infrastructure/roadmaps-api/api-error.ts`'s exhaustive `Record<ErrorCode, Mapping>` typecheck until mapped (`ADR-017` _Errors_), and triggers CI's `editor` and `full-stack` gates (`scripts/ci/classify-changes.sh` lines 67–70). Include the three `BY_CODE` entries, `ApiError.params` (`Readonly<Record<string, unknown>> | undefined` from `envelope.data.params`), and unit tests in `api-error.test.ts` here while leaving `ApiRoadmapRepository` stubs untouched for `STY-129`.
- Read `ApiRequestModel`'s docstring (`apps/api/src/roadmaps_api/wire.py`) before declaring the `Idempotency-Key` header parameter (`Annotated[UUID, Header(alias="Idempotency-Key")]` rather than a header `BaseModel` with `extra="forbid"`, which would reject standard browser headers!).
- Two concurrent `POST /roadmaps` calls with different `id`s and the same `shortName` take distinct per-roadmap advisory locks, so one wins and the other raises `IntegrityError` on `uq_roadmaps_tenant_id_slug`: roll back and translate `uq_roadmaps_tenant_id_slug` via `psycopg` `diag.constraint_name` to `ApiError(ErrorCode.ROADMAP_SHORT_NAME_TAKEN)` (and `pk_roadmaps` / `uq_change_sets_tenant_id_idempotency_key` / SQLSTATE `23505` with no constraint name from `open_roadmap_change_set`'s idempotency-mismatch or `'create'` existence guard to `ApiError(ErrorCode.REQUEST_IDEMPOTENCY_CONFLICT)`).

## Out of scope

- Editor `ApiRoadmapRepository` wiring (`listFamilies`, `listCategories`, `addRoadmap`), store tenant scoping, `roadmaps:create` button gating and full-stack E2E ([STY-129](../EPC-027-editor-roadmap-editing-on-the-api/STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md)).
- List write endpoints (`POST`/`PATCH` families, categories, tags, organisations), single-roadmap detail/items `GET`, scratch/draft/publish and co-lead assignment endpoints (later `EPC-026` stories).
