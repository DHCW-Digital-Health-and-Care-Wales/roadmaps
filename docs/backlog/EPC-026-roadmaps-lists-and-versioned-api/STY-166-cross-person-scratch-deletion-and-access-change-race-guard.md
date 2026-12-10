# STY-166: Cross-person scratch deletion definer and access-change race guard

- **Status**: Needs grilling — adds `ADR-015`'s privileged cross-person scratch deletion
  routines for membership/assignment removal (and role demotion, Q3) and closes the
  concurrent `PUT /scratch` race
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-127 (hard, Done), STY-143 (hard, Done), STY-153 (hard, Done)
- **Binding ADRs**: ADR-015 §Tenancy, §Editing, §Roles, operation and data protection,
  §STY-143 to STY-150 amendments; ADR-017 §Migrations; ADR-019 §Enforcement
- **Suggested model**: Opus — new PostgreSQL definer role, RLS policies, lock-ordering
  concurrency proofs and `ADR-015` amendment
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the database machinery required so ending a member's tenant membership (`STY-111`),
ending a Product Lead's roadmap assignment (`STY-167`), or demoting a member off edit
rights (`STY-111`, Q3) deletes that person's private `roadmap_scratches` atomically inside
the same `'access'` change set, without relaxing `roadmaps_app`'s strictly owner-only
scratch RLS. Also closes the concurrency race where an in-flight `PUT /scratch` (or save)
could commit a scratch row after access has been revoked. Deliberately excludes retirement
and 30-day expiry callers (later `EPC-026` stories), while keeping the new definer role
shaped for them.

## Scope

Database bootstrap/migration adding a dedicated no-login definer role (e.g.
`roadmaps_scratch_definer`), tenant-scoped paired `SELECT` + `DELETE` RLS policies on
`roadmap_scratches` with column-scoped `SELECT (tenant_id, roadmap_id, person_id)` only,
precondition-checked `SECURITY DEFINER` deletion routines callable by `roadmaps_app` only
inside an open `'access'` change set that ended the target's access, `FOR SHARE` row
locking on active `memberships` (matching `role_id`) and `roadmap_assignments` in
`edit_rights` write paths, `ADR-015` amendment (correcting `"DELETE-only RLS"` to
tenant-scoped paired `SELECT` + `DELETE`) and `docs/analysis/identity-threat-model.md`
`TM-55` closed-definer-list update, plus real PostgreSQL RLS, privilege and concurrency
proofs. No HTTP routes.

## Acceptance criteria

### S1: Dedicated definer deletes another person's scratches only when the open change set revoked their edit right

**Given** a tenant with an active `'access'` change set open in the current transaction
that ended a person's membership, demoted their role off edit rights (if Q3(a) is chosen),
or ended their roadmap assignment while that person holds `roadmap_scratches` rows
**When** `roadmaps_app` invokes the tenant-wide or per-roadmap scratch deletion routine
(passing no tenant argument; the routine reads `current_setting('app.tenant_id')`)
**Then** the routine deletes every matching scratch row of that person in the current
tenant for roadmaps they no longer hold the edit right to (asserted absent when read as
the target person or owner), leaving other people's scratches, other tenants' scratches,
and scratches on roadmaps the person may still edit (e.g. an Admin holding
`roadmaps:edit-any`) untouched
**And** invoking either routine outside an open `'access'` change set, or when the open
change set itself did not end the target person's membership/assignment or change their
role, refuses and deletes nothing; the per-roadmap routine also refuses if the target
still holds the edit right to that roadmap, while the tenant-wide routine filters strictly
to roadmaps the target can no longer edit (deleting none and leaving still-editable
scratches untouched)

### S2: Owner-only scratch isolation, tenant-scoped definer RLS and least privilege hold

**Given** the migrated schema and `roadmaps_app`, `roadmaps_history_definer` and
`roadmaps_scratch_definer`
**When** the schema/privilege catalogue check and RLS enforcement suite run
**Then** `roadmaps_app` still cannot read, update or delete another person's
`roadmap_scratches` row directly, `roadmaps_history_definer` retains zero `DELETE` grants,
and `roadmaps_scratch_definer` carries tenant-scoped (`TENANT_POLICY`, never `USING
(true)`) `SELECT` and `DELETE` policies on `roadmap_scratches`, holds column-scoped
`SELECT (tenant_id, roadmap_id, person_id)` only (never `payload`), minimal precondition
`SELECT` grants, a pinned `search_path`, and `EXECUTE` revoked from `PUBLIC` (proved by
the privilege catalogue check and a runtime refusal test as `roadmaps_app`)

### S3: Concurrent scratch writes cannot leave an orphan scratch after access ends

**Given** an assigned Product Lead (or Admin) calling `PUT /scratch` (or a save)
concurrently with a Tenant Admin ending their membership, demoting their role off edit
rights (per Q3), or ending their roadmap assignment
**When** the two transactions interleave on real PostgreSQL connections
**Then** either the write finishes before the access change commits and its scratch is
deleted by the access change, or the write observes the ended membership, changed
`role_id` or ended assignment and is refused without writing a scratch — never leaving an
orphan scratch row behind

## Open questions

- **Q1**: Should `edit_rights` write paths lock the caller's active `memberships` row
  (matching `role_id = <request's role_id> AND ended_at IS NULL` so a concurrent role
  change also drops the row rather than proceeding on stale frozen `TenantContext`
  permissions) and active `roadmap_assignments` row with `SELECT … FOR SHARE`, keeping
  the `'access'` scope lock ahead of any row lock where a route takes both (e.g.
  `POST /roadmaps`)?
  - (a) `SELECT … FOR SHARE` on `memberships` (matching `role_id` and `ended_at IS NULL`)
    and active `roadmap_assignments` in `edit_rights` write paths, observing scope-before-row
    lock order (recommended) — `roadmaps_app` already holds column-level `UPDATE` on both
    tables (which PostgreSQL 18 requires for `FOR SHARE`), closing the concurrency race
    against membership end, role demotion and unassignment with zero roadmap-lock overhead
    on the access ender.
  - (b) Have membership-end / unassign take roadmap advisory locks in `roadmap_id` order
    after `lock_tenant_scope` — heavier on membership removal and still leaves a gap for
    `PUT /scratch` unless `PUT /scratch` also takes the roadmap lock.
- **Q2**: Confirm naming and bootstrap placement for the new definer role
  (`roadmaps_scratch_definer` in `bootstrap.sql`, `roles.py`, `ADR-015` closed list and
  `docs/analysis/identity-threat-model.md` `TM-55`), with tenant-scoped `TENANT_POLICY`
  paired `SELECT` + `DELETE` RLS on `roadmap_scratches` and column-scoped
  `SELECT (tenant_id, roadmap_id, person_id)` only (never `payload`).
  - (a) Dedicated `roadmaps_scratch_definer` role with tenant-scoped paired `SELECT` +
    `DELETE` RLS on `roadmap_scratches`, column-scoped `SELECT` excluding `payload`, and
    minimal precondition `SELECT` grants (reusing the existing tenant-scoped policies on
    `memberships` and `roadmap_assignments`, with no new policy there) (recommended) —
    keeps `roadmaps_history_definer` strictly append-only (`ADR-015` _STY-103 amendments_)
    and confines scratch access to the current tenant without exposing private scratch
    payloads.
  - (b) Add scratch deletion to `roadmaps_auth_definer` — avoids a fourth definer role,
    mixes roadmap-editing tables into the identity/session definer's blast radius.
- **Q3**: Beyond membership end (deletes all of the person's scratches in the tenant,
  including Admins' unassigned scratches) and unassignment (deletes the single roadmap's
  scratch unless the person still holds `roadmaps:edit-any`), should role demotions that
  remove edit rights (Admin → Product Lead/Viewer, or Product Lead → Viewer, where
  `ADR-019` keeps existing `roadmap_assignments` rows) also delete scratches on roadmaps
  the person can no longer edit?
  - (a) Yes — delete scratches on every roadmap the person can no longer edit upon role
    demotion as well as membership end and unassignment (preserving scratches on roadmaps
    still editable, such as an Admin's or a promoted Admin's) (recommended) — closes the
    demotion gap cleanly in one place alongside `STY-111` role changes.
  - (b) Handle membership end and assignment end here; defer demotion scratch cleanup to
    the later 30-day scratch expiry job (and drop demotion from Q1/S3).

## Decisions

- **D1** (owner, 2026-12-09, access and assignments planning R1 #5a and R2 #1a, with
  Opus): split cross-person scratch deletion into its own prerequisite `EPC-026` story
  ahead of `STY-111` and `STY-167`, fixing the PostgreSQL `DELETE` RLS (`SELECT` +
  `DELETE` needed for `WHERE` clauses) and `PUT /scratch` concurrency race rather than
  deferring scratch cleanup.

## Starting point

- Audited at `HEAD` (2026-12-09):
  - `ADR-015` _STY-143 to STY-150 amendments_ describes a `"DELETE-only RLS policy"`,
    which in PostgreSQL silently matches zero rows on `DELETE … WHERE …` without a paired
    `SELECT` policy. Unlike `roadmaps_auth_definer`'s `USING (true)` policies in
    `0003_sign_in_and_sessions.py:160-174`, `roadmaps_scratch_definer`'s policies on
    `roadmap_scratches` stay tenant-scoped (`TENANT_POLICY`) with column-scoped
    `SELECT (tenant_id, roadmap_id, person_id)` only (never `payload`).
  - `apps/api/src/roadmaps_api/services/roadmap_scratches.py` calls
    `refuse_unless_editable` then `upsert` with no row lock on `memberships` or
    `roadmap_assignments`, and `apps/api/src/roadmaps_api/authz/policies.py:96-108` freezes
    `TenantContext.permissions` before `open_session()`, so the `FOR SHARE` check must
    match `memberships.role_id` as well as `ended_at IS NULL`.
  - `POST /roadmaps` takes the tenant's `'access'` scope lock (`lock_tenant_scope`), so
    any path taking both must lock the `'access'` scope before taking `FOR SHARE` row
    locks to prevent deadlocks with Admin membership writes.

## Out of scope

- Membership removal HTTP route and service (`STY-111`, which calls this story's
  tenant-wide deletion routine).
- Roadmap assignment HTTP routes and service (`STY-167`, which calls this story's
  per-roadmap deletion routine).
- Scratch deletion on roadmap retirement (`STY-048`) and the 30-day scratch expiry job
  (later `EPC-026` stories reusing `roadmaps_scratch_definer`).
