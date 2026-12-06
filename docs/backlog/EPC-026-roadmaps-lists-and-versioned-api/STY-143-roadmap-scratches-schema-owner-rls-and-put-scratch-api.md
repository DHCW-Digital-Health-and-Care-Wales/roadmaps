# STY-143: Roadmap scratches schema, owner-only RLS and PUT scratch API

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3, with Opus); `STY-135` and `STY-137` done, ready to select
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-135](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) (hard, Done), [STY-137](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §CHO-005 amendments, §EPC-026 amendments; ADR-017 §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — Alembic migration with owner-only forced RLS, bounded scratch payload wire model with per-field bases, `PUT /scratch` route and isolation proofs
- **Delivered**: _(add on delivery)_

## Summary

Adds `roadmap_scratches` — one private JSONB scratch row per person per roadmap — enforced by owner-only forced row-level security (so not even a Tenant Admin can read, modify or delete another person's scratch via `roadmaps_app`) and exempt from change-set guards. Exposes `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` (unconditional upsert for parity, carrying per-field, placement-order and bilingual item-removal bases plus `baseRevision` metadata) returning the scratch's fresh `UUIDv7` `version`, so `STY-147`/`STY-148` enforce `ADR-015`'s scratch-version check across concurrent tabs. `GET`/`DELETE /scratch` and `expectedVersion` wait for post-parity live server-scratch UX.

## Scope

Database migration (`0012_roadmap_scratches.py`), ORM model in `apps/api/src/roadmaps_api/models.py`, repository (`repositories/roadmap_scratches.py`), wire models and service (`services/roadmap_scratches.py` or `services/roadmaps.py`), `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` route in `routes/roadmaps.py`, regenerated `apps/api/openapi.json` and `packages/api-types/`, `CALL_SPECS` / `WRITE_COUNTS_SQL` in `tests/integration/test_authorisation.py`, and real-PostgreSQL RLS/schema/API integration tests. No `POST /save` (`STY-147`), no `GET`/`DELETE /scratch`, and no cross-person cleanup triggers or definer routines yet.

## Acceptance criteria

### S1: `roadmap_scratches` schema, bounds and owner-only forced RLS (D2, D3, R1 Q2a)

**Given** migration `0012_roadmap_scratches` applied to PostgreSQL 18
**When** inspected against `models.py`, `test_schema_and_privileges.py` and `test_migrations.py`
**Then**:

- Creates `roadmap_scratches` with columns: `tenant_id` (UUID NOT NULL), `roadmap_id` (UUID NOT NULL), `person_id` (UUID NOT NULL), `schema_version` (Integer NOT NULL, `CHECK (schema_version >= 1)`), `base_revision` (BigInteger NOT NULL, `CHECK (base_revision >= 1)`), `version` (UUID NOT NULL DEFAULT `uuidv7()`), `payload` (JSONB NOT NULL), `warned_at` (timestamptz nullable), `created_at` (timestamptz NOT NULL DEFAULT `now()`), `updated_at` (timestamptz NOT NULL DEFAULT `now()`)
- Composite primary key `(tenant_id, roadmap_id, person_id)`; foreign keys to `tenants(id)`, `people(id)` and composite `(tenant_id, roadmap_id)` to `roadmaps(tenant_id, id)` all use `ondelete="RESTRICT"` (matching every other tenant table in `models.py`)
- Enforces `CHECK (jsonb_typeof(payload) = 'object')` and `CHECK (octet_length(payload::text) <= 2097152)` (2 MiB DB ceiling beside Starlette's 1 MiB `MAX_BODY_BYTES` body limit and explicit wire collection caps, so PostgreSQL `jsonb::text` spacing never turns a valid <= 1 MiB body into a `23514` `500`, bounding the JSONB column per `EPC-026` delivery notes)
- Forced row-level security is enabled with an owner-only policy for `roadmaps_app`: `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND person_id = NULLIF(current_setting('app.person_id', true), '')::uuid` on both `USING` and `WITH CHECK` (failing closed when either setting is unset or empty)
- `roadmaps_app` holds `SELECT, INSERT, DELETE` and `UPDATE (schema_version, base_revision, version, payload, warned_at, updated_at)` — never updating `tenant_id`, `roadmap_id`, `person_id`, `created_at`; `roadmaps_history_definer` receives zero grants on `roadmap_scratches`, and no change-set guard or summary trigger is attached (scratches are never history, `ADR-015` _Editing_)
- Real-PostgreSQL tests prove another member — including a **Tenant Admin** — cannot `SELECT`, `UPDATE` or `DELETE` another person's scratch row, and an unset `app.tenant_id` or `app.person_id` reads and writes zero rows

### S2: Bounded scratch wire model and `PUT /scratch` upsert API (D1, D2, D3, R1 Q1a, R3 Q2a)

**Given** an Admin (`roadmaps:edit-any`) or an actively assigned Product Lead (`roadmaps:edit` + assignment) calling `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` with `application/json`
**When** the request body carries `baseRevision` and normalised pending edits (`roadmap`, `items`, `newItems`, `orders`, `removals`)
**Then**:

- The route declares `tenant_member()` (matching `ADR-019` _Enforcement_), checks `RoadmapsRepository.is_active(roadmap_id)` (`404 request.not_found`, uniform for missing and retired roadmaps) and `can_edit_roadmap()` (`403 authz.forbidden` for Viewers and unassigned/ended-assignment Product Leads)
- Does **not** require `expectedVersion` on `PUT /scratch` (D3; added later with `GET /scratch` live multi-tab UX)
- Every request model inherits `ApiRequestModel` (`extra="forbid"`, camelCase) and bounds every collection and string natively per `ADR-020` (concrete builtins `list` with `Field(max_length=…)`, no unbounded `dict` keys, matching PostgreSQL's `char_length` bounds from `models.py` on every roadmap/item text field, bounding `details` length before line-by-line `re.fullmatch(ROADMAP_ITEM_DETAILS_PATTERN, …)` canonicalisation, enforcing `CHO-005`'s `lastUpdated <= (datetime.now(UTC) + timedelta(hours=14)).date()` bound, validating client `UUID7` `id`s on `newItems`, rejecting duplicate item IDs / placements / new-item IDs with `422 request.invalid`):
  - `roadmap`: optional per-field `{ base, value }` changes for `title`, `statusLabel`, `productLead`, `vision`, `serviceDescription`, `familyId`, `categoryId`, and `lastUpdated` (which alone permits `overwrite: bool = False`)
  - `items`: bounded list of `{ itemId: UUID, fields }` carrying per-field `{ base, value }` for `title`, `description`, `expectedOutcome`, `phase`, `placement`, `details`, unordered `tagIds: list[UUID]` (`base` + `value` of tag UUIDs, R3 Q2a), and unordered `organisationIds: list[UUID]`
  - `newItems`: bounded list of `{ id: UUID7, title, placement, description, expectedOutcome, phase, details, tagIds, organisationIds }`
  - `orders`: bounded list of `{ placement, base: list[UUID], items: list[UUID] }`
  - `removals`: bounded list of `{ itemId: UUID, baseline }` where `baseline` holds the loaded item's full bilingual state (`placement`, `title`, `description`, `expectedOutcome`, `phase`, `details` as `{ en, cy }`, plus `tagIds` and `organisationIds`) so `STY-145`/`STY-147` detect Welsh-only co-lead edits on removals (`ADR-012` _STY-070_)
- Upserts `(tenant_id, roadmap_id, person_id)` with `schema_version = 1`, storing the normalised model dump (never raw request JSON), generating a fresh `uuidv7()` `version` on **every** insert and conflict update (so a recreated scratch after save/deletion never repeats an earlier `version`, eliminating ABA races across tabs and making `version` unguessable), resetting `warned_at = NULL`, updating `updated_at = now()`, and returning `200 OK` (`Cache-Control: no-store`) with `RoadmapScratchResponse { version: UUID, updatedAt: datetime }`
- Writes zero `change_sets`, `snapshots` or `change_summaries`

### S3: Authorisation matrix, cross-tenant sweep and OpenAPI contract

**Given** `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch`
**When** the authorisation suite and `pnpm api:contract` run
**Then**:

- `CALL_SPECS` covers `PUT /scratch`, `roadmap_scratches` joins `WRITE_COUNTS_SQL` for the cross-tenant zero-write proof, and explicit tests prove `Viewer` (`403`), unassigned/ended-assignment `Product Lead` (`403`), missing/retired roadmap (`404` for every caller including Admin and assigned Lead), and cross-tenant (`404`) write nothing
- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed with zero new `ErrorCode` values; `pnpm api:openapi:check`, `pnpm api-types:check`, and the editor validation gate pass cleanly

## Tests

- Real-PostgreSQL schema & RLS tests (`test_schema_and_privileges.py`, `test_migrations.py`, `test_roadmap_scratches.py`): table grants (`EXPECTED_APP_COLUMN_WRITE_PRIVILEGES`), JSONB `object` and 2 MiB CHECK enforcement, owner-only RLS isolation (including Tenant Admin refused `SELECT`/`UPDATE`/`DELETE` on another member's scratch, and unset `app.tenant_id`/`app.person_id` failing closed), zero change sets created.
- Real-PostgreSQL API route tests (`test_roadmap_scratches_api.py`): first upsert and second upsert produce distinct `UUIDv7` `version`s (and delete + re-insert produces a new `version` distinct from prior rows, `warned_at` cleared), near-limit payload (compact JSON near `MAX_BODY_BYTES` that expands under `jsonb::text` succeeds without `500`), payload validation (`422` on over-length strings, over-cap collections, invalid `details` line structure, future `lastUpdated` beyond UTC+14, non-UUID7 `newItems.id`, duplicate item/placement IDs, extra keys), missing/retired `404`, unassigned lead / Viewer `403`.
- `test_authorisation.py`: `CALL_SPECS`, `WRITE_COUNTS_SQL`, role-by-route matrix, same-origin/person-assertion and cross-tenant 404 zero-write sweeps.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): combine `roadmap_scratches` schema and `PUT /scratch` upsert into one small story, deferring `GET`/`DELETE /scratch` and live multi-tab scratch refresh UI until live server-scratch UX while keeping `version` returned for `POST /save` (`ADR-015`).
- **D2** (owner, 2026-12-05, parity planning, amending `ADR-015`): carry per-field, placement-order and removal bases inside `roadmap_scratches.payload` with `base_revision` kept as metadata.
- **D3** (owner, 2026-12-06, grilling R1 Q1a & Q2a, R3 Q2a, with Opus; amended in `ADR-015` _STY-143 to STY-150 amendments_): omit `expectedVersion` from `PUT /scratch` until `GET /scratch` / live multi-tab UX lands; keep `roadmap_scratches` strictly owner-only forced RLS for `roadmaps_app` with `ondelete="RESTRICT"` and zero cross-person policies or cleanup triggers now; carry tag IDs (`list[UUID]`) rather than tag names in the scratch payload and full bilingual baselines on `removals`. Post-parity `EPC-026` scratch-lifecycle work owns all four deferred cross-person deletion events (membership end — matching `STY-111`'s `EPC-026` handoff — assignment end, roadmap retirement and 30-day expiry) via a dedicated `SECURITY DEFINER` role with a `DELETE`-only RLS policy on `roadmap_scratches` and its `ADR-015` closed-list amendment (keeping `roadmaps_history_definer` append-only); until then, stale scratches after access end or retirement remain unreachable because `GET /scratch` does not exist and `POST /save` enforces `is_active`, `can_edit_roadmap` and unguessable `UUIDv7` `version`.
- **D4** (agent, 2026-12-06, Round 1 review): generate a fresh `uuidv7()` `version` on every `roadmap_scratches` insert and update (rather than an integer resetting to `1` after deletion) so a recreated scratch can never match a stale tab's `scratchVersion`, and set the DB JSONB CHECK to 2 MiB (`2097152` bytes) beside Starlette's 1 MiB body limit so `jsonb::text` formatting never triggers `23514` (`500`).

## Starting point

- Audited at `1af5178b`:
  - Latest migration is `0011_publications`; `test_every_text_column_is_bounded` skips `jsonb` columns (`EPC-026` delivery notes), so `roadmap_scratches.payload` carries its own `jsonb_typeof(payload) = 'object'` and `octet_length(payload::text) <= 2097152` CHECKs.
  - `RoadmapsRepository.is_active` (`repositories/roadmaps.py`) and `can_edit_roadmap` (`services/edit_rights.py`) already implement the pre-write retired/edit-right checks used by `POST /publish` and `POST /unpublish`.
  - `ROADMAP_ITEM_DETAILS_PATTERN` (`models.py`) must be matched in Python with `re.fullmatch` after checking `len(value) <= _ROADMAP_ITEM_OPTIONAL_BILINGUAL_MAX_LENGTHS["details"]` (`8000`, `models.py:1101`, `EPC-026` delivery notes).
  - `ADR-020` _DEF-043 amendments_ require concrete builtin collections (`list` with `Field(max_length=…)`, `FailFast()` + bounded keys on any `dict`/`set`) in `ApiRequestModel`; using bounded `list` models for `items`, `newItems`, `orders` and `removals` avoids caller-chosen dict keys in 422 `loc` segments.

## Out of scope

- `GET /scratch`, `DELETE /scratch` and `expectedVersion` optimistic concurrency on `PUT /scratch` (deferred to post-parity live server-scratch UX).
- Cross-person scratch deletion on membership end (handed to `EPC-026` by `STY-111` Out of scope), assignment end, roadmap retirement (`STY-048`) and the 30-day / 23-day scratch expiry job (owned by post-parity `EPC-026` scratch-lifecycle work, adding a dedicated `SECURITY DEFINER` role with a `DELETE`-only policy and `ADR-015` amendment).
- `POST /save` (`STY-147`) and atomic `save-and-publish` (`STY-148`).
