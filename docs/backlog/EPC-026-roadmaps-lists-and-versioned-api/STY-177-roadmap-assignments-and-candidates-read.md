# STY-177: Read roadmap assignments and eligible leads

- **Status**: Proposed
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-127 (hard), STY-137 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §STY-127 and
  STY-128, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor, §STY-116,
  §STY-130 and STY-132 amendments; ADR-019 §What members and assigned leads may do,
  §Enforcement, §STY-111 / STY-167 amendments
- **Suggested model**: Opus — assignment eligibility and tenant isolation
- **Delivered**: _(PR link in merge history)_

## Summary

Every member can see active assignments. Callers who can assign also get eligible
Product Leads from the same snapshot.

## Scope

Deliver one tenant-wide GET without changing roadmap responses. Share the eligibility
rule with later writes. Test filtered and stale rows, disabled active leads, Viewer
null candidates, no email disclosure and snapshot consistency on PostgreSQL. Update
TM-45. Regenerate OpenAPI and API types, cover route policy and isolation, and update
the relevant threat-model evidence.

## Acceptance criteria

### S1: Every tenant member reads active roadmap assignments without leaking retired roadmaps or demoted leads

**Given** a tenant with active roadmaps, a retired roadmap, active Product Leads assigned
to roadmaps, a former lead demoted to Viewer (retaining an assignment row per `ADR-019`),
and an ended assignment
**When** any active member (Admin, Product Lead or Viewer) calls the tenant-wide
assignments read endpoint
**Then** the response returns only active assignments on non-retired roadmaps whose
assigned person holds an active membership with `roadmaps:edit` now, including each
person's `id` and `displayName` (never email addresses)
**And** retired roadmaps, ended assignments, demoted Viewers and ended members are omitted
so no retirement or stale lead leaks; non-members receive `404`

### S2: Callers who can assign receive server-computed eligible lead candidates

**Given** a tenant with Admins (`roadmaps:edit-any`, no `roadmaps:edit`), Product Leads
(`roadmaps:edit`) and Viewers (no permissions)
**When** an Admin (`assignments:manage`) or a Product Lead holding `roadmaps:edit` reads
eligible lead candidates
**Then** the API returns only active members whose current role holds `roadmaps:edit`
(never Viewers, Admins, ended members or disabled people if excluded per Q2), with `id`
and `displayName` so the editor never hard-codes role names

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1, S2 verbatim from
  [STY-167](STY-167-roadmap-assignments-api.md#decisions). Its D5 and D7 govern this
  scope.
