# STY-184: Preview a single saved roadmap snapshot through the API

- **Status**: Done — `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots/{snapshotId}` previews a single v2 snapshot with current tenant lists via the shared parser and resolver
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-223 (hard, Done)
- **Binding ADRs**: ADR-015 §History, §Publication, §STY-135 to STY-138 amendments,
  §STY-140 amendments, §STY-147 amendments; ADR-017 §Errors, §The contract with the
  editor; ADR-019 §What members and assigned leads may do, §Enforcement
- **Suggested model**: Opus — shared v2 parsing and consistent resolution of current list entries
- **Delivered**: _(PR link in merge history)_

## Summary

Every member can inspect the saved roadmap and its ordered items with
the same current list names a publication would show. Share parsing and list
resolution with the public read without changing its output. Reject unreadable
snapshots and keep retired-roadmap visibility consistent with history.

## Acceptance criteria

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
  `1..100`; `beforeRevision` optional `1..2**53 - 1`, matching `wire.MAX_REVISION`;
  unknown and snake_case parameters `422 extra_forbidden`),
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
- **D11** (owner, 2026-12-16, sizing approval): [STY-222](STY-222-show-roadmap-draft-and-publication-status.md) takes
  S1 and D2–D3; [STY-223](STY-223-list-roadmap-snapshots-and-published-versions.md) takes
  S2, S5 and the list and metadata work in D4–D5/D7–D10. S4 applies to
  each changed contract. Earlier scenario numbers still refer to those claims.
- **D12** (owner, 2026-12-16, sizing approval): keep S3 and complete S4 here.
  Use STY-223 S2's visibility and verify its S5 metadata agreement. Apply
  D6–D9 to detail, including ADR-015, error logging and editor error mapping.
  Share the parser and resolver with STY-185. No migration.

## Starting point

- Audited at `f46e38c2` (2026-12-13); draft-vs-published status (`D2`–`D3`) delivered by
  [STY-222](STY-222-show-roadmap-draft-and-publication-status.md)
  and snapshot list / shared metadata (`D4`–`D5`, `D7`–`D10`) delivered by
  [STY-223](STY-223-list-roadmap-snapshots-and-published-versions.md)
  (see their _Contract for dependents_ for `ReadRoadmap`, `RoadmapResponse`,
  `latest_roadmap_snapshot_select`, `latest_publications_select`, `readable_roadmap`,
  `RoadmapSnapshotMetadata` and `RoadmapSnapshotResponse`):
  - `0011_publications.sql:734-738`: `'publish'` and `'unpublish'` change sets increment
    `roadmaps.revision` without inserting a `snapshots` row, so `roadmaps.revision` is
    higher than `latestSnapshot.revision` after a publish.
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

## Out of scope

- Pinning a chosen snapshot via `POST …/publish { snapshotId }` (`STY-185`).
- Editor history and read-only views (`STY-229`, `STY-188`), publication controls (`STY-218`).
- Side-by-side snapshot comparison and `change_summaries` history API/UI (`STY-192`,
  `Placeholder`).
- Restoring a previous snapshot forward into the shared draft (`STY-190`, `Placeholder`).

## Delivery

### Departures

- **None from S3, S4, D4–D9 or D12.** Added
  `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots/{snapshotId}`
  (`tenant_member` policy, zero DB migration). Extracted the v2 snapshot parser and closed
  `Unreadable` reason enum into `apps/api/src/roadmaps_api/roadmap_snapshot.py` (with an
  import-linter `forbidden` contract keeping it off `routes`, `services`, `authz` and
  `repositories`, requiring `short_name` and `items[].id` and `StrictInt >= 1` for
  `position`, while `PublicReadService` keeps omitting internal IDs and `short_name`) and
  the tenant-scoped list-entries-by-ID lookup into
  `apps/api/src/roadmaps_api/repositories/snapshot_lists.py` (`SnapshotListsRepository`,
  separate from `PublicReadRepository`, short-circuiting empty ID collections). Added
  `ErrorCode.ROADMAP_SNAPSHOT_UNREADABLE` (`409 roadmap.snapshot_unreadable`, exhaustively
  mapped in `apps/editor/src/infrastructure/roadmaps-api/api-error.ts`; also added to
  `openapi-public.json`'s shared `ErrorCode` enum with zero changes to any public route or
  response model). Amended `ADR-015` (_History_, _Publication_, `## Binding rules` and
  `### STY-184 amendments`) and updated `docs/analysis/identity-threat-model.md` (`TM-45`).

### Contract for dependents

- **Single-snapshot preview endpoint (`STY-229`, `STY-188`).**
  `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots/{snapshotId}`
  (`tenant_member`):
  - Returns `RoadmapSnapshotDetailResponse` (subclassing `RoadmapSnapshotResponse`): shared
    top-level metadata (`id`, `revision`, `kind`, `createdAt`, `author`, `note`,
    `lastPublishedAt`, `isPublished`, `isLatestDraft` — agreeing with both
    `GET …/snapshots` modes across republish and unpublish) alongside nested `roadmap`
    (`shortName`, `slug`, `title`, `family`, `category`, `statusLabel`, `productLead`,
    `lastUpdated`, `vision`, `serviceDescription`, omitting `retired_at`) and page-ordered
    `items` (`id`, `placement`, `position`, `title`, `description`, `expectedOutcome`,
    `phase`, `details`, resolved `tags`, resolved `organisations` ordered
    `national DESC, code COLLATE "C", id`). Reuses `RoadmapFamilyResponse`,
    `RoadmapCategoryResponse`, `RoadmapTagResponse` and `RoadmapOrganisationResponse`
    without a `retired` flag yet.
  - Checks retired-roadmap visibility (`readable_roadmap`) before any snapshot lookup
    (`404 request.not_found` for Viewers and unassigned Product Leads); unknown,
    other-roadmap, other-tenant and `'lists'` snapshot IDs answer `404 request.not_found`;
    any non-v2, corrupt-JSONB or missing/foreign list entry answers
    `409 roadmap.snapshot_unreadable` (mapped in `api-error.ts` as
    `{ kind: "unknown", retryable: false }`, non-retryable).
- **Shared v2 parser, list-by-ID repository and publish-time validator (`STY-185`).**
  - `apps/api/src/roadmaps_api/roadmap_snapshot.py`: `ROADMAP_SNAPSHOT_VERSION = 2`,
    `Unreadable`, `UnreadableSnapshotError`, `RoadmapSnapshot`, `SnapshotItem`,
    `SnapshotListReader`, `ResolvedSnapshotLists`, `ResolvedRoadmapSnapshot`,
    `ResolvedSnapshotItem`, `parse_roadmap_snapshot`, `resolve_roadmap_snapshot`.
  - `apps/api/src/roadmaps_api/repositories/snapshot_lists.py`: `SnapshotListsRepository`
    (`families`, `categories`, `tags`, `organisations` — active and retired, explicit
    `tenant_id` filter beside forced RLS, bytewise `COLLATE "C"` ordering).
  - `apps/api/src/roadmaps_api/repositories/roadmap_snapshots.py`: `ReadStoredSnapshot`,
    `latest_publications_select(tenant_id, roadmap_id, *, snapshot_id=None)` and
    `RoadmapSnapshotsRepository.get_snapshot(roadmap_id, snapshot_id)`.
  - `apps/api/src/roadmaps_api/services/roadmap_snapshots.py`: `resolve_stored_snapshot`
    (parses, resolves current tenant lists, logs `roadmap_snapshot.unreadable` at `error`
    level with parsed DB row UUIDs `tenant_id`, `roadmap_id`, `snapshot_id`, closed
    `reason` and `code` only, and raises `409 roadmap.snapshot_unreadable`).

### Scenario evidence

| Scenario                                                                                             | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3 single-snapshot read, live/retired lists, ordering, S5 agreement, retired/foreign 404, 409 + logs | `test_roadmap_snapshot.py` (20 pure unit tests for v2 parsing, item ordering, list rank/dedup, all 3 `Unreadable` reasons); `test_roadmap_snapshots_repository.py` (`get_snapshot` metadata agreement across all author kinds/unpublish/non-v2, scope/tenant isolation, `SnapshotListsRepository` active+retired bytewise order & RLS fail-closed); `test_roadmap_snapshots_api.py` (exact wire shape, S5 agreement, pre-lookup retired visibility, foreign/lists `404`, `409 roadmap.snapshot_unreadable` + clean `roadmap_snapshot.unreadable` logs without payload text, cross-tenant list UUID `409`, `begin_one_snapshot` isolation); `test_public_read.py` (11 tests proving shared parser/resolver preserve public read without leaking `short_name` or internal IDs). |
| S4 role matrix, cross-tenant isolation, read-only GET, OpenAPI, `packages/api-types` & editor error  | `test_authorisation.py` (`CALL_SPECS` entry across all 7 principals, cross-tenant sweep, read-only GET `_WriteTracker` sweep, and `test_roadmap_snapshots_are_isolated_across_tenants`); `test_wire_contract.py`; `test_openapi.py`; `test_export_openapi.py`; `test_logs.py`; `pnpm api:openapi:check`; `pnpm api-types:check`; `api-error.test.ts` + `pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:build`, and focused editor Vitest suites.                                                                                                                                                                                                                                                                                                                    |

Test-first: delivered in three red-green slices before production edits. Slice 1
(`test_roadmap_snapshot.py`) failed collection with `ModuleNotFoundError` for
`roadmaps_api.roadmap_snapshot`, then passed 20/20 (100% coverage). Slice 2
(`test_roadmap_snapshots_repository.py`) failed collection with `ImportError` for
`ReadStoredSnapshot` / `SnapshotListsRepository`, then passed 36/36 alongside
`test_public_read.py` (100% coverage on all five new/touched modules). Slice 3
(`test_roadmap_snapshots_api.py`, `test_authorisation.py`) failed 16/62 before adding
the service and route, then passed 62/62 (100% coverage). `pnpm editor:typecheck` failed
on unmapped `"roadmap.snapshot_unreadable"` in `api-error.ts` and `api-error.test.ts`
until mapped. Focused verification passed 340/340 API tests (100% line and branch coverage
across all new and modified snapshot modules), 12/12 `@roadmaps/api-types` tests, 386/386
related editor Vitest tests (9 files), `pnpm api:lint`, `pnpm api:typecheck`,
`pnpm api:openapi:check`, `pnpm api-types:check`, `pnpm editor:typecheck`,
`pnpm editor:lint`, `pnpm editor:build`, `pnpm site:typecheck`, `pnpm format:check`,
`pnpm test:docs` (420/420) and `pnpm knip`.
