# STY-183: Private server scratch read, discard, version guard and presence API

- **Status**: Proposed — grilled with owner and Claude Opus 5.5 (2026-12-13, R1–R2);
  ready to deliver
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-143 (hard, Done), STY-153 (hard, Done), STY-175 (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §STY-143 to STY-150 amendments, §STY-166
  amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and
  assigned leads may do, §Enforcement; ADR-020 §Validation
- **Suggested model**: Opus — owner-only RLS privacy boundary, optimistic multi-tab
  version locking, bounded JSONB payload evolution and `FOR SHARE` access race guards
- **Delivered**: _(PR link in merge history)_

## Summary

Completes the API lifecycle for a signed-in editor's private server scratch so the editor
can hydrate saved edits across reloads and devices, sync confirmed edits automatically in
the background without a stale second tab silently overwriting newer work, discard a
scratch explicitly, keep newly typed tag names strictly private inside the scratch until
Save, and show which roadmaps the signed-in editor currently holds a scratch on. Every
read and write stays strictly under owner-only forced RLS, so no other member — a Tenant
Admin included — can ever read, detect or mutate another person's scratch.

## Scope

API routes, services, `RoadmapScratchesRepository`, `RoadmapScratchPayload` (plus typed
`ApiResponseModel` read mirror and shared stored-scratch reader), `RoadmapsService`
caller-scratch presence and `logs.py` (`roadmap_id`) under `apps/api/src/roadmaps_api/`,
OpenAPI and `packages/api-types` regeneration, minimal editor `api-error.ts`
(`scratch.unreadable`), `ApiRoadmapRepository.#saveScratch` parity shim and
`createTestRoadmapResponse` updates, and real-PostgreSQL integration, RLS isolation,
concurrency, cross-tenant sweep and role-by-route matrix tests. No editor live-sync UI
(`STY-186`, `STY-189`).

## Acceptance criteria

### S1: A member reads their own private scratch of an editable active roadmap

**Given** an active roadmap the signed-in member may edit (Admin holding
`roadmaps:edit-any`, or assigned Product Lead holding `roadmaps:edit`)
**When** they call `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/scratch`
**Then** in a strictly read-only transaction (`postgresql_readonly`, taking no row lock per
`ADR-015` _STY-166 amendments_), if they hold a scratch, the API returns its `version`,
`baseRevision`, `updatedAt` and normalised `payload` (schema version validated, never
another person's scratch)
**And** if they hold no scratch, the API returns the settled empty response (Q1); an
unknown or retired roadmap answers `404 request.not_found` before a roadmap they may not
edit answers `403 authz.forbidden`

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

### S4: Newly typed tag names stay private and dormant edits beneath removals survive scratch round-trips

**Given** an editor typing a tag name not yet in the tenant's `tags` list during an edit,
or editing an item before removing it (`ADR-012` preserves edits waiting beneath a removal
until Undo)
**When** `PUT …/scratch` stores that pending tag name or keeps an `items` entry alongside
a `removals` entry for the same `itemId`
**Then** the API validates each pending tag name against the tenant tag rules (collapsed
whitespace, non-blank, max length, no comma/CR/LF, deduplicated, within the scratch's
2 MiB `jsonb::text` bound) without writing to `tags` or opening a `'lists'` change set,
and preserves dormant `items` edits beneath `removals` losslessly
**And** `GET …/scratch` returns both pending tag names and dormant edits to the owner
alone, while `POST …/save` and `POST …/save-and-publish` still ignore `items` edits
beneath an active removal (`roadmap_merge.py`) and refuse unresolved pending tag names
only on non-removed `items` and `newItems` (Q4) so the editor resolves active new tags via
`POST /tags` at Save time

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
- **D2** (owner, 2026-12-13, grilling R1 #1a, after consulting Opus): settles Q1 and S1 →
  `GET …/scratch` returns `200 OK` with `{ "scratch": null }` when absent and
  `{ "scratch": { version, baseRevision, updatedAt, payload } }` when present, using a
  strongly typed `ApiResponseModel` mirror of `RoadmapScratchPayload` (verified by a
  round-trip test `stored_payload() -> response model -> PutRoadmapScratchRequest.model_validate`;
  `schema_version` stays internal), in a read-only `begin_one_snapshot` transaction calling
  `refuse_unless_editable` (`404` before `403`, never `hold_edit_right`).
- **D3** (owner, 2026-12-13, grilling R1 #2a, after consulting Opus): refines S1 and S4 →
  extract one shared stored-scratch reader for `GET …/scratch`, `POST …/save` and
  `POST …/save-and-publish`; when a stored row fails `schema_version` or payload
  validation, log `roadmap_scratch.unreadable` (`tenant_id`, `person_id`, `roadmap_id`,
  `reason` — adding `roadmap_id` to `logs.py`'s `ALLOWED_EXTRA_FIELDS`, never payload
  text) and answer `409 scratch.unreadable` (`ErrorCode.SCRATCH_UNREADABLE`, `params: {}`,
  mapped in `api-error.ts`) so `STY-186` can safely offer unconditional Discard.
- **D4** (owner, 2026-12-13, grilling R1 #3a, after consulting Opus): settles Q2 and S2 →
  require `expectedVersion: UUID | null` immediately on `PUT …/scratch` (no default;
  `null` = create-only via `INSERT … ON CONFLICT DO NOTHING`, `<uuid>` = update-only via
  `UPDATE … WHERE version = :expected_version`; omitted key = `422 missing`; mismatch =
  `409 scratch.version_conflict` with `params: {}` and version-generic detail text). Keep
  parity `ApiRoadmapRepository.#saveScratch` green with a thin shim (unconditional
  `DELETE …/scratch`, then `PUT …/scratch` with `expectedVersion: null`, moving `PUT`
  inside the retry `try` for one `409` retry) until `STY-186` ships live sync.
- **D5** (owner, 2026-12-13, grilling R1 #4a, after consulting Opus): settles Q3 and S3 →
  `DELETE …/scratch` takes no `Idempotency-Key`, returns `200 { "status": "ok" }`, and
  accepts an optional `?expectedVersion=<uuid>` query parameter via strict
  `ApiRequestModel` (`Annotated[DeleteScratchQuery, Query()]`). Omitted deletes
  unconditionally and converges `200` (deliberately asymmetric with D4: Discard is an
  explicit confirmed action and the escape hatch from D3); provided deletes at that version
  (`200`), converges `200` if already absent, and refuses `409 scratch.version_conflict`
  (`params: {}`) if a scratch exists at another version. Explicitly test that a concurrent
  `DELETE` wins over an in-flight `POST …/save` (save rolls back `409`).
- **D6** (owner, 2026-12-13, grilling R2 #5a, adopting Opus's design): settles Q4 and S4 →
  keep `SCRATCH_SCHEMA_VERSION = 1` and add optional top-level
  `newTags: [{ id: UUID7, name: { en: TagNameValue, cy: TagNameValue | null } }]` (default
  `[]`, `max_length=SCRATCH_MAX_LINKS`, unique `id`, case-insensitive unique `name.en` via
  `str.lower()` matching JS `.toLowerCase()` and SQL `lower()`, sharing `TagNameValue` and
  `TagNameRequest` with `routes/tags.py`), with items placing pending tag IDs straight into
  existing `tagIds`. On Save, `merge_scratch` automatically ignores dormant edits beneath
  `removals` and never converges an item whose only edit is a pending tag (`value != base`),
  and `_lock_chosen_entries` refuses unresolved pending IDs with existing
  `409 roadmap.choice_not_listed` (UUIDs only, no echoed text, no new error code).
- **D7** (owner, 2026-12-13, grilling R1 #6a, after consulting Opus): settles Q5 and S5 →
  add required `hasScratch: bool` to `RoadmapResponse` across all six routes sharing
  `_roadmap()`, computed via `RoadmapScratchesRepository.roadmap_ids()` (one query in
  `list_roadmaps`) and `.exists(roadmap_id)` (one PK query on single-roadmap routes) under
  explicit `(tenant_id, person_id)` filters + owner-only RLS — keeping `RoadmapsRepository`
  strictly tenant-scoped — and gated by `can_edit` (`false` for non-editors and retired
  roadmaps). Run `list_roadmaps` inside `begin_one_snapshot`, fix `roadmap_save._converged`
  (splitting `roll_back_unchanged` so `session.rollback()` runs before
  `scratches.delete(version)`, then `roadmap_now`, then `session.commit()`), and add
  `hasScratch: false` to `createTestRoadmapResponse`.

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
    `expected_version` out of JSONB; note for post-`STY-186` delivery notes that emitting
    defaulted `newTags: []` means future additive payload fields need rollback care against
    `extra="forbid"`).
  - `apps/api/src/roadmaps_api/services/roadmap_save.py`: `_read_scratch` (`:188-220`)
    currently logs `roadmap_save.scratch_unreadable` without `roadmap_id` (and `logs.py`'s
    `ALLOWED_EXTRA_FIELDS` does not yet include `roadmap_id`) and raises
    `ScratchVersionConflictError`; `_converged` (`:624-627`) currently calls
    `roll_back_unchanged` before `scratches.delete(...)`, which would return stale
    `hasScratch: true` unless split to `rollback` → `delete` → `roadmap_now` → `commit`.
  - `apps/api/src/roadmaps_api/routes/roadmaps.py` shares `_roadmap()` across six routes
    (`list_roadmaps`, `create_roadmap`, `publish_roadmap`, `unpublish_roadmap`,
    `save_roadmap`, `save_and_publish_roadmap`), and `test_authorisation.py` seeds scratches
    for `POST /save` and `POST /save-and-publish` (`delivery-notes.md`).
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts`: `#saveScratch`
    (`:539-574`) currently sends `PUT …/scratch` outside its `try`/`catch` retry block, so
    moving `PUT` inside `try` is required for the parity shim's `409` retry.

## Out of scope

- Editor live-scratch hydration, auto-sync, multi-tab UI and discard controls (`STY-186`).
- Editor list and sidebar cues consuming caller scratch presence (`STY-189`).
- Cross-person scratch deletion on access loss (already delivered in `STY-166`).
- 30-day scratch expiry scheduled CLI job and 23-day warning (`STY-194`, `Placeholder`).
- Deleting or reaching scratches of a retired roadmap (owner-only RLS and `list_active`
  keep them private and hidden from `hasScratch`, and `GET`/`DELETE` answer `404`;
  cleanup on retirement belongs to `STY-048`, and expiry to `STY-194`).
