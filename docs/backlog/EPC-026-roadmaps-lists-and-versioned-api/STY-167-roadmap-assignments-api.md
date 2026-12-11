# STY-167: Roadmap assignments API — reading, assigning and unassigning Product Leads

- **Status**: Proposed — grilled across R1–R2 with Opus (D5–D11); selectable once
  `STY-166` is Done
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-127 (hard, Done), STY-137 (hard, Done), STY-166 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §STY-127 and
  STY-128, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor, §STY-116,
  §STY-130 and STY-132 amendments; ADR-019 §What members and assigned leads may do,
  §Enforcement, §STY-111 / STY-167 amendments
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

API routes, services and `RoadmapAssignmentRepository` read/end extensions (plus
`RoadmapsRepository.lock_active`) under `apps/api/src/roadmaps_api/`, OpenAPI and
`packages/api-types` regeneration, editor `api-error.ts` mapping
(`assignment.not_eligible`), real-PostgreSQL integration, role-by-route matrix,
cross-tenant sweep and concurrency tests, and updating
`docs/analysis/identity-threat-model.md` (`TM-22` and `TM-45` with delivered test proofs,
including proving a disabled active Product Lead appears in `assignments` /
`assignableMembers` and behaves identically on `PUT`/`DELETE`). No editor screens
(`STY-168`, `STY-169`).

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
- **D5** (owner, 2026-12-11, grilling R1 #1a, with Opus; settles Q1, refines S1–S2):
  **Routes, glossary-aligned read shape, ordering and snapshot consistency.** Serve
  `GET /api/v1/tenants/{tenantSlug}/roadmap-assignments` (`tenant_member()`, always inside
  `begin_one_snapshot` `REPEATABLE READ READ ONLY`) returning
  `{ assignments: [{ roadmapId, personId, displayName }], assignableMembers: [{ personId, displayName }] | null }`
  (avoiding `/leads` beside public `productLead` per `docs/GLOSSARY.md` and aligning flat
  `personId` with `STY-111` D5 and `/me`, refining S1/S2's prose `id`).
  `assignableMembers` is a required nullable key (`ADR-017` _STY-116 amendments_):
  populated only for `assignments:manage` or `roadmaps:edit` callers (listing all eligible
  members including those already assigned; `[]` when none), and strictly `null` for others
  (skipping the second query). Order `assignments` by
  `roadmaps.slug, lower(btrim(people.display_name)), people.id` and `assignableMembers` by
  `lower(btrim(people.display_name)), people.id`. Writes: bodyless
  `PUT /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/assignments/{personId}` and
  `DELETE /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/assignments/{personId}`
  (`tenant_member()`, `Idempotency-Key` UUID).
- **D6** (owner, 2026-12-11, grilling R1 #2a, with Opus): **Write response contract.** Both
  `PUT` and `DELETE` return `200 { status: "ok" }` (matching `STY-111` D6's
  `DELETE …/members/{personId}` and `SignOutResponse`, native to `ApiHttpClient`, stateless
  on exact replay and convergent no-op, avoiding an unused `people` read since `STY-168`
  and `STY-169` refetch `GET …/roadmap-assignments`).
- **D7** (owner, 2026-12-11, grilling R1 #3 & R2 #3a, with Opus; settles Q2(c), refines
  S2): **Disabled people (`people.disabled_at`).** Ignore `disabled_at` in `STY-167`: check
  only active membership (`ended_at IS NULL`) + `roadmaps:edit` across `assignments`,
  `assignableMembers` and `PUT`, keeping one unified eligibility rule with `STY-166` D7 and
  `STY-111` D3 and preserving `TM-45` / `STY-111` D8's strict `members:manage`-only
  boundary on disabled status (`ADR-018` already blocks all sign-ins and requests while
  disabled). Accepted residual: an Admin or assigned lead can knowingly or unknowingly
  assign a disabled Product Lead (whose edit right becomes live if an operator later
  re-enables them), while every member sees active assignments of disabled leads.
- **D8** (owner, 2026-12-11, grilling R1 #4a, with Opus; settles Q3, governs S3):
  **Refusal codes and shared SQL eligibility predicate.** On `PUT`, return
  `409 assignment.not_eligible` (`params: {}`, mapped in `api-error.ts` to
  `{ kind: "unknown", retryable: false }`) when the target holds an active tenant
  membership lacking `roadmaps:edit`, and `404 request.not_found` when the target has no
  active membership in the tenant (unknown, ended or other-tenant — zero cross-tenant
  enumeration). Evaluate target permissions through one shared SQL predicate in the
  repository (`active membership` +
  `RolePermission.permission == Permission.ROADMAPS_EDIT.value`, and
  `Permission.ROADMAPS_EDIT_ANY.value` for D3's scratch-deletion skip) rather than
  `parse_role_permissions` on the target, keeping `GET`, `PUT` and `DELETE` in sync with
  each other and matching `STY-166`'s PL/pgSQL rule while caller authority stays
  fail-closed in `resolve_tenant_context`.
- **D9** (owner, 2026-12-11, grilling R1 #5 & R2 #5a, with Opus; refines S3 and `ADR-019`
  _Enforcement_): **`DELETE` authority and convergent no-op boundaries.** Permit `DELETE`
  when the caller holds `assignments:manage` (any `personId`) or holds `roadmaps:edit` with
  `personId == tenant.person_id` (no `is_assigned` check on `DELETE`; Viewers and leads
  targeting someone else answer `403 authz.forbidden` pre-lock). On an active roadmap,
  `UPDATE roadmap_assignments SET ended_at = now(), updated_at = now() WHERE … AND ended_at IS NULL`
  updating 0 rows rolls back with no change set and answers `200 { status: "ok" }`
  (converging cleanly on concurrent member removal, unknown/other-tenant IDs with zero
  enumeration per `ADR-019` _STY-111 / STY-167 amendments_, and lost-response self-unassign
  retries; narrowing S3's unassigned-lead `403` clause to `PUT` and unassigning another
  lead).
- **D10** (owner, 2026-12-11, grilling R1 #6 & R2 #6a, with Opus; governs S3): **Write
  pipeline, `roadmaps FOR SHARE` retirement guard and no-op keys.** Pre-lock fast-fail:
  check `RoadmapsRepository.is_active(roadmap_id)` first (`404` uniformly for
  missing/retired, even for Viewers, matching `edit_rights.refuse_unless_editable`), then
  caller authority (`403` before acquiring `'access'` or probing keys). Post-lock after
  `open_access_change_set` (`request_hash` over
  `{"op": "roadmap_assignment.assign" | "roadmap_assignment.unassign", "roadmapId": str(roadmap_id), "personId": str(person_id)}`):
  (1) D4 shared post-lock caller re-check (plain `SELECT`);
  (2) `RoadmapsRepository.lock_active(roadmap_id)` (`SELECT id … WHERE retired_at IS NULL FOR SHARE`,
  mirroring `lists.py`'s `_lock_active`, obeying `access` → `roadmap` → `memberships` →
  `roadmap_assignments` → `roadmap_scratches` lock order so concurrent retirement cannot
  slip in); (3) post-lock caller `is_assigned` re-check on `PUT` for
  non-`assignments:manage` callers (`403`); (4) `if opened.is_replay` → `200`;
  (5) plain-`SELECT` target checks (serialised by `'access'`; on `PUT`, check target
  eligibility — `404` non-member, `409` not eligible — before `is_assigned` convergent
  no-op), `INSERT`/`UPDATE`, D3 separate-statement `delete_person_roadmap_scratch` when
  `DELETE` ended 1 row and target lacks `roadmaps:edit-any`, `sign_off`, `commit`.
  Rolled-back convergent no-ops record no `Idempotency-Key` (later reuse is judged afresh).
  Accepted residual: `STY-167` holds `tenant_scopes('access')` while waiting on
  `roadmaps FOR SHARE` (including on an unassigned Product Lead's self-`DELETE` no-op),
  bounded by the same short transactions, `lock_timeout` (5 s), per-address ceiling
  (`STY-120`) and `disable-person` (`STY-104`) controls as `STY-166` D4.
- **D11** (owner, 2026-12-11, grilling R1 #7a, with Opus): **Single-assignment writes
  only.** Expose single-assignment `PUT`/`DELETE` only (each its own `'access'` change set
  and `Idempotency-Key`, no bulk route or client `batchRef` in v1); `STY-169` issues
  independent writes after role `PATCH` (`STY-169` D2) and handles partial failure
  (`members-and-assignments-ux-analysis` decision #3).

## Starting point

- Audited at `599040ed` (2026-12-11):
  - **Zero database migration is needed**: `0006_snapshots_and_assignments.py` already
    grants `roadmaps_app` `SELECT`, `INSERT (tenant_id, roadmap_id, person_id)` and
    `UPDATE (ended_at, updated_at)` on `roadmap_assignments` with active-row-only
    `INSERT`/`UPDATE` RLS policies (`tenant_select` returns ended rows, so every read must
    filter `ended_at IS NULL` explicitly — ORM selects via `SoftEndMixin`, Core/raw SQL
    directly, as `is_assigned` does, tested against an ended row) and `'access'` triggers;
    `0005_roadmaps.py` grants `UPDATE` on `roadmaps` (supporting
    `RoadmapsRepository.lock_active` `FOR SHARE`).
  - `apps/api/src/roadmaps_api/repositories/roadmap_assignments.py` already provides
    `assign`, `is_assigned` and `assigned_roadmap_ids`; it needs list, assignable-member,
    shared SQL eligibility and soft-end (`ended_at`) methods.
  - `apps/api/src/roadmaps_api/routes/roadmaps.py` (`_roadmap()`) is shared across six
    endpoints (`GET/POST /roadmaps`, `publish`, `unpublish`, `save`, `save-and-publish`),
    and assignment writes raise the `'access'` revision rather than the roadmap's
    `revision` — why assignments stay out of `RoadmapResponse`.
  - `apps/api/tests/integration/test_authorisation.py` requires `CALL_SPECS` entries for
    all three routes. `_expected_status` currently models only `TENANT_MEMBER` plus
    `edits_roadmap`, so add a clean `CallSpec` hook for per-role expectations on `DELETE`
    (where `product_lead` succeeds only on `self`) and keep matrix calls isolated/no-op so
    they do not remove `lead_a`'s assignment on `ROADMAP_A_ID` ahead of later matrix
    routes; extend `WRITE_COUNTS_SQL` with `roadmap_assignments` (total and active) if
    `STY-111` has not landed yet, and verify a Tenant-B `personId` against Tenant A as a
    Tenant-A `assignments:manage` caller (`PUT` → `404`, `DELETE` → `200`,
    `WRITE_COUNTS_SQL` unchanged for both).
  - Existing `GET /roadmaps`, `POST /roadmaps`, `services/edit_rights.py` and default
    seeder output (`apps/api/tools/seed/`) stay unchanged.

## Out of scope

- Editor assignment UI (`STY-168`, `STY-169`) and Roadmap-list / Account-page visibility
  (`STY-170`).
- Bulk assignment endpoints or client-supplied `batchRef` (deferred per D11).
- Pre-assigning roadmaps on an invitation before redemption (deferred; two-step flow).
- Tenant member listing, role changes and membership removal (`STY-111`).
