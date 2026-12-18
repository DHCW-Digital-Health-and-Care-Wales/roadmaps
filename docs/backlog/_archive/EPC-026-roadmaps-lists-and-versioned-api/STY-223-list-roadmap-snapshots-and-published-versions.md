# STY-223: List all saved snapshots or distinct published versions

- **Status**: Done — `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots` pages all saved snapshots or distinct published versions with shared snapshot metadata
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-222 (hard, Done)
- **Binding ADRs**: ADR-015 §History, §Publication, §STY-135 to STY-138 amendments, §STY-140 amendments, §STY-147 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement
- **Suggested model**: Opus — two keyset orders with shared snapshot metadata
- **Delivered**: _(PR link in merge history)_

## Summary

Members can page through all saves or see just the versions published
at least once. Republishing moves a version to the front without duplicating
it. The API returns metadata, not the saved roadmap content.

## Acceptance criteria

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

- **D1** (owner, 2026-12-16, sizing approval): take S2 and S5 verbatim from [STY-184](../../EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md).
  Its D4–D5 and D7–D10 settle cursors, visibility, author and shared metadata.
  Group before applying the publication cursor. Keep the snapshot revision
  distinct from the publish revision, including after unpublish.
- **D2** (owner, 2026-12-16, sizing approval): apply S4 to the list and
  regenerate its contract here. STY-184 adds the detail route, completes
  S4 and proves S5's agreement between both lists and the single read.

## Delivery

### Departures

- **None from D1, D2 or `STY-184` D4–D5, D7–D10.** Added
  `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots` (`tenant_member` policy)
  in its own vertical triad (`repositories/roadmap_snapshots.py`,
  `services/roadmap_snapshots.py`, `routes/roadmap_snapshots.py`), mounted from
  `routes/api_v1.py`, with zero DB migration. Extracted shared `readable_roadmap` into
  `services/edit_rights.py` (reused by `RoadmapsService.list_roadmap_items`) and shared
  `MAX_REVISION = 2**53 - 1` into `wire.py` (reused by `scratch_payload.py`). Updated
  `docs/GLOSSARY.md` (`Published versions` from `_(planned)_` to `_(API only)_`) and
  regenerated `apps/api/openapi.json` and `packages/api-types/src/generated/`.

### Contract for dependents

- **Snapshot list endpoint (`STY-184`, `STY-224`, `STY-188`, `STY-229`).**
  `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/snapshots` (`tenant_member`):
  - Strict `ApiRequestModel` query (`ListRoadmapSnapshotsQuery`): `limit` (`1..100`, default
    `50`), `beforeRevision` (`1..2**53 - 1`, optional), `publishedOnly` (`bool`, default
    `false`); unknown and `snake_case` parameters return `422 extra_forbidden`.
  - Envelope (`RoadmapSnapshotsResponse`): `{ snapshots: RoadmapSnapshotResponse[], nextBeforeRevision: int | null }`.
  - Shared snapshot metadata (`RoadmapSnapshotResponse`): `id`, `revision` (the snapshot's
    own `change_sets.revision`, kept distinct from publish revision in both modes and after
    unpublish), `kind` (`SnapshotKind`, closed 9-value enum), `createdAt` (from
    `snapshots.created_at`), `author` (`SnapshotAuthorResponse`: `{ kind: SnapshotAuthorKind, displayName: str | None }`, via `LEFT OUTER JOIN people`, never email or raw
    `actor_ref`), `note` (`str | None`), `lastPublishedAt` (`datetime | None`),
    `isPublished` (`bool`), and `isLatestDraft` (`bool`).
  - Unfiltered by `schema_version` (`STY-184` D7).
- **Reusable repository, service and route primitives (`STY-184`).**
  - `repositories/roadmap_snapshots.py`: `SnapshotKind`, `SNAPSHOT_KINDS`,
    `SnapshotAuthorKind`, `SNAPSHOT_AUTHOR_KINDS`, `SnapshotAuthor`, `ReadSnapshot`,
    `latest_publications_select(tenant_id, roadmap_id)` (SQLAlchemy 2.1 `distinct_on` over
    `publications` ordered by publish change set `revision DESC`; execute with
    `.execution_options(include_ended=True)` so `SoftEndMixin` retains ended publications).
  - `services/edit_rights.py`: `readable_roadmap(session, tenant, roadmap_id)` checks
    existence and retired-roadmap visibility (`can_edit_roadmap`, `404` otherwise) before
    any snapshot lookup, returning `ReadRoadmap` (with `latest_snapshot` and active
    `publication` from the same `REPEATABLE READ READ ONLY` transaction).
  - `services/roadmap_snapshots.py`: `RoadmapSnapshotMetadata`, `snapshot_metadata(...)`,
    `RoadmapSnapshotsService` / `RoadmapSnapshotsSvc`.
  - `routes/roadmap_snapshots.py`: `SnapshotAuthorResponse`, `RoadmapSnapshotResponse`,
    `snapshot_response(...)` — `STY-184` can subclass `RoadmapSnapshotResponse` or compose
    its metadata directly alongside `roadmap` and `items`.
- **Save-note verification (`STY-224`).** `GET …/snapshots` exposes `change_sets.note`
  verbatim as nullable `note`, ready for `STY-224`'s save-note proofs.

### Scenario evidence

| Scenario                                                                      | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2 list snapshots, author attribution, no emails/`actor_ref`, retired `404`   | `test_roadmap_snapshots_repository.py` (`test_list_all_snapshots_returns_metadata_authors_and_walks_revision_index` — active/ended/unseen person under `people` RLS, `platform_job`, `system`, `EXPLAIN` walking `uq_change_sets_roadmap_revision`, no `identities` query, no `schema_version` filter; `test_repository_enforces_tenant_isolation_and_fails_closed_without_rls_tenant`); `test_roadmap_snapshots_api.py` (exact wire contract & headers, retired-roadmap visibility checked before snapshot query, `begin_one_snapshot` single-snapshot consistency, strict `Query()` validation).                                                                         |
| S5 `publishedOnly=true` >10 versions, republish cursor, unpublish & agreement | `test_roadmap_snapshots_repository.py` (`test_list_published_only_deduplicates_before_cursor_and_survives_unpublish`); `test_roadmap_snapshots_api.py` (`test_published_only_pages_distinct_versions_republishes_without_duplicates_and_agrees`, `test_is_latest_draft_stays_accurate_when_latest_draft_lands_on_page_2_of_published_only`) — proves 12 published versions + interim saves, November republished after December with zero duplicates across pages, publish-revision cursor distinct from snapshot `revision`, unpublish preserving history & `lastPublishedAt`, never-published empty page, and agreement with `publishedOnly=false` and `GET …/roadmaps`. |
| S4 role matrix, cross-tenant isolation, read-only GET, OpenAPI & editor types | `test_authorisation.py` (`CALL_SPECS` entry across all 7 principals, cross-tenant sweep, read-only GET `_WriteTracker` sweep, and `test_roadmap_snapshots_are_isolated_across_tenants`); `test_wire_contract.py`; `test_openapi.py`; `test_export_openapi.py`; `pnpm api:openapi:check`; `pnpm api-types:check`; `pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:build`, and focused Vitest (`api-roadmap-repository.test.ts`, `api-roadmap-repository-publish.test.ts`, `api-mode.test.tsx`).                                                                                                                                                                   |

Test-first: delivered in two red-green slices before production edits. Slice 1
(`test_roadmap_snapshots_repository.py`) failed collection with `ModuleNotFoundError` for
`roadmaps_api.repositories.roadmap_snapshots`, then passed 3/3 PostgreSQL 18 tests with
100% line and branch coverage. Slice 2 (`test_roadmap_snapshots_api.py`,
`test_authorisation.py`) failed 33 of 54 tests before implementing the service and route,
then passed 334/334 focused API tests (100% line and branch coverage on all new snapshot
modules), 172/172 focused editor Vitest tests, `pnpm api:lint`, `pnpm api:typecheck`,
`pnpm api:openapi:check`, `pnpm api-types:check`, `pnpm editor:typecheck`,
`pnpm editor:lint`, `pnpm editor:build`, `pnpm format:check`, `pnpm test:docs` (420/420)
and `pnpm knip`.
