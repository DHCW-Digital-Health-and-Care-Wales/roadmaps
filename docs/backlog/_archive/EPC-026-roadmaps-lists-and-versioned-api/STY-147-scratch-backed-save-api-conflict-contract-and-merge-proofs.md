# STY-147: Transactional roadmap save service, TM-40 item-ID guard and PostgreSQL merge proofs

- **Status**: Done — transactional save service, `TM-40` item-ID definer routine and real-PostgreSQL merge, concurrency and `TM-40` proofs; the `POST /save` route and its wire contracts follow in `STY-154`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-153](STY-153-put-roadmap-scratch-upsert-api.md) (hard, Done), [STY-144](STY-144-tenant-tags-match-or-create-api.md) (hard, Done), [STY-146](STY-146-pure-three-way-merge-engine-placement-orders-moves-and-new-items.md) (hard, Done)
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
- **D6** (owner, 2026-12-06, sizing refinement): split the `POST /save` HTTP route, `409` wire contracts, unified `roadmap.choice_not_listed` update across `POST /roadmaps` + editor, OpenAPI/`@roadmaps/api-types` regeneration and authz matrix into [STY-154](../../EPC-026-roadmaps-lists-and-versioned-api/STY-154-post-roadmap-save-route-conflict-contract-and-authz.md), keeping the `TM-40` `SECURITY DEFINER` migration, transactional save service and real-PostgreSQL proofs in `STY-147` so neither delivery exceeds the comfortable diff/context ceiling.

- **D7** (agent, 2026-12-06, delivery): the service raises a typed exception for each
  refusal whose wire code `STY-154` adds — `ScratchVersionConflictError`,
  `RoadmapSaveConflictError` (carrying `SaveConflicts`) and `ChoicesNotListedError`
  (carrying `UnlistedChoices`) — and `ApiError` for the codes that exist (`404`, `403`,
  `409 request.idempotency_conflict`), so this story adds no `ErrorCode` and leaves the
  OpenAPI document and `@roadmaps/api-types` unchanged.
- **D8** (agent, 2026-12-06, delivery): a stored scratch the save cannot read (another
  `schema_version`, or a payload the bounded model refuses) is refused as a scratch-version
  conflict, so the parity editor's single `PUT /scratch` + save retry rewrites it, and
  logged as `roadmap_save.scratch_unreadable` with its tenant, person and reason alone,
  never the payload.
- **D9** (agent, 2026-12-06, delivery): `roadmap_item_ids_taken_elsewhere` answers only
  inside an open, unsigned `'roadmap'` change set on the roadmap asked about in the
  caller's transaction (`P0001` otherwise), so only a save holding the roadmap's lock can
  ask it, and takes at most `SCRATCH_MAX_ITEMS` (500) ids, none null.

## Starting point

- Audited at `1af5178b`:
  - `open_roadmap_change_set` (`0011_publications.sql`) already allows `kind = 'save'`, and `sign_off_roadmap_change_set` builds a `schema_version = 2` roadmap snapshot including all items, tags and organisations.
  - For a convergent no-op where the `'save'` change set rolls back (`session.rollback()`), remember to delete the caller's `roadmap_scratches` row in a separate commit (since scratches need no change set) and re-read the roadmap state cleanly.

## Out of scope

- `POST /save` HTTP route, `409` wire contracts, `POST /roadmaps` `choice_not_listed` alignment, OpenAPI/`@roadmaps/api-types` regeneration, editor error mappings and authz matrix ([STY-154](../../EPC-026-roadmaps-lists-and-versioned-api/STY-154-post-roadmap-save-route-conflict-contract-and-authz.md)).
- Atomic `save-and-publish` and `republishIfPublished` (`STY-148`).
- Editor wiring (`STY-149`, `STY-150`).
- `POST /publish` content-snapshot precondition and `RoadmapResponse` `publishedRevision`/`hasUnpublishedChanges` (deferred to post-parity shared-draft UX, R1 Q6a).

## Delivery

### Departures

- **Revision `0013_roadmap_item_id_check`** (agent): `alembic_version.version_num` holds 32
  characters, so the revision is named for its check rather than
  `0013_roadmap_item_ids_across_tenants`.
- **The service is its own module** (agent): `services/roadmap_save.py` holds
  `RoadmapSaveService`; `services/roadmaps.py` shares `item_entries` (the items read
  `GET …/items` and the save both make), `item_entry` and `roadmap_now`.
  `RoadmapScratchPayload.changes()` (`scratch_payload.py`) turns a parsed scratch into the
  merge's `ScratchChanges`, id lists as sets.
- **Positions without a temporary slot** (agent): the items the draft holds whose
  placement or position the merge changes are moved in one `UPDATE … FROM (VALUES …)`, and
  only those, then the new items are inserted at their final positions, so no row takes a
  position it gives up again and no summary records one.
- **"Newly chosen" is read from the merge's writes** (agent): a family or category written,
  and a tag or organisation in an item's written set the draft does not hold, or named by
  a new item the draft does not hold; an entry held already, retired or not, is never
  locked. Entries are locked families, categories, organisations, then tags, each by id.
- **Test order** (agent): the migration, repositories and service were written before
  `test_roadmap_save.py`, so its first runs are not TDD evidence. Each condition was then
  broken in turn from a saved copy and its test run, all red: Welsh clearing; the scratch
  delete's `version` condition (2 red); the `TM-40` call; the re-check under the lock (2
  red); `pk_roadmap_items` in `SAVE_CONFLICTS`; the tag lock; the replay before the
  scratch lookup; the converged rollback; the routine's open change-set check; its
  `roadmap_id` condition (2 red); the family lock; and moving only items whose place
  changes. With the migration removed, `test_exact_privileges_and_definer_bounds_after_migration`
  is red.
- **This module's tests take an `engine` of three connections** (agent): a write landing
  during a save and a co-lead's save each need a connection beside the save's, which the
  shared one-connection pool cannot give.

### Contract for dependents

- `RoadmapSaveService().save_roadmap(tenant, *, idempotency_key, roadmap_id,
scratch_version) -> RoadmapSummary` saves the caller's scratch: the roadmap saved, the
  same on an exact replay and as it stands after a convergent no-op. Enter nothing around
  it: it opens its own session inside `answering_conflicts(SAVE_CONFLICTS)`.
- It raises `ApiError` `NOT_FOUND`, `FORBIDDEN` and `IDEMPOTENCY_CONFLICT` (a reused key,
  a new item's id another roadmap holds, a race on `pk_roadmap_items`), and, for
  `STY-154` to map (D7):
  - `ScratchVersionConflictError` → `409 scratch.version_conflict`;
  - `RoadmapSaveConflictError.conflicts: SaveConflicts` → `409 roadmap.conflict`:
    `roadmap_conflicts` (`RoadmapFieldConflict(field, current)`), `item_conflicts`
    (`SaveItemConflict(item_id, field, current)`, `current` a tuple of `RoadmapTag` by name
    for `tagIds`, of ids by id for `organisationIds`, else English text, a placement or
    `None`), `order_conflicts` (`OrderConflict(placement, current)` of
    `OrderConflictItem(item_id, title)`), `removal_conflicts`
    (`SaveRemovalConflict(item_id, current: RoadmapItemEntry)`) and `missing_item_ids`;
  - `ChoicesNotListedError.unlisted: UnlistedChoices` → `409 roadmap.choice_not_listed`:
    `fields` (`"familyId"`, `"categoryId"`) and `items`
    (`UnlistedItemChoices(item_id, tag_ids, organisation_ids)`, each sorted, an item only
    when either is non-empty).
- A `PUT …/scratch` replacing a scratch during a save does not wait on the save's roadmap
  lock (its update changes no key, so no foreign-key lock meets the locked roadmap row); a
  first `PUT` of a scratch does, behind the save.

### Scenario evidence

| Scenario                                                       | Held by (`apps/api/tests/integration/test_roadmap_save.py` unless named)                                                                                                                             |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 `404`/`403` before the lock                                 | `test_a_roadmap_missing_retired_or_not_the_caller_s_is_refused_before_its_lock` (unknown, retired, Viewer, unassigned and ended leads)                                                               |
| S1 `404`/`403` under the lock                                  | `test_a_roadmap_retired_or_unassigned_before_the_lock_is_refused_under_it` (committed between the check and the open)                                                                                |
| S1 replay before the scratch, `404`/`403` on replay, key reuse | `test_a_replay_answers_after_the_scratch_is_gone_until_the_caller_loses_the_roadmap`                                                                                                                 |
| S1 `scratchVersion` missing or mismatched; two-tab ABA         | `test_a_scratch_missing_or_at_another_version_is_refused_writing_nothing`, `test_a_stale_tab_s_version_is_refused_after_another_tab_saved_and_wrote_anew`                                            |
| S1 scratch parsed again; details bound; UTC+14                 | `test_a_scratch_the_save_cannot_read_is_refused_as_one_to_write_again`; `tests/test_scratch_payload.py::test_a_stored_scratch_reads_back_as_the_merge_takes_it`                                      |
| S1 convergent no-op                                            | `test_a_save_the_draft_holds_already_keeps_no_change_set_and_deletes_the_scratch`, `test_a_converged_save_leaves_a_scratch_written_meanwhile`                                                        |
| S2 `TM-40` indistinguishable, before domain checks; race       | `test_a_new_item_id_held_elsewhere_answers_alike_in_either_tenant_before_any_other_check`, `test_a_new_item_id_another_tenant_takes_while_saving_answers_as_one_held_before`                         |
| S2 an id on this roadmap passes                                | `test_a_new_item_id_this_roadmap_holds_is_saved_already`                                                                                                                                             |
| S2 the routine                                                 | `test_the_item_id_check_answers_yes_or_no_only_under_the_roadmap_s_open_change_set`; `test_schema_and_privileges.py` (closed list, owner, grants, `search_path`); `test_plpgsql_check.py`            |
| S2 newly chosen refused; retained retired kept; `FOR SHARE`    | `test_a_newly_chosen_entry_not_listed_refuses_the_whole_save`, `test_entries_retired_since_they_were_chosen_are_kept_by_a_save`, `test_a_save_holds_every_entry_it_newly_chooses_against_retirement` |
| S3 clean apply, v2 snapshot, summaries, scratch deleted        | `test_a_save_writes_its_merge_in_one_change_set_and_deletes_the_scratch`                                                                                                                             |
| S3 paired `*_cy` clearing                                      | `test_clearing_an_optional_english_field_clears_its_welsh_and_editing_it_keeps_it` (all 7 columns, and an edit keeping Welsh)                                                                        |
| S3 a scratch written mid-save                                  | `test_a_scratch_written_while_saving_stays_and_refuses_the_save`                                                                                                                                     |
| S3/S4 all 5 conflict categories, server values only            | `test_a_save_in_conflict_with_a_co_lead_s_writes_nothing_and_answers_the_draft_s_values`                                                                                                             |
| S4 concurrent co-leads, apart and overlapping                  | `test_co_leads_saving_at_once_queue_on_the_roadmap_and_merge_or_refuse`                                                                                                                              |
