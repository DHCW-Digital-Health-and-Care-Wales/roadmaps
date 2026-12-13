# STY-184: Roadmap publication status, snapshot list and single-snapshot read API

- **Status**: Needs grilling — adds draft-vs-published status fields on roadmap reads,
  `GET …/snapshots` listing and `GET …/snapshots/{snapshotId}` read-only snapshot view
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-137 (hard, Done), STY-140 (hard, Done), STY-141 (hard, Done)
- **Binding ADRs**: ADR-015 §History, §Publication, §STY-135 to STY-138 amendments,
  §STY-140 amendments, §STY-147 amendments; ADR-017 §Errors, §The contract with the
  editor; ADR-019 §What members and assigned leads may do, §Enforcement
- **Suggested model**: Opus — snapshot schema parsing, single-snapshot transactional read
  consistency, retired-roadmap non-disclosure and live-vs-historical list resolution
- **Delivered**: _(PR link in merge history)_

## Summary

Exposes each roadmap's draft-versus-published status and stored immutable snapshots through
read-only API endpoints so Product Leads, Tenant Admins and Viewers can tell at a glance
whether a roadmap's shared draft matches its published version, browse the roadmap's
snapshots (with revision, author, timestamp, optional save note and published/latest
markers), and inspect any single snapshot read-only — including the currently published
version or an earlier snapshot before choosing to publish it.

## Scope

API routes, services and repositories (`RoadmapsRepository`, `PublicationsRepository` /
new `SnapshotsRepository`) under `apps/api/src/roadmaps_api/`, OpenAPI and
`packages/api-types` regeneration, editor `ApiRoadmapRepository` / `toRoadmap` mapping
updates where `RoadmapResponse` gains fields, and real-PostgreSQL integration,
snapshot-consistency, cross-tenant sweep and role-by-route matrix tests. No editor
snapshot UI (`STY-187`, `STY-188`, `STY-189`) and no side-by-side diff (`STY-192`).

## Acceptance criteria

### S1: Roadmap reads expose accurate draft-vs-published snapshot status

**Given** a tenant with an unpublished roadmap, a published roadmap whose active
publication pins its latest snapshot, a published roadmap whose shared draft was saved
after publishing, and a published roadmap pinned to an earlier snapshot
**When** any active tenant member reads the roadmap (via `GET /roadmaps` or any route
returning `RoadmapResponse`)
**Then** the response includes the roadmap's `latestSnapshotId`, active
`publishedSnapshotId` (and `publishedRevision`, `null` when unpublished) and
`hasUnpublishedChanges` derived from comparing `latestSnapshotId` with
`publishedSnapshotId` (never from `roadmaps.revision`, which `'publish'` and `'unpublish'`
also increment)

### S2: Every tenant member lists a roadmap's stored snapshots without leaking retired roadmaps or member emails

**Given** an active roadmap with multiple stored snapshots (`create`/`import`/`save`
change sets, some with `note`s and one currently pinned by an active `publications` row)
and a retired roadmap
**When** an Admin, Product Lead (assigned or unassigned) or Viewer calls
`GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots`
**Then** the API returns the roadmap's snapshots ordered newest revision first (bounded /
paginated per Q1), each carrying `id`, `revision`, `kind`, `createdAt`, author attribution
(`displayName` for a person — never an email address — or a fixed label per `actor_kind`
for system/platform actors, never raw `actor_ref`), optional `note`, `isPublished` and
`isLatestDraft`
**And** a retired roadmap answers `404 request.not_found` to Viewers and unassigned
Product Leads (`ADR-015` Option 33, `STY-137` D4), while an unknown or other-tenant
roadmap answers `404` to every caller

### S3: Every tenant member reads a single snapshot's full read-only roadmap and items content

**Given** a stored v2 snapshot of an active roadmap (whether currently published, latest
draft, or an earlier snapshot)
**When** any active tenant member calls
`GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots/{snapshotId}`
**Then** the API returns in one `REPEATABLE READ READ ONLY` transaction the snapshot's
metadata (`id`, `revision`, `createdAt`, author, optional `note`, `isPublished`,
`isLatestDraft`), roadmap fields and ordered items with list entries (family, category,
tags, organisations) resolved per Q2
**And** a `snapshotId` belonging to another roadmap or another tenant (or a non-roadmap
`'lists'` snapshot) answers `404 request.not_found`; a retired roadmap follows S2's
visibility rule; and any unreadable or pre-v2 snapshot behaves per Q3

### S4: Role-by-route matrix, cross-tenant isolation and OpenAPI contract hold

**Given** the generated authorisation matrix, cross-tenant sweep and OpenAPI /
`packages/api-types` checks against real PostgreSQL 18
**When** `GET …/snapshots` and `GET …/snapshots/{snapshotId}` run across all caller roles
and tenants
**Then** every active member of the tenant reads current roadmaps' snapshots (`tenant_member`
policy, `ADR-019` Option 1), non-members and ended members receive `404`, anonymous callers
receive `401`, and `packages/api-types` plus `ApiRoadmapRepository` stay aligned and green

## Open questions

- **Q1**: How should `GET …/roadmaps/{roadmapId}/snapshots` paginate or bound long
  snapshot histories?
  - (a) Keyset/cursor pagination by `revision` descending with a default page size (e.g.
    `limit` default 50, max 100, returning `snapshots` and `nextBeforeRevision: int | null`)
    (recommended) — keeps responses bounded and deterministic even on long-lived roadmaps,
    with trivial "Load older snapshots" support in `STY-188`.
  - (b) Fixed cap of the latest 100 snapshots with no pagination yet — simpler response
    shape, but older snapshots cannot be picked once a roadmap passes 100 saves.
- **Q2**: When `GET …/roadmaps/{roadmapId}/snapshots/{snapshotId}` resolves list entry
  IDs (family, category, tags, organisations) into names and colours, should it join live
  tenant lists or the historical `'lists'` snapshot at `snapshot.lists_revision`?
  - (a) Join the tenant's **current** lists (including retired entries, as `PublicReadService`
    already does) for MVP, since `ADR-015` Option 2 makes list names live on the public
    site — so viewing a snapshot shows _exactly_ what the public site renders if you
    publish that snapshot — and reserve historical `lists_revision` name resolution for
    archival audit history (`STY-192`) (recommended). Note: choosing (a) **amends
    `ADR-015` _History_ and _Publication_ in `STY-184`'s PR**, framing
    `GET …/snapshots/{snapshotId}` as a publication-preview read that resolves current
    list names while keeping historical `lists_revision` resolution for `STY-192`.
  - (b) Resolve names from the `'lists'` snapshot at `snapshot.lists_revision` (supporting
    v1/v2/v3 `'lists'` snapshots) right away — strictly matches `ADR-015` _Publication_
    ("A past version shows the names of its recorded list revision"), at the cost of
    multi-version `'lists'` snapshot parsing now and showing an old family/tag name that
    differs from what publishing that snapshot will actually show on the public site.
- **Q3**: How should `GET …/snapshots` and `GET …/snapshots/{snapshotId}` handle any
  pre-v2 (`schema_version = 1`) roadmap snapshot if one exists?
  - (a) List only `schema_version = 2` snapshots as publishable (or include `publishable:
bool` / refuse `GET …/snapshots/{id}` on v1 with a clear `422`/`409` or omit pre-v2
    snapshots, since `ADR-015` _STY-115 and STY-116 amendments_ restricted pre-snapshot/v1
    rows to local/dev seeded data before `STY-135`) (recommended) — aligns cleanly with
    `PublicReadService` (`ROADMAP_SNAPSHOT_VERSION = 2`) and avoids dead upgrade code for
    an extinct dev-only schema version.
  - (b) Map `schema_version = 1` snapshots on read with `items: []` — handles legacy dev
    rows if ever created, though v1 snapshots cannot be published by `PublicReadService`
    anyway.
- **Q4**: What should `hasUnpublishedChanges` be when a roadmap has **never been
  published** (or was unpublished)?
  - (a) `false` when `published` is `false` (an unpublished roadmap already has its own
    "Not published" state; `hasUnpublishedChanges` specifically means "published, and the
    shared draft differs from the published snapshot", i.e. `publishedSnapshotId !== null &&
publishedSnapshotId !== latestSnapshotId`) (recommended) — prevents showing both "Not
    published" AND "Unpublished changes" simultaneously on a brand-new roadmap.
  - (b) `true` whenever `publishedSnapshotId !== latestSnapshotId` (including when
    unpublished) — mathematically uniform, but requires every UI consumer to check
    `published && hasUnpublishedChanges` to avoid double badges.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #1a, #4a, #6a & R2 #1a,
  #4a): every save to the shared draft automatically produces a publishable snapshot per
  `ADR-015`; include a snapshot list (with revision, author, timestamp, optional note and
  published/latest markers), read-only single-snapshot inspection (including viewing the
  currently published version) and draft-vs-published status fields on roadmap reads,
  deferring side-by-side diffs and `change_summaries` drill-down to `STY-192`.

## Starting point

- Audited at `666ec8a9` (2026-12-13):
  - `apps/api/src/roadmaps_api/repositories/roadmaps.py` computes `published` in
    `_select_roadmaps()` via `_HAS_ACTIVE_PUBLICATION`; extending that query (or joining
    active publication + latest snapshot in the same SQL statement) avoids N+1 queries on
    `GET /roadmaps`.
  - `0011_publications.sql:734-738`: `'publish'` and `'unpublish'` change sets increment
    `roadmaps.revision` without inserting a `snapshots` row, so `roadmaps.revision` is
    higher than the latest snapshot's `change_sets.revision` after a publish! Draft-vs-
    published comparison must use snapshot IDs (`latest_snapshot_id` vs
    `active_publication.snapshot_id`), and `publishedRevision` should come from the pinned
    snapshot's `change_sets.revision`.
  - `apps/api/src/roadmaps_api/services/public_read.py` already defines the v2 snapshot
    Pydantic parser (`ROADMAP_SNAPSHOT_VERSION = 2` at `:38`, `_RoadmapSnapshot` at `:67`),
    live list resolution (`_Lists` at `:170`) and pinned schema-version check (`_parsed`
    at `:294-300`); extract and **share** this parser (never mirror a second copy) across
    `PublicReadService`, `STY-184` snapshot reads and `STY-185` publish-time validation so
    parsing rules cannot drift.
  - `people`'s tenant `SELECT` RLS policy (`ADR-015` _STY-103 amendments_) already admits
    both active and ended members of `app.tenant_id`, so historical snapshot authors'
    `display_name` values remain readable even after a former lead leaves the tenant.

## Out of scope

- Pinning a chosen snapshot via `POST …/publish { snapshotId }` (`STY-185`).
- Editor snapshot list, read-only snapshot view and publication picker (`STY-188`).
- Side-by-side snapshot comparison and `change_summaries` history API/UI (`STY-192`,
  `Placeholder`).
- Restoring a previous snapshot forward into the shared draft (`STY-190`, `Placeholder`).
