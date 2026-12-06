# STY-153: PUT roadmap scratch upsert API, bounded wire model and authz

- **Status**: Proposed — split from `STY-143` with owner (2026-12-06, sizing refinement); ready to select once `STY-143` lands (`STY-137` done)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-143](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md) (hard), [STY-137](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §CHO-005 amendments, §EPC-026 amendments; ADR-017 §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — bounded scratch payload wire model with per-field bases, `PUT /scratch` route, OpenAPI regeneration and authorisation proofs
- **Delivered**: _(add on delivery)_

## Summary

Exposes `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` (unconditional upsert for parity, carrying per-field, placement-order and bilingual item-removal bases plus `baseRevision` metadata) over `STY-143`'s `roadmap_scratches` table, returning the scratch's fresh `UUIDv7` `version` so `STY-147`/`STY-154`/`STY-148` enforce `ADR-015`'s scratch-version check across concurrent tabs. `GET`/`DELETE /scratch` and `expectedVersion` wait for post-parity live server-scratch UX.

## Scope

Wire models and service (`services/roadmap_scratches.py` or `services/roadmaps.py`), `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` route in `routes/roadmaps.py`, regenerated `apps/api/openapi.json` and `packages/api-types/`, `CALL_SPECS` / `WRITE_COUNTS_SQL` in `tests/integration/test_authorisation.py`, and real-PostgreSQL API integration tests. No schema migration (`STY-143`), no `POST /save` (`STY-147`/`STY-154`), no `GET`/`DELETE /scratch`, and no cross-person cleanup triggers or definer routines yet.

## Acceptance criteria

### S1: Bounded scratch wire model and `PUT /scratch` upsert API (D1, D2, D3, R1 Q1a, R3 Q2a)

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

### S2: Authorisation matrix, cross-tenant sweep and OpenAPI contract

**Given** `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch`
**When** the authorisation suite and `pnpm api:contract` run
**Then**:

- `CALL_SPECS` covers `PUT /scratch`, `roadmap_scratches` joins `WRITE_COUNTS_SQL` for the cross-tenant zero-write proof, and explicit tests prove `Viewer` (`403`), unassigned/ended-assignment `Product Lead` (`403`), missing/retired roadmap (`404` for every caller including Admin and assigned Lead), and cross-tenant (`404`) write nothing
- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed with zero new `ErrorCode` values; `pnpm api:openapi:check`, `pnpm api-types:check`, and the editor validation gate pass cleanly

## Tests

- Real-PostgreSQL API route tests (`test_roadmap_scratches_api.py`): first upsert and second upsert produce distinct `UUIDv7` `version`s (and delete + re-insert produces a new `version` distinct from prior rows, `warned_at` cleared), near-limit payload (compact JSON near `MAX_BODY_BYTES` that expands under `jsonb::text` succeeds without `500`), payload validation (`422` on over-length strings, over-cap collections, invalid `details` line structure, future `lastUpdated` beyond UTC+14, non-UUID7 `newItems.id`, duplicate item/placement IDs, extra keys), missing/retired `404`, unassigned lead / Viewer `403`.
- `test_authorisation.py`: `CALL_SPECS`, `WRITE_COUNTS_SQL`, role-by-route matrix, same-origin/person-assertion and cross-tenant 404 zero-write sweeps.

## Decisions

- **D1** (owner, 2026-12-06, sizing refinement): split `PUT /scratch` wire model, route, OpenAPI contract and authz sweep (`STY-153`, moving `STY-143`'s original S2 and S3 verbatim) from `STY-143`'s schema/RLS migration so each delivery stays inside the zero-compaction sizing band while preserving all `STY-143` D2–D4 decisions.
- **D2** (owner, 2026-12-05, parity planning, amending `ADR-015`; carried from `STY-143` D2): carry per-field, placement-order and removal bases inside `roadmap_scratches.payload` with `base_revision` kept as metadata.
- **D3** (owner, 2026-12-06, grilling R1 Q1a & Q2a, R3 Q2a, with Opus; carried from `STY-143` D3): omit `expectedVersion` from `PUT /scratch` until `GET /scratch` / live multi-tab UX lands; carry tag IDs (`list[UUID]`) rather than tag names in the scratch payload and full bilingual baselines on `removals`.
- **D4** (agent, 2026-12-06, Round 1 review; carried from `STY-143` D4): generate a fresh `uuidv7()` `version` on every `roadmap_scratches` insert and update so a recreated scratch can never match a stale tab's `scratchVersion`.

## Starting point

- Audited at `1af5178b` (carried from `STY-143`):
  - `RoadmapsRepository.is_active` (`repositories/roadmaps.py`) and `can_edit_roadmap` (`services/edit_rights.py`) already implement the pre-write retired/edit-right checks used by `POST /publish` and `POST /unpublish`.
  - `ROADMAP_ITEM_DETAILS_PATTERN` (`models.py`) must be matched in Python with `re.fullmatch` after checking `len(value) <= _ROADMAP_ITEM_OPTIONAL_BILINGUAL_MAX_LENGTHS["details"]` (`8000`, `models.py:1101`, `EPC-026` delivery notes).
  - `ADR-020` _DEF-043 amendments_ require concrete builtin collections (`list` with `Field(max_length=…)`, `FailFast()` + bounded keys on any `dict`/`set`) in `ApiRequestModel`; using bounded `list` models for `items`, `newItems`, `orders` and `removals` avoids caller-chosen dict keys in 422 `loc` segments.

## Out of scope

- `roadmap_scratches` migration, ORM model, repository and forced owner-only RLS proofs (`STY-143`).
- `GET /scratch`, `DELETE /scratch` and `expectedVersion` optimistic concurrency on `PUT /scratch` (deferred to post-parity live server-scratch UX).
- `POST /save` (`STY-147`, `STY-154`) and atomic `save-and-publish` (`STY-148`).
