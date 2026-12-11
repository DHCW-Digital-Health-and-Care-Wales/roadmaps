# STY-167: Roadmap assignments API — reading, assigning and unassigning Product Leads

- **Status**: Needs grilling — adds tenant-wide active assignment reads, server-computed
  lead eligibility and full `ADR-019` assign/unassign endpoints with scratch cleanup
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-127 (hard, Done), STY-137 (hard, Done), STY-166 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §STY-127 and
  STY-128 amendments; ADR-017 §Errors, §The contract with the editor; ADR-019 §What
  members and assigned leads may do, §Enforcement
- **Suggested model**: Opus — object-level authorisation (Admin vs assigned lead),
  access-scope locking, retired-roadmap non-leakage and scratch cleanup
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the API endpoints for viewing and managing who is assigned to lead each roadmap under
full `ADR-019` rules, leaving `GET /api/v1/tenants/{tenantSlug}/roadmaps` unchanged. Every
tenant member can read active roadmap assignments (filtered to active `roadmaps:edit`
members on active roadmaps, with display names) so the editor can show who leads each
roadmap without leaking retired roadmaps or demoted leads. Holders of `assignments:manage`
can assign any eligible `roadmaps:edit` member or unassign any assigned member on any
active roadmap; assigned
Product Leads can add eligible co-leads to their roadmaps and unassign themselves (even as
the last lead), deleting the unassigned person's scratch atomically via `STY-166`.

## Scope

API routes, services and `RoadmapAssignmentRepository` read/end extensions under
`apps/api/src/roadmaps_api/`, OpenAPI and `packages/api-types` regeneration, editor
`api-error.ts` mappings, and real-PostgreSQL integration, role-by-route matrix,
cross-tenant sweep and concurrency tests. No editor screens (`STY-168`, `STY-169`).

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

### S3: Admins assign or unassign anyone; assigned Product Leads add co-leads and unassign themselves

**Given** an active roadmap in tenant T and a tenant member
**When** a Tenant Admin (`assignments:manage`) assigns an eligible `roadmaps:edit` member
or unassigns any assigned member, or an assigned Product Lead assigns an eligible co-lead
or unassigns themselves (including as the last assigned lead)
**Then** the API locks the tenant's `'access'` scope, re-checks roadmap activity, caller
authority and (on assign) target eligibility under the lock, writes the assignment insert
or soft-end (`ended_at`) as a completed `'access'` change set with idempotency, and on
unassign deletes the unassigned person's scratch for that roadmap via `STY-166` in the
same transaction (unless the person still holds `roadmaps:edit-any`)
**And** assigning someone already actively assigned (or unassigning someone not actively
assigned) converges cleanly without recording an empty change set (`ADR-015` convergent
no-op)
**And** a missing or retired roadmap answers `404` uniformly; an assigned lead attempting
to unassign another lead, an unassigned lead attempting any change, or a Viewer attempting
any change receives `403`; attempting to assign a Viewer, an Admin (`roadmaps:edit-any`
without `roadmaps:edit`) or a non-member is refused (proved by the role-by-route matrix
and cross-tenant sweep)

## Open questions

- **Q1**: Exact URL shape and candidate-list delivery:
  - (a) `GET /api/v1/tenants/{tenantSlug}/roadmap-assignments` returning
    `{ assignments: [{ roadmapId, person: { id, displayName } }], eligibleLeads: [{ id, displayName }] | null }`
    — populating `eligibleLeads` **only** for callers who can assign (`assignments:manage`
    or `roadmaps:edit`, required nullable `null` for Viewers per `ADR-017` _STY-116
    amendments_) — plus
    `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/leads/{personId}` and
    `DELETE /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/leads/{personId}`
    (recommended) — one cached tenant read feeds both `Roadmap detail` and `Members` with
    zero extra round-trip, avoids disclosing candidate-filtering signals to Viewers, and
    makes assign/unassign naturally idempotent per `(roadmapId, personId)`.
  - (b) Separate `GET …/eligible-leads` endpoint alongside `GET …/roadmap-assignments`,
    and `POST …/leads` + `DELETE …/leads/{personId}` — separates candidate reads from
    assignment reads, adds an extra query hook in the editor.
- **Q2**: Should `eligibleLeads` / assignment writes refuse a **disabled** person
  (disabled via `STY-104`'s platform job, whose membership row is still active), and who
  may learn that a colleague is disabled (noting `STY-111` D8 scopes `management.disabled`
  on `GET …/members` to `members:manage` callers only)?
  - (a) Exclude disabled people from `eligibleLeads` and refuse assigning a disabled
    person (`assignment.not_eligible`) while allowing `assignments:manage` to unassign
    one (recommended) — prevents assigning a locked-out person and discloses nothing to
    Viewers (who receive no `eligibleLeads` and get `403`), accepting as a residual that a
    non-admin `roadmaps:edit` holder can infer a colleague's disabled state by comparing
    `GET /members` against `eligibleLeads`.
  - (b) Apply the disabled filter and refusal only for `members:manage` callers — hides
    platform-wide disabled state from non-admin Product Leads too (a disabled person's
    requests are already refused by `ADR-018` until re-enabled), at the cost of letting an
    assigned lead add a disabled colleague as co-lead.
  - (c) Check only active membership + `roadmaps:edit` regardless of `disabled_at` —
    simplest query and zero disabled-state signal, lets an Admin unknowingly assign a
    disabled user.
- **Q3**: Error code and HTTP status when attempting to assign a tenant member who does
  not hold `roadmaps:edit` (e.g. a Viewer or an Admin) vs a person who is not an active
  member of the tenant:
  - (a) `409 assignment.not_eligible` (or `422`) when the target is an active tenant
    member without `roadmaps:edit`, and `404 request.not_found` when the target `personId`
    is not an active member of the tenant (recommended) — avoids cross-tenant person ID
    enumeration (other tenants' `personId`s answer `404`) while giving the UI a clear
    refusal if a member was concurrently demoted.
  - (b) `404 request.not_found` for both — hides role state, gives less helpful feedback
    on concurrent role demotion.
- **Q4**: settled by D2 below.

## Decisions

- **D1** (owner, 2026-12-09, access and assignments planning R1 #2a, #3a and R2 #2a, #3a
  with Opus): keep inviting and assigning separate, enforce full `ADR-019` assignment
  rules (Admins via `assignments:manage`, assigned Product Leads adding co-leads and
  self-unassigning), leave `GET /roadmaps` (`RoadmapResponse`) unchanged in favour of one
  tenant-wide assignments read returning display names and server-computed eligibility,
  and run independently of `STY-111` (hard dependency on `STY-166` alone).
- **D2** (owner, 2026-12-10, Prototype 2
  [members-and-assignments-ux-analysis](../../analysis/members-and-assignments-ux-analysis.md)
  Journey 3 grilling R2 #1 & R3 #1a; settles Q4): role changes leaving `roadmaps:edit`
  (Product Lead → Viewer or Product Lead → Admin) soft-end the member's active
  `roadmap_assignments` in the same `'access'` change set (`STY-111` D3, amending
  `ADR-019` Option 15). Dormant assignment rows therefore do not persist, so `STY-167`
  exposes no dormant-row read or cleanup surface while keeping S1's active `roadmaps:edit`
  membership filter as defence in depth.
- **D3** (owner, 2026-12-10, `STY-166` grilling R1 #3a, #6a, with Opus): on unassign, call
  `STY-166`'s `delete_person_roadmap_scratch(p_roadmap_id, p_person_id)` as a separate SQL
  statement **after** soft-ending the `roadmap_assignments` row (never inside one CTE, so
  under `READ COMMITTED` it sees any scratch committed by a concurrent writer that ran
  ahead of the `UPDATE`), and observe `ADR-015` _STY-166 amendments_'s contended-row lock
  order (`tenant_scopes('access')` → `roadmap` → `memberships` → `roadmap_assignments` →
  `roadmap_scratches`). Skip the call if the target holds `roadmaps:edit-any` (matching S3;
  under `STY-111` D3 and the `'access'` lock no active assignment coexists with
  `roadmaps:edit-any`, so `delete_person_roadmap_scratch`'s `P0001` stays defence in
  depth).
- **D4** (owner, 2026-12-11, `STY-111` grilling R1 #7a, with Opus): assignment writes
  (`assign` / `unassign`) reuse the shared post-lock caller-membership re-check helper
  under `tenant_scopes('access')` right after `open_access_change_set` and before
  `is_replay` (no active `ended_at IS NULL` row → rollback & `404 request.not_found`;
  active row whose `role_id != tenant.role_id` → rollback & `403 authz.forbidden`,
  matching `STY-111` D11 and `STY-110` D15).

## Starting point

- Audited at `HEAD` (2026-12-09):
  - `apps/api/src/roadmaps_api/repositories/roadmap_assignments.py` already provides
    `assign`, `is_assigned` and `assigned_roadmap_ids`; it needs list and soft-end
    (`ended_at`) methods.
  - `apps/api/src/roadmaps_api/routes/roadmaps.py` (`_roadmap()`) is shared across six
    endpoints (`GET/POST /roadmaps`, `publish`, `unpublish`, `save`, `save-and-publish`),
    and assignment writes raise the `'access'` revision rather than the roadmap's
    `revision` — why assignments stay out of `RoadmapResponse`.
  - Write routes must declare `tenant_member()` (because callers may hold
    `assignments:manage` OR be an assigned `roadmaps:edit` lead) and perform object checks
    in the service, re-checking roadmap activity, caller rights and target eligibility
    under the `'access'` scope lock.

## Out of scope

- Editor assignment UI (`STY-168`, `STY-169`) and Roadmap-list / Account-page visibility
  (`STY-170`).
- Pre-assigning roadmaps on an invitation before redemption (deferred; two-step flow).
- Tenant member listing, role changes and membership removal (`STY-111`).
