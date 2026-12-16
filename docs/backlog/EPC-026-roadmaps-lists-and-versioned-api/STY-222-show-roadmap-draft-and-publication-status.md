# STY-222: Distinguish the latest draft from the published snapshot

- **Status**: Proposed — split from STY-184 on 2026-12-16.
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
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

- **D1** (owner, 2026-12-16, sizing approval): take S1 verbatim from [STY-184](STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md).
  Its D2–D3 supersede S1's flat fields: use `latestSnapshot`, nullable
  `publication` and `hasUnpublishedChanges` on all six routes. Preserve
  caller presence if present and update parity consumers, fixtures and fakes.
- **D2** (owner, 2026-12-16, sizing approval): apply STY-184 S4's contract
  and isolation checks only to the changed responses. STY-223 and STY-184 own
  the two new routes. No migration or editor status UI.
