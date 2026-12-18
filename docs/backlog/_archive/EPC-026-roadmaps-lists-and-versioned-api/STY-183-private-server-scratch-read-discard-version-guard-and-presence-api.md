# STY-183: Show the caller's private scratch presence on roadmap reads

- **Status**: Done — Caller-scoped `hasScratch` returned across all six roadmap responses and mapped into the editor's cached `Roadmap`
- **Type**: Feature
- **Area**: API + Domain + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-221 (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §STY-143 to STY-150 amendments, §STY-166
  amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and
  assigned leads may do, §Enforcement; ADR-020 §Validation
- **Suggested model**: Opus — caller-scoped presence on reads, writes and converged saves
- **Delivered**: _(PR link in merge history)_

## Summary

The editor can tell which roadmaps hold the signed-in member's private
edits, including after a Save with nothing new to write. Return `hasScratch`
on every roadmap response and carry it into the editor's cached roadmap for
STY-198. Do not change cards, navigation or Google Sheets behaviour here.

## Acceptance criteria

### S5: The caller can tell which active roadmaps hold their own private scratch

**Given** a tenant with multiple active roadmaps where Person A holds a scratch on Roadmap
1 and Person B holds a scratch on Roadmap 2
**When** Person A reads the tenant's roadmaps (or caller scratch presence, per Q5)
**Then** Person A sees scratch presence for Roadmap 1 only — never for Roadmap 2 — and a
Tenant Admin sees only their own scratches, never Person A's or Person B's
**And** a Viewer sees no scratches on any roadmap

### S6: Owner-only RLS, role-by-route matrix and cross-tenant isolation hold on PostgreSQL

**Given** the generated role-by-route authorisation matrix, cross-tenant sweep and
concurrent access-revocation race tests against real PostgreSQL 18
**When** `GET …/scratch`, `PUT …/scratch` (with `expectedVersion`) and `DELETE …/scratch`
run across Admin, assigned Product Lead, unassigned Product Lead, Viewer, ended member,
non-member and anonymous callers
**Then** every route enforces its declared policy, object-level edit check and owner-only
RLS; write routes (`PUT …/scratch` and `DELETE …/scratch`) hold the caller's edit right
`FOR SHARE`, while `GET …/scratch` stays strictly read-only (`begin_one_snapshot` /
`postgresql_readonly: True` with no row lock, per `ADR-015` _STY-166 amendments_); and
OpenAPI plus `packages/api-types` regenerate cleanly with existing parity editor calls
kept passing

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #2a, #3a, #6a & R2 #2a,
  #4a): support automatic background sync to private server scratch with `expectedVersion`
  stale-tab refusal (`ADR-015`), explicit `DELETE …/scratch`, private pending typed tag
  names stored in the scratch payload until Save (never mutating tenant `tags` or `'lists'`
  history during scratch sync), and tenant-wide caller scratch presence for list/sidebar
  cues.
- **D2** (owner, 2026-12-13, grilling R1 #1a, after consulting Opus): settles Q1/S1 →
  `GET …/scratch` returns `200 { "scratch": null }` when absent and
  `{ "scratch": { version, baseRevision, updatedAt, payload } }` when present (typed
  `ApiResponseModel` mirror, round-trip tested against `PutRoadmapScratchRequest`;
  `schema_version` internal), in read-only `begin_one_snapshot` + `refuse_unless_editable`
  (`404` before `403`, never `hold_edit_right`).
- **D3** (owner, 2026-12-13, grilling R1 #2a, after consulting Opus): refines S1/S4 →
  share one stored-scratch reader across `GET …/scratch`, `POST …/save` and
  `POST …/save-and-publish`; unreadable rows log `roadmap_scratch.unreadable` (`tenant_id`,
  `person_id`, `roadmap_id`, `reason` — adding `roadmap_id` to `logs.py`, never payload
  text) and answer `409 scratch.unreadable` (`params: {}`, mapped in `api-error.ts`) for
  safe `STY-186` Discard recovery. Amends `ADR-015`/`ADR-017` on delivery for the save
  refusal code.
- **D4** (owner, 2026-12-13, grilling R1 #3a, after consulting Opus): settles Q2/S2 →
  require `expectedVersion: UUID | null` immediately on `PUT …/scratch` (`null` =
  create-only via `INSERT … ON CONFLICT DO NOTHING`, `<uuid>` = update-only via
  `UPDATE … WHERE version = :expected_version`; omitted = `422`; mismatch =
  `409 scratch.version_conflict`, `params: {}`, version-generic detail). Keep parity
  `ApiRoadmapRepository.#saveScratch` green with a `DELETE`-then-`PUT null` shim inside
  its retry `try`. Amends `ADR-015` (Binding rules and _STY-143 to STY-150 amendments_) on
  delivery.
- **D5** (owner, 2026-12-13, grilling R1 #4a, after consulting Opus): settles Q3/S3 →
  `DELETE …/scratch` takes no `Idempotency-Key`, returns `200 { "status": "ok" }`, and
  takes optional `?expectedVersion=<uuid>` via strict `ApiRequestModel` (`Query()`):
  omitted converges `200` unconditionally (escape hatch from D3); provided deletes on match
  (`200`), converges `200` if absent, and refuses `409 scratch.version_conflict`
  (`params: {}`) on mismatch. Test both race orders with a Save that writes: `DELETE`
  committing after Save's read and before its conditional `delete(version)` rolls Save
  back `409`; Save's delete first lets Save commit and `DELETE` converge `200` (a
  converging Save's delete stays best-effort `200`).
- **D6** (owner, 2026-12-13, grilling R2 #5a, adopting Opus's design): settles Q4/S4 →
  keep `SCRATCH_SCHEMA_VERSION = 1` and add optional top-level
  `newTags: [{ id: UUID7, name: { en: TagNameValue, cy: TagNameValue | null } }]` (default
  `[]`, `max_length=SCRATCH_MAX_LINKS`, unique `id`, coarse case-insensitive unique
  `name.en` via `str.lower()`, with `POST /tags` authoritative via SQL
  `lower(btrim(name_en))`; extract shared `TagNameValue`/`TagNameRequest` into `wire.py`
  so `scratch_payload.py` never imports `routes/tags.py`). Items put pending IDs straight
  in `tagIds`; Save relies on existing `merge_scratch` removal-suppression and
  `_lock_chosen_entries` `409 roadmap.choice_not_listed` (UUIDs only, no new error code).
- **D7** (owner, 2026-12-13, grilling R1 #6a, after consulting Opus): settles Q5/S5 →
  add required `hasScratch: bool` to `RoadmapResponse` across all six `_roadmap()` routes
  via `RoadmapScratchesRepository.roadmap_ids()` / `.exists()` (explicit
  `(tenant_id, person_id)` filters + owner-only RLS; `RoadmapsRepository` stays
  tenant-scoped), gated by `can_edit`. Run `list_roadmaps` in `begin_one_snapshot`, and
  split `roll_back_unchanged` in `roadmap_save._converged` so `session.rollback()` runs
  before `scratches.delete(version)`, then `can_edit_roadmap` + `roadmap_now`, then
  `session.commit()`.
- **D8** (owner, 2026-12-16, `STY-186` grilling R1 #3a, after consulting Opus): amends
  D2 / S1 → `GET …/scratch` returns `tags: list[RoadmapTagResponse]` inside `scratch` (all
  tenant `tags` rows — active and retired — referenced by any UUID in `payload`:
  `tagIds.base`, `tagIds.value`, `newItems[].tagIds` and `removals[].baseline.tagIds`,
  excluding `payload.newTags` IDs), read in the same `begin_one_snapshot` transaction so
  `STY-186` can reconstruct base and pending tag names losslessly. Because `PUT …/scratch`
  validates `tagIds` only as UUIDs, the lookup must filter explicitly on `tenant_id` in
  addition to tenant RLS, and S6's cross-tenant sweep must prove a foreign tenant's tag
  UUID in a scratch never resolves its name.
- **D9** (owner, 2026-12-16, sizing approval): split D1 for review. [STY-220](STY-220-guard-private-scratch-writes-and-discard.md)
  takes S2–S3 and D4–D5; [STY-221](STY-221-read-and-round-trip-private-scratch.md)
  takes S1, S4 and D2–D3/D6/D8. Both share S6 for their routes.
  Keep S5 and complete S6 here, checking presence across all six responses.
- **D10** (owner, 2026-12-16, sizing approval): D7 includes mapping caller-only
  `hasScratch` through the editor repository into the cached roadmap before
  STY-198, including test responses and the list fake. STY-189 combines
  presence with local edits; do not wait for it to expose this field.

## Starting point

- Audited at `666ec8a9` (2026-12-13):
  - `apps/api/src/roadmaps_api/repositories/roadmap_scratches.py` already implements
    `get(roadmap_id)` and `delete(roadmap_id, version=...)`; `upsert()` currently replaces
    unconditionally without checking `expected_version`.
  - `apps/api/src/roadmaps_api/scratch_payload.py` sets `SCRATCH_SCHEMA_VERSION = 1` and
    `SCRATCH_MAX_LINKS = 100`, imports `ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES = 2 * 1024 * 1024`
    from `apps/api/src/roadmaps_api/models.py:1269`, validates `tagIds` as `LinkIds`
    (`list[UUID]`) only, already allows an `itemId` to appear in both `items` and
    `removals` (while `roadmap_merge.py` suppresses `items` edits for removed items on
    Save), and `stored_payload()` dumps only `RoadmapScratchPayload.model_fields` (keeping
    `expected_version` out of JSONB). Both required `expectedVersion` (D4) and emitting
    defaulted `newTags: []` under `extra="forbid"` (D6) rely on the API being
    pre-production (owner, R2 #5); post-launch scratch payload changes must preserve
    rolling-deploy compatibility across old and new builds.
  - `apps/api/src/roadmaps_api/services/roadmap_save.py`: `_read_scratch` (`:188-220`)
    currently logs `roadmap_save.scratch_unreadable` without `roadmap_id` (and `logs.py`'s
    `ALLOWED_EXTRA_FIELDS` does not yet include `roadmap_id`, which must log the parsed
    row UUID, never raw path text) and raises `ScratchVersionConflictError`; `_converged`
    (`:624-627`) currently calls `roll_back_unchanged` before `scratches.delete(...)`,
    which would return stale `hasScratch: true` unless split to `rollback` → `delete` →
    `can_edit_roadmap` + `roadmap_now` → `commit`.
  - `apps/api/src/roadmaps_api/routes/roadmaps.py` shares `_roadmap()` across six routes
    (`list_roadmaps`, `create_roadmap`, `publish_roadmap`, `unpublish_roadmap`,
    `save_roadmap`, `save_and_publish_roadmap`), and `test_authorisation.py` seeds scratches
    for `POST /save` and `POST /save-and-publish` (`delivery-notes.md`).
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts`: `#saveScratch`
    (`:539-574`) sends `PUT …/scratch` outside its `try`/`catch` retry block, so moving
    `PUT` inside `try` is needed for the parity shim's `409` retry. Adding required
    `hasScratch` to `RoadmapResponse` also requires default `hasScratch: false` in
    `apps/editor/src/infrastructure/roadmaps-api/testing/roadmap-response.ts` and
    `apps/editor/tests/e2e/api/fixtures/fake-api.ts:291-309` (`listed()`).

## Out of scope

- Editor live-scratch hydration, auto-sync, multi-tab UI and discard controls (`STY-186`).
- Editor cards (`STY-189`) and navigation (`STY-219`) consuming caller scratch presence.
- Cross-person scratch deletion on access loss (already delivered in `STY-166`).
- 30-day scratch expiry scheduled CLI job and 23-day warning (`STY-194`, `Placeholder`).
- Deleting or reaching scratches of a retired roadmap (owner-only RLS and `list_active`
  keep them private and hidden from `hasScratch`, and `GET`/`DELETE` answer `404`;
  cleanup on retirement belongs to `STY-048`, and expiry to `STY-194`).

## Delivery

### Departures

- **None from D7, D9 or D10.** Caller-scoped `hasScratch: bool` across all six `_roadmap()`
  routes via `RoadmapScratchesRepository.roadmap_ids()` / `.exists()` (explicit
  `(tenant_id, person_id)` filters + owner-only RLS; `RoadmapsRepository` strictly
  tenant-scoped), `can_edit` gating, `begin_one_snapshot` on `list_roadmaps`, the split
  `session.rollback()` → `scratches.delete(version)` → `can_edit_roadmap` + `roadmap_now` →
  `session.commit()` sequence in `roadmap_save._converged`, OpenAPI + `@roadmaps/api-types`
  regeneration, editor `Roadmap.hasScratch` + `ApiRoadmapRepository` + test-response /
  `FakeApi` mapping, and the S6 PostgreSQL proofs match `STY-183` D7, D9 and D10.
- **Agent additions (within scope):** `roll_back_unchanged` (publish/unpublish convergent
  no-ops) also reads inside `begin_one_snapshot` so `canEdit`, roadmap state and
  `hasScratch` come from one read-only snapshot after rollback; and
  `useLeadWrite.withdrawEditing` clears `hasScratch: false` beside
  `canEdit: false, canPublish: false` so the cached `Roadmap` never holds
  `canEdit: false, hasScratch: true` if a post-unassign refetch fails.

### Contract for dependents

- **`RoadmapResponse.hasScratch` (`STY-222`, `STY-186`, `STY-198`, `STY-189`).** Required
  `bool` on every route returning `RoadmapResponse` (`GET …/roadmaps`, `POST …/roadmaps`,
  `POST …/publish`, `POST …/unpublish`, `POST …/save`, `POST …/save-and-publish`). Reports
  whether the signed-in caller holds their own private scratch of the roadmap, gated by
  `canEdit` (`False` for Viewers, unassigned leads and retired roadmaps; never another
  person's scratch, even for a Tenant Admin). `list_roadmaps` reads active roadmaps,
  assignments and `RoadmapScratchesRepository.roadmap_ids()` in one
  `REPEATABLE READ READ ONLY` snapshot (`begin_one_snapshot`, taking no row locks, skipping
  the scratch query when the caller edits no listed roadmap). Single-roadmap responses read
  `RoadmapScratchesRepository.exists(roadmap_id)` (never `payload`); fresh `POST …/roadmaps`
  sets `has_scratch=False` directly, and converged `POST …/save` / `POST …/save-and-publish`
  rolls back and deletes the scratch at `scratch_version` before reading presence (answering
  `False` after deletion, or `True` if a second tab rotated to a newer version meanwhile).
- **Editor cached `Roadmap.hasScratch` (`STY-198`, `STY-189`, `STY-186`).** Required
  `hasScratch: boolean` on `apps/editor/src/domain/roadmap/roadmap.ts`. `ApiRoadmapRepository`
  maps `RoadmapResponse.hasScratch` through `toRoadmap` (`listRoadmaps` and `addRoadmap`);
  Google Sheets (`parseRoadmapIndex`, `planNewRoadmap`), `createTestRoadmap`,
  `createTestRoadmapResponse` and `FakeApi.listed()` default to `hasScratch: false`;
  `FakeApi.readOnly()` and `useLeadWrite.withdrawEditing()` clear `hasScratch: false`
  beside `canEdit: false, canPublish: false`.

### Scenario evidence

| Scenario                                                               | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S5 `RoadmapScratchesRepository.roadmap_ids()` & `.exists()` isolation  | `test_roadmap_scratches.py` (`test_roadmap_ids_and_exists_enforce_explicit_tenant_and_person_filters_without_payload` defense-in-depth proof as `roadmaps_app` without reading `payload`, owner-only RLS against Tenant Admin, cross-tenant RLS, and all five unset/empty session-setting cases).                                                                                                                                                                                                                                                                                    |
| S5 `GET /roadmaps` caller presence, `canEdit` gating & single snapshot | `test_roadmaps_list.py` (exact wire contract, Person A / Person B / Tenant Admin / Viewer / unassigned Lead isolation including orphaned scratch rows on unassigned and Viewer roadmaps, retired roadmap omitted, bounded to 1 scratch query for editable callers and 0 for Viewers/unassigned leads, `REPEATABLE READ READ ONLY` snapshot with concurrent save+unassign+delete between reads, zero row locks, clean pool).                                                                                                                                                          |
| S5 single-roadmap `hasScratch` across all five write routes            | `test_create_roadmap.py` (fresh create, replay with own/other scratch, replay after unassign and after retirement with scratch); `test_publish_roadmap.py` (write, replay and convergent no-op `roll_back_unchanged` with own/other scratch + clean pool); `test_roadmap_save.py`, `test_save_and_publish.py` & `test_roadmap_save_api.py` (write, converged rollback-then-delete, concurrent second-tab `PUT` & discard, replays).                                                                                                                                                  |
| S6 role matrix, cross-tenant isolation, races & editor cache mapping   | `test_authorisation.py` (all routes in `CALL_SPECS` across all 7 principals, cross-tenant sweep, read-only GET write-tracker sweep, and `test_roadmaps_list_isolates_scratch_presence_across_callers_and_tenants` across Tenant A & B including multi-tenant `multi_ab`); `test_access_change_races.py`; `test_edit_rights.py`; `test_roadmap_scratches_api.py`; `test_wire_contract.py`; `pnpm api:contract`, `pnpm api:openapi:check`, `pnpm api-types:check`; `api-roadmap-repository.test.ts`, `new-roadmap.test.ts`, `roadmap-index-parser.test.ts`, `use-lead-write.test.tsx`. |

Test-first: written in three red-green slices before production edits. Slice 1
(`test_roadmap_scratches.py`) failed 7 of 14 tests (`AttributeError` on missing
`roadmap_ids`) before repository edits, then passed 14/14. Slice 2 (`test_roadmaps_list.py`,
`test_create_roadmap.py`, `test_publish_roadmap.py`, `test_roadmap_save.py`,
`test_save_and_publish.py`, `test_roadmap_save_api.py`, `test_authorisation.py`) failed 30
of 161 tests (`KeyError: 'hasScratch'`, missing `has_scratch`, missing scratch read) before
service and route edits, then passed 317/317 focused PostgreSQL 18 tests. Slice 3
(`pnpm editor:typecheck` after `pnpm api:contract` and 4 editor test files) failed 2 TS2322
type errors and 39 of 239 Vitest assertions before domain, repository, fake and hook edits,
then passed typecheck and 111/111 related Vitest files (2,890 tests).
