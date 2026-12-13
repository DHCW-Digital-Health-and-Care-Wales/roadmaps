# STY-183: Private server scratch read, discard, version guard and presence API

- **Status**: Needs grilling — adds `GET`/`DELETE …/scratch`, `PUT …/scratch`
  `expectedVersion` stale-tab guard, private pending tag names and caller scratch presence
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

API routes, services, `RoadmapScratchesRepository`, `RoadmapScratchPayload` and
`RoadmapsRepository` caller-scratch presence under `apps/api/src/roadmaps_api/`, OpenAPI
and `packages/api-types` regeneration, editor `api-error.ts` mappings, and
real-PostgreSQL integration, RLS isolation, concurrency, cross-tenant sweep and
role-by-route matrix tests. No editor live-sync UI (`STY-186`, `STY-189`).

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

## Open questions

- **Q1**: What should `GET …/roadmaps/{roadmapId}/scratch` answer when an authorised
  caller currently has no scratch on that roadmap?
  - (a) `200 OK` with `{ "scratch": null }` (recommended) — avoids noisy 404 console
    errors on every clean roadmap open in TanStack Query while distinguishing "no scratch"
    from `404 request.not_found` (unknown/retired roadmap). Adds a thin wrapper response
    model.
  - (b) `404` with a dedicated `scratch.not_found` code — keeps the response flat on hit
    but triggers browser network-tab 404 noise on every ordinary roadmap visit.
  - (c) `204 No Content` — no body on empty, but forces `ApiHttpClient.get` to special-case
    empty bodies outside its JSON Zod schema path.
- **Q2**: How should `PUT …/roadmaps/{roadmapId}/scratch` handle `expectedVersion` for
  creating a first scratch vs updating an existing one (and keeping today's parity
  `ApiRoadmapRepository` green until `STY-186` ships)?
  - (a) Make `expectedVersion: UUID | null` optional-with-tri-state (`"expectedVersion": null`
    means "must not exist yet — first create", `"expectedVersion": "<uuid>"` means "must
    match this version", and omitting the key keeps parity unconditional upsert until
    `STY-186` switches to always sending `expectedVersion`, after which `STY-186` or a
    follow-on cleanup retires the omitted-key unconditional fallback) (recommended) — lets
    `STY-183` land cleanly ahead of `STY-186` while giving `STY-186` strict
    create-vs-update stale-tab protection (`409 scratch.version_conflict` when two tabs
    both start from no scratch!).
  - (b) Require `expectedVersion: UUID | null` immediately in `STY-183` and update parity
    `ApiRoadmapRepository` in the same PR — removes the transition state immediately, at
    the cost of parity saves having to `GET` or accept unconditional overwrite anyway until
    `STY-186`.
- **Q3**: Should `DELETE …/roadmaps/{roadmapId}/scratch` be convergent (no version
  required) or guard against deleting a newer scratch from a second tab?
  - (a) Accept optional `?expectedVersion=<uuid>` query parameter (or header): when given,
    delete only at that version (`409 scratch.version_conflict` if a newer scratch landed);
    when omitted, delete any scratch of the caller and converge `200 { "status": "ok" }`
    even when already absent (recommended) — lets Tab B avoid accidentally discarding
    newer work Tab A just synced, while allowing simple convergent cleanup.
  - (b) Always convergent `200 { "status": "ok" }` with no version check — simpler route,
    but a stale tab clicking "Discard my scratch" can silently delete newer edits synced
    from another tab.
- **Q4**: What wire shape and save-refusal rule should private pending tag names use in
  `RoadmapScratchPayload`?
  - (a) Add optional `newTagNames: list[TagName]` on `ScratchItemFieldChanges.tagIds` (or
    beside `tagIds` on `ScratchItemFieldChanges` and `ScratchNewItem`, keeping
    `schema_version = 1` backwards-compatible via empty default) and refuse `POST …/save`
    with `422` (or `409 scratch.unresolved_tags`) if any remain unresolved (recommended) —
    keeps existing stored v1 scratches valid and keeps `POST …/save` strictly single-scope
    `'roadmap'`.
  - (b) Bump `SCRATCH_SCHEMA_VERSION = 2` for the new field — cleaner separation if v1
    scratches are rare, but invalidates any active v1 scratch on deploy.
- **Q5**: Where should caller scratch presence (`hasScratch`) be served so `RoadmapsPage`
  and `RoadmapNavigation` (`STY-189`) know which roadmaps hold the caller's scratch?
  - (a) Include `hasScratch: bool` on `RoadmapResponse` (populated in `RoadmapsRepository`
    via one `EXISTS` subquery under owner-only RLS on `roadmap_scratches` for
    `tenant.person_id`, mirroring `_HAS_ACTIVE_PUBLICATION`) (recommended) — zero extra
    HTTP round-trips and stays fresh on every `GET /roadmaps` and write response (`save`,
    `publish`, `create`). Note `_roadmap()` is shared across six routes, so every
    `RoadmapResponse` caller receives `hasScratch` (same pattern as `published`).
  - (b) Serve a separate `GET /api/v1/tenants/{tenantSlug}/roadmaps/scratches` returning
    `{ roadmapIds: UUID[] }` — leaves `RoadmapResponse` untouched (mirroring `STY-177`'s
    separate `roadmap-assignments` read), at the cost of an extra cached tenant query and
    invalidating it on every scratch sync/discard/save.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #2a, #3a, #6a & R2 #2a,
  #4a): support automatic background sync to private server scratch with `expectedVersion`
  stale-tab refusal (`ADR-015`), explicit `DELETE …/scratch`, private pending typed tag
  names stored in the scratch payload until Save (never mutating tenant `tags` or `'lists'`
  history during scratch sync), and tenant-wide caller scratch presence for list/sidebar
  cues.

## Starting point

- Audited at `666ec8a9` (2026-12-13):
  - `apps/api/src/roadmaps_api/repositories/roadmap_scratches.py` already implements
    `get(roadmap_id)` and `delete(roadmap_id, version=...)`; `upsert()` currently replaces
    unconditionally without checking `expected_version`.
  - `apps/api/src/roadmaps_api/scratch_payload.py` sets `SCRATCH_SCHEMA_VERSION = 1` and
    `SCRATCH_MAX_LINKS = 100`, imports `ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES = 2 * 1024 * 1024`
    from `apps/api/src/roadmaps_api/models.py:1269`, validates `tagIds` as `LinkIds`
    (`list[UUID]`) only, and already allows an `itemId` to appear in both `items` and
    `removals` (while `roadmap_merge.py` suppresses `items` edits for removed items on
    Save).
  - `apps/api/src/roadmaps_api/routes/roadmaps.py` shares `_roadmap()` across six routes
    (`list_roadmaps`, `create_roadmap`, `publish_roadmap`, `unpublish_roadmap`,
    `save_roadmap`, `save_and_publish_roadmap`), and `test_authorisation.py` seeds scratches
    for `POST /save` and `POST /save-and-publish` (`delivery-notes.md`).

## Out of scope

- Editor live-scratch hydration, auto-sync, multi-tab UI and discard controls (`STY-186`).
- Editor list and sidebar cues consuming caller scratch presence (`STY-189`).
- Cross-person scratch deletion on access loss (already delivered in `STY-166`).
- 30-day scratch expiry scheduled CLI job and 23-day warning (`STY-194`, `Placeholder`).
- Deleting scratches when a roadmap is retired (reserved for `STY-048` / retirement API).
