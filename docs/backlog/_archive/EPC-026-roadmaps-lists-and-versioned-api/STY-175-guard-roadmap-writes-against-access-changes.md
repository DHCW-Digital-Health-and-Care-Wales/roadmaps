# STY-175: Guard roadmap writes against concurrent access changes

- **Status**: Done — roadmap writes hold the caller's membership and assignment `FOR SHARE`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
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
  [STY-166](STY-166-cross-person-scratch-deletion-and-access-change-race-guard.md#decisions).
  Its D4–D6 govern this scope.

## Delivery

### Departures

- **The access changes in the proofs are made as `STY-111` and `STY-167` will make
  them.** Neither route exists yet, so each race's access change runs as `roadmaps_app`
  in a Tenant Admin's own open `'access'` change set: the membership or assignment
  update first, ending a demoted Product Lead's assignments as ADR-019's _STY-111 /
  STY-167 amendments_ require, then `STY-166`'s deletion routine as a statement of its
  own (agent).
- **Where the guard lives.** `services/caller_membership.py` holds the membership guard
  (`hold_caller_membership`) and the refusal it shares with `open_access_change`
  (`refuse_unless_still_resolved`), so `CHO-101` reuses it without reaching into roadmap
  edit rights; `services/edit_rights.hold_edit_right` adds the active roadmap and the
  assignment around it (agent, routine naming).

### Contract for dependents

- **The guard (`CHO-101`).** Call `services/caller_membership.hold_caller_membership(session,
tenant)` right after `ListsChangeSetRepository.open`, before any replay is answered and
  before the list entry the write locks: it holds the caller's active membership
  `FOR SHARE` and answers `404 request.not_found` when none is active and
  `403 authz.forbidden` when its role is not the one the tenant dependency resolved.
- **Roadmap writes.** `PUT /scratch` calls `hold_edit_right`; `lock_editable` and
  `open_editable_change` call `refuse_unless_editable` (reads only) before the roadmap's
  lock and `hold_edit_right` under it; `POST /roadmaps` calls `hold_caller_membership`
  after its open. A further roadmap write (discard, retire, reinstate, restore) takes
  the right through one of these, never `refuse_unless_editable` alone. Reads
  (`can_edit_roadmap`, `edit_rights`) hold nothing.
- **Access changes (`STY-111`, `STY-167`).** An `UPDATE` of a membership's `role_id` or
  `ended_at`, or of an assignment's `ended_at`, waits for every roadmap write holding that
  row, then deletes what it wrote through `STY-166`'s routines; a write holding it past
  the route's `lock_timeout` fails the access change closed with `503`, for retry.
  Update `memberships` before `roadmap_assignments`, as ADR-015's lock order sets.
  A first `PUT /scratch` of a roadmap takes the roadmap row's `FOR KEY SHARE`, through
  the scratch's foreign key, after its holds: an access write that locks a roadmap
  `FOR UPDATE` before ending an assignment would wait in a cycle with it, so `STY-167`'s
  roadmap lock stays `FOR SHARE`.
- **Tests (`STY-111`, `STY-167`, `CHO-101`).** A test that builds a `TenantContext` gives
  it the person's real membership `role_id` (`tests/roadmap_saves.as_caller`,
  `test_edit_rights._as`); a made-up one answers every guarded write `403`, a person
  with no membership `404`. `test_access_change_races.py`'s `_access_change_first` and
  `_write_first` race a write against an access change in both orders.

### Scenario evidence

| Scenario                                      | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3 scratch, access change first               | `test_access_change_races.py` (`test_a_scratch_write_queued_behind_an_access_change_is_refused_writing_nothing`): a Product Lead's `PUT /scratch` started while their membership end, demotion to Viewer or unassignment is made but not committed waits on the row, then answers `404`, `403` and `403`, writing no scratch; an Admin's, on their membership end or demotion to Product Lead, `404` and `403`.                                                                                                                                    |
| S3 scratch, write first                       | `test_access_change_races.py` (`test_an_access_change_queued_behind_a_scratch_write_deletes_the_scratch`): the same five access changes, started once the write holds the caller's access, wait for it to commit, then delete the scratch it wrote (`1`), leaving none.                                                                                                                                                                                                                                                                            |
| S3 save, save-and-publish, publish, unpublish | `test_access_change_races.py` (`test_a_roadmap_change_queued_behind_an_access_change_is_refused_writing_nothing`): each, started past the check before the roadmap's lock, waits in the check under it and is refused (`404` membership ended, `403` demoted or unassigned), leaving every roadmap's revision, the publications and the caller's change sets as they were and no scratch; `test_an_access_change_queued_behind_a_save_finds_its_scratch_gone`: a demotion queued behind a save waits for it and finds its scratch already deleted. |
| S3 creation, including replay (D5)            | `test_access_change_races.py` (`test_a_create_queued_behind_the_creators_demotion_is_refused`): a Product Lead (queued on the tenant's access scope) and an Admin (queued on their membership) demoted meanwhile are refused `403` before a create or its replay is answered, creating no roadmap and leaving no active assignment; `test_the_creators_demotion_queued_behind_a_create_ends_what_it_assigned`: a demotion queued behind a create leaves the roadmap and no active assignment.                                                      |
| Refusal order (D6)                            | `test_edit_rights.py` (`test_the_hold_refuses_access_ended_or_changed_since_the_caller_was_resolved`, `test_the_hold_refuses_a_retired_roadmap_before_a_changed_role`, and the `hold` cases of the not-found and forbidden tests): a missing, retired or other tenant's roadmap answers `404` first, then an ended membership `404` (before an ended assignment), then another role or an ended or absent assignment `403`.                                                                                                                        |
| Lock order and read-only reads (D4, D5)       | `test_edit_rights.py` (`test_a_write_holds_the_callers_access_only_once_it_holds_the_roadmap`): `lock_editable` and `open_editable_change` lock no row before the roadmap's queue or open, then hold the membership, then, for `roadmaps:edit`, the assignment, `FOR SHARE`; `test_both_helpers_agree_by_role_and_assignment` finds no row lock in `can_edit_roadmap` or `edit_rights`. `test_create_roadmap.py` (`test_the_writes_run_in_lock_order`): a create holds the membership after its open, before the chosen family and category.       |

Test-first: the race tests and the refusal-order tests were written before the guard.
Before it, every race whose write or access change was to wait failed with
`the write never waited for the access change` or `the access change never waited for
the write`, a Product Lead's create queued on the access scope succeeded instead of
answering `403`, and `test_edit_rights.py` failed to import `hold_edit_right`. Only
`test_the_creators_demotion_queued_behind_a_create_ends_what_it_assigned[lead]` passed
before the guard, since a Product Lead's create already holds the tenant's access scope.
