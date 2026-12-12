# STY-167: Assign and unassign roadmap leads

- **Status**: Done
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-110 (hard), STY-166 (hard), STY-175 (hard), STY-177 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §STY-127 and
  STY-128, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor, §STY-116,
  §STY-130 and STY-132 amendments; ADR-019 §What members and assigned leads may do,
  §Enforcement, §STY-111 / STY-167 amendments
- **Suggested model**: Opus — assignment eligibility and tenant isolation
- **Delivered**: _(PR link in merge history)_

## Summary

Tenant Admins manage leads, and assigned Product Leads can add co-leads or unassign
themselves. Ending an assignment clears any scratch the person can no longer edit.

## Scope

Reuse STY-110’s caller check and STY-177’s eligibility rule. Deliver bodyless PUT and DELETE, active-roadmap
locking, convergent no-ops, replay, scratch cleanup and `assignment.not_eligible`
mapping. Prove concurrency, disabled-lead write parity with STY-177’s reads and
authorisation including self-DELETE. Update TM-22 and add the write evidence to
STY-177’s TM-45 read proof. Regenerate OpenAPI and API types, cover route
policy and isolation, and update the relevant threat-model evidence.

## Acceptance criteria

### S3: Admins assign or unassign anyone; assigned Product Leads add co-leads and unassign themselves ✅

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
  and run independently of `STY-111` (originally `STY-166` alone; see D12 for the split).
- **D2** (owner, 2026-12-10, Prototype 2
  [members-and-assignments-ux-analysis](../../../analysis/members-and-assignments-ux-analysis.md)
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

- **D12** (owner, 2026-12-12, sizing split): `STY-177` takes S1–S2 and the shared
  eligibility query. S3 stays here with both writes, after `STY-175`. Neither write
  depends on `STY-111`.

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
  - `apps/api/src/roadmaps_api/repositories/roadmap_assignments.py` provided
    `assign`, `is_assigned` and `assigned_roadmap_ids`. `STY-177` added both reads and
    `_eligible_person_ids` for D8. Reuse that select for the target check and add a
    single-assignment soft-end (`ended_at`) beside `STY-111`'s `end_all`.
  - `apps/api/src/roadmaps_api/routes/roadmaps.py` (`_roadmap()`) is shared across six
    endpoints (`GET/POST /roadmaps`, `publish`, `unpublish`, `save`, `save-and-publish`),
    and assignment writes raise the `'access'` revision rather than the roadmap's
    `revision` — why assignments stay out of `RoadmapResponse`.
  - `apps/api/tests/integration/test_authorisation.py` requires `CALL_SPECS` entries for
    PUT and DELETE here (GET in `STY-177`). `_expected_status` currently models only `TENANT_MEMBER` plus
    `edits_roadmap`, so add a clean `CallSpec` hook for per-role expectations on `DELETE`
    (where `product_lead` succeeds only on `self`) and keep matrix calls isolated/no-op so
    they do not remove `lead_a`'s assignment on `ROADMAP_A_ID` ahead of later matrix
    routes; `WRITE_COUNTS_SQL` already counts active `roadmap_assignments` and their
    latest `updated_at` (`STY-111`), and verify a Tenant-B `personId` against Tenant A as a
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

## Delivery

### Departures

- **S3**: an unassigned Product Lead removing themselves from an active roadmap gets
  `200 { status: "ok" }` with nothing written, not `403`, so a retry after a lost
  response answers as the first removal did (D9, owner).

### Contract for dependents

- `STY-168` and `STY-169` send one bodyless `PUT` or `DELETE` per person and roadmap
  at `/api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/assignments/{personId}`.
  Give each action a fresh UUID `Idempotency-Key` and keep it for a retry. A committed
  action replays after the caller and roadmap checks. A no-op keeps no key.
- `AssignmentWriteResponse` is always `{ status: "ok" }` on success. Refetch
  `GET …/roadmap-assignments` for the current state. The roadmap revision and public
  product lead text stay unchanged. `409 assignment.not_eligible` has empty params and
  maps to a non-retryable `unknown`. A missing active member answers `404` on assign
  and an absent assignment answers `200` on authorised removal.
- `STY-181` can rely on a completed unassignment having cleared the person's scratch
  on that roadmap if they lost edit access. A concurrent edit either commits before
  the removal or meets the new access check.

### Scenario evidence

| Scenario                    | Held by                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3, authority and isolation | `test_authorisation.py` exercises both routes in the role, same-origin, person and tenant sweeps. Tenant A's Admin naming a Tenant B person receives `404` on PUT and `200` on DELETE with unchanged write counts. `test_roadmap_assignment_writes.py` checks refusals before the lock and key, including retired or missing roadmaps for Viewers, unassigned callers and removing a co-lead. |
| S3, eligibility and privacy | `test_roadmap_assignment_writes.py` checks a disabled co-lead through PUT and GET, exact responses, no disabled or identity query, stale assignments, ended memberships and the `409` envelope for Viewers and Admins. `api-error.test.ts` checks the mapped kind and retry flag.                                                                                                             |
| S3, history and convergence | `test_roadmap_assignment_writes.py` checks signed-off access changes, an unchanged roadmap revision, soft-end and a separate scratch deletion in lock order, other scratches retained, the edit-any exception, last-lead self-removal, no-op keys, reassignment over ended rows and key conflicts across operations and both IDs.                                                             |
| S3, races                   | `test_access_change_races.py` queues writes and replays behind membership end, demotion, unassignment, target removal and retirement. It interleaves unassignment with scratch insertion, save and publish in both orders and verifies the surviving assignments, change sets and absence of scratch.                                                                                         |

Before implementation the matrix rejected both missing routes, write and race tests
found no service method, then no active-roadmap lock, and the ineligible-member case
failed until the error code existed. The editor returned `invalid-response` before
regeneration and mapping. Additional checks failed when substituting edit-any for
assignment management, checking the target before replay or dropping the caller's
post-lock assignment check.
