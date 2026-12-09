# STY-166: Cross-person scratch deletion definer and access-change race guard

- **Status**: Needs grilling — adds `ADR-015`'s privileged cross-person scratch deletion
  routines for membership/assignment removal and closes the concurrent `PUT /scratch` race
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

Adds the database machinery required so ending a member's tenant membership (`STY-111`) or
ending a Product Lead's roadmap assignment (`STY-167`) deletes that person's private
`roadmap_scratches` atomically inside the same `'access'` change set, without relaxing
`roadmaps_app`'s strictly owner-only scratch RLS. Also closes the concurrency race where
an in-flight `PUT /scratch` (or save) could commit a scratch row after access has been
revoked. Deliberately excludes retirement and 30-day expiry callers (later `EPC-026`
stories), while keeping the new definer role shaped for them.

## Scope

Database bootstrap/migration adding a dedicated no-login definer role (e.g.
`roadmaps_scratch_definer`), paired `SELECT` + `DELETE` RLS policies on
`roadmap_scratches`, precondition-checked `SECURITY DEFINER` deletion routines callable by
`roadmaps_app` only inside an open `'access'` change set, `FOR SHARE` row locking on
active `memberships`/`roadmap_assignments` in `edit_rights` write paths, `ADR-015`
amendment (correcting `"DELETE-only RLS"` to paired `SELECT` + `DELETE`), and real
PostgreSQL RLS, privilege and concurrency proofs. No HTTP routes.

## Acceptance criteria

### S1: Dedicated definer deletes another person's scratches only after access has ended

**Given** a tenant with an active `'access'` change set open in the current transaction
and a person whose membership in the tenant has been ended (or whose active assignment to
a specific roadmap has been ended) while holding `roadmap_scratches` rows
**When** `roadmaps_app` invokes the tenant-wide (membership-end) or per-roadmap
(assignment-end) scratch deletion routine
**Then** the routine deletes every matching scratch row of that person in
`current_setting('app.tenant_id')` (asserted absent when read as the target person or
owner), leaving other people's and other tenants' scratches untouched
**And** invoking the routine outside an open `'access'` change set, or while the target
person still holds an active membership (for tenant-wide delete) or an active assignment
to that roadmap (for per-roadmap delete), refuses and deletes nothing

### S2: Owner-only scratch isolation and role boundaries hold

**Given** the migrated schema and `roadmaps_app`, `roadmaps_history_definer` and
`roadmaps_scratch_definer`
**When** the schema/privilege and RLS enforcement suite runs
**Then** `roadmaps_app` still cannot read, update or delete another person's
`roadmap_scratches` row directly, `roadmaps_history_definer` retains zero `DELETE` grants,
and `roadmaps_scratch_definer` holds only the minimal `SELECT`/`DELETE` grants and pinned
`search_path` its routines need (with `EXECUTE` revoked from `PUBLIC`)

### S3: Concurrent scratch writes cannot leave an orphan scratch after access ends

**Given** an assigned Product Lead calling `PUT /scratch` (or a save) concurrently with a
Tenant Admin ending their membership or roadmap assignment
**When** the two transactions interleave on real PostgreSQL connections
**Then** either the write finishes before the access change commits and its scratch is
deleted by the access change, or the write observes the ended membership/assignment and is
refused without writing a scratch — never leaving an orphan scratch row behind

## Open questions

- **Q1**: Should `edit_rights` write paths lock the caller's active `memberships` and
  `roadmap_assignments` rows with `SELECT … FOR SHARE` so ending a membership, demoting a
  role or ending an assignment waits for in-flight `PUT /scratch` / saves before deleting
  scratches?
  - (a) `SELECT … FOR SHARE` on active `memberships` and `roadmap_assignments` in
    `edit_rights` write paths (recommended) — `roadmaps_app` already holds column-level
    `UPDATE` on both tables (to verify on PostgreSQL 18), serialises cleanly against
    membership end, role demotion and unassignment with zero roadmap-lock overhead on the
    access ender.
  - (b) Have membership-end / unassign take roadmap advisory locks in `roadmap_id` order
    after `lock_tenant_scope` — heavier on membership removal and still leaves a gap for
    `PUT /scratch` unless `PUT /scratch` also takes the roadmap lock.
- **Q2**: Confirm naming and bootstrap placement for the new definer role
  (`roadmaps_scratch_definer` in `bootstrap.sql`, `roles.py` and `ADR-015` closed list,
  pairing `scratch_definer_select` + `scratch_definer_delete` RLS on `roadmap_scratches`
  and `SELECT` on `memberships`, `roadmap_assignments` and `change_sets` for precondition
  checks).
  - (a) Dedicated `roadmaps_scratch_definer` role with paired `SELECT` + `DELETE` RLS on
    `roadmap_scratches` and minimal precondition `SELECT` policies/grants (recommended) —
    keeps `roadmaps_history_definer` strictly append-only (`ADR-015` _STY-103 amendments_)
    and matches `roadmaps_auth_definer`'s proven RLS pattern.
  - (b) Add scratch deletion to `roadmaps_auth_definer` — avoids a fourth definer role,
    mixes roadmap-editing tables into the identity/session definer's blast radius.
- **Q3**: For an Admin whose membership ends (`STY-111`), confirm tenant-wide scratch
  deletion removes all of that person's scratches in the tenant regardless of whether they
  held any `roadmap_assignments` row (since Admins edit via `roadmaps:edit-any`), while
  demoting an Admin to Product Lead/Viewer (without ending membership) leaves or deletes
  scratches on unassigned roadmaps?
  - (a) Membership end deletes all of the person's scratches in the tenant; unassign
    deletes the single roadmap's scratch; demoting an Admin without ending membership also
    deletes scratches on roadmaps they can no longer edit (recommended) — leaves zero
    unreachable scratches after a role demotion as well as membership/assignment end.
  - (b) Handle membership end and assignment end here; treat Admin demotion separately in
    `STY-111` (or defer to scratch expiry).

## Decisions

- **D1** (owner, 2026-12-09, user management planning R1 #5a and R2 #1a, with Opus): split
  cross-person scratch deletion into its own prerequisite `EPC-026` story ahead of
  `STY-111` and `STY-167`, fixing the PostgreSQL `DELETE` RLS (`SELECT` + `DELETE` needed
  for `WHERE` clauses) and `PUT /scratch` concurrency race rather than deferring scratch
  cleanup.

## Starting point

- Audited at `HEAD` (2026-12-09):
  - `ADR-015` _STY-143 to STY-150 amendments_ describes a `"DELETE-only RLS policy"`,
    which in PostgreSQL silently matches zero rows on `DELETE … WHERE …` without a paired
    `SELECT` policy (compare `roadmaps_auth_definer` in
    `apps/api/src/roadmaps_api/migrations/versions/0003_sign_in_and_sessions.py:160-174`).
  - `apps/api/src/roadmaps_api/services/roadmap_scratches.py` calls
    `refuse_unless_editable` then `upsert` with no row lock on `memberships` or
    `roadmap_assignments`.
  - Verify during grilling/implementation that PostgreSQL 18 accepts `SELECT … FOR SHARE`
    with column-scoped `UPDATE` grants on `memberships` and `roadmap_assignments`.

## Out of scope

- Membership removal HTTP route and service (`STY-111`, which calls this story's
  tenant-wide deletion routine).
- Roadmap assignment HTTP routes and service (`STY-167`, which calls this story's
  per-roadmap deletion routine).
- Scratch deletion on roadmap retirement (`STY-048`) and the 30-day scratch expiry job
  (later `EPC-026` stories reusing `roadmaps_scratch_definer`).
