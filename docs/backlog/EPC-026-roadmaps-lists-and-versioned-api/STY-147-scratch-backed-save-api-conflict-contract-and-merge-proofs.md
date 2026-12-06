# STY-147: Transactional roadmap save service, TM-40 item-ID guard and PostgreSQL merge proofs

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3) and split from `POST /save` route (`STY-154`); `STY-153`, `STY-144` and `STY-146` done; ready to select
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-153](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-153-put-roadmap-scratch-upsert-api.md) (hard, Done), [STY-144](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md) (hard, Done), [STY-146](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-146-pure-three-way-merge-engine-placement-orders-moves-and-new-items.md) (hard, Done)
- **Binding ADRs**: ADR-012, ADR-015 §Editing, §History, §CHO-005 amendments, §EPC-026 amendments; ADR-017 §Errors, §STY-130 and STY-132 amendments; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — `TM-40` `SECURITY DEFINER` migration, transactional roadmap/item persistence, `FOR SHARE` list locks, merge apply, paired `*_cy` clearing and PostgreSQL concurrency proofs
- **Delivered**: _(add on delivery)_

## Summary

Implements the backend transactional save service promoting a caller's server scratch (`scratchVersion`) into the roadmap's shared draft inside one idempotent `'save'` change set. Under the roadmap lock, runs `TM-40` cross-tenant item-ID checks via a narrow `SECURITY DEFINER` routine, locks newly chosen active list references `FOR SHARE`, runs the `STY-145`/`STY-146` three-way merge engine, clears paired `*_cy` columns when optional English fields clear, rewrites dense `1..n` positions, signs off the v2 snapshot, deletes the scratch, and proves concurrent merges against real PostgreSQL. The `POST /save` HTTP route, `409` wire contracts, OpenAPI regeneration and editor error alignment follow in `STY-154`.

## Scope

Database migration adding a narrow boolean-only `SECURITY DEFINER` item-ID collision check owned by `roadmaps_history_definer` (plus `ADR-015` _Tenancy_ closed-list and `test_schema_and_privileges.py` closed-list updates), save service (`services/roadmap_save.py` or `services/roadmaps.py`), repositories (`repositories/roadmap_items.py`, `repositories/lists.py`, `repositories/roadmap_scratches.py`), `TM-40` threat-model update in `docs/analysis/identity-threat-model.md`, and real-PostgreSQL service/merge/concurrency proofs. No HTTP route, OpenAPI/`@roadmaps/api-types` regeneration or editor error-table changes (`STY-154`), no `save-and-publish` or `republishIfPublished` (`STY-148`), and no `RoadmapResponse` `publishedRevision`/`hasUnpublishedChanges` changes (D4, R1 Q6a).

## Acceptance criteria

### S1: Scratch-backed save service, `scratchVersion` check, replay order and convergent no-op (R1 Q1a, Q4a, Q6a)

**Given** an Admin (`roadmaps:edit-any`) or an actively assigned Product Lead (`roadmaps:edit` + assignment) invoking the save service for a roadmap with `Idempotency-Key` (UUID) and `scratchVersion` (the `UUIDv7` token returned by `PUT /scratch`)
**When** the service executes
**Then**:

- Checks `RoadmapsRepository.is_active(roadmap_id)` (`404 request.not_found`, uniform for missing and retired roadmaps) and `can_edit_roadmap()` (`403 authz.forbidden` for Viewers and unassigned/ended-assignment Product Leads) **before** and **under** the roadmap lock
- Opens `'save'` change set with `request_hash({"op": "roadmap.save", "roadmapId": str(roadmap_id), "scratchVersion": str(scratch_version)})`
- **Exact `Idempotency-Key` replay** of a committed `'save'` is evaluated **before** checking whether a scratch row exists (so a replay succeeds even though the committed save already deleted the scratch), returning the roadmap's current state (still refusing `404` if retired or `403` if edit rights were lost meanwhile)
- For a non-replay: reads exclusively from the caller's `roadmap_scratches` row (`ADR-015` Option 28); if no scratch exists or `scratch.version != scratch_version`, rolls back with no change set and refuses with a scratch-version conflict (`STY-154` maps to `409 scratch.version_conflict`)
- Validates `details` length before `re.fullmatch` and `CHO-005` UTC+14 `lastUpdated` bound on the scratch payload
- If the merge engine finds zero conflicts, zero missing items and zero effective writes (convergent no-op): rolls back the unused `'save'` change set (so no empty change set is committed and `roadmaps.revision` stays unchanged, matching `STY-132`/`STY-141`), deletes the caller's converged scratch conditionally (`WHERE … AND version = :scratch_version`, so a concurrently updated scratch is never deleted) in its own clean commit, and returns the current roadmap state. Because no change set is stored for a convergent no-op, a later retry with the same `Idempotency-Key` is judged afresh and refuses once the scratch has been deleted (matching `STY-144` S2 and `ADR-017` _STY-143 to STY-150 amendments_)

### S2: Upfront `TM-40` item-ID collision check and `FOR SHARE` list validation (D4, D5, R1 Q8a)

**Given** a non-replay save whose scratch carries `newItems` or newly chosen list references (`familyId`, `categoryId`, `tagIds`, `organisationIds`)
**When** validated under the roadmap lock
**Then**:

- Before checking list entries or merge conflicts, invokes a narrow boolean-only `SECURITY DEFINER` routine owned by `roadmaps_history_definer` (pinned `search_path`, `EXECUTE` granted to `roadmaps_app`, reading `roadmap_items(id, tenant_id, roadmap_id)` — which `roadmaps_history_definer` already holds — because `roadmaps_app` runs under forced tenant RLS and cannot inspect other tenants' IDs) that checks whether any `newItems[].id` already belongs to another roadmap or another tenant, mapping any such collision (as well as a race on `pk_roadmap_items`) identically to `409 request.idempotency_conflict` before any domain check, while allowing an `id` already present on _this_ roadmap to pass through as an idempotent new-item no-op per `ADR-012` _STY-045_; updates `TM-40` in `docs/analysis/identity-threat-model.md`, `ADR-015` _Tenancy_ and `test_schema_and_privileges.py`'s closed definer list with an indistinguishability proof
- Locks every **newly chosen** (non-null) `familyId`, `categoryId`, `tagId` and `organisationId` `FOR SHARE` and verifies it exists in the tenant and has `retired_at IS NULL`
- **Already-attached retired entries** (a retired family/category already on the roadmap, or a retired tag/organisation already on an item that the save retains unchanged) remain permitted (`ADR-015`), never blocked by `FOR SHARE` active checks
- Any newly chosen missing or retired list reference refuses the entire save (writing nothing) with the structured `{ fields, items }` unlisted-choice detail (`STY-154` exposes as `409 roadmap.choice_not_listed`)

### S3: Conflict outcome, transactional apply and paired `*_cy` clearing (D2, D4, R1 Q4a, Q7a)

**Given** a non-replay save whose scratch runs through the `STY-145`/`STY-146` merge engine under the roadmap lock
**When** conflicts exist OR the merge succeeds cleanly
**Then**:

- On any conflict or missing edited item: writes nothing, leaves the caller's scratch intact, rolls back with no change set, and returns the server-values-only conflict detail (`roadmapConflicts`, `itemConflicts`, `orderConflicts`, `removalConflicts` omitting `changedFields`, and `missingItemIds` excluding already-gone removals — never echoing submitted `base` or `value`; `STY-154` maps to `409 roadmap.conflict`)
- On a clean merge with effective writes:
  - Never writes `roadmaps.retired_at` or `roadmaps.published`
  - **Clears paired `*_cy` columns whenever an optional English field is cleared to `None`** (D4, R1 Q7a) across all 7 optional bilingual columns (`roadmaps`: `status_label`, `vision`, `service_description`; `roadmap_items`: `description`, `expected_outcome`, `phase`, `details`), while leaving `*_cy` untouched on non-empty English edits
  - Applies roadmap field updates, item updates, tag/organisation join-row diffs (`item_tags`, `item_organisations`), item removals (`DELETE FROM roadmap_items` cascading links), new item inserts, and contiguous `1..n` position rewrites via single-statement `UPDATE … FROM (VALUES …)` under `STY-135`'s `DEFERRABLE INITIALLY IMMEDIATE` unique constraint
  - Signs off the `'save'` change set (storing a `schema_version = 2` roadmap snapshot and change summaries), deletes the caller's `roadmap_scratches` row, commits, and returns the saved roadmap state

### S4: Real-PostgreSQL merge, concurrency and `TM-40` proofs

**Given** real PostgreSQL 18 with multiple concurrent connections as `roadmaps_app`
**When** the integration proofs run against the save service
**Then**:

- Two co-leads saving non-overlapping fields on the same base merge cleanly into sequential `'save'` change sets and v2 snapshots
- Two co-leads saving overlapping fields, conflicting placement orders, or removing a co-lead-edited item refuse with zero partial writes and scratch preserved
- Same-tenant and cross-tenant `newItems[].id` collisions answer indistinguishable `request.idempotency_conflict` before domain checks (`TM-40`)

## Tests

- Real-PostgreSQL service integration tests (`apps/api/tests/integration/test_roadmap_save.py`): full happy-path save (roadmap fields, item fields, tags, orgs, details, moves, reorders, removals, new items, v2 snapshot + change summaries, scratch deleted), clearing each of the 7 optional English fields clears paired `*_cy` while non-empty English edit preserves `*_cy`, convergent no-op (no change set, revision unchanged, scratch deleted conditionally on `version` so a concurrent newer scratch survives, and a subsequent retry with the same key refuses), `scratchVersion` mismatch and missing non-replay scratch, two-tab delete+recreate ABA interleaving (stale Tab A `scratchVersion` refused after Tab B saves, deletes and writes a fresh scratch), exact `Idempotency-Key` replay after scratch deletion, key reuse conflict, all 5 conflict/missing categories (zero writes, scratch preserved), newly chosen retired family/category/tag/org vs retained already-attached retired entries allowed, `TM-40` upfront cross- and same-tenant `newItems[].id` indistinguishability proof, `plpgsql_check`/definer-list tests (`test_schema_and_privileges.py`, `test_migrations.py`), and concurrent overlapping/non-overlapping co-lead saves.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): separate `POST /save` (`STY-147`) from atomic `save-and-publish` and republish-if-published (`STY-148`) so each transactional backend story stays small and reviewable.
- **D2** (owner, 2026-12-05, `STY-135` grilling R1 Q2a & R2 Q1a, with Opus): no `public_id` generation (`ADR-015` _STY-135 to STY-138 amendments_); enforce contiguous `1..n` placement positions in the service and rely on `STY-135`'s `DEFERRABLE INITIALLY IMMEDIATE` unique constraint for single-statement rewrites.
- **D3** (owner, 2026-12-05, `STY-140`/`STY-141` grilling R1 Q2a, Q5a, with Opus): because `'publish'` and `'unpublish'` advance `roadmaps.revision`, `POST /save` merges against per-field/order/removal bases (`ADR-015` _EPC-026 amendments_) rather than treating a raw `roadmaps.revision` bump as a content conflict, and refuses retired roadmaps with `404` (`EPC-026` delivery notes); coordinate with `STY-148` D2 when grilling whether `POST /publish` gains a content-snapshot precondition once saves can advance a draft ahead of the active publication.
- **D4** (owner, 2026-12-06, grilling R1 Q1a, Q4a, Q6a, Q7a & Q8a, with Opus; settles D3's coordination note): require `scratchVersion` returning `409 scratch.version_conflict` on mismatch or missing non-replay scratch; return server-values-only `409 roadmap.conflict` (tags as `[{ id, name }]`, order conflicts as `[{ itemId, title }]`, removal conflicts as `{ itemId, current }` without `changedFields`, already-gone removals excluded from `missingItemIds`); unify `409 roadmap.choice_not_listed` `params` to `{ fields, items }` across `POST /roadmaps` and `POST /save` (no backwards compatibility needed); return `RoadmapResponse` unchanged on `200 OK` (deferring `publishedRevision`/`hasUnpublishedChanges` to post-parity draft UX); clear paired `*_cy` columns in the save apply step whenever any of the 7 optional English bilingual fields is cleared to `None`.
- **D5** (agent, 2026-12-06, Round 1 review): `scratchVersion` is `STY-143`'s non-repeating `UUIDv7` token; convergent no-op deletes the scratch conditionally by `version` after rollback (and subsequent retries with that key answer `409 scratch.version_conflict`); `TM-40` cross-tenant `newItems[].id` check uses a narrow boolean-only `roadmaps_history_definer` `SECURITY DEFINER` routine added to `ADR-015`'s and `test_schema_and_privileges.py`'s closed lists.
- **D6** (owner, 2026-12-06, sizing refinement): split the `POST /save` HTTP route, `409` wire contracts, unified `roadmap.choice_not_listed` update across `POST /roadmaps` + editor, OpenAPI/`@roadmaps/api-types` regeneration and authz matrix into [STY-154](STY-154-post-roadmap-save-route-conflict-contract-and-authz.md), keeping the `TM-40` `SECURITY DEFINER` migration, transactional save service and real-PostgreSQL proofs in `STY-147` so neither delivery exceeds the comfortable diff/context ceiling.

## Starting point

- Audited at `1af5178b`:
  - `open_roadmap_change_set` (`0011_publications.sql`) already allows `kind = 'save'`, and `sign_off_roadmap_change_set` builds a `schema_version = 2` roadmap snapshot including all items, tags and organisations.
  - For a convergent no-op where the `'save'` change set rolls back (`session.rollback()`), remember to delete the caller's `roadmap_scratches` row in a separate commit (since scratches need no change set) and re-read the roadmap state cleanly.

## Out of scope

- `POST /save` HTTP route, `409` wire contracts, `POST /roadmaps` `choice_not_listed` alignment, OpenAPI/`@roadmaps/api-types` regeneration, editor error mappings and authz matrix ([STY-154](STY-154-post-roadmap-save-route-conflict-contract-and-authz.md)).
- Atomic `save-and-publish` and `republishIfPublished` (`STY-148`).
- Editor wiring (`STY-149`, `STY-150`).
- `POST /publish` content-snapshot precondition and `RoadmapResponse` `publishedRevision`/`hasUnpublishedChanges` (deferred to post-parity shared-draft UX, R1 Q6a).
