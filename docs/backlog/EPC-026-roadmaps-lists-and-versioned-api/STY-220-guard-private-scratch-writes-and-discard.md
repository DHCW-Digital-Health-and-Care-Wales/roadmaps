# STY-220: Guard private scratch writes and discard against stale versions

- **Status**: Proposed — split from STY-183 on 2026-12-16.
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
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

- **D1** (owner, 2026-12-16, sizing approval): take S2–S3 verbatim from [STY-183](STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md).
  Apply its D4–D5 (Q2–Q3), including both race orders, ADR-015 amendments
  and the temporary editor Save shim. Ship the required PUT field, DELETE,
  regenerated contract and callers together.
- **D2** (owner, 2026-12-16, sizing approval): S6 covers PUT and DELETE here;
  STY-221 adds GET. Keep full-stack Save working; do not activate live sync.
