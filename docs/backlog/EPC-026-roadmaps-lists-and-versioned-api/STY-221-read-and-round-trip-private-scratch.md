# STY-221: Read private edits with their original bases and pending tags

- **Status**: Proposed — split from STY-183 on 2026-12-16.
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-220 (hard)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §STY-143 to STY-150 amendments, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020 §Validation
- **Suggested model**: Opus — bounded response models and private tag resolution
- **Delivered**: _(PR link in merge history)_

## Summary

An editor can recover their own private edits, including new tag names
and changes waiting beneath a removal. A read resolves existing tags without
creating any. Save and recovery use the same rules for unreadable data.
This does not yet show which roadmaps have private edits.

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

- **D1** (owner, 2026-12-16, sizing approval): take S1 and S4 verbatim from [STY-183](STY-183-private-server-scratch-read-discard-version-guard-and-presence-api.md).
  Its D2–D3, D6 and D8 settle Q1 and Q4, including the typed response, shared
  stored reader, safe logging, error mapping and ADR-015/017 amendments.
  Keep schema version 1; prove old payloads and private tags round-trip.
- **D2** (owner, 2026-12-16, sizing approval): S6 adds GET and referenced
  tag isolation to STY-220's write coverage. Regenerate the contract and
  keep parity Save working, including both Save routes' removal suppression.
