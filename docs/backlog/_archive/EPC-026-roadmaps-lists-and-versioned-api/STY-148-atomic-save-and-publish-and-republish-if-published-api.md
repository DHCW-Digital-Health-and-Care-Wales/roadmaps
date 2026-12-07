# STY-148: Atomic save-and-publish and republish-if-published API

- **Status**: Done
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-141](STY-141-publish-and-unpublish-roadmap-api.md) (hard, Done), [STY-154](STY-154-post-roadmap-save-route-conflict-contract-and-authz.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §History, §Publication; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — two-change-set atomic transaction (`'save'` + `'publish'`), lock-checked republish-if-published mode and deadlock-free concurrency proofs
- **Delivered**: _(PR link in merge history)_

## Summary

Completes the transactional roadmap write API with atomic save-and-publish — two change sets (`'save'` then `'publish'`) sharing a `batch_ref` in one PostgreSQL transaction per `ADR-015` Option 26 — through a dedicated `POST /roadmaps/{roadmapId}/save-and-publish` endpoint (`roadmaps:publish`) and an optional `republishIfPublished` flag on `POST /roadmaps/{roadmapId}/save`. Checking `publications` under the roadmap lock prevents editing a published roadmap from accidentally republishing one a co-lead just unpublished, while explicit "Save and publish" always saves and publishes atomically. Proves atomic rollback and deadlock-free concurrency between list writes and roadmap saves against real PostgreSQL.

## Scope

API route and request models in `routes/roadmaps.py`, shared internal `PublishMode` helper in `services/roadmap_save.py` / `services/roadmaps.py`, regenerated `apps/api/openapi.json` and `packages/api-types/`, `CALL_SPECS` / role-by-route authorisation matrix in `tests/integration/test_authorisation.py`, and real-PostgreSQL atomicity and deadlock-freedom proofs. Keeps existing `POST /publish` bodyless and `RoadmapResponse` unchanged (D2, R1 Q6a). No editor wiring (`STY-149`, `STY-150`).

## Acceptance criteria

### S1: Dedicated `POST /save-and-publish` and `republishIfPublished` on `POST /save` (D1, D3, D4, R1 Q5a, R2 Q5a)

**Given** an Admin or actively assigned Product Lead calling `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` (`tenant_member()`, `{ scratchVersion: UUID, republishIfPublished?: bool = false }`) or `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save-and-publish` (`tenant_permission(Permission.ROADMAPS_PUBLISH)`, `{ scratchVersion: UUID }`)
**When** executed through one shared internal save service helper (`PublishMode`: `NONE`, `IF_PUBLISHED`, `ALWAYS`)
**Then**:

- Both routes enforce missing/retired `404 request.not_found` and `can_edit_roadmap()` `403 authz.forbidden` before and under the roadmap lock, and `request_hash` binds the operation and mode (`{"op": "roadmap.save", "roadmapId": ..., "scratchVersion": ..., "republishIfPublished": ...}` vs `{"op": "roadmap.save_and_publish", "roadmapId": ..., "scratchVersion": ...}`) so one `Idempotency-Key` cannot replay across routes or modes
- **Lock, replay and tenant-wide key reservation (D4)**: on `POST /save-and-publish`, acquire the roadmap row lock (`SELECT … FROM roadmaps … FOR UPDATE`) first so concurrent replays serialise behind any in-flight original, re-verify `is_active` (`404`) and `can_edit_roadmap()` (`403`), and check `change_sets` for `(tenant_id, idempotency_key = str(key))`:
  - if found with matching `(scope_id = roadmap_id, kind IN ('save', 'publish'), actor_person_id, request_hash = hashed)` → exact replay returning `200 OK` with current `RoadmapResponse`
  - if found with any mismatch → refuse `409 request.idempotency_conflict`
  - if absent → open `'save'` inside a transaction `SAVEPOINT` under bare `str(key)` so the outer `FOR UPDATE` roadmap lock stays held if the savepoint rolls back
- In **`ALWAYS` mode (`POST /save-and-publish`)**:
  - When effective draft changes exist: applies and signs off `'save'` under bare `str(key)` (`request_hash = hashed`, `batch_ref = uuid7()`), releases the savepoint, then in the **same PostgreSQL transaction** opens and signs off `'publish'` under `f"{key}:publish"` (same `request_hash` and `batch_ref`, ending any older active publication first using `greatest(clock_timestamp(), published_at)` and pinning the latest snapshot), deletes the caller's scratch, commits once, and returns `200 OK` with `RoadmapResponse` (`published: true`)
  - When draft edits converge to a no-op (`0` effective draft changes) and the roadmap is unpublished (or published at an older snapshot): rolls back to the `SAVEPOINT` (discarding the unused `'save'` open and revision bump while keeping the outer `FOR UPDATE` lock), opens and signs off `'publish'` under **bare `str(key)`** (`request_hash = hashed`, reserving the caller's original key tenant-wide so neither `POST /save` nor any other write route can reuse `key`), deletes the scratch conditionally on `version`, commits, and returns `200 OK` (`published: true`)
  - When draft edits converge AND the roadmap is already published at its latest snapshot: rolls back with zero change sets committed, deletes the scratch conditionally on `version` in a clean commit, and returns `200 OK` (and a later retry with the same key is judged afresh, answering `409 scratch.version_conflict` once the scratch is deleted)
- In **`IF_PUBLISHED` mode (`POST /save` with `republishIfPublished: true`)**:
  - Under the roadmap lock, checks `PublicationsRepository.active()`:
    - If an active publication exists and the caller lacks `Permission.ROADMAPS_PUBLISH`: rolls back, writes **nothing** (does not partially save without republishing), leaves the scratch intact, and returns `403 authz.forbidden`
    - If an active publication exists and the caller holds `Permission.ROADMAPS_PUBLISH`: runs `'save'` + `'publish'` atomically in one transaction sharing `batch_ref` (`f"{key}:publish"`), deletes the scratch, and returns `200 OK` (`published: true`)
    - If no active publication exists (e.g. a co-lead unpublished the roadmap concurrently): commits `'save'` alone (never republishing), deletes the scratch, and returns `200 OK` (`published: false`)
- On any `409 scratch.version_conflict`, `409 roadmap.choice_not_listed`, `409 roadmap.conflict`, or error during `'publish'`: rolls back the **entire** transaction (neither `'save'` nor `'publish'` commits, scratch stays intact)
- Exact `Idempotency-Key` replay on either route (including after a convergent-save `POST /save-and-publish`) succeeds even after scratch deletion and returns `200 OK` with current `RoadmapResponse` (re-checking `is_active` `404` and edit/publish rights `403`)

### S2: Atomic rollback and deadlock-free concurrency proofs against real PostgreSQL (`ADR-015` _What enforces this_)

**Given** real PostgreSQL 18 with multiple concurrent connections as `roadmaps_app`
**When** the concurrency and atomicity proofs run
**Then**:

- **Atomic two-change-set proof**: proves `'save'` + `'publish'` share one `batch_ref`, commit together in one transaction, and if `'publish'` fails after `'save'` signed off, **both** change sets, the snapshot, item writes and scratch deletion roll back completely
- **Deadlock-freedom proof**: proves a concurrent `'lists'` write (e.g. `PATCH /families/{id}` or `POST /tags`) and a concurrent `POST /save` / `POST /save-and-publish` touching those list rows complete without deadlock (honouring `ADR-015` lock ordering)

### S3: Authorisation matrix, existing `POST /publish` preserved, and OpenAPI regenerated (D2, R1 Q6a)

**Given** `POST /save-and-publish` and `republishIfPublished` on `POST /save`
**When** `test_authorisation.py` and `pnpm api:contract` run
**Then**:

- `POST /save-and-publish` is registered in `CALL_SPECS` under `tenant_permission(Permission.ROADMAPS_PUBLISH)` (automatically proving `Viewer` `403`, cross-tenant `404` zero-write, plus explicit tests for unassigned Product Lead `403`, retired roadmap `404`, and a custom/restricted role lacking `roadmaps:publish` getting `403` with nothing written on `republishIfPublished: true` against a published roadmap)
- Existing `POST /publish` stays bodyless and `RoadmapResponse` stays unchanged (D2, R1 Q6a)
- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed with zero new `ErrorCode` values; `pnpm api:openapi:check`, `pnpm api-types:check` and the editor validation gate pass cleanly

## Tests

- Real-PostgreSQL integration tests (`apps/api/tests/integration/test_save_and_publish.py`): unconditional `POST /save-and-publish` on unpublished and already-published roadmaps (verifying `'save'` + `'publish'` share `batch_ref`, `f"{key}:publish"`, active publication pins new snapshot, scratch deleted), convergent-save + publish (rolls back `'save'` savepoint and publishes under bare `str(key)` without empty `'save'`, followed by an exact `Idempotency-Key` replay returning `200 OK` with `published: true`, AND reusing `key` on `POST /save` or another write route like `POST /tags`/`POST /families` refusing with `409 request.idempotency_conflict` and zero writes), full no-op (zero change sets, conditional scratch delete on `version`), `republishIfPublished: true` on published roadmap (saves + republishes) vs concurrently unpublished roadmap (saves without republishing) vs caller lacking `roadmaps:publish` on published roadmap (`403`, zero writes), atomic rollback proof when `'publish'` step fails after `'save'` sign-off, exact `Idempotency-Key` replay on both routes and cross-route key reuse (`409 request.idempotency_conflict`), and two-connection concurrent list-write + roadmap-save deadlock-freedom proof.
- `test_authorisation.py`: `CALL_SPECS`, role-by-route matrix, same-origin/person-assertion and cross-tenant 404 zero-write sweeps.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): include a server-side "republish only if currently published" mode decided under the roadmap lock so `publishRoadmapChanges` never clobbers a co-lead's concurrent unpublish.
- **D2** (owner, 2026-12-05, `STY-141` grilling R1 Q5a, with Opus): settle during `STY-147`/`STY-148` grilling whether `POST /publish` gains an optional content-snapshot precondition (keyed on the latest content snapshot, never raw `roadmaps.revision`) and whether `RoadmapResponse` needs `publishedRevision` / `hasUnpublishedChanges` once saves can leave a draft ahead of the active publication.
- **D3** (owner, 2026-12-06, grilling R1 Q5a, Q6a & R2 Q5a, with Opus; settles D2): keep existing `POST /publish` bodyless and `RoadmapResponse` unchanged in parity (deferring any content-snapshot publish precondition and `publishedRevision`/`hasUnpublishedChanges` to post-parity shared-draft UX); expose two routes sharing one internal `PublishMode` helper (`POST /save` with `tenant_member()` and optional `republishIfPublished: bool = false`, refusing `403` with nothing written if published and caller lacks `roadmaps:publish`; and dedicated `POST /save-and-publish` declaring `tenant_permission(Permission.ROADMAPS_PUBLISH)`), binding `"op"` and mode in `request_hash`.
- **D4** (agent, 2026-12-06, Round 1 & Round 2 review): on `POST /save-and-publish`, take `SELECT … FROM roadmaps … FOR UPDATE` first, check `(tenant_id, idempotency_key = str(key))` for an exact `'save'` or `'publish'` replay (refusing any mismatch with `409 request.idempotency_conflict`), and wrap `'save'` in a `SAVEPOINT` so a convergent-save publish rolls back the savepoint (keeping the roadmap lock) and stores `'publish'` under bare `str(key)` — both replaying cleanly without `open_roadmap_change_set_internal`'s kind mismatch and reserving `key` tenant-wide across `POST /save` and every other write route. Residual note on `republishIfPublished`: the `403` prevents silent partial saves from that mode, while plain `POST /save` (`republishIfPublished: false`) intentionally saves drafts without publishing; this is safe under all v1 shipped roles (both `Admin` and `Product Lead` hold `roadmaps:publish`, and custom roles do not exist yet, `ADR-019`), and shipping `hasUnpublishedChanges`/`publishedRevision` plus the `POST /publish` content-snapshot precondition is a prerequisite of introducing any custom role holding edit without publish.

## Starting point

- Audited at `1af5178b`:
  - `services/roadmaps.py:280-321` (`_create`) shows the exact multi-change-set `batch_ref = uuid7()` and `f"{key}:<second>"` derived idempotency-key pattern in one transaction.
  - `services/roadmaps.py:339-347` (`publish_roadmap`) shows ending an older active publication with `greatest(clock_timestamp(), published_at)` before inserting the new active publication pinning `latest_snapshot_id()`.
  - `0011_publications.sql` allows opening a second `'roadmap'` change set in the same transaction once the first (`'save'`) has been signed off.

## Out of scope

- Editor wiring (`STY-149` for `publishRoadmapChanges`, `STY-150` for `setRoadmapPublished` with changes).
- `POST /publish` content-snapshot precondition and `RoadmapResponse` `publishedRevision`/`hasUnpublishedChanges` (deferred to post-parity shared-draft UX, D2).
- Cross-roadmap "Save all" (`ADR-015` Option 30).

## Delivery

### Departures

- **Every save locks the roadmap before its key is looked up** (agent, S1, D4): D4 set
  the lock-first replay check for `POST /save-and-publish`; `republishIfPublished` can
  publish under the bare key too, so `POST /save` takes the same path in every mode.
  `edit_rights.lock_editable` refuses, locks and refuses again, its lock
  (`RoadmapsRepository.lock`) taking the roadmap's change-set queue before its row
  `FOR UPDATE`, in the open's own order, since a writer locking the row alone first waits
  in a cycle with one opening; `ChangeSetRepository.keyed` then reads the key
  tenant-wide. `open_editable_change` stays for publish and unpublish.
- **`IF_PUBLISHED` publishes as `ALWAYS` does when the roadmap is published** (agent, S1):
  a convergent save of a roadmap published at an older snapshot publishes under the bare
  key, and one published at its latest keeps nothing, as `ALWAYS`'s scenarios set.
- **A replay that published needs `roadmaps:publish`** (agent, S1): a replay whose key
  holds a `'publish'` (under the key or `<key>:publish`) answers `403 authz.forbidden` to
  a caller without the permission; one that saved alone does not ask for it.
- **A converged publication deletes the scratch as a converged save does** (agent, S1):
  by its version, so a scratch written meanwhile stays and the publication commits.
- **`republishIfPublished` takes a JSON boolean alone** (agent, S1): `StrictBool`, so
  `"true"` answers `422`; `POST /save`'s request hash now names it, `false` included,
  before any client sends `POST /save` (`STY-149`).
- **Test homes** (agent, routine path): the service's scenarios are in
  `test_save_and_publish.py`, the routes' wiring beside `STY-154`'s in
  `test_roadmap_save_api.py`, the lock's order in `test_roadmaps_repository.py` and the
  custom role's refusal in `test_authorisation.py`; `as_caller` and `put_scratch` moved
  into `tests/roadmap_saves.py`, and `support.poll_until` holds the one poll interval
  `wait_until_serving` had.

### Contract for dependents

- `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/save` (`tenant_member()`) takes
  `{ scratchVersion: UUID, republishIfPublished?: boolean = false }`. With `true`, a
  roadmap published when the save holds its lock is republished in the same transaction
  (`published: true`), and a caller without `roadmaps:publish` is refused
  `403 authz.forbidden` with nothing written and the scratch kept; an unpublished one is
  saved alone (`published: false`).
- `POST …/roadmaps/{roadmapId}/save-and-publish` (`roadmaps:publish`, `Idempotency-Key`
  UUID, `{ scratchVersion: UUID }`, no other key) answers `200` with `RoadmapResponse`,
  `published: true`, and refuses as `POST /save` does, nothing saved or published. No new
  `ErrorCode`; `POST /publish` and `RoadmapResponse` are unchanged.
- A key is one call's on one route and mode: `'save'` under the key and `'publish'` under
  `<key>:publish`, sharing `batch_ref`, or a convergent save's `'publish'` under the key; a
  replay answers the roadmap as it is now, and the key on any other call, route or mode
  answers `409 request.idempotency_conflict`.
- A call whose save converges on a roadmap published at its latest snapshot already keeps
  no change set, as a converged save does (`STY-147` S1): its retry, even one sent while
  it runs, finds no scratch and answers `409 scratch.version_conflict`, so a lost-answer
  helper (`STY-150`) reads the roadmap then rather than expecting a replay.
- `RoadmapSaveService.save_roadmap(..., publish=PublishMode.NONE | IF_PUBLISHED | ALWAYS)`,
  `edit_rights.lock_editable`, `RoadmapsRepository.lock`, `ChangeSetRepository.keyed` and
  `services/roadmaps.publish_latest`, which ends any older publication and pins the latest
  snapshot for `POST /publish` and a save alike.
- Tests: `tests/roadmap_saves.py`'s `as_caller`, `put_scratch` and the shipped roles'
  permissions; `support.poll_until`; `test_authorisation.py`'s `ROADMAP_A_PUBLISHING_ID`,
  whose Admin's and Product Lead's scratches `POST /save-and-publish` saves once each.

### Scenario evidence

| Scenario                                                              | Held by (`apps/api/tests/integration/test_save_and_publish.py` unless named)                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 `ALWAYS` with changes, one batch, older publication ended          | `test_save_and_publish_saves_then_publishes_the_new_snapshot_in_one_batch` (unpublished, published)                                                                                                                                                                                                                                           |
| S1 convergent `ALWAYS` under the bare key, replay                     | `test_a_converged_save_and_publish_publishes_under_its_own_key` (unpublished, published at an older snapshot)                                                                                                                                                                                                                                 |
| S1 convergent keeps the roadmap locked through the savepoint          | `test_a_converged_save_and_publish_holds_the_roadmap_until_it_has_published`                                                                                                                                                                                                                                                                  |
| S1 the key reserved tenant-wide                                       | `test_a_key_a_converged_save_and_publish_kept_is_refused_on_any_other_write` (`POST /save` in both modes, `POST /families`)                                                                                                                                                                                                                   |
| S1 convergent at the latest snapshot keeps nothing                    | `test_a_converged_save_and_publish_of_a_roadmap_published_at_its_latest_keeps_nothing`                                                                                                                                                                                                                                                        |
| S1 `IF_PUBLISHED` published, unpublished, unpublished before the lock | `test_republishing_if_published_republishes_only_a_published_roadmap`, `test_republishing_if_published_saves_alone_a_roadmap_unpublished_before_the_lock`                                                                                                                                                                                     |
| S1, S3 caller without `roadmaps:publish`                              | `test_republishing_if_published_without_the_right_to_publish_writes_nothing`; `test_authorisation.py` (`test_a_role_that_edits_but_may_not_publish_saves_nothing_it_must_republish`, a seeded custom role, `WRITE_COUNTS_SQL`)                                                                                                                |
| S1, S2 a failure or refusal after the save keeps neither              | `test_a_publish_failing_after_the_save_signed_off_keeps_neither`, `test_a_scratch_written_while_saving_and_publishing_refuses_both`                                                                                                                                                                                                           |
| S1 replay, key reuse across route, mode, version and person           | `test_a_replay_answers_the_roadmap_now_and_the_key_is_refused_for_any_other_call`; `test_roadmap_save_api.py` (`test_save_and_publish_answers_the_roadmap_published_and_a_replay_answers_it_again`)                                                                                                                                           |
| S1 replay re-checks publish, edit and active                          | `test_a_replay_is_refused_once_the_caller_may_no_longer_make_it`, `test_a_replay_of_a_save_that_did_not_republish_needs_no_right_to_publish`                                                                                                                                                                                                  |
| S1 `404`/`403` before and under the lock                              | `test_roadmap_save.py` (`…_refused_before_its_lock`, `…_refused_under_it`, the hook now on the lock's statement); `test_roadmap_save_api.py` (`test_a_caller_who_may_not_save_or_a_roadmap_not_there_is_refused`); `POST /save-and-publish`'s role matrix in `test_authorisation.py`, its roadmap and assignment refusals at the service seam |
| S1 the routes' wire                                                   | `test_roadmap_save_api.py` (`test_a_save_republishes_a_published_roadmap_only_when_asked`, `test_save_and_publish_answers_a_save_s_refusals_as_a_save_does`, `test_save_and_publish_takes_no_republish_flag`, `…_refused_before_the_save[a republish no boolean]`)                                                                            |
| S2 deadlock freedom, both orders                                      | `test_a_list_write_and_a_save_and_publish_on_its_entries_complete_without_deadlock` (each started while the other holds its locks); `test_roadmaps_repository.py` (`test_locking_a_roadmap_queues_on_it_as_opening_its_change_set_does`)                                                                                                      |
| S3 matrix, sweeps                                                     | `test_authorisation.py` (`CALL_SPECS` entry under `roadmaps:publish`, `edits_roadmap`, `ROADMAP_A_PUBLISHING_ID` scratches)                                                                                                                                                                                                                   |
| S3 OpenAPI and `@roadmaps/api-types`                                  | `pnpm api:contract`; `pnpm api:openapi:check`, `pnpm api-types:check`                                                                                                                                                                                                                                                                         |
| S1–S3 test first                                                      | the new tests ran red before the code: `PublishMode` not importable, both routes `404`/`405`, `RoadmapsRepository.lock` missing                                                                                                                                                                                                               |
| S1, S2 breaks shown red, restored                                     | the lock without its queue fails the lock-order test; a replay not re-checking publish fails both replay-refusal cases; `IF_PUBLISHED` always publishing fails four; a whole rollback for the savepoint's fails the lock-held test (`[True, False]`)                                                                                          |
