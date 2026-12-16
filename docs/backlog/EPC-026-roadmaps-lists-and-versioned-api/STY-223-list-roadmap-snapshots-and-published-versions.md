# STY-223: List all saved snapshots or distinct published versions

- **Status**: Proposed — split from STY-184 on 2026-12-16.
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-222 (hard)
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

- **D1** (owner, 2026-12-16, sizing approval): take S2 and S5 verbatim from [STY-184](STY-184-roadmap-publication-status-snapshot-list-and-single-snapshot-read-api.md).
  Its D4–D5 and D7–D10 settle cursors, visibility, author and shared metadata.
  Group before applying the publication cursor. Keep the snapshot revision
  distinct from the publish revision, including after unpublish.
- **D2** (owner, 2026-12-16, sizing approval): apply S4 to the list and
  regenerate its contract here. STY-184 adds the detail route, completes
  S4 and proves S5's agreement between both lists and the single read.
