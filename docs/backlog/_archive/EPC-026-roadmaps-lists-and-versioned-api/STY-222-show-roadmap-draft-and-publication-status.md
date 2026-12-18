# STY-222: Distinguish the latest draft from the published snapshot

- **Status**: Done — `latestSnapshot`, `publication` and `hasUnpublishedChanges` returned across all six roadmap responses and mapped in parity editor consumers
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-137 (hard, Done), STY-140 (hard, Done), STY-141 (hard, Done), STY-183 (preferred order)
- **Binding ADRs**: ADR-015 §History, §Publication, §STY-135 to STY-138 amendments, §STY-140 amendments, §STY-147 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement
- **Suggested model**: Opus — one consistent read shape across every roadmap response
- **Delivered**: _(PR link in merge history)_

## Summary

Members can tell whether the published version matches the shared draft.
Use the two snapshot identities, not the roadmap revision. Change the API,
generated types and existing editor consumers together without changing the
screens. History and preview reads follow separately.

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

### S4: Role-by-route matrix, cross-tenant isolation and OpenAPI contract hold

**Given** the generated authorisation matrix, cross-tenant sweep and OpenAPI /
`packages/api-types` checks against real PostgreSQL 18
**When** `GET …/snapshots` and `GET …/snapshots/{snapshotId}` run across all caller roles
and tenants
**Then** every active member of the tenant reads current roadmaps' snapshots (`tenant_member`
policy, `ADR-019` Option 1), non-members and ended members receive `404`, anonymous callers
receive `401`, and `packages/api-types` plus `ApiRoadmapRepository` stay aligned and green

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): take S1 verbatim from [STY-184](../../EPC-026-roadmaps-lists-and-versioned-api/STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md).
  Its D2–D3 supersede S1's flat fields: use `latestSnapshot`, nullable
  `publication` and `hasUnpublishedChanges` on all six routes. Preserve
  caller presence if present and update parity consumers, fixtures and fakes.
- **D2** (owner, 2026-12-16, sizing approval): apply STY-184 S4's contract
  and isolation checks only to the changed responses. STY-223 and STY-184 own
  the two new routes. No migration or editor status UI.

## Delivery

### Departures

- **None from D1, D2 or `STY-184` D2–D3.** Replaced flat `published: bool` on
  `RoadmapResponse` across all six `_roadmap()` routes with `latestSnapshot`, nullable
  `publication` and `hasUnpublishedChanges`, preserved `hasScratch`, `canEdit` and
  `canPublish`, loaded all three in one `ReadRoadmap` SQL statement via a `JOIN LATERAL`
  sharing `latest_roadmap_snapshot_select` with `PublicationsRepository.latest_snapshot_id`
  (walking `uq_change_sets_roadmap_revision`) and tenant-scoped outer joins to active
  `publications` + pinned snapshot's `change_sets.revision` with zero DB migration,
  regenerated OpenAPI and `@roadmaps/api-types`, and updated `ApiRoadmapRepository`
  (`toRoadmap`, `asAsked`, `publishRoadmapChanges`), test builders, specs and `FakeApi`
  while leaving `domain/roadmap/roadmap.ts` and all UI screens unchanged.

### Contract for dependents

- **`RoadmapResponse` draft-vs-published status (`STY-223`, `STY-184`, `STY-185`, `STY-227`,
  `STY-187`, `STY-189`).** Every route returning `RoadmapResponse` (`GET …/roadmaps`,
  `POST …/roadmaps`, `POST …/publish`, `POST …/unpublish`, `POST …/save`,
  `POST …/save-and-publish`) returns:
  - `latestSnapshot`: `{ id: UUID, revision: int }` (non-null; `revision` is the snapshot's
    own `change_sets.revision`, never `roadmaps.revision`),
  - `publication`: `{ snapshotId: UUID, revision: int, publishedAt: datetime } | null`
    (`revision` is the pinned snapshot's own `change_sets.revision`; `null` when
    unpublished or retired),
  - `hasUnpublishedChanges`: `bool` (`publication is not None and publication.snapshotId !=
latestSnapshot.id`; `False` when unpublished or retired),
    alongside `hasScratch`, `canEdit`, `canPublish` and `revision`.
- **Shared latest-snapshot query (`STY-223`, `STY-185`).**
  `apps/api/src/roadmaps_api/repositories/publications.py:latest_roadmap_snapshot_select(tenant_id, roadmap_id)`
  returns `Select[UUID, int]` of `(Snapshot.id, ChangeSet.revision)` filtering
  `ChangeSet.tenant_id`, `ChangeSet.scope == "roadmap"` and `ChangeSet.scope_id` ordered by
  `ChangeSet.revision DESC LIMIT 1` to walk `uq_change_sets_roadmap_revision`, shared by
  `PublicationsRepository.latest_snapshot_id()` and `RoadmapsRepository._select_roadmaps()`.
- **Editor parity consumers (`STY-227`, `STY-187`).** `ApiRoadmapRepository` derives
  `published = roadmap.publication !== null` in `toRoadmap`, `asAsked` and
  `publishRoadmapChanges`; `createTestRoadmapResponse` and `FakeApi.listed()` default to
  published at `latestSnapshot` (`hasUnpublishedChanges: false`), leaving
  `apps/editor/src/domain/roadmap/roadmap.ts` unchanged until `STY-227`.

### Scenario evidence

| Scenario                                                                  | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 `RoadmapsRepository` & `PublicationsRepository` single-statement SQL   | `test_roadmaps_repository.py` (all 4 S1 states + republished with ended publications + retired roadmap + other tenant + single `FROM roadmaps` statement + zero references to frozen `roadmaps.published`); `test_publications.py` (`latest_snapshot_id` skipping `'publish'`/`'unpublish'` change sets, `EXPLAIN` walking `uq_change_sets_roadmap_revision`, and `test_row_level_security_keeps_each_tenant_s_publications_its_own`); `test_roadmap_change_sets.py` (`test_rls_isolates_tenants_across_roadmaps`), `test_snapshots.py` (`test_the_app_reads_its_tenant_s_snapshots_and_nobody_rewrites_one`) and `test_schema_and_privileges.py` (`test_every_table_except_alembic_version_has_forced_rls_and_a_policy`) for forced RLS fail-closed coverage on `roadmaps`, `snapshots` and `publications`. |
| S1 all four states across all six `_roadmap()` routes                     | `test_roadmaps_list.py` (exact wire contract, all 4 S1 states via `test_list_roadmaps_exposes_draft_vs_published_status_across_all_four_states`, `begin_one_snapshot` consistency across concurrent save+unassign+delete); `test_create_roadmap.py` (fresh create, replay after save, replay after publish+retire); `test_publish_roadmap.py` (publish with `revision > latestSnapshot.revision`, supersede, unpublish, no-op, replay after save); `test_roadmap_save.py`, `test_save_and_publish.py`, `test_roadmap_save_api.py` (save `NONE`/`IF_PUBLISHED`/converged, save-and-publish, replays).                                                                                                                                                                                                         |
| S4 role matrix, cross-tenant isolation, OpenAPI & editor parity alignment | `test_authorisation.py` (all `CALL_SPECS` routes across all 7 principals, cross-tenant sweep, read-only GET write-tracker sweep, and `test_roadmap_draft_and_publication_status_is_isolated_across_tenants`); `test_wire_contract.py`; `test_openapi.py`; `test_export_openapi.py`; `pnpm api:openapi:check`; `pnpm api-types:check`; `api-roadmap-repository.test.ts` (including `publication !== null` cases), `api-roadmap-repository-publish.test.ts`, `api-mode.test.tsx`, `composition.test.ts`, `pnpm editor:typecheck`, `pnpm editor:lint`, `pnpm editor:build`.                                                                                                                                                                                                                                     |

Test-first: delivered in three red-green slices before production edits. Slice 1
(`test_roadmaps_repository.py`, `test_publications.py`) failed collection with `ImportError`
on `LatestSnapshot` and `latest_roadmap_snapshot_select` before repository edits, then
passed 28/28 tests. Slice 2 (`test_roadmaps_list.py`, `test_create_roadmap.py`,
`test_publish_roadmap.py`, `test_roadmap_save_api.py`, `test_save_and_publish.py`,
`test_roadmap_save.py`, `test_authorisation.py`) failed 87 of 163 tests before service and
route edits, then passed 193/193 focused PostgreSQL 18 tests. Slice 3 (`pnpm api:contract`
followed by editor test/fixture/fake edits) failed 3 `TS2339` errors on
`api-roadmap-repository.ts` (`Property 'published' does not exist on type 'RoadmapResponse'`)
and 22 of 172 Vitest assertions before updating `api-roadmap-repository.ts`, then passed
`editor:typecheck`, `editor:lint`, `editor:build`, and 182/182 related Vitest tests (4 files).
