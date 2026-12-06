# STY-147: Scratch-backed POST save API, conflict contract and merge proofs

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3, with Opus); ready to select once `STY-143`, `STY-144` and `STY-146` land
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-143](STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md) (hard), [STY-144](STY-144-tenant-tags-match-or-create-api.md) (hard), [STY-146](STY-146-pure-three-way-merge-engine-placement-orders-moves-and-new-items.md) (hard)
- **Binding ADRs**: ADR-012, ADR-015 §Editing, §History, §CHO-005 amendments, §EPC-026 amendments; ADR-017 §Errors, §The contract with the editor, §STY-130 and STY-132 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — transactional roadmap/item writes, `FOR SHARE` list locks, `409` conflict wire contract, OpenAPI and PostgreSQL merge proofs
- **Delivered**: _(add on delivery)_

## Summary

Adds `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save`, promoting the caller's server scratch (`scratchVersion`) into the roadmap's shared draft inside one idempotent `'roadmap'` change set and returning `200 OK` with `RoadmapResponse`. Under the roadmap lock, enforces `TM-40` upfront client UUIDv7 item-ID collision checks, locks newly chosen active families, categories, tags and organisations `FOR SHARE` (refusing retired/unknown choices via unified `409 roadmap.choice_not_listed` while allowing already-attached retired entries to remain), runs the `STY-145`/`STY-146` merge engine, refuses conflicts with server-values-only `409 roadmap.conflict`, clears paired `*_cy` columns whenever an optional English field is cleared, applies all mutations and dense `1..n` position rewrites, signs off `'save'` (v2 snapshot + change summaries), and deletes the caller's scratch.

## Scope

API route (`routes/roadmaps.py`), save service (`services/roadmap_save.py` or `services/roadmaps.py`), repositories (`repositories/roadmap_items.py`, `repositories/lists.py`, `repositories/roadmap_scratches.py`), new `ErrorCode`s (`scratch.version_conflict`, `roadmap.conflict`) in `errors.py`, unified `roadmap.choice_not_listed` `params` across `POST /roadmaps` and `POST /save` (D4, R1 Q8a), regenerated `apps/api/openapi.json` and `packages/api-types/`, editor `BY_CODE` mappings and `zChoiceNotListedParams` alignment in `apps/editor/src/infrastructure/roadmaps-api/`, `CALL_SPECS` / `WRITE_COUNTS_SQL` in `tests/integration/test_authorisation.py`, `TM-40` threat-model update in `docs/analysis/identity-threat-model.md`, and real-PostgreSQL merge and concurrency proofs. No `save-and-publish` or `republish_if_published` (`STY-148`) and no `RoadmapResponse` `publishedRevision`/`hasUnpublishedChanges` changes (D4, R1 Q6a).

## Acceptance criteria

### S1: Scratch-backed `POST /save`, `scratchVersion` check, replay order and convergent no-op (R1 Q1a, Q4a, Q6a)

**Given** an Admin (`roadmaps:edit-any`) or an actively assigned Product Lead (`roadmaps:edit` + assignment) calling `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` with `Idempotency-Key` (UUID header) and `{ scratchVersion: int }` (`ApiRequestModel`, `scratchVersion >= 1`)
**When** the request is processed
**Then**:

- The route declares `tenant_member()`, checks `RoadmapsRepository.is_active(roadmap_id)` (`404 request.not_found`, uniform for missing and retired roadmaps) and `can_edit_roadmap()` (`403 authz.forbidden` for Viewers and unassigned/ended-assignment Product Leads) **before** and **under** the roadmap lock
- Opens `'save'` change set with `request_hash({"op": "roadmap.save", "roadmapId": str(roadmap_id), "scratchVersion": scratch_version})`
- **Exact `Idempotency-Key` replay** is evaluated **before** checking whether a scratch row exists (so a replay succeeds even though the committed save already deleted the scratch), returning `200 OK` (`Cache-Control: no-store`) with the roadmap's current `RoadmapResponse` (still refusing `404` if retired or `403` if edit rights were lost meanwhile)
- For a non-replay: reads exclusively from the caller's `roadmap_scratches` row (`ADR-015` Option 28); if no scratch exists or `scratch.version != scratch_version`, rolls back with no change set and refuses with **`409 scratch.version_conflict`** (`ErrorCode.SCRATCH_VERSION_CONFLICT`)
- Validates `details` length before `re.fullmatch` and `CHO-005` UTC+14 `lastUpdated` bound on the scratch payload
- If the merge engine finds zero conflicts, zero missing items and zero effective writes (convergent no-op): rolls back the unused `'save'` change set (so no empty change set is committed and `roadmaps.revision` stays unchanged, matching `STY-132`/`STY-141`), deletes the caller's converged scratch in its own clean commit, and returns `200 OK` with `RoadmapResponse`

### S2: Upfront `TM-40` item-ID collision check and `FOR SHARE` list validation (D4, R1 Q8a)

**Given** a non-replay `POST /save` whose scratch carries `newItems` or newly chosen list references (`familyId`, `categoryId`, `tagIds`, `organisationIds`)
**When** validated under the roadmap lock
**Then**:

- Before checking list entries or merge conflicts, checks every `newItems[].id` against existing `roadmap_items.id` across **all** tenants (matching `0007_roadmap_ids_across_tenants` / `TM-40`, via a narrow definer or upfront check that maps any `id` already belonging to another roadmap or another tenant — as well as a race on `pk_roadmap_items` — identically to `409 request.idempotency_conflict`, while skipping an `id` already present on _this_ roadmap as an idempotent new-item no-op per `ADR-012` _STY-045_, and updates `TM-40` in `docs/analysis/identity-threat-model.md` with an indistinguishability proof)
- Locks every **newly chosen** (non-null) `familyId`, `categoryId`, `tagId` and `organisationId` `FOR SHARE` and verifies it exists in the tenant and has `retired_at IS NULL`
- **Already-attached retired entries** (a retired family/category already on the roadmap, or a retired tag/organisation already on an item that the save retains unchanged) remain permitted (`ADR-015`), never blocked by `FOR SHARE` active checks
- Any newly chosen missing or retired list reference refuses the entire save (writing nothing) with **`409 roadmap.choice_not_listed`** using the clean unified `params` shape across both `POST /roadmaps` and `POST /save` (D4, R1 Q8a — no backwards-compatibility shim needed):
  `{ "fields": ["familyId" | "categoryId", ...], "items": [{ "itemId": UUID, "tagIds": [UUID, ...], "organisationIds": [UUID, ...] }, ...] }`

### S3: `409 roadmap.conflict` envelope, transactional apply and paired `*_cy` clearing (D2, D4, R1 Q4a, Q7a)

**Given** a non-replay `POST /save` whose scratch runs through the `STY-145`/`STY-146` merge engine under the roadmap lock
**When** conflicts exist OR the merge succeeds cleanly
**Then**:

- On any conflict or missing edited item: writes nothing, leaves the caller's scratch intact, rolls back with no change set, and answers **`409 roadmap.conflict`** (`ErrorCode.ROADMAP_CONFLICT`) with server-values-only `params` (never echoing submitted `base` or `value`):
  - `roadmapConflicts: [{ field, current }]`
  - `itemConflicts: [{ itemId, field, current }]` (with tags returned as `[{ id, name: { en, cy } }]`)
  - `orderConflicts: [{ placement, current: [{ itemId, title: { en, cy } }] }]`
  - `removalConflicts: [{ itemId, current }]` (full `RoadmapItemResponse`, omitting `changedFields`)
  - `missingItemIds: [UUID]` (edited items gone; removals of already-gone items excluded)
- On a clean merge with effective writes:
  - Never writes `roadmaps.retired_at` or `roadmaps.published`
  - **Clears paired `*_cy` columns whenever an optional English field is cleared to `None`** (D4, R1 Q7a) across all 7 optional bilingual columns (`roadmaps`: `status_label`, `vision`, `service_description`; `roadmap_items`: `description`, `expected_outcome`, `phase`, `details`), while leaving `*_cy` untouched on non-empty English edits
  - Applies roadmap field updates, item updates, tag/organisation join-row diffs (`item_tags`, `item_organisations`), item removals (`DELETE FROM roadmap_items` cascading links), new item inserts, and contiguous `1..n` position rewrites via single-statement `UPDATE … FROM (VALUES …)` under `STY-135`'s `DEFERRABLE INITIALLY IMMEDIATE` unique constraint
  - Signs off the `'save'` change set (storing a `schema_version = 2` roadmap snapshot and change summaries), deletes the caller's `roadmap_scratches` row, commits, and returns `200 OK` with `RoadmapResponse` (unchanged shape, no `publishedRevision`/`hasUnpublishedChanges`, R1 Q6a)

### S4: Authorisation matrix, OpenAPI contract and real-PostgreSQL merge proofs

**Given** `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save`
**When** the authorisation suite, PostgreSQL concurrency proofs and `pnpm api:contract` run
**Then**:

- Real-PostgreSQL two-connection/multi-actor proofs verify:
  - two co-leads saving non-overlapping fields on the same base merge cleanly into sequential `'save'` change sets and v2 snapshots
  - two co-leads saving overlapping fields, conflicting placement orders, or removing a co-lead-edited item produce `409 roadmap.conflict` with zero partial writes and scratch preserved
  - same-tenant and cross-tenant `newItems[].id` collisions answer indistinguishable `409 request.idempotency_conflict` before domain checks (`TM-40`)
- `POST /save` is registered in `CALL_SPECS` (including Viewer and unassigned/ended-assignment Product Lead `403`, missing/retired `404`, cross-tenant `404` zero-write proof)
- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed; `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` maps `scratch.version_conflict` and `roadmap.conflict`, and `zChoiceNotListedParams` in `api-roadmap-repository.ts` aligns with the unified `{ fields, items }` shape; `pnpm api:openapi:check`, `pnpm api-types:check` and the editor validation gate pass cleanly

## Tests

- Real-PostgreSQL API integration tests (`apps/api/tests/integration/test_roadmap_save.py`): full happy-path save (roadmap fields, item fields, tags, orgs, details, moves, reorders, removals, new items, v2 snapshot + change summaries, scratch deleted), clearing each of the 7 optional English fields clears paired `*_cy` while non-empty English edit preserves `*_cy`, convergent no-op (no change set, revision unchanged, scratch deleted), `scratchVersion` mismatch and missing non-replay scratch (`409 scratch.version_conflict`), exact `Idempotency-Key` replay after scratch deletion (`200`), key reuse conflict (`409 request.idempotency_conflict`), `409 roadmap.conflict` (all 5 conflict/missing categories, zero writes, scratch preserved), `409 roadmap.choice_not_listed` (newly chosen retired family/category/tag/org vs retained already-attached retired entries allowed), `TM-40` upfront cross- and same-tenant `newItems[].id` indistinguishability proof, and concurrent overlapping/non-overlapping co-lead saves.
- `test_authorisation.py`: `CALL_SPECS`, role-by-route matrix, unassigned lead / Viewer / retired / cross-tenant sweeps.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): separate `POST /save` (`STY-147`) from atomic `save-and-publish` and republish-if-published (`STY-148`) so each transactional backend story stays small and reviewable.
- **D2** (owner, 2026-12-05, `STY-135` grilling R1 Q2a & R2 Q1a, with Opus): no `public_id` generation (`ADR-015` _STY-135 to STY-138 amendments_); enforce contiguous `1..n` placement positions in the service and rely on `STY-135`'s `DEFERRABLE INITIALLY IMMEDIATE` unique constraint for single-statement rewrites.
- **D3** (owner, 2026-12-05, `STY-140`/`STY-141` grilling R1 Q2a, Q5a, with Opus): because `'publish'` and `'unpublish'` advance `roadmaps.revision`, `POST /save` merges against per-field/order/removal bases (`ADR-015` _EPC-026 amendments_) rather than treating a raw `roadmaps.revision` bump as a content conflict, and refuses retired roadmaps with `404` (`EPC-026` delivery notes).
- **D4** (owner, 2026-12-06, grilling R1 Q1a, Q4a, Q6a, Q7a & Q8a, with Opus): require `scratchVersion` returning `409 scratch.version_conflict` on mismatch or missing non-replay scratch; return server-values-only `409 roadmap.conflict` (tags as `[{ id, name }]`, order conflicts as `[{ itemId, title }]`, removal conflicts as `{ itemId, current }` without `changedFields`, already-gone removals excluded from `missingItemIds`); unify `409 roadmap.choice_not_listed` `params` to `{ fields, items }` across `POST /roadmaps` and `POST /save` (no backwards compatibility needed); return `RoadmapResponse` unchanged on `200 OK` (deferring `publishedRevision`/`hasUnpublishedChanges` to post-parity draft UX); clear paired `*_cy` columns in the save apply step whenever any of the 7 optional English bilingual fields is cleared to `None`.

## Starting point

- Audited at `1af5178b`:
  - `POST /roadmaps` (`services/roadmaps.py:438`) currently raises `ApiError(ErrorCode.ROADMAP_CHOICE_NOT_LISTED, {"fields": unlisted})`, and `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts:148` parses it with `zChoiceNotListedParams`; both update cleanly in this story to `{ fields, items }` (with `items: []` on `POST /roadmaps`).
  - `open_roadmap_change_set` (`0011_publications.sql`) already allows `kind = 'save'`, and `sign_off_roadmap_change_set` builds a `schema_version = 2` roadmap snapshot including all items, tags and organisations.
  - For a convergent no-op where the `'save'` change set rolls back (`session.rollback()`), remember to delete the caller's `roadmap_scratches` row in a separate commit (since scratches need no change set) and re-read `RoadmapResponse` cleanly.

## Out of scope

- Atomic `save-and-publish` and `republish_if_published` (`STY-148`).
- Editor wiring (`STY-149`, `STY-150`).
- `POST /publish` content-snapshot precondition and `RoadmapResponse` `publishedRevision`/`hasUnpublishedChanges` (deferred to post-parity shared-draft UX, R1 Q6a).
