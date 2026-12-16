# STY-184: Roadmap publication status, snapshot list and single-snapshot read API

- **Status**: Proposed — includes the published versions filter agreed during STY-188 grilling (2026-12-16).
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
whether a roadmap's shared draft matches its published version, browse all snapshots
or just those ever published, and inspect any snapshot read-only — including the current
version or an earlier snapshot before choosing to publish it.

## Scope

API routes, services, shared v2 snapshot parser (`roadmap_snapshot.py`), shared
list-entries-by-ID repository/resolver, `RoadmapsRepository`, `PublicationsRepository`
and new `SnapshotsRepository` (plus `logs.py` `roadmap_id` if not already landed by
`STY-183`) under `apps/api/src/roadmaps_api/`, `ADR-015` _History_ and _Publication_
amendment for live-list publication-preview reads, OpenAPI and `packages/api-types`
regeneration, minimal editor `api-error.ts` (`roadmap.snapshot_unreadable`),
`ApiRoadmapRepository` derivation of `published = roadmap.publication !== null` plus
`createTestRoadmapResponse` and `fake-api.ts` updates, and real-PostgreSQL integration,
snapshot-consistency, cross-tenant sweep and role-by-route matrix tests. Zero DB
migration. No editor snapshot UI (`STY-188`, `STY-218`), draft cues (`STY-217`,
`STY-189`, `STY-219`) or side-by-side diff (`STY-192`).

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

### S5: Page distinct published versions by last publication (STY-188 R1 #13a, R2 #15a–#17a)

**Given** more than ten published snapshots interspersed with never-published saves,
including November's version published again after December's
**When** a member requests `GET …/snapshots?publishedOnly=true&limit=10` and follows the cursor
**Then** the first page contains ten distinct versions, November before December, and
subsequent pages continue in last-publication order without duplicates or interim saves
**And** unpublishing clears the active marker but removes no version from this history;
a roadmap never published returns an empty page with a null cursor
**And** both lists and the single read agree on each snapshot's last publication time
and current markers, with the same visibility rules as S2–S4.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #1a, #4a, #6a & R2 #1a,
  #4a): every save to the shared draft automatically produces a publishable snapshot per
  `ADR-015`; include a snapshot list (with revision, author, timestamp, optional note and
  published/latest markers), read-only single-snapshot inspection (including viewing the
  currently published version) and draft-vs-published status fields on roadmap reads,
  deferring side-by-side diffs and `change_summaries` drill-down to `STY-192`.
- **D2** (owner, 2026-12-13, grilling R1 #1a & R2 #1a, adopting Opus's shape): refines S1
  → replace `published: bool` and S1's flat status fields on `RoadmapResponse` across all
  six `_roadmap()` routes (pre-production wire change, same as `STY-183` D4/D6) with paired
  objects `latestSnapshot: { id, revision }` (non-null `UUID` and `int`),
  `publication: { snapshotId, revision, publishedAt } | null` and
  `hasUnpublishedChanges: bool`. Load all three in one `ReadRoadmap` SQL shape (outer join
  to active `publications` + pinned snapshot's `change_sets.revision`, replacing
  `_HAS_ACTIVE_PUBLICATION`, plus a correlated latest-snapshot subquery filtering
  `ChangeSet.scope == 'roadmap'` and `ChangeSet.scope_id == Roadmap.id` ordered by
  `ChangeSet.revision DESC LIMIT 1` to walk `uq_change_sets_roadmap_revision`, updating
  `PublicationsRepository.latest_snapshot_id` to share it; zero DB migration). Derive
  `published = roadmap.publication !== null` in `ApiRoadmapRepository` (`toRoadmap`,
  `asAsked`, `publishRoadmapChanges`) and update `createTestRoadmapResponse`,
  `api-mode.test.tsx` and `fake-api.ts`, leaving Sheets-shared
  `domain/roadmap/roadmap.ts` `Roadmap` and all existing UI screens unchanged.
- **D3** (owner, 2026-12-13, grilling R1 #2a, after consulting Opus): settles Q4 →
  `hasUnpublishedChanges` is `false` when unpublished (or retired, which has no active
  publication): `publication is not None and publication.snapshot_id != latest_snapshot.id`
  (future `'discard'`/`'restore'` stories `STY-193`/`STY-190` settle whether resetting the
  draft back to published content re-pins the publication or leaves this flag `true`).
- **D4** (owner, 2026-12-13, grilling R1 #3a, after consulting Opus): settles Q1 →
  `GET …/roadmaps/{roadmapId}/snapshots` uses keyset pagination by
  `change_sets.revision DESC` via strict `ApiRequestModel` `Query()` (`limit` default 50,
  `1..100`; `beforeRevision` optional `1..2**53 - 1`, matching
  `scratch_payload._MAX_REVISION`; unknown and snake_case parameters `422 extra_forbidden`),
  fetching `limit + 1` rows walking `uq_change_sets_roadmap_revision`
  (`ChangeSet.scope == 'roadmap'`) in one `begin_one_snapshot`
  (`REPEATABLE READ READ ONLY`) transaction alongside active publication and the roadmap's
  latest snapshot ID (`latestSnapshot.id`, used internally only so `isLatestDraft` stays
  accurate on page 2+), returning `{ snapshots, nextBeforeRevision: int | null }` (zero DB
  migration). Both snapshot routes check retired-roadmap visibility (`can_edit_roadmap`,
  `404` otherwise) **before** looking up any snapshot so Viewers and unassigned Product
  Leads cannot probe retired roadmaps.
- **D5** (owner, 2026-12-13, grilling R1 #4a, after consulting Opus): settles S2/S3 author
  shape → nested `author` object (`kind: "person" | "platform_job" | "system"`,
  `displayName: str | None`) via `LEFT OUTER JOIN people` (`displayName` nullable even for
  `"person"` so an unseen person row under `people` RLS never drops a snapshot; never
  email, never raw `actor_ref`; `personId` omitted until needed), keeping all UI labels in
  the editor's `en.ts`/`cy.ts` catalogues (`ADR-008`).
- **D6** (owner, 2026-12-13, grilling R1 #5a, after consulting Opus): settles Q2 →
  `GET …/roadmaps/{roadmapId}/snapshots/{snapshotId}` joins the tenant's **current** lists
  (including retired entries) via one extracted v2 snapshot parser (`short_name` and
  `items[].id` required in the shared model; the public mapper continues dropping them so
  no internal ID leaves the public API) and one shared list-entries-by-ID
  repository/resolver (separate from `PublicReadRepository`, ordering organisations
  `national DESC, code COLLATE "C", id`, matching the public read while editor screens
  re-sort by locale via `sortOrganisations`). **Amends `ADR-015` _History_ and
  _Publication_** in `STY-184`'s PR to frame `GET …/snapshots/{snapshotId}` as a
  publication-preview read while reserving historical `lists_revision` resolution across
  v1–v3 `'lists'` snapshots for `STY-192`.
- **D7** (owner, 2026-12-13, grilling R1 #6a & R2 #2a, after consulting Opus): settles Q3
  → leave `GET …/snapshots` unfiltered by `schema_version` (so `isPublished`/`isLatestDraft`
  always agree with `RoadmapResponse` and future v3 snapshots stay visible during rolling
  deploys; no live v1 data exists), and refuse any non-v2, corrupt-JSONB or
  missing-list-entry snapshot on `GET …/snapshots/{snapshotId}` with
  `409 roadmap.snapshot_unreadable` (logged at `error` level as
  `roadmap_snapshot.unreadable` with `tenant_id`, `roadmap_id`, `snapshot_id` and `reason`
  from the shared closed `Unreadable` enum, never payload text; candidate for `EPC-023`
  alerting; mapped in `api-error.ts`; add `roadmap_id` to `logs.py` if not already landed
  by `STY-183`). `STY-185` D5 reuses this code.
- **D8** (owner, 2026-12-13, grilling R1 #7a, after consulting Opus): settles S2/S3
  single-snapshot response shape → shared metadata (`id`, `revision`, `kind` as the closed
  `Literal` of all 9 snapshot-storing roadmap kinds: `create`, `import`, `save`, `discard`,
  `restore`, `retire`, `reinstate`, `migration`, `redaction`, `createdAt` from
  `snapshots.created_at`, `author`, `note`, `isPublished`, `isLatestDraft`) alongside
  nested `roadmap` (`shortName`, `slug`, `title`, `family`, `category`, `statusLabel`,
  `productLead`, `lastUpdated`, `vision`, `serviceDescription` — omitting `retired_at`) and
  ordered `items` (`id`, `placement`, `position`, `title`, `description`,
  `expectedOutcome`, `phase`, `details`, resolved `tags`, resolved `organisations`),
  reusing `RoadmapFamilyResponse`, `RoadmapCategoryResponse`, `RoadmapTagResponse` and
  `RoadmapOrganisationResponse` from `routes/lists.py` without a `retired` flag yet (any
  future `retired` flag belongs on snapshot-specific types). `'publish'`/`'unpublish'`
  change-set notes (`STY-185` D4) store no snapshot, and both those notes and soft-ended
  `publications` history belong to `STY-192`.
- **D9** (owner, 2026-12-16, `STY-188` R1 #13a, R2 #15a–#17a): refine S2–S3 and
  D4/D8, add S5. `publishedOnly` defaults to false (save revision order). True includes
  active and ended publications, once per snapshot, most recently published first.
  Add required nullable `lastPublishedAt` to shared metadata (null if never published).
  `isPublished` still means active. Publication periods and notes remain in `STY-192`.
- **D10** (agent, 2026-12-16): keep D4's cursor fields. In published-only mode select
  each snapshot's latest publication by its **publish change set's** roadmap revision,
  then apply `beforeRevision` and `limit + 1` to those revisions. Return the last emitted
  publish revision as `nextBeforeRevision` only if more exist. Filtering before grouping
  would let a republished snapshot recur. Keep the snapshot's own `revision` unchanged.

## Starting point

- Audited at `f46e38c2` (2026-12-13):
  - `apps/api/src/roadmaps_api/repositories/roadmaps.py` computes `published` in
    `_select_roadmaps()` via `_HAS_ACTIVE_PUBLICATION`; replacing that with an outer join
    to active `publications` + pinned snapshot's `change_sets.revision` and a correlated
    latest-snapshot subquery (filtering `ChangeSet.scope == 'roadmap'` and
    `ChangeSet.scope_id == Roadmap.id` to walk `uq_change_sets_roadmap_revision`, shared
    with `PublicationsRepository.latest_snapshot_id`) avoids N+1 queries on `GET /roadmaps`
    with zero DB migration.
  - `0011_publications.sql:734-738`: `'publish'` and `'unpublish'` change sets increment
    `roadmaps.revision` without inserting a `snapshots` row, so `roadmaps.revision` is
    higher than `latestSnapshot.revision` after a publish; draft-vs-published comparison
    compares `latestSnapshot.id` with `publication.snapshotId`, and both snapshot revisions
    come from their own snapshot's `change_sets.revision` (D2).
  - `apps/api/src/roadmaps_api/services/public_read.py` already defines the v2 snapshot
    Pydantic parser (`ROADMAP_SNAPSHOT_VERSION = 2` at `:38`, `_RoadmapSnapshot` at `:67`),
    live list resolution (`_Lists` at `:170`) and pinned schema-version check (`_parsed`
    at `:294-300`); extract and **share** this parser (requiring `short_name` and
    `items[].id`, which both `0010` and `0011` write, while `PublicReadService` continues
    omitting internal IDs on the wire) and a shared list-entries-by-ID repository (separate
    from `PublicReadRepository`) across `PublicReadService`, `STY-184` snapshot reads and
    `STY-185` publish-time validation so parsing rules cannot drift.
  - `people`'s tenant `SELECT` RLS policy (`ADR-015` _STY-103 amendments_) already admits
    both active and ended members of `app.tenant_id`, so historical snapshot authors'
    `display_name` values remain readable even after a former lead leaves the tenant; use
    `LEFT OUTER JOIN people` so an unseen person row never drops a snapshot (D5).
  - `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-repository.ts`: reads
    `RoadmapResponse.published` at `:91`, `:244` and `:425` only; update those three sites
    to derive `publication !== null`, plus `testing/roadmap-response.ts`,
    `api-roadmap-repository*.test.ts`, `apps/editor/src/app/api-mode.test.tsx:44` and
    `apps/editor/tests/e2e/api/fixtures/fake-api.ts` (`listed()`). Update
    `docs/backlog/EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md:137-138`
    (`ReadRoadmap.published`) on delivery.

## Out of scope

- Pinning a chosen snapshot via `POST …/publish { snapshotId }` (`STY-185`).
- Editor history and read-only views (`STY-188`), publication controls (`STY-218`).
- Side-by-side snapshot comparison and `change_summaries` history API/UI (`STY-192`,
  `Placeholder`).
- Restoring a previous snapshot forward into the shared draft (`STY-190`, `Placeholder`).
