# STY-148: Atomic save-and-publish and republish-if-published API

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3, with Opus); `STY-141` and `STY-154` done; ready to select
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-141](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-141-publish-and-unpublish-roadmap-api.md) (hard, Done), [STY-154](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-154-post-roadmap-save-route-conflict-contract-and-authz.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §History, §Publication; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Opus — two-change-set atomic transaction (`'save'` + `'publish'`), lock-checked republish-if-published mode and deadlock-free concurrency proofs
- **Delivered**: _(add on delivery)_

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
