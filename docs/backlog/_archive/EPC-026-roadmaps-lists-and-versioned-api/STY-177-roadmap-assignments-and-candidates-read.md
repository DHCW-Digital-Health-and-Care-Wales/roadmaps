# STY-177: Read roadmap assignments and eligible leads

- **Status**: Done
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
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

### S1: Every tenant member reads active roadmap assignments without leaking retired roadmaps or demoted leads ✅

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

### S2: Callers who can assign receive server-computed eligible lead candidates ✅

**Given** a tenant with Admins (`roadmaps:edit-any`, no `roadmaps:edit`), Product Leads
(`roadmaps:edit`) and Viewers (no permissions)
**When** an Admin (`assignments:manage`) or a Product Lead holding `roadmaps:edit` reads
eligible lead candidates
**Then** the API returns only active members whose current role holds `roadmaps:edit`
(never Viewers, Admins, ended members or disabled people if excluded per Q2), with `id`
and `displayName` so the editor never hard-codes role names

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1, S2 verbatim from
  [STY-167](../../EPC-026-roadmaps-lists-and-versioned-api/STY-167-roadmap-assignments-api.md#decisions).
  Its D5 and D7 govern this scope.

## Delivery

### Departures

None. `STY-167` D5 gives S1 and S2's `id` the wire name `personId`. D7 settles S2's
disabled-person question. S1's stale assignments are deliberately seeded because
`STY-111` now ends them on role change away from `roadmaps:edit` or membership removal.

### Contract for dependents

- **`STY-167`** can narrow `RoadmapAssignmentRepository._eligible_person_ids` to the
  target under the access lock. Both lists use this SQL select of active memberships
  with the required grant. The service supplies `Permission.ROADMAPS_EDIT.value`
  because repositories sit below `authz` (ADR-017). Eligibility ignores
  `people.disabled_at`. The write must distinguish a missing active membership
  from one without the grant (D8).
- **`STY-180`, `STY-168`, `STY-182`, `STY-169`** share
  `GET /api/v1/tenants/{tenantSlug}/roadmap-assignments` (`RoadmapAssignmentsResponse`).
  Join `assignments` to roadmaps by `roadmapId` (UUID) and members by `personId`.
  Names come back as stored. `assignableMembers` is always present, with all eligible
  members, including those already assigned, for callers holding `assignments:manage`
  or `roadmaps:edit` (`[]` when none), and `null` for everyone else. `GET …/roadmaps`
  and the public product lead text are unchanged.

### Scenario evidence

| Scenario                 | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1, S2, projection       | `test_roadmap_assignments_read.py` (`test_members_see_only_current_assignments_and_candidates_by_permission`) checks exact JSON and captured SQL for all shipped roles and two custom roles. It covers retired roadmaps, ended assignments and memberships, stale Viewer and Admin assignments, a shared person across tenants, a disabled active lead, an unassigned lead and no identity or disabled-state reads. The Viewer and a member manager without either grant get `null` with only one name query. Reading and discarding candidates failed the test. |
| S1, S2, order            | `test_both_lists_order_names_trimmed_and_folded_then_by_id_within_roadmap_slug` checks reversed roadmap creation order and case and padding variants inserted highest id first. Removing the slug, `lower`, `btrim` or person id individually failed the test.                                                                                                                                                                                                                                                                                                   |
| S1, S2, transaction mode | `test_members_see_only_current_assignments_and_candidates_by_permission` checks that PostgreSQL reports `REPEATABLE READ READ ONLY` on the assignments query for all five callers, including both that receive just one list.                                                                                                                                                                                                                                                                                                                                    |
| S1, S2, snapshot         | `test_a_removal_between_the_reads_is_not_half_seen` commits a membership and assignment end on a second connection before the candidate query. Both lists contain the lead during that request and both are empty on the next. With `READ COMMITTED` the candidates went missing during the first request.                                                                                                                                                                                                                                                       |
| S1, policy and isolation | `test_authorisation.py` covers `tenant_member()`, non-member `404 request.not_found`, the cross-tenant sweep and the check for domain writes on GET. Migration `0006` already grants `roadmaps_app` the required `SELECT`.                                                                                                                                                                                                                                                                                                                                       |
