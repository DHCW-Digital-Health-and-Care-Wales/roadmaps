# STY-111: Change roles and end tenant memberships

- **Status**: Done — `PATCH` and `DELETE …/members/{personId}` change roles and end
  memberships, never the last enabled Admin
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: STY-110 (hard), STY-166 (hard), STY-175 (hard), STY-176 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §STY-103, §STY-127
  and STY-128, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor,
  §STY-116, §STY-128, §STY-130 and STY-132 amendments; ADR-019 §The catalogue and the
  shipped roles, §What members and assigned leads may do, §Keeping access current,
  §Enforcement, §STY-111 / STY-167 amendments
- **Suggested model**: Opus — permission boundaries and member privacy
- **Delivered**: _(PR link in merge history)_

## Summary

Tenant Admins can change a role or end a membership without removing the last enabled
Admin. Access changes take effect on the next request.

## Scope

Reuse STY-176’s roles list and STY-110’s caller re-check. Keep PATCH and DELETE,
self-management, last-Admin races, assignment endings, invitation revocation and
state-checked scratch cleanup together. Prove atomicity on PostgreSQL and update
TM-22 and TM-46 with the write proofs. STY-176 owns the member-read evidence for
TM-45 and TM-47. Regenerate OpenAPI and API types, cover route policy and
isolation, and update the relevant threat-model evidence.

## Acceptance criteria

### S2: Tenant Admins list available roles and update a member's roles as an access change set

**Given** a Tenant Admin holding `members:manage`
**When** they list the tenant's roles and update a member's role(s) (e.g. Viewer →
Product Lead, or Product Lead → Admin)
**Then** the API validates every role belongs to the tenant, writes the change as a
completed access change set under the access scope lock, and the member's permissions
reflect the change on their very next request
**And** a Product Lead or Viewer attempting to change roles receives 403

### S3: Tenant Admins can end a membership, never leaving the tenant with zero Admins

**Given** a Tenant Admin holding `members:manage`
**When** they remove another member (or remove/demote an Admin while at least one other
Admin remains)
**Then** the membership ends immediately as a completed access change set, and that
person's next request to the tenant receives 404
**And** when attempting to remove or demote the tenant's **last** Admin — including two
Admins racing concurrently to remove/demote each other — the access scope lock ensures at
least one Admin survives and the second operation is refused with a dedicated error code
(`member.last_admin`)

## Decisions

- **D1** (owner, 2026-11-26, `STY-103` D3, D8, D9, D11, D13): memberships carry one
  `NOT NULL role_id` and soft-end via `ended_at`. Tenant-keyed `memberships` RLS returns
  ended rows (`SoftEndMixin` filters ORM selects; raw SQL and the last-admin guard filter
  `ended_at IS NULL` explicitly, tested against ended Admin rows). `identities` RLS allows
  active tenant members (`members:manage` in service); Admin is `roles.system_key = 'admin'`.
- **D2** (owner, 2026-12-09, access and assignments planning R1 #5a and R2 #1a, #3a, with
  Opus): extends S3 — ending a membership deletes that person's `roadmap_scratches` in the
  tenant via `STY-166`'s privileged routine in the same `'access'` change set (adding hard
  dependency on `STY-166`; acceptance evidence added when `STY-111` is grilled). If
  `STY-166` Q3(a) is chosen, S2 role demotions that remove edit rights also call
  `STY-166`'s routine in the same `'access'` change set. Working direction for Q4 aligns
  with (a) (soft-end active `roadmap_assignments` alongside scratch cleanup in the same
  change set), to be confirmed alongside Q1–Q3 when `STY-111` is grilled.
- **D3** (owner, 2026-12-10, Prototype 2
  [members-and-assignments-ux-analysis](../../../analysis/members-and-assignments-ux-analysis.md)
  Journey 3 grilling R2 #1 & R3 #1a, amending `ADR-019` Option 15): extends S2 — whenever
  a role change leaves `roadmaps:edit` (Product Lead → Viewer or Product Lead → Admin),
  soft-end all of that member's active `roadmap_assignments` in the tenant in the same
  `'access'` change set (eliminating dormant assignment rows). Server scratch cleanup via
  `STY-166` still runs only when the new role lacks `roadmaps:edit-any`: demoting Product
  Lead → Viewer soft-ends assignments and deletes scratch, whereas promoting Product Lead
  → Admin soft-ends assignments while keeping their scratch and unpublished edits intact.
- **D4** (owner, 2026-12-10, `STY-166` grilling R1 #2a, #3a, #6a, with Opus; settles D2's
  `STY-166` Q3 conditional): S2 role demotions off edit rights (`Admin → Product Lead`,
  `Admin → Viewer`, `Product Lead → Viewer`, and any future custom role) and S3 membership
  removals both invoke `STY-166`'s `delete_person_uneditable_scratches(p_person_id)` in
  the same open `'access'` change set (`Product Lead → Admin` deletes zero scratches).
  Binding concurrency rules (`ADR-015` _STY-166 amendments_): (1) update `memberships`
  **before** soft-ending `roadmap_assignments` (matching roadmap write paths' `memberships`
  → `roadmap_assignments` `FOR SHARE` order so concurrent writers never deadlock); (2)
  call `delete_person_uneditable_scratches` as a separate SQL statement **after** those
  `UPDATE`s (never inside one CTE, so under `READ COMMITTED` it sees scratches committed by
  any writer that ran ahead of the `UPDATE`).
- **D5** (owner, 2026-12-11, grilling R1 #1a & R2 #1a, with Opus; settles Q1, refines S1):
  **Single `GET …/members` with required-nullable `management` projection.** Serve one
  unpaginated `GET /api/v1/tenants/{tenantSlug}/members` (`tenant_member()`) ordered by
  `lower(btrim(display_name)), person_id`, returning
  `{ members: [{ personId, displayName, role, management }] }` sharing one role summary
  model (`{ id, name, systemKey }`) with `/me`. `management` is a required nullable key
  (`MemberManagementResponse | None`, following `ADR-017` _STY-116 amendments_): strictly
  `null` for callers without `members:manage` (the service never queries `identities`),
  and `{ emails: list[str], lastSignInAt: datetime | None, disabled: bool }` in one
  aggregated query for `members:manage` holders (`emails` ordered most-recently-signed-in
  identity first as stored, `lastSignInAt = max(identities.last_sign_in_at)`, leaving room
  for `STY-114`'s future review fields). On `PATCH` self-demotion off `members:manage`,
  `management` is computed from the caller's permissions _after_ the change (`null`).
- **D6** (owner, 2026-12-11, grilling R1 #2a, with Opus; refines S2–S3): **Exact routes,
  `{personId}` key, error codes and replay/no-op semantics.**
  - `GET /api/v1/tenants/{tenantSlug}/roles` (`tenant_permission(Permission.MEMBERS_MANAGE)`)
    → `200 { roles: [{ id, name, systemKey, permissions }] }` ordered `admin`,
    `product_lead`, `viewer`, then custom by `lower(btrim(name)), id`, validating every
    role's permissions via `parse_role_permissions` (failing closed `403` on any unknown
    permission per `ADR-019` _STY-105 amendments_).
  - `PATCH /api/v1/tenants/{tenantSlug}/members/{personId}`
    (`tenant_permission(Permission.MEMBERS_MANAGE)`, `Idempotency-Key` UUID, body
    `{ roleId }`) → `200 MemberResponse`; `request_hash` over
    `{ op: "member.change_role", personId, roleId }`; convergent no-op (`200`, rollback,
    no change set) when target already holds `roleId`; parses both old and new roles
    through `parse_role_permissions` before choosing cleanup branches (failing closed
    `403` on unknown permissions per `ADR-019` _STY-105 amendments_); `409
member.role_not_found` on unknown or other-tenant `roleId`; `404 request.not_found`
    when target has no active membership (or on replay if later removed).
  - `DELETE /api/v1/tenants/{tenantSlug}/members/{personId}`
    (`tenant_permission(Permission.MEMBERS_MANAGE)`, `Idempotency-Key` UUID, bodyless) →
    `200 { status: "ok" }` (matching `POST /auth/sign-out`, native to `ApiHttpClient` and
    stateless on exact replay even after a later re-invite); `request_hash` over
    `{ op: "member.remove", personId }`; `404 request.not_found` on a fresh key when
    target has no active membership (unknown, other-tenant or already ended).
  - `api-error.ts` maps `member.last_admin` and `member.role_not_found` to
    `{ kind: "unknown", retryable: false }`; `STY-113` adds bodyless `delete` to
    `ApiHttpClient`.
- **D7** (owner, 2026-12-11, grilling R1 #3a, with Opus; settles Q2): **Self-removal and
  self-demotion.** Allow an Admin to remove (`DELETE`) or demote (`PATCH`) themselves
  whenever at least one other enabled Admin remains, refusing with `409 member.last_admin`
  only for the tenant's last enabled Admin (`ADR-019` Option 10). Ending a membership
  never revokes `sessions` (sessions are cross-tenant per `ADR-018`; the next request to
  that tenant answers `404` while other tenants keep working). (`STY-113` D8 handles
  lost-response retries of self-targeted writes answering `404`/`403` via
  `refreshSession()`.)
- **D8** (owner, 2026-12-11, grilling R1 #4a & R2 #1a, with Opus; settles Q3): **Disabled
  people.** The last-admin guard counts only enabled active Admins (`m.ended_at IS NULL
AND r.system_key = 'admin' AND p.disabled_at IS NULL`, matching D1 and `TM-46`):
  removing or demoting a disabled Admin succeeds while ≥1 enabled Admin remains, while
  removing or demoting the sole enabled Admin answers `409 member.last_admin`. Active
  memberships of disabled people remain listed in `GET …/members` (exposing boolean
  `management.disabled` to `members:manage` callers only — no timestamp or reason) and
  remain mutable (`DELETE`/`PATCH`). Accepted residual: `STY-104`'s `disable-person`
  applies no last-admin guard by design, so disabling the remaining enabled Admin
  simultaneously with another Admin's demotion or removal is recovered via `STY-104`'s
  `invite-admin` (`ADR-019` Option 10).
- **D9** (owner, 2026-12-11, grilling R1 #5a, with Opus; settles Q4 and confirms D2's
  working direction): `DELETE …/members/{personId}` soft-ends all of the removed member's
  active `roadmap_assignments` in the tenant inside the same `'access'` change set
  (ordered `UPDATE memberships` → `UPDATE roadmap_assignments` →
  `delete_person_uneditable_scratches` per D4).
- **D10** (owner, 2026-12-11, grilling R2 #2a, with Opus; settles Q5): every `DELETE`
  (membership end) and every `PATCH` whose new role lacks `members:manage` revokes all of
  the target person's unrevoked, unredeemed, unexpired (`expires_at > now()`)
  person-issued invitations in that tenant inside the same `'access'` change set
  (`revoked_by_kind = 'person'`, `revoked_by_person_id = caller`, using `0002`'s existing
  `invitations` RLS and column grants with zero migration), leaving already-expired 30-day
  rows untouched so Admins can still see and `Re-invite` them (`STY-110` D9).
- **D11** (owner, 2026-12-11, grilling R1 #7a, with Opus; refines D3 and D4): **Shared
  post-lock caller check, unconditional scratch call and full statement order.** Right
  after `open_access_change_set` acquires `tenant_scopes('access') FOR UPDATE` (and before
  `is_replay`), call one shared helper (reused by `STY-110` D15 and `STY-167` D4) running
  a plain `SELECT` on the caller's active `memberships` row (no active `ended_at IS NULL`
  row → rollback & `404 request.not_found`; active row whose `role_id != tenant.role_id` →
  rollback & `403 authz.forbidden`). Full write order: `open_access_change_set` → caller
  re-check → `is_replay` → target & last-admin checks → `UPDATE memberships` → `UPDATE
roadmap_assignments` (on `DELETE` or leaving `roadmaps:edit`) → revoke unexpired
  `invitations` (on `DELETE` or `PATCH` whose new role lacks `members:manage`) →
  `delete_person_uneditable_scratches` as its own SQL statement (called on every
  non-no-op `PATCH` and every `DELETE`, returning `0` when nothing is uneditable per
  `STY-166` D7) → `sign_off_access_change_set`.

- **D12** (owner, 2026-12-12, sizing split): `STY-176` takes S1 and both reads. S2 stays
  here verbatim because it also requires a role change. Reuse the roles list, complete
  S2–S3 and depend on `STY-175` for the race guards.

## Starting point

- Audited at `69049a3f` (2026-12-11):
  - Zero database migration is needed: `0002_tenancy_and_access_schema.py` already grants
    `roadmaps_app` `UPDATE (role_id, ended_at, updated_at)` on `memberships` and `UPDATE
(revoked_at, revoked_by_kind, revoked_by_person_id, updated_at)` on `invitations`
    (whose `app_update` policy checks `app.tenant_id` and `app.person_id` only, with no
    `memberships` subquery — so self-removal can still revoke the caller's own unexpired
    invitations after soft-ending their membership); `0006_snapshots_and_assignments.py`
    grants `UPDATE (ended_at, updated_at)` on `roadmap_assignments`.
  - `apps/api/tests/integration/test_authorisation.py` requires `CALL_SPECS` entries for
    PATCH and DELETE here (both GETs in `STY-176`) and extending `WRITE_COUNTS_SQL` to cover `memberships`,
    `roadmap_assignments` and `invitations` in the cross-tenant sweep.
  - `apps/api/tools/seed/seeder.py` and `personas.py` already seed two enabled DHCW
    Admins, an ended member (`Elen Pritchard`) and a disabled active member (`Owen
Hughes`); default seeder output stays unchanged.

## Out of scope

- Showing "who leads which roadmap" per member and eligible lead candidates (`STY-167` in
  `EPC-026`, `STY-169` in `EPC-027`).
- Six-monthly access review confirmation endpoint (`STY-114`).

## Delivery

### Departures

- **Test-first.** `test_member_writes.py` and `test_member_write_races.py` were written
  before any route or service code and failed on it: 27 route tests on the unmatched
  routes and the races module on the missing error codes. One,
  `test_a_write_to_no_active_member_of_the_tenant_is_not_found`, passed before the code
  existed, since an unmatched route answers the same `404 request.not_found` (agent).
- **Two Admins removing or demoting each other.** S3 has the second of two racing Admins
  refused with `member.last_admin`. D11 re-checks the caller before the target and the
  last-Admin guard, so when the first Admin has removed or demoted the second, the
  second's queued write meets its own ended membership (`404 request.not_found`) or its
  changed role (`403 authz.forbidden`) first. `member.last_admin` refuses the second of two
  Admins removing or demoting themselves at once, and every write that would leave no
  enabled Admin. One enabled Admin survives every race (agent, by D11).
- **"Leaving `roadmaps:edit`" is the new role lacking it.** A role change ends the member's
  active assignments whenever the new role lacks `roadmaps:edit`, as ADR-019's _STY-111 /
  STY-167 amendments_ word it ("changes to one without `roadmaps:edit`"), not only when
  the old role held it. Under the shipped roles only a Product Lead holds an active
  assignment (an Admin creating a roadmap is not assigned to it), so the two readings
  differ only for a row written outside the API, and this reading leaves none dormant
  (agent).
- **The guard's condition.** Any role change of an Admin past the convergent no-op leaves
  the Admin role, since a tenant holds one role keyed `admin`
  (`uq_roles_tenant_id_system_key`), so the guard runs on every such change (agent).
- **A replayed role change** answers the member as they now stand, as an invitation's
  replay does, never applying the change again; one removed since answers `404` (agent).
- **Refusal order.** After the caller's re-check and a replay: no active target (`404`),
  a role not the tenant's (`409 member.role_not_found`), an unknown permission on the old
  or new role (`403`), the role held already (`200`, nothing kept), the last enabled
  Admin (`409 member.last_admin`) (agent).

### Contract for dependents

- **The writes (`STY-113`).** `PATCH /api/v1/tenants/{tenantSlug}/members/{personId}`
  (`members:manage`, `Idempotency-Key`, body `ChangeRoleRequest` `{ roleId }`) answers
  `200 MemberResponse` after the change, `management` by the caller's permissions after
  it: `null` when an Admin demotes themselves off `members:manage`. A change to the role
  held already answers `200` with the member and keeps no change set; a replay answers the
  member as they now stand. `DELETE …/members/{personId}` (`members:manage`,
  `Idempotency-Key`, no body) answers `200 MemberRemovedResponse` `{ status: "ok" }`, and
  `200` again on an exact replay whatever happened since. Refusals: `404 request.not_found`
  for no active member of the tenant (a fresh key, or a role change's replay once removed);
  `409 member.role_not_found`; `409 member.last_admin`; `409 request.idempotency_conflict`
  for a key reused with another request; `403 authz.forbidden` for an unknown stored
  permission on either role. The editor's `api-error.ts` maps both new codes to
  `{ kind: "unknown", retryable: false }`. A write whose caller was removed or demoted
  meanwhile answers `404 request.not_found` or `403 authz.forbidden` from the post-lock
  caller re-check, never `member.last_admin`: so does the second of two Admins removing
  or demoting each other at once (`STY-113` D20). A self-targeted retry after the
  caller's own demotion or removal answers `403` or `404` from the tenant dependency
  (`STY-113` D8).
- **Assignment writes (`STY-167`).** `services/members.py` runs D11's order: the open
  (`open_access_change`, with the caller's re-check), a replay, the target, the guard,
  `MembersRepository.change_role` or `end`, then `RoadmapAssignmentRepository.end_all`,
  `InvitationsRepository.revoke_issued_by` and `ScratchDeletionRepository.delete_uneditable`
  (`repositories/roadmap_scratches.py`), the routine's first Python caller. `STY-167` adds
  `delete_person_roadmap_scratch` beside it, called after its assignment update.
- **The guard.** `MembersRepository.count_enabled_admins(admin_key, other_than=…)` counts
  active memberships of enabled people in the role keyed `admin`, never an ended membership
  or a disabled person; `MembersRepository.member(person_id, with_management=…)` is the
  single-member read, narrowing `_active_members()`.
- **Tests.** `test_member_write_races.py` races two writes on the access lock with
  `before_first` on the first's sign-off and `until_a_lock_waits`; `test_authorisation.py`'s
  `WRITE_COUNTS_SQL` now counts active memberships and assignments and their latest
  `updated_at`. `tests/seeding.py` gains `scratch` (a scratch row of no edits) and
  `commit_membership_change` (a committed role change or ending), and `tests/support.py`
  `resolved_as` (a `TenantContext` as the tenant dependency resolved a person in a
  shipped role).

### Scenario evidence

| Scenario                          | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S2, a role change                 | `test_member_writes.py` (`test_a_role_change_ends_what_the_new_role_no_longer_grants_in_one_change_set`): Admin, Product Lead, Viewer and a custom member-manager role, each change one more change set, the caller's completed `'access'` change, summarising the membership, the assignments when the new role lacks `roadmaps:edit` and the invitations when it lacks `members:manage`. Product Lead → Admin ends the assignment and keeps both scratches; Admin → Product Lead keeps the assignment and deletes the unassigned roadmap's scratch; every move off both edit rights deletes both. The target's unexpired invitation is revoked, its expired one and another Admin's stay, another person's assignment stays, and the target's other tenant's membership and scratch and their session stay.                                                                                                |
| S2, the next request              | `test_a_role_change_answers_the_member_and_takes_effect_on_the_next_request`: a Viewer refused a `members:manage` route is answered `200` on it once made an Admin; the `PATCH` answer is the member as the list now shows them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| S2, a Product Lead or Viewer      | `test_authorisation.py` (the matrix over both writes): a Product Lead, a Viewer and a demoted Viewer get `403 authz.forbidden`, an ended member and another tenant's Admin `404`, anonymous `401`; the same-origin and person-assertion sweeps; the cross-tenant sweep changes no membership, assignment or invitation (`WRITE_COUNTS_SQL`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| S2, D6 refusals and replays       | `test_a_role_change_refuses_a_role_not_the_tenant_s` (unknown and another tenant's role, `409 member.role_not_found`); `test_a_write_to_no_active_member_of_the_tenant_is_not_found` (unknown, another tenant's, an ended member, both writes); `test_a_role_change_fails_closed_on_an_unknown_stored_permission` (old or new role, `403`, the value in neither answer); `test_a_change_to_the_role_held_already_converges_keeping_nothing`; `test_a_replayed_role_change_answers_the_member_as_it_is_now` (as they now stand after a later change, a key reused for another role `409`, `404` once removed).                                                                                                                                                                                                                                                                                                |
| S2, D5 self-demotion              | `test_an_admin_may_demote_themselves_answering_management_by_the_new_role`: to Product Lead or Viewer `management: null` and the next `members:manage` request `403`; to the member-manager role, management details.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| S3, removal                       | `test_removal_ends_the_membership_and_what_it_granted_in_one_change_set` (an Admin, a Product Lead, a Viewer): `{ status: "ok" }`, the membership, assignments and unexpired invitation ended in one completed access change, every scratch in the tenant deleted, the expired invitation, the other tenant's membership and scratch and the session kept; the person's next request to the tenant `404`, to their other tenant `200` (D7).                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| S3, D7 self-removal               | `test_an_admin_may_remove_themselves_revoking_their_invitations`: revoked by the caller as a person, the caller's next request `404` here and `200` in their other tenant. `test_a_replayed_removal_answers_ok_even_after_a_re_invite`: `200` again with no change set and the re-invited membership kept; the key reused for a role change `409`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| S3, D1, D8 the last enabled Admin | `test_the_last_enabled_admin_is_never_demoted_or_removed` (with only the caller enabled beside a disabled Admin and an ended Admin membership: demoting or removing them, by themselves or by a member manager who is no Admin, `409 member.last_admin`, no change set; the disabled Admin goes); `test_an_admin_goes_while_another_enabled_admin_stays`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| S3, the race                      | `test_member_write_races.py` (`test_two_admins_racing_leave_one_enabled_admin`): the second write queued on the first's access lock (`until_a_lock_waits`, started just before the first's sign-off). Each Admin going themselves, by demotion or removal in each combination: the second `409 member.last_admin`. Each going after the other: the second's caller re-check, `404` after a removal and `403` after a demotion. One enabled Admin left every time.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D11, the caller re-check          | `test_a_caller_removed_or_demoted_since_resolving_writes_nothing` (both writes, first call and replay: `404` removed, `403` demoted, no change set kept), and the queued case above.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| D4, the statement order           | `test_the_writes_run_in_the_binding_lock_order` (a demotion and a removal): the open, `UPDATE memberships`, `UPDATE roadmap_assignments`, `UPDATE invitations`, `delete_person_uneditable_scratches` as a statement of its own, the sign-off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Each rule discriminates           | Each condition broken in turn, with both new modules run after each (24 breaks): the guard's person, `system_key` and disabled filters; the guard dropped from either write; the assignment and invitation branches forced on or off in a role change and dropped from a removal; the scratch call dropped; the old role left unparsed; the no-op, the role check and either write's replay branch dropped; management by the caller's old permissions; the invitations' open filter and inviter filter; the assignments' person filter. Each failed at least one test. Two survived: dropping the guard's explicit `ended_at IS NULL`, since the session's soft-end filter adds it to every ORM select (D1 keeps it explicit), and narrowing the guard to a move off the Admin role, which no tenant can make otherwise (`uq_roles_tenant_id_system_key`), so the code now guards every change of an Admin. |
| No migration                      | `0002`, `0006` and `0021` grant `roadmaps_app` every column and routine the writes use: `UPDATE (role_id, ended_at, updated_at)` on `memberships`, `UPDATE (ended_at, updated_at)` on `roadmap_assignments`, `UPDATE (revoked_at, revoked_by_kind, revoked_by_person_id, updated_at)` on `invitations` and `EXECUTE` on `delete_person_uneditable_scratches`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Contract                          | `pnpm api:contract` regenerated both OpenAPI documents and `@roadmaps/api-types`; `pnpm api:openapi:check` and `pnpm api-types:check` pass on the committed outputs; `api-error.test.ts` maps both new codes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
