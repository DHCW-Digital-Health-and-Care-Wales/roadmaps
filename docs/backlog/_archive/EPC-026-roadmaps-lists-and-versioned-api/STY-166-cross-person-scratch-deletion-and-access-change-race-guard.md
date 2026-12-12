# STY-166: Delete scratches only where edit access has ended

- **Status**: Done — scratch definer and state-checked deletion routines
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-127 (hard), STY-143 (hard), STY-153 (hard)
- **Binding ADRs**: ADR-015 §Tenancy, §Editing, §Roles, operation and data protection,
  §STY-143 to STY-150 amendments, §STY-166 amendments; ADR-017 §Migrations, §STY-166
  amendments; ADR-019 §Enforcement, §STY-111 / STY-167 amendments
- **Suggested model**: Opus — database privileges and concurrent access changes
- **Delivered**: _(PR link in merge history)_

## Summary

Access changes can discard another person’s server scratches only where that person
can no longer edit. The application still cannot read their content.

## Scope

Deliver the no-login scratch definer, bootstrap, minimal grants, tenant policies, both
state-checked deletion routines and catalogue and PostgreSQL isolation proofs (D2–D3,
D7). Update the API README and TM-54–TM-56, including the role and routine lists. No
write-route changes.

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

- **D8** (owner, 2026-12-12, sizing split): Keep S1–S2 and the definer here. `STY-175`
  takes S3 and D4–D6 before `STY-111` or `STY-167` can change access. CHO-101 reuses
  `STY-175`’s membership guard.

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

## Delivery

### Departures

- **A null argument refuses with `22023`.** D7 names `22023` for an unset or empty
  `app.tenant_id` or `app.person_id`. Both routines also refuse a null `p_person_id` or
  `p_roadmap_id` with `22023`, as the change-set routines refuse a missing identifier,
  rather than deleting nothing and answering `0` (agent).
- **No Python wrapper.** Scope names the routines and their proofs only; `STY-111` and
  `STY-167` are their first callers, so each adds the repository call it needs. A wrapper
  with no caller would be dead code (agent).

### Contract for dependents

- **Calling the routines (`STY-111`, `STY-167`).** Run each as its own SQL statement
  after the `memberships` or `roadmap_assignments` update, inside the access change set
  the caller opened in that transaction (`services/access_changes.open_access_change`)
  and before signing it off: `SELECT public.delete_person_uneditable_scratches(:person_id)`
  after a membership ends or its role changes, and
  `SELECT public.delete_person_roadmap_scratch(:roadmap_id, :person_id)` after an
  assignment ends. Each returns the number of scratches it deleted. Each reads the
  target's edit right as the transaction now leaves it, so a call made before the update
  deletes nothing or refuses.
- **Refusals are programming errors.** `22023` (no tenant or person, or a null argument)
  and `P0001` (no open, unsigned-off person `'access'` change set of `app.person_id` in
  this transaction, or, per roadmap, a target who can still edit that roadmap) mean the
  caller got the order or the check wrong; a route answers neither as a client error.
  The tenant-wide routine never refuses on the target's state.
- **What the definer reads (`STY-048`, scratch expiry).** `roadmaps_scratch_definer`
  holds `DELETE` and `SELECT (tenant_id, roadmap_id, person_id)` on `roadmap_scratches`
  and column-scoped `SELECT` on exactly the columns the two routines read of
  `change_sets`, `change_set_signoffs`, `memberships`, `role_permissions` and
  `roadmap_assignments`. Its policies on `roadmap_scratches` match `app.tenant_id`, so a
  routine running without a tenant, such as an expiry job, needs a policy of its own. A
  new routine reading another column grants that column in its own revision.
- **Locks (`STY-175`).** The routines lock only the scratch rows they delete, the last
  table in ADR-015's contended-row order, and read `memberships` and
  `roadmap_assignments` without locking them.
- **Hosted deploys.** `bootstrap.sql` must run again before `0021_scratch_deletion`
  migrates a hosted database (ADR-017 _STY-166 amendments_, `EPC-023`).

### Scenario evidence

| Scenario                       | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 tenant-wide deletion        | `test_scratch_deletion.py` (`test_the_tenant_wide_routine_deletes_only_scratches_the_person_can_no_longer_edit`): as `roadmaps_app`, in the actor's open access change set, after a membership ends, `Admin → Product Lead`, `Admin → Viewer`, `Product Lead → Viewer` with assignments left active, or a custom role moved off `roadmaps:edit-any`, every scratch of the target in tenant A goes; after `Product Lead → Admin`, a custom role moved onto `roadmaps:edit-any` or no change for an Admin, none goes (`0`); a Product Lead keeps only the scratches of roadmaps they are actively assigned to. The other lead's scratches and the target's scratch in tenant B stay every time.                                                                                                                                                      |
| S1 read back                   | `test_scratch_deletion.py` (`test_deleted_scratches_read_back_absent_to_their_person_and_the_owner`): the target, in tenant A, and the superuser read none of the deleted scratches.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S1 per-roadmap deletion        | `test_scratch_deletion.py` (`test_the_per_roadmap_routine_deletes_the_one_scratch_once_unassigned`, `test_the_per_roadmap_routine_deletes_once_the_role_or_membership_no_longer_edits`, `test_a_lead_unassigning_themselves_deletes_their_own_scratch`): after an unassignment, the lead's own included, a membership end or `Product Lead → Viewer`, only that roadmap's scratch goes (`1`, then `0` once absent), beside another the target can no longer edit.                                                                                                                                                                                                                                                                                                                                                                                  |
| S1 per-roadmap refusal         | `test_scratch_deletion.py` (`test_the_per_roadmap_routine_refuses_while_the_person_can_still_edit_the_roadmap`): an Admin, a custom role with `roadmaps:edit-any` and a Product Lead still assigned refuse with `P0001`, deleting nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| S1 context and change set (D7) | `test_scratch_deletion.py`: both routines refuse with `22023` an unset or empty `app.tenant_id` or `app.person_id` and a null argument, and with `P0001` no change set, a signed-off one, a `'lists'` one, one opened by another person and a committed unsigned one of another transaction, deleting nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| S2 catalogue                   | `test_schema_and_privileges.py` (`test_exact_privileges_and_definer_bounds_after_migration`): `roadmaps_scratch_definer` holds exactly `DELETE` and `SELECT (tenant_id, roadmap_id, person_id)` on `roadmap_scratches` and the precondition columns, owns exactly the two routines, holds no `CREATE`, and has only its `SELECT` and `DELETE` policies; both routines are `SECURITY DEFINER` with the pinned `search_path`, callable by `roadmaps_app` alone; `roadmaps_history_definer`'s grants stay exactly as before, with no `DELETE`. `test_roadmap_scratches.py` (`test_only_the_app_and_the_scratch_definer_are_policed_and_no_trigger_guards_the_table`): its two policies match the tenant alone. `test_platform_and_purge_logins_have_no_direct_table_or_app_routine_access`: the platform and purge logins cannot call either routine. |
| S2 runtime isolation           | `test_scratch_deletion.py` (`test_the_scratch_definer_reads_no_payload_and_no_other_tenants_row`): as `roadmaps_scratch_definer`, reading `payload` or `change_summaries` is refused with `42501`, no row is visible without a tenant, only tenant A's keys with it, and a delete of tenant B's rows affects none. `test_roadmap_scratches.py` (`test_no_other_person_not_even_a_tenant_admin_reads_changes_or_deletes_a_scratch`) still holds `roadmaps_app` to its own scratches.                                                                                                                                                                                                                                                                                                                                                                |
| S2 bootstrap (D2)              | `test_bootstrap.py`: the fourth definer role is made no-login, held by the owner with `SET` and without `INHERIT`, may own routines in `public`, revokes `EXECUTE` from `PUBLIC` by default, and the file stops when it holds `CREATE` on `public`. `test_plpgsql_check.py` finds nothing in either routine.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

The migration's SQL and the bootstrap took their tests after the code. Each break below,
made in a saved copy and restored from it, turned at least one of the tests above red:
in each routine, dropping the tenant, person or null-argument check; the change set's
`scope`, `actor_person_id`, `opened_xid` or not-signed-off condition; the membership's
person or active condition; the role-permission join on `role_id`; the assignment's
roadmap, person or active condition; and the scratch's person condition (and, per
roadmap, its roadmap condition); in the tenant-wide routine, `NOT v_edit_any` or
`v_edit AND`; in the per-roadmap refusal, `v_edit_any` or `v_edit AND`; widening either
definer policy to `USING (true)`, or dropping either; dropping the `roadmaps_app`
`EXECUTE` grant; and dropping the role from any of `bootstrap.sql`'s four places (from
`definer_roles`, the bootstrap itself stops, since the owner then holds a role it did not
grant). These stayed green, each held by another layer: every `tenant_id = v_tenant_id`
filter on `change_sets`, `memberships`, `roadmap_assignments` and `roadmap_scratches`,
which the tables' tenant policies already apply to the definer; `actor_kind = 'person'`,
which `ck_change_sets_actor_exclusive` implies once `actor_person_id` matches; and the
explicit `PUBLIC` revoke, which `bootstrap.sql`'s default privileges already make. Each
stays, as in the change-set routines.
