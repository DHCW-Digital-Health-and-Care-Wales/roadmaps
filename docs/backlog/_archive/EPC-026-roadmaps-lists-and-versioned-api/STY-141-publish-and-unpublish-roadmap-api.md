# STY-141: Publish and unpublish roadmap API

- **Status**: Done — bodyless `POST …/publish` and `…/unpublish` behind `roadmaps:publish` and the edit-right check, convergent no-ops, idempotent replay and shared idempotency conflicts
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-140](STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md) (hard, Done), [STY-137](STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md) (hard, Done)
- **Binding ADRs**: ADR-015 §History, §Publication, §STY-130 and STY-132 amendments; ADR-017 §Errors, §The contract with the editor, §STY-130 and STY-132 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — two bodyless idempotent roadmap state routes reusing `STY-137`'s edit-right check, shared idempotency conflict extraction, OpenAPI regeneration and role-by-route matrix
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/465

## Summary

Adds bodyless `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish` and `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/unpublish` so Admins and assigned Product Leads can publish a roadmap's latest snapshot or unpublish its active publication without modifying its draft content. Both routes declare `roadmaps:publish`, require `Idempotency-Key`, enforce `STY-137`'s shared edit-right check (refusing missing/retired roadmaps with `404` and unassigned Product Leads with `403`), treat already-published-at-latest-snapshot and already-unpublished calls as convergent no-ops (`200 OK`, no empty change set), and regenerate the OpenAPI contract with zero new error codes.

## Scope

API repositories (`repositories/publications.py` or `repositories/roadmaps.py` for active publication lookup/end/insert and latest snapshot lookup, `repositories/change_set.py` widening `PersonRoadmapChangeKind` to include `"publish"` and `"unpublish"`), shared idempotency conflict-code extraction in `services/unique_violations.py` (`EPC-026` delivery notes), `services/roadmaps.py` (`publish_roadmap` / `unpublish_roadmap`), `routes/roadmaps.py`, regenerated `apps/api/openapi.json` and `packages/api-types/`, `CALL_SPECS` and `WRITE_COUNTS_SQL` in `tests/integration/test_authorisation.py`, broadening `ADR-015` and `ADR-017`'s convergent no-op amendment wording to cover state-only `POST /publish` and `POST /unpublish`, and real-PostgreSQL integration tests. No editor wiring (`STY-142`) and no save-coupled publish (`STY-148`).

## Acceptance criteria

### S1: Bodyless `POST /publish` pins the roadmap's latest snapshot or supersedes an older publication (D1, R1 Q5a, Q6a)

**Given** an Admin (`roadmaps:edit-any` + `roadmaps:publish`) or an actively assigned Product Lead (`roadmaps:edit` + `roadmaps:publish`) calling `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish` with a valid `Idempotency-Key` UUID header and no request body
**When** the roadmap exists and is active (`retired_at IS NULL`)
**Then**:

- The route (declaring `tenant_permission(Permission.ROADMAPS_PUBLISH)`) returns `200 OK` with `Cache-Control: no-store` and `RoadmapResponse` (`published: true`, updated `revision`, current `canEdit`/`canPublish`)
- When the roadmap has no active publication: opens a `'publish'` change set (locking the roadmap), inserts an active `publications` row pinning the roadmap's latest snapshot (highest `change_sets.revision` among `'roadmap'` snapshots for `(tenant_id, roadmap_id)`), signs off and commits
- When the roadmap has an active publication pinning an **older** snapshot (a newer draft snapshot exists): under the roadmap lock, ends the previous active `publications` row (`ended_at = func.greatest(func.clock_timestamp(), Publication.published_at)` so a transaction that started before a concurrent publish never violates `ended_at >= published_at`, `ended_by_change_set_id = opened.change_set_id`) **before** inserting the new active row pinning the latest snapshot (respecting the partial unique index), signs off and commits
- When the roadmap's active publication **already** pins the latest snapshot (checked under the roadmap lock **after** `open_roadmap_change_set`): rolls back without committing an empty change set or advancing `roadmaps.revision`, and returns `200 OK` with the current `RoadmapResponse` (convergent no-op, matching `STY-132` D3)

### S2: Bodyless `POST /unpublish` ends the active publication or converges cleanly (D1, R1 Q5a, Q6a)

**Given** an Admin or actively assigned Product Lead calling `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/unpublish` with a valid `Idempotency-Key` UUID header and no request body
**When** the roadmap exists and is active (`retired_at IS NULL`)
**Then**:

- The route (declaring `tenant_permission(Permission.ROADMAPS_PUBLISH)`) returns `200 OK` with `Cache-Control: no-store` and `RoadmapResponse` (`published: false`, updated `revision`, current `canEdit`/`canPublish`)
- When an active publication exists: opens an `'unpublish'` change set, ends the active `publications` row (`ended_at = func.greatest(func.clock_timestamp(), Publication.published_at)` so a transaction that started before a concurrent publish never violates `ended_at >= published_at`, `ended_by_change_set_id = opened.change_set_id`), signs off and commits
- When no active publication exists (checked under the roadmap lock **after** `open_roadmap_change_set`): rolls back without committing an empty change set or advancing `roadmaps.revision`, and returns `200 OK` with the current `RoadmapResponse` (convergent no-op)

### S3: Idempotent replay, key misuse, refusal order and authorisation matrix (D1, R1 Q6a)

**Given** `POST /roadmaps/{roadmapId}/publish` and `POST /roadmaps/{roadmapId}/unpublish`
**When** called with replays, reused keys, retired/missing roadmaps, or across roles and tenants
**Then**:

- Request hash binds operation and roadmap (`{"op": "roadmap.publish", "roadmapId": str(roadmap_id)}` / `{"op": "roadmap.unpublish", "roadmapId": str(roadmap_id)}`)
- Pre-lock and post-lock check order:
  1. Route policy `tenant_permission(Permission.ROADMAPS_PUBLISH)` refuses anonymous (`401`), non-member/ended member (`404`) and `Viewer` (`403`)
  2. Service checks roadmap exists and `retired_at IS NULL` (`404 request.not_found`, uniform for missing and retired so unassigned leads gain no retirement oracle) and `can_edit_roadmap()` (`403 authz.forbidden`) **before** `open_roadmap_change_set` (preventing `P0001` on unknown UUIDs and preventing key probing/locking by unassigned leads), and re-verifies `retired_at IS NULL` and `can_edit_roadmap()` **under the roadmap lock** after `open` (catching concurrent retirement or unassignment)
- Exact `Idempotency-Key` replay on a committed `'publish'` or `'unpublish'` change set returns `200 OK` with the roadmap's current `RoadmapResponse` (still refusing with `404` if the roadmap has since been retired and `403` if the caller has since lost edit rights, matching `PATCH /families/{id}`)
- Reusing an `Idempotency-Key` across publish vs unpublish, across roadmaps, or across actors returns `409 request.idempotency_conflict` via shared idempotency conflict mappings extracted into `services/unique_violations.py` (`EPC-026` delivery notes); a convergent no-op stores no change set so a subsequent call with the same key is judged afresh
- Missing or non-UUID `Idempotency-Key` answers `422 request.invalid`; non-JSON `Content-Type` or non-zero body without JSON answers `415 request.unsupported_media_type` (`authz/guards.py`)
- Both routes are registered in `CALL_SPECS` (with `authz_data` assigning `lead_a` to the matrix roadmap, plus explicit tests proving an unassigned `Product Lead` and an ended-assignment `Product Lead` get `403` on active roadmaps and `404` on retired/unknown roadmaps), `publications` joins `WRITE_COUNTS_SQL` for the cross-tenant zero-write proof, and `check_permissions.py` passes

### S4: OpenAPI contract regenerated with zero new error codes

**Given** the two new routes on `routes/roadmaps.py`
**When** `pnpm api:contract` runs
**Then**:

- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed with zero new `ErrorCode` values (`apps/editor/src/infrastructure/roadmaps-api/api-error.ts` stays green)
- `pnpm api:openapi:check`, `pnpm api-types:check`, and the editor typecheck/test gate pass cleanly

## Tests

- Real-PostgreSQL route tests (`apps/api/tests/integration/test_publications_api.py` or `test_roadmaps_api.py`): publish unpublished roadmap, unpublish published roadmap, supersede older active publication after a newer saved snapshot (verifying old row ended and new row active), two-connection concurrency test where unpublish (and superseding publish) starts its transaction before a concurrent publish commits and then acquires the roadmap lock (verifying `GREATEST(clock_timestamp(), published_at)` succeeds with `200 OK` rather than failing `ended_at >= published_at`), convergent no-op on already-published-at-latest-snapshot and already-unpublished (verifying zero new change sets and unchanged revision), exact `Idempotency-Key` replay (active, post-retirement `404`, post-unassignment `403`), key reuse across publish/unpublish/roadmap/actor (`409 request.idempotency_conflict`), missing/retired roadmap `404` (including Admin and assigned Lead on retired), unassigned/ended-assignment `Product Lead` `403` on active and `404` on retired, `Viewer` `403`, cross-tenant `404`, and missing/invalid `Idempotency-Key` `422`.
- `test_authorisation.py`: `CALL_SPECS` entries for both routes (with `lead_a` assigned to the matrix roadmap), role-by-route matrix, same-origin and person-assertion sweeps, and cross-tenant 404 zero-write sweep (including `publications` in `WRITE_COUNTS_SQL`).
- Contract & editor checks: `pnpm api:openapi:check`, `pnpm api-types:check`, and editor validation gate (`validation.md` API contract row).

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): declare `tenant_permission(Permission.ROADMAPS_PUBLISH)` on both routes and invoke `STY-137`'s shared edit-right check in the service, matching `ADR-019` _Enforcement_.
- **D2** (owner, 2026-12-05, grilling R1 Q5a, with Opus): keep `POST /publish` and `POST /unpublish` bodyless (`200 OK` with `RoadmapResponse`), deferring any stale-draft content-snapshot precondition to `STY-147`/`STY-148` grilling (noting any future precondition must key on the latest content snapshot rather than raw `roadmaps.revision`, which publish/unpublish themselves advance).
- **D3** (owner, 2026-12-05, grilling R1 Q6a, with Opus): treat already-published-at-latest-snapshot and already-unpublished calls as convergent no-ops checked under the roadmap lock after `open` (rolling back with no change set, `200 OK`, matching `STY-132` D3); refuse both missing and retired roadmaps with uniform `404 request.not_found` (even for callers whose reads return `200`, recorded in `EPC-026/delivery-notes.md`) and unassigned leads with `403 authz.forbidden`, checked both before and under the lock; extract shared idempotency conflict entries into `services/unique_violations.py`.

## Starting point

- Audited at `6cacc719`:
  - `apps/api/src/roadmaps_api/authz/guards.py:35-57` already supports bodyless `POST` routes (allowing omitted `Content-Type` when `Transfer-Encoding` is absent and `Content-Length` is absent or `"0"`).
  - `apps/api/src/roadmaps_api/services/unique_violations.py` already holds `answering_conflicts`; `ROADMAP_CONFLICTS` (`services/roadmaps.py:114`) and `FAMILY_CONFLICTS` (`services/families.py:117`) both repeat `None` and `"uq_change_sets_tenant_id_idempotency_key"` → `ErrorCode.IDEMPOTENCY_CONFLICT` — extract a shared constant (`IDEMPOTENCY_CONFLICTS`) here per `EPC-026` delivery notes.
  - `apps/api/tests/integration/test_authorisation.py:741-775` tests `product_lead` (`authz_data.lead_a`) against every route whose declared policy `Product Lead` holds (`Permission.ROADMAPS_PUBLISH`), expecting `200`; seed an active roadmap in `authz_data` with `lead_a` assigned to it (and add `publications` to `WRITE_COUNTS_SQL`) while testing unassigned `Product Lead` `403` separately.
  - After `STY-140` (2026-12-06): `PersonRoadmapChangeKind` (`repositories/change_set.py`) already admits `"publish"` and `"unpublish"`; `RoadmapsRepository` reads return `ReadRoadmap(roadmap, published)`; `tools/seed/factories.py` holds `latest_roadmap_snapshot_id`, and `tests/seeding.py` `publish`.
  - When replacing an older active publication in `POST /publish`, always `UPDATE` (`ended_at`, `ended_by_change_set_id`) and flush the previous row **before** `INSERT`ing the new active row, because `uq_publications_tenant_id_roadmap_id_active` is checked row-by-row.

## Out of scope

- Editor `ApiRoadmapRepository.setRoadmapPublished` wiring and tenant-scoped hook ([STY-142](../../EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md)).
- Atomic `save-and-publish`, lock-checked `republish_if_published`, and any future content-snapshot publish precondition or `publishedRevision`/`hasUnpublishedChanges` fields ([STY-148](../../EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md)).
- Public unauthenticated read API ([EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).

## Delivery

### Departures

- **One repository per roadmap's publications, one test file for both routes** (agent,
  routine path): `repositories/publications.py`'s
  `PublicationsRepository(session, tenant_id, roadmap_id)` reads the active publication
  and the latest roadmap snapshot, ends a publication and adds one; the route tests are
  `apps/api/tests/integration/test_publish_roadmap.py`.
- **The service asks whether the roadmap is active without loading it** (agent, S3):
  `RoadmapsRepository.is_active` selects no `Roadmap`, so the re-check under the lock
  reads `retired_at` as the database holds it then, never from a roadmap the session
  loaded before the open; `test_roadmaps_repository.py` holds its cases.
- **No ORM flush between ending and adding** (agent, S1): both are Core statements, run in
  order as they are issued, so the older publication is ended before the new one is
  inserted with no flush to call.
- **A call already made answers from a read after the rollback** (agent, S1, S2, D3): the
  open has moved `roadmaps.revision` by the time the no-op is known, so the service rolls
  back first and answers the roadmap as it then is, with its unmoved revision.
- **Viewer and cross-tenant callers are the matrix's; the shared refusals run once**
  (agent, S3): a Viewer's `403` and another tenant's member's `404` come from the route
  policy, held by `test_authorisation.py`'s matrix and cross-tenant sweep; the media-type
  guard is `tests/test_route_policies.py`'s. The refusals both routes share are tested on
  `POST …/publish`, with one wiring test for `…/unpublish`.
- **A superseding publication can start before the one it ends** (agent): the concurrency
  test showed a new publication's `published_at` (its transaction's start) earlier than
  the one it superseded; recorded as `DEF-053` (`Needs triage`), since moving
  `published_at` needs a revision.

### Contract for dependents

- `POST /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/publish` and `…/unpublish`:
  bodyless, `Idempotency-Key` UUID header, `200 OK` with `RoadmapResponse` (also for a
  call already made and an exact replay, answering the roadmap as it is now). Refusals:
  `404 request.not_found` for a missing, retired or other tenant's roadmap, before
  `403 authz.forbidden` for a caller who may not edit it (a replay too), both before any
  key is looked up; `409 request.idempotency_conflict` for a key used by another call;
  `422 request.invalid` for a missing or malformed key; `415 request.unsupported_media_type`
  for a body that is not JSON. No new `ErrorCode`.
- `RoadmapsService.publish_roadmap` and `unpublish_roadmap` (`services/roadmaps.py`); a
  republish in another change set (`STY-148`) can reuse `PublicationsRepository`'s
  `active`, `latest_snapshot_id`, `end` and `publish`, ending before adding; any roadmap
  write can use `RoadmapsRepository.is_active` for its checks before and under the lock.
- `IDEMPOTENCY_CONFLICTS` (`services/unique_violations.py`): spread into a write's own
  conflict table (`ROADMAP_CONFLICTS`, `FAMILY_CONFLICTS`), or passed alone.
- Tests: `seeding.save`, `seeding.retire` (ending any active publication) and
  `seeding.unassign`; `support.before_first` commits another connection's write just
  before a request's first statement holding a given SQL fragment. In
  `test_authorisation.py`, `lead_a` is assigned to `ROADMAP_A_ID`, and `WRITE_COUNTS_SQL`
  counts publications, all and active.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `test_publish_roadmap.py` (`test_an_admin_publishes_a_roadmap_s_latest_snapshot_in_a_publish_change_set`, `test_publishing_after_a_newer_save_ends_the_older_publication_before_adding_its_own`, `test_a_publication_committed_after_the_request_began_is_ended_after_it_started[publish]`, `test_a_call_already_made_keeps_no_change_set_and_its_key_is_judged_afresh[publish-published]`)                                                                                                                                                                                                                                                                                                                                                                               |
| S2       | `test_publish_roadmap.py` (`test_an_assigned_lead_unpublishes_a_roadmap_ending_its_publication`, `test_a_publication_committed_after_the_request_began_is_ended_after_it_started[unpublish]`, `test_a_call_already_made_keeps_no_change_set_and_its_key_is_judged_afresh[unpublish-draft]`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S1–S3    | test first: `test_publish_roadmap.py` ran red (each route answered `404`) before the routes, service and repository existed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S1, S2   | break shown red, restored: ending at `now()` rather than `GREATEST(clock_timestamp(), published_at)` fails both concurrency cases on `ck_publications_ended_after_published`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| S3       | `test_publish_roadmap.py` (`test_an_exact_replay_writes_nothing_and_answers_the_roadmap_as_it_is_now`, `test_a_replay_on_a_roadmap_since_retired_answers_not_found`, `test_a_replay_by_a_lead_since_unassigned_answers_forbidden`, `test_a_key_reused_for_another_call_is_refused_and_nothing_is_kept`, `test_a_retired_or_missing_roadmap_answers_not_found_to_every_caller`, `test_a_lead_not_assigned_to_an_active_roadmap_is_forbidden_and_nothing_is_kept`, `test_unpublishing_refuses_as_publishing_does`, `test_a_lead_not_assigned_is_forbidden_before_any_key_is_looked_up`, `test_a_retirement_or_unassignment_committed_before_the_lock_is_seen_under_it`, `test_a_missing_or_malformed_idempotency_key_is_refused`, `test_a_malformed_roadmap_id_is_refused`) |
| S3       | breaks shown red, restored: dropping the re-check under the lock fails `test_a_retirement_or_unassignment_committed_before_the_lock_is_seen_under_it`; leaving the edit-right check to the lock alone fails `test_a_lead_not_assigned_is_forbidden_before_any_key_is_looked_up` (`409` for `403`); dropping the unpublish replay branch fails `test_an_exact_replay_writes_nothing_and_answers_the_roadmap_as_it_is_now[unpublish-published]`                                                                                                                                                                                                                                                                                                                             |
| S3       | `test_authorisation.py` (role-by-route matrix, same-origin and person sweeps, cross-tenant sweep counting publications); `test_unique_violations.py` (`IDEMPOTENCY_CONFLICTS`, and each write's table holding it); `tools/check_permissions.py` in `pnpm api:lint`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| S4       | `pnpm api:contract` regenerated `apps/api/openapi.json` and `packages/api-types/src/generated/` with no `ErrorCode` change; `pnpm api:openapi:check`, `pnpm api-types:check` and the editor's gate (PR)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
