# STY-220: Guard private scratch writes and discard against stale versions

- **Status**: Done — `PUT …/scratch` enforces `expectedVersion` and `DELETE …/scratch` discards the caller's scratch under `hold_edit_right`
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-143 (hard, Done), STY-153 (hard, Done), STY-175 (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §STY-143 to STY-150 amendments, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020 §Validation
- **Suggested model**: Opus — conditional writes and both Save/delete race orders
- **Delivered**: _(PR link in merge history)_

## Summary

An editor can discard private edits or replace just the version they saw.
An older tab cannot overwrite a newer version with a guarded write. Keep the
current editor saving until STY-186 activates live sync. Reading private edits
and listing their presence follow in STY-221 and STY-183.

## Acceptance criteria

### S2: `PUT …/scratch` enforces `expectedVersion` against a stale second tab or device

**Given** an editor with the same roadmap open in two tabs or devices
**When** Tab A writes a scratch (receiving `version = V1`) and Tab B subsequently calls
`PUT …/scratch` with an older `expectedVersion` (or expecting no scratch when one now
exists, per Q2)
**Then** the API refuses Tab B's write with `409 scratch.version_conflict` without
overwriting Tab A's newer scratch
**And** a write matching the current `version` succeeds, rotates `version` to a fresh
`uuidv7()`, clears `warned_at` and holds the caller's edit right `FOR SHARE` until commit
(`STY-175`)

### S3: A member explicitly discards their own private scratch

**Given** an active roadmap the signed-in member may edit
**When** they call `DELETE /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch`
**Then** their own scratch for that roadmap is deleted under owner-only RLS and
`hold_edit_right` (never touching another person's scratch, opening no change set and
moving no revision; adding `DELETE …/scratch` to the `FOR SHARE` write paths amends
`ADR-015` _STY-166 amendments_'s write-path list on delivery)
**And** discarding when no scratch exists or with a mismatched version follows Q3; an
unknown or retired roadmap answers `404`, and one they may not edit answers `403`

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

- **D1** (owner, 2026-12-16, sizing approval): take S2–S3 verbatim from
  [STY-183](../../EPC-026-roadmaps-lists-and-versioned-api/STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md).
  Apply its D4–D5 (Q2–Q3), including both race orders, ADR-015 amendments
  and the temporary editor Save shim. Ship the required PUT field, DELETE,
  regenerated contract and callers together.
- **D2** (owner, 2026-12-16, sizing approval): S6 covers PUT and DELETE here;
  STY-221 adds GET. Keep full-stack Save working; do not activate live sync.

## Delivery

### Departures

- **None.** `PUT …/scratch` (`expectedVersion: UUID | null`), `DELETE …/scratch`
  (optional `?expectedVersion=<uuid>` via strict `ApiRequestModel`, bodyless, no
  `Idempotency-Key`, `200 { "status": "ok" }`), `ADR-015` amendments, both Save/delete
  race orders, the S6 PostgreSQL proofs for `PUT` and `DELETE`, and the temporary
  `DELETE`-then-`PUT` editor parity Save shim match `STY-220` D1–D2 and `STY-183` D4–D5.

### Contract for dependents

- **`PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` (`STY-221`, `STY-186`).**
  Requires `expectedVersion: UUID | null` in the JSON body (`null` = create-only via
  `INSERT … ON CONFLICT DO NOTHING`; UUID = update-only via `UPDATE … WHERE version = :v`;
  omitted = `422 request.invalid`). `expectedVersion` is stripped before storing
  `roadmap_scratches.payload`. A mismatch answers `409 scratch.version_conflict` with
  `params: {}` and version-generic detail `"The pending edits are not at the expected version."`,
  leaving the stored row unchanged. A matching write rotates `version` to a fresh `uuidv7()`,
  clears `warned_at`, and holds `hold_edit_right` `FOR SHARE` until commit.
- **`DELETE /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch` (`STY-186`, `STY-221`).**
  Bodyless, takes no `Idempotency-Key`, answers `200 { "status": "ok" }` (`RoadmapScratchDeletedResponse`).
  Optional `?expectedVersion=<uuid>` query parameter (`DeleteRoadmapScratchQuery`, strict
  `ApiRequestModel`, rejects extra/unknown/malformed parameters with `422` without echoing
  the invalid value): omitted deletes unconditionally and converges `200` (including unreadable
  scratches, never parsing `payload`); provided deletes when `version` matches (`200`),
  converges `200` if no row exists, and refuses a mismatched row with `409 scratch.version_conflict`
  (`params: {}`). Holds `hold_edit_right` `FOR SHARE` under owner-only RLS, opens no change set,
  and moves no revision; unknown/retired roadmap answers `404` and uneditable roadmap `403`.
- **Repository and service surface (`STY-221`).** `RoadmapScratchesRepository` exposes
  `create` and `update` (replacing `upsert`), `get`, `exists` (selects `version` only,
  never `payload`), and `delete(roadmap_id, *, version)` where `version: UUID | None` is
  a required keyword argument (`None` for unconditional discard), matching
  `RoadmapScratchesService.delete_scratch(..., *, expected_version)`.
- **Temporary editor parity Save shim (`STY-186`).** `ApiRoadmapRepository.#saveScratch`
  sends unconditional `DELETE …/scratch` then `PUT …/scratch` (`expectedVersion: null`) inside
  its retry `try` block, retrying once on `409 scratch.version_conflict` alongside `POST …/save`
  (and `POST …/save-and-publish`). `STY-186` removes the unconditional `DELETE` when live
  scratch sync and tracked `version` land.
- **Authorisation matrix (`STY-221`).** `test_authorisation.py` uses dedicated
  `ROADMAP_A_SCRATCH_ID` (assigned to `lead_a`, no seeded scratch) for scratch-route
  `CALL_SPECS` so `DELETE …/scratch` (which sorts before `POST …/save`) does not disturb
  seeded save scratches on `ROADMAP_A_ID`.

### Scenario evidence

| Scenario                                                        | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S2 `PUT …/scratch` `expectedVersion` create/update/conflict     | `test_scratch_payload.py` (74 unit tests, including `expectedVersion` parsing, `stored_payload()` exclusion, and missing/malformed/snake_case refusals); `test_roadmap_scratches.py` (repository `create`/`update`/`exists`/versioned `delete`, owner-only RLS, and deterministic 2-tab concurrent `PUT` lock-wait races); `test_roadmap_scratches_api.py` (create `null`, rotate UUID, clear `warned_at`, stale-tab `409`).               |
| S3 `DELETE …/scratch` unconditional, conditional & escape hatch | `test_roadmap_scratches_api.py` (unconditional delete + idempotent absent `200`, unreadable-payload escape hatch, conditional `?expectedVersion=` match/absent `200` and mismatch `409`, strict `422` query checks with no input echo, retired `404` and uneditable `403`, one of each — every caller against unknown and retired roadmaps is `test_edit_rights.py`'s — other person's scratch untouched, no change set or revision move). |
| S3 both Save/delete concurrency race orders                     | `test_roadmap_save.py` (`test_a_discard_committing_before_a_writing_save_deletes_rolls_the_save_back[unconditional\|expectedVersion]`, `test_a_writing_save_deleting_first_commits_and_a_concurrent_discard_converges[unconditional\|expectedVersion]`, `test_a_converging_save_still_succeeds_when_a_concurrent_discard_commits_first`).                                                                                                  |
| S6 role-by-route matrix, cross-tenant & access-change races     | `test_authorisation.py` (every route in `CALL_SPECS` across Admin, assigned/unassigned Product Lead, Viewer, ended member, non-member, anonymous); `test_roadmap_scratches_api.py` (cross-tenant `roadmapId` `404` leaving beta scratch intact); `test_access_change_races.py` (`PUT` create/update and `DELETE …/scratch` in both race orders across all 5 access changes).                                                               |
| Contract regeneration & temporary editor parity Save shim       | `pnpm api:contract`, `pnpm api:openapi:check`, `pnpm api-types:check`; `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository-publish.test.ts` (DELETE-then-PUT ordering, bodyless DELETE headers, `404`/`403`/network failure propagation, `409 scratch.version_conflict` retry and double-conflict rejection).                                                                                                              |

Test-first: written in three red-green slices before production edits. Slice 1
(`test_scratch_payload.py`) failed 72 of 74 tests on missing/extra `expectedVersion`;
Slice 2 (`test_roadmap_scratches.py`) failed 8 of 9 tests (`AttributeError` on missing
`create`/`update`/`exists`); Slice 3 (`test_roadmap_scratches_api.py`, `test_authorisation.py`)
failed 22 of 25 tests before service and route implementation.
