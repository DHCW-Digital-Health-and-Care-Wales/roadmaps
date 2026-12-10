# STY-166: Cross-person scratch deletion definer and access-change race guard

- **Status**: Proposed — grilled with owner (2026-12-10, D2–D7); adds
  `roadmaps_scratch_definer`, tenant-scoped `SELECT`+`DELETE` RLS, state-checked scratch
  deletion routines and `FOR SHARE` access-change race guards
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-127 (hard, Done), STY-143 (hard, Done), STY-153 (hard, Done)
- **Binding ADRs**: ADR-015 §Tenancy, §Editing, §Roles, operation and data protection,
  §STY-143 to STY-150 amendments, §STY-166 amendments; ADR-017 §Migrations, §STY-166
  amendments; ADR-019 §Enforcement, §STY-111 / STY-167 amendments
- **Suggested model**: Opus — new PostgreSQL definer role, RLS policies, lock-ordering
  concurrency proofs and `ADR-015`/`ADR-017`/`TM-55` enforcement
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the database machinery required so ending a member's tenant membership (`STY-111`),
ending a Product Lead's roadmap assignment (`STY-167`), or demoting a member off edit
rights (`STY-111`, D3) deletes that person's private `roadmap_scratches` atomically inside
the same `'access'` change set, without relaxing `roadmaps_app`'s strictly owner-only
scratch RLS. Also closes the concurrency race where an in-flight `PUT /scratch`, save,
publish, unpublish or `POST /roadmaps` could commit a scratch or dormant assignment after
access has been revoked. Deliberately excludes retirement and 30-day expiry callers (later
`EPC-026` stories) and `'lists'` writes (`CHO-101`), while keeping `roadmaps_scratch_definer`
shaped for retirement and expiry later.

## Scope

Database bootstrap/migration adding a dedicated no-login definer role
(`roadmaps_scratch_definer` in `bootstrap.sql` and `roles.py`, making ten no-login roles
total), tenant-scoped paired `SELECT` + `DELETE` RLS policies on `roadmap_scratches` with
column-scoped `SELECT (tenant_id, roadmap_id, person_id)` only (never `payload`) and
`DELETE`, minimal column-scoped `SELECT` grants on the five precondition tables
(`change_sets`, `change_set_signoffs`, `memberships`, `roadmap_assignments`,
`role_permissions`, reusing existing `PUBLIC` tenant-scoped `SELECT` policies), two
`SECURITY DEFINER` deletion routines (`delete_person_uneditable_scratches(uuid)` and
`delete_person_roadmap_scratch(uuid, uuid)`, returning `integer` deleted count via
`GET DIAGNOSTICS`) callable by `roadmaps_app` only inside an open person `'access'` change
set, `SELECT … FOR SHARE` (`with_for_update(read=True)`) row locking on active
`memberships` (matching `role_id`, returning `404` if ended and `403` if changed) and
`roadmap_assignments` in `PUT /scratch`, the post-lock check of `lock_editable` /
`open_editable_change`, and `POST /roadmaps` (after `change_sets.open`, before
`is_replay`), real PostgreSQL RLS, privilege catalogue and concurrency proofs, plus
updating `docs/analysis/identity-threat-model.md` (`TM-54`, `TM-55`, `TM-56`, roles table
and closed list from planned to delivered with migration/test proofs) and
`apps/api/README.md`. No HTTP routes.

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

## Decisions

- **D1** (owner, 2026-12-09, access and assignments planning R1 #5a and R2 #1a, with
  Opus): split cross-person scratch deletion into its own prerequisite `EPC-026` story
  ahead of `STY-111` and `STY-167`, fixing the PostgreSQL `DELETE` RLS (`SELECT` +
  `DELETE` needed for `WHERE` clauses) and `PUT /scratch` concurrency race rather than
  deferring scratch cleanup.
- **D2** (owner, 2026-12-10, grilling R1 #1a, with Opus; settles Q2): add dedicated
  no-login `roadmaps_scratch_definer` in `bootstrap.sql` (all definer arrays, routine
  allow-list, `CREATE` loop, `ALTER DEFAULT PRIVILEGES`; re-running `bootstrap.sql` before
  migrating is an `EPC-023` deploy precondition) and `roles.py` (ten no-login roles),
  amending `ADR-015`, `ADR-017` and `TM-55`. Give it tenant-scoped (`TENANT_POLICY`)
  `SELECT` + `DELETE` policies on `roadmap_scratches`, `GRANT DELETE`, column-scoped
  `SELECT (tenant_id, roadmap_id, person_id)` only (never `payload`, count via
  `GET DIAGNOSTICS`), and minimal column-scoped `SELECT` grants on the five precondition
  tables (`change_sets`, `change_set_signoffs`, `memberships`, `roadmap_assignments`,
  `role_permissions`, reusing existing `PUBLIC` tenant-scoped `SELECT` policies).
- **D3** (owner, 2026-12-10, grilling R1 #2a, with Opus; settles Q3, aligned with
  `ADR-019` _STY-111 / STY-167 amendments_): cover all role demotions off edit rights
  (`Admin → Product Lead`, `Admin → Viewer`, `Product Lead → Viewer`, and any future custom
  role) alongside membership end and unassignment via one permission-based effective-edit-
  right rule (`roadmaps:edit-any` keeps all; `roadmaps:edit` keeps actively assigned
  roadmaps only; otherwise deletes all). Preserves scratches on `Product Lead → Admin` and
  deletes all scratches on `Admin → Product Lead` (Admins hold zero assignments).
- **D4** (owner, 2026-12-10, grilling R1 #3a, with Opus; settles Q1): lock active
  `memberships` (`SELECT role_id … FOR SHARE`, SQLAlchemy `with_for_update(read=True)`,
  never `key_share=True`, since `UPDATE` on `role_id`/`ended_at` takes `FOR NO KEY UPDATE`)
  and, for `roadmaps:edit` without `roadmaps:edit-any`, active `roadmap_assignments`
  (`FOR SHARE`) in `PUT /scratch` and in the **post-lock** check only of `lock_editable` /
  `open_editable_change` (pre-lock check stays read-only fast-fail; write sessions stay
  `READ COMMITTED`). Contended-row lock order: `tenant_scopes('access')` → `roadmap` →
  `memberships` → `roadmap_assignments` → list entries → `roadmap_scratches`. Binding on
  `STY-111`/`STY-167`: update `memberships` before `roadmap_assignments`, and run scratch
  deletion as a separate SQL statement after the `UPDATE` (never in one CTE). Overlapping
  `FOR SHARE` writes by a departing member are bounded by short transactions (`ADR-017`'s
  `statement_timeout`), blocked access writes failing closed at `lock_timeout` for retry,
  `EPC-023`'s global per-address ceiling (`STY-120`), and `disable-person` (`STY-104`,
  revoking sessions without touching `memberships`). Any future custom-role permission
  editor must lock `roles` or sweep affected members' scratches.
- **D5** (owner, 2026-12-10, grilling R1 #4a, with Opus): apply the `role_id`-checked
  `memberships` `FOR SHARE` guard to all five roadmap edit/publish write paths (`PUT /scratch`,
  `POST /save`, `POST /save-and-publish`, `POST /publish`, `POST /unpublish`) **plus
  `POST /roadmaps`** (right after `change_sets.open` and before `opened.is_replay`, for
  every creator — preserving `access` → `roadmap` → `memberships` lock order and closing
  the concurrent-demotion dormant-assignment race against `ADR-019` Option 15). Keep all
  read paths strictly read-only (`can_edit_roadmap`, `edit_rights`). Leave `'lists'` write
  paths (`POST/PATCH /families`, `POST /tags`) out of `STY-166` and track them in `CHO-101`.
- **D6** (owner, 2026-12-10, grilling R1 #5a, with Opus): check `roadmaps.is_active` first
  (`404` for missing/retired, leaking nothing); then `memberships` `FOR SHARE` returns
  `404 request.not_found` when no active row exists (membership ended, matching `ADR-019`
  and `STY-111` S3) and `403 authz.forbidden` when `role_id != tenant.role_id` (accepting
  a rare retryable `403` on concurrent promotion) or when the assignment ended.
- **D7** (owner, 2026-12-10, grilling R1 #6a, adopting Opus's state-based simplification;
  refines S1's second clause): expose two explicit `roadmaps_app`-callable routines —
  `delete_person_uneditable_scratches(p_person_id uuid) RETURNS integer` and
  `delete_person_roadmap_scratch(p_roadmap_id uuid, p_person_id uuid) RETURNS integer` —
  requiring both `app.tenant_id` and `app.person_id` (`22023` if unset/empty) and an open,
  unsigned-off `'access'` change set matching `actor_kind = 'person'`,
  `actor_person_id = v_person_id` and `opened_xid = pg_current_xact_id()::text` (`P0001`
  otherwise). Drops S1's "when the open change set itself did not end the target person's
  membership/assignment or change their role" refusal in favour of checking current
  effective edit rights from `memberships`, `role_permissions` and `roadmap_assignments`
  directly (no `change_summaries` join or grant): the tenant-wide routine never refuses on
  target state and returns its deleted count (`0` when nothing is uneditable), while the
  per-roadmap routine refuses (`P0001`) if the target can still edit `p_roadmap_id`.

## Starting point

- Audited at `83759916` (2026-12-10):
  - `ADR-015` _STY-143 to STY-150 amendments_ described a `"DELETE-only RLS policy"`,
    which in PostgreSQL fails/matches zero rows on `DELETE … WHERE …` without a paired
    `SELECT` grant and `SELECT` policy (`ADR-015` _STY-166 amendments_ corrects this to
    tenant-scoped `TENANT_POLICY` `SELECT` + `DELETE` with column-scoped
    `SELECT (tenant_id, roadmap_id, person_id)` only, never `payload`).
  - `apps/api/src/roadmaps_api/services/roadmap_scratches.py` calls
    `refuse_unless_editable` then `upsert` with no row lock on `memberships` or
    `roadmap_assignments`, `apps/api/src/roadmaps_api/authz/policies.py:96-108` freezes
    `TenantContext.permissions` and `role_id` before `open_session()`, and
    `apps/api/src/roadmaps_api/services/roadmaps.py:318-359` (`POST /roadmaps`) reads
    frozen `Permission.ROADMAPS_EDIT in tenant.permissions` without re-checking
    `memberships` under the lock.
  - `apps/api/tests/integration/test_edit_rights.py` (`_as`, `rights_env`) and
    `apps/api/tests/roadmap_saves.py` (`as_caller`) construct synthetic `TenantContext`
    objects with `role_id=uuid.uuid7()` (and `rights_env` seeds no `memberships` rows);
    both test harnesses must bind real seeded membership `role_id`s once write paths lock
    `memberships`.
  - `apps/api/src/roadmaps_api/bootstrap.sql` touches four places when adding a definer role
    (`definer_roles`, the `$database$` routine-owner allow-list, the `CREATE`-check loop,
    and `SET ROLE … ALTER DEFAULT PRIVILEGES`), beside `roles.py` (`DEFINER_ROLES` and its
    docstring), `tests/integration/test_bootstrap.py` (`Throwaway`),
    `tests/integration/test_schema_and_privileges.py` (`acl_grantees`, `_assert_public_routines`,
    `definer_policies`), and `tests/integration/test_roadmap_scratches.py`
    (`test_only_the_app_is_granted_and_policed_and_no_trigger_guards_the_table`).

## Out of scope

- Membership removal and role-change HTTP routes and service (`STY-111`, which calls
  `delete_person_uneditable_scratches`).
- Roadmap assignment HTTP routes and service (`STY-167`, which calls
  `delete_person_roadmap_scratch`).
- Stale-role `FOR SHARE` guard on `'lists'` write routes (`POST/PATCH /families`,
  `POST /tags`): tracked in `CHO-101`.
- Scratch deletion on roadmap retirement (`STY-048`) and the 30-day scratch expiry job
  (later `EPC-026` stories reusing `roadmaps_scratch_definer`).
