# STY-175: Guard roadmap writes against concurrent access changes

- **Status**: Proposed
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-166 (hard)
- **Binding ADRs**: ADR-015 §Tenancy, §Editing, §Roles, operation and data protection,
  §STY-143 to STY-150 amendments, §STY-166 amendments; ADR-017 §Migrations, §STY-166
  amendments; ADR-019 §Enforcement, §STY-111 / STY-167 amendments
- **Suggested model**: Opus — database privileges and concurrent access changes
- **Delivered**: _(PR link in merge history)_

## Summary

A concurrent change of role, membership or assignment cannot leave a scratch or grant
an unintended assignment when someone creates a roadmap.

## Scope

Guard scratch, save, save-and-publish, publish, unpublish and creation, including
replay. Check the active membership and role and, where required, assignment under
`FOR SHARE` in the agreed order. Prove both race orders on PostgreSQL with real
membership IDs, including ended membership (404), changed role or lost assignment
(403). Keep reads unlocked and leave lists to CHO-101.

## Acceptance criteria

### S3: Concurrent scratch writes cannot leave an orphan scratch after access ends

**Given** an assigned Product Lead (or Admin) calling `PUT /scratch` (or a save)
concurrently with a Tenant Admin ending their membership, demoting their role off edit
rights (per Q3), or ending their roadmap assignment
**When** the two transactions interleave on real PostgreSQL connections
**Then** either the write finishes before the access change commits and its scratch is
deleted by the access change, or the write observes the ended membership, changed
`role_id` or ended assignment and is refused without writing a scratch — never leaving an
orphan scratch row behind

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S3 verbatim from
  [STY-166](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-166-cross-person-scratch-deletion-and-access-change-race-guard.md#decisions).
  Its D4–D6 govern this scope.
