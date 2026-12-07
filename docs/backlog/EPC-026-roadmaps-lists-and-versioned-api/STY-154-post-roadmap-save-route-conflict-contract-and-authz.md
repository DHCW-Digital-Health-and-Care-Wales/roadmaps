# STY-154: POST roadmap save HTTP route, conflict wire contract, OpenAPI and authz

- **Status**: Proposed — split from `STY-147` with owner (2026-12-06, sizing refinement); `STY-147` done; ready to select
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-147](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-147-scratch-backed-save-api-conflict-contract-and-merge-proofs.md) (hard, Done)
- **Binding ADRs**: ADR-012, ADR-015 §Editing, §History, §CHO-005 amendments, §EPC-026 amendments; ADR-017 §Errors, §The contract with the editor, §STY-130 and STY-132 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — `POST /save` route, `409` conflict and unified `choice_not_listed` wire contracts, OpenAPI regeneration, editor error mappings and authz matrix
- **Delivered**: _(add on delivery)_

## Summary

Exposes `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` over `STY-147`'s transactional save service, adding the `scratch.version_conflict` and `roadmap.conflict` error codes, unifying `roadmap.choice_not_listed` `params` to `{ fields, items }` across `POST /roadmaps` and `POST /save`, regenerating OpenAPI and `@roadmaps/api-types`, aligning the editor's API error mappings, and covering the route in the authorisation matrix and cross-tenant 404 sweep.

## Scope

API route (`routes/roadmaps.py`), wire request/error models, new `ErrorCode`s (`scratch.version_conflict`, `roadmap.conflict`) in `errors.py`, unified `roadmap.choice_not_listed` `params` across `POST /roadmaps` and `POST /save` (`STY-147` D4, R1 Q8a), regenerated `apps/api/openapi.json` and `packages/api-types/`, editor `BY_CODE` mappings and `zChoiceNotListedParams` alignment in `apps/editor/src/infrastructure/roadmaps-api/`, `CALL_SPECS` / `WRITE_COUNTS_SQL` in `tests/integration/test_authorisation.py`, and HTTP route tests over the service seam. No database migration or transactional save-service implementation (`STY-147`), no `save-and-publish` or `republishIfPublished` (`STY-148`), and no `RoadmapResponse` `publishedRevision`/`hasUnpublishedChanges` changes.

## Acceptance criteria

### S1: `POST /save` route, `409 scratch.version_conflict` and `409 roadmap.conflict` wire contracts (R1 Q1a, Q4a, Q6a, Q8a)

**Given** an Admin (`roadmaps:edit-any`) or an actively assigned Product Lead (`roadmaps:edit` + assignment) calling `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` with `Idempotency-Key` (UUID header) and `{ scratchVersion: UUID }` (`ApiRequestModel`, the `UUIDv7` token returned by `PUT /scratch`)
**When** the HTTP route invokes `STY-147`'s save service
**Then**:

- The route declares `tenant_member()`, enforces `404 request.not_found` (uniform for missing and retired roadmaps) and `403 authz.forbidden` (for Viewers and unassigned/ended-assignment Product Leads) before and under the roadmap lock, and returns `200 OK` (`Cache-Control: no-store`) with `RoadmapResponse` (unchanged shape, no `publishedRevision`/`hasUnpublishedChanges`, R1 Q6a) on a clean save, exact `Idempotency-Key` replay (evaluated before checking whether a scratch row exists), or convergent no-op
- Missing non-replay scratch or `scratch.version != scratch_version` answers **`409 scratch.version_conflict`** (`ErrorCode.SCRATCH_VERSION_CONFLICT`)
- Any newly chosen missing or retired list reference refuses the entire save (writing nothing) with **`409 roadmap.choice_not_listed`** using the clean unified `params` shape across both `POST /roadmaps` and `POST /save` (`STY-147` D4, R1 Q8a — no backwards-compatibility shim needed):
  `{ "fields": ["familyId" | "categoryId", ...], "items": [{ "itemId": UUID, "tagIds": [UUID, ...], "organisationIds": [UUID, ...] }, ...] }`
- Any merge conflict or missing edited item answers **`409 roadmap.conflict`** (`ErrorCode.ROADMAP_CONFLICT`) with server-values-only `params` (never echoing submitted `base` or `value`):
  - `roadmapConflicts: [{ field, current }]`
  - `itemConflicts: [{ itemId, field, current }]` (with tags returned as `[{ id, name: { en, cy } }]`)
  - `orderConflicts: [{ placement, current: [{ itemId, title: { en, cy } }] }]`
  - `removalConflicts: [{ itemId, current }]` (full `RoadmapItemResponse`, omitting `changedFields`)
  - `missingItemIds: [UUID]` (edited items gone; removals of already-gone items excluded)
- Upfront same-tenant and cross-tenant `newItems[].id` collisions answer indistinguishable `409 request.idempotency_conflict` before domain checks (`TM-40`)

### S2: Authorisation matrix, OpenAPI contract and editor error alignment

**Given** `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` and updated `POST /roadmaps` `roadmap.choice_not_listed` `params`
**When** the authorisation suite, `pnpm api:contract` and the editor validation gate run
**Then**:

- `POST /save` is registered in `CALL_SPECS` (including Viewer and unassigned/ended-assignment Product Lead `403`, missing/retired `404`, cross-tenant `404` zero-write proof)
- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed; `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` maps `scratch.version_conflict` and `roadmap.conflict`, and `zChoiceNotListedParams` in `api-roadmap-repository.ts` aligns with the unified `{ fields, items }` shape; `pnpm api:openapi:check`, `pnpm api-types:check` and the editor validation gate pass cleanly

## Tests

- HTTP route integration tests (`apps/api/tests/integration/test_roadmap_save_api.py`): `POST /save` happy path (`200 OK`, `Cache-Control: no-store`, `RoadmapResponse`), exact `Idempotency-Key` replay after scratch deletion (`200`), convergent no-op (`200` + subsequent retry `409 scratch.version_conflict`), `scratchVersion` mismatch (`409 scratch.version_conflict`), `409 roadmap.conflict` wire shape (all 5 categories, server-values-only), unified `409 roadmap.choice_not_listed` `{ fields, items }` on both `POST /roadmaps` and `POST /save`, `409 request.idempotency_conflict` on key reuse and `TM-40` item-ID collision, `403`/`404` checks.
- `test_authorisation.py`: `CALL_SPECS`, role-by-route matrix, same-origin/person-assertion and cross-tenant 404 zero-write sweeps.
- Editor unit tests (`api-error.test.ts`, `api-roadmap-repository.test.ts`): `scratch.version_conflict` and `roadmap.conflict` mappings and aligned `zChoiceNotListedParams`.

## Decisions

- **D1** (owner, 2026-12-06, sizing refinement): split the `POST /save` HTTP route, `409` wire contracts, unified `roadmap.choice_not_listed` update across `POST /roadmaps` + editor, OpenAPI/`@roadmaps/api-types` regeneration and authz matrix (`STY-154`) from `STY-147`'s `TM-40` `SECURITY DEFINER` migration, transactional save service and PostgreSQL merge proofs, preserving all `STY-147` D1–D5 decisions verbatim across both stories.

## Starting point

- Audited at `1af5178b` (carried from `STY-147`):
  - `POST /roadmaps` (`services/roadmaps.py:438`) currently raises `ApiError(ErrorCode.ROADMAP_CHOICE_NOT_LISTED, {"fields": unlisted})`, and `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts:148` parses it with `zChoiceNotListedParams`; both update cleanly in this story to `{ fields, items }` (with `items: []` on `POST /roadmaps`).

## Out of scope

- `TM-40` `SECURITY DEFINER` item-ID collision migration, transactional save service and PostgreSQL concurrency proofs (`STY-147`).
- Atomic `save-and-publish` and `republishIfPublished` (`STY-148`).
- Editor editing wiring (`STY-149`, `STY-150`).
- `POST /publish` content-snapshot precondition and `RoadmapResponse` `publishedRevision`/`hasUnpublishedChanges` (deferred to post-parity shared-draft UX, `STY-147` D4).
