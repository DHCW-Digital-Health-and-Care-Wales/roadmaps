# STY-176: Read tenant members and available roles

- **Status**: Done — `GET …/members` and `GET …/roles` serve the permission-scoped reads
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: STY-105 (hard), STY-106 (hard), STY-127 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §STY-103, §STY-127
  and STY-128, §STY-166 amendments; ADR-017 §Errors, §The contract with the editor,
  §STY-116, §STY-128, §STY-130 and STY-132 amendments; ADR-019 §The catalogue and the
  shipped roles, §What members and assigned leads may do, §Keeping access current,
  §Enforcement, §STY-111 / STY-167 amendments
- **Suggested model**: Opus — permission boundaries and member privacy
- **Delivered**: _(PR link in merge history)_

## Summary

All members can see names and roles. Only those managing members can see management
details and list the tenant’s available roles.

## Scope

Deliver both GET routes, including the roles-list part of S2. Prove the
permission-scoped management projection, disabled status, email and last sign-in
handling and non-member refusal. Cover TM-45 and TM-47. Role changes stay in STY-111.
Regenerate OpenAPI and API types, cover route policy and isolation, and update the
relevant threat-model evidence.

## Acceptance criteria

### S1: Every member sees member names and roles; only `members:manage` sees emails and last sign-in ✅

**Given** a tenant with Admins, Product Leads and Viewers
**When** a Product Lead or Viewer calls `GET /api/v1/tenants/{tenantSlug}/members`
**Then** the response returns each active member's ID, display name and roles — with no
email address or last sign-in timestamp
**And** when a Tenant Admin holding `members:manage` calls the same endpoint, the
response also includes each member's identity email address(es) and latest sign-in
timestamp (plus last access-review confirmation date once `STY-114` adds it)
**And** non-members receive 404

### S4: Only member managers can list roles (STY-111 D6) ✅

**Given** a tenant with available roles
**When** a caller requests the tenant’s roles
**Then** a member with `members:manage` receives the tenant’s roles and permissions
**And** another member receives 403 and a non-member receives 404.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1 verbatim from
  [STY-111](../../EPC-025-tenant-members-and-invitations/STY-111-tenant-members-list-role-changes-and-membership-removal-api.md#decisions).
  Its D1, D5–D6 and D8 govern this scope.

## Delivery

### Departures

- **Test-first, with the tie groups reworked after the code.** The route tests, every
  ordering and projection rule included, were written first and failed on the missing
  routes (`404` on all five). Under the database's `en_US.utf8` collation, which sorts
  lower case first and passes over a leading space, the first names chosen for the
  case-folding and trimming ties sorted the same without `lower()` or `btrim()`, so those
  four conditions could be broken without a failure. The fixture's tie groups (three
  "Dai Jones" people, three "Auditor" roles, each tie broken only by id) were reworked
  after the code existed, and each condition was then broken to show the test red
  (agent).
- **The identity tie-break.** STY-111 D5 orders emails most recently signed-in first; an
  identity never signed in comes last, and identities tied on their last sign-in, or both
  never signed in, run by identity id (UUIDv7, so first linked first) (agent).
- **One role summary.** `/me`'s `MeRoleResponse` became `RoleSummaryResponse`
  (`routes/members.py`), which `/me`'s memberships and the member list share, and the
  service's `MeRole` became `repositories/members.RoleSummary`. The shape is unchanged; only
  the OpenAPI schema and generated type are renamed, and neither app imported the old name
  (agent, routine naming).
- **Display names as stored.** The list orders by trimmed, case-folded name but answers
  each name as stored (agent).

### Contract for dependents

- **The reads (`STY-178`, `STY-179`, `STY-113`).**
  `GET /api/v1/tenants/{tenantSlug}/members` (`tenant_member()`) answers
  `{ members: [{ personId, displayName, role: { id, name, systemKey }, management }] }`,
  active memberships only, by `lower(btrim(display_name))` then `personId`, disabled
  people included. `management` is always present: `null` without `members:manage`, else
  `{ emails, lastSignInAt, disabled }` (`emails` as stored, most recently signed-in first;
  `[]` and `null` for a person with no identity; `disabled` a boolean, never a time or
  reason). `GET /api/v1/tenants/{tenantSlug}/roles`
  (`tenant_permission(Permission.MEMBERS_MANAGE)`) answers
  `{ roles: [{ id, name, systemKey, permissions }] }`, Admin, Product Lead, Viewer, then
  custom roles by `lower(btrim(name))` then `id`, each role's `permissions` sorted by name;
  a non-manager member gets `403 authz.forbidden`, a non-member `404 request.not_found`,
  and an unknown stored permission on any of the tenant's roles answers the whole list
  `403 authz.forbidden`. The generated types are `MembersResponse`, `MemberResponse`,
  `MemberManagementResponse`, `RoleSummaryResponse`, `RolesResponse` and `RoleResponse`.
- **Role changes (`STY-111`).** `PATCH …/members/{personId}` answers `MemberResponse`
  (`routes/members.py`), built as `_member` builds it, with `management` from the caller's
  permissions after the change. `MembersRepository._active_members()` is the one select
  of an active member's name and role, and `list_members_with_management` adds the
  identities' aggregate to it as a lateral subquery: a single-member read narrows that
  select by person rather than writing another. `MembersService.list_roles` is the roles
  list D6 reuses; it parses every role through `parse_role_permissions`.
- **Review fields (`STY-114`).** A member's last access-review confirmation joins
  `MemberManagement` and `MemberManagementResponse`, read in the same statement as the
  identities.
- **Tests.** `tests/seeding.py`'s `person`, `identity` and `role` take an explicit id, and
  `identity` a last sign-in, so a test can insert a higher id before a lower.

### Scenario evidence

| Scenario                               | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1, a Product Lead or Viewer           | `test_members.py` (`test_a_member_without_members_manage_reads_names_and_roles_and_never_identities`): each active member's id, name and role in order, `management` present and `null`, and no statement the request runs names `identities`; a member ended at creation (`Elen Pritchard`, active in another tenant) and one ended after it began are not listed, a disabled member is, and another tenant's members are not.                                                                                                                                                                                                                                                                                                                |
| S1, a Tenant Admin                     | `test_members.py` (`test_a_member_manager_reads_each_member_s_management_details_in_one_query`): the same list, each with emails as stored latest sign-in first and never-signed-in last, ties (both signed in at once, or never) by identity id, `lastSignInAt` the latest, `disabled: true` for the disabled member alone, `[]` and `null` for a person with no identity, from exactly one statement that reads `identities`.                                                                                                                                                                                                                                                                                                                |
| S1, a non-member                       | `test_authorisation.py` (`test_generated_role_by_route_matrix_exercises_every_route_and_principal`): an ended member and another tenant's Admin get `404 request.not_found`, anonymous `401`; `test_cross_tenant_sweep_returns_404_and_changes_nothing` over both routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| S4, a member manager                   | `test_members.py` (`test_a_member_manager_reads_the_tenant_s_roles_shipped_first`): Admin, Product Lead, Viewer, then custom roles by trimmed, case-folded name, ties by id, each with its permissions sorted, and none of another tenant's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| S4, another member or a non-member     | `test_authorisation.py` (the matrix): a Product Lead, a Viewer and a demoted Viewer get `403 authz.forbidden`; an ended member and another tenant's Admin `404`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S4, an unknown permission (STY-111 D6) | `test_members.py` (`test_an_unknown_permission_on_any_role_refuses_the_roles_list`): planted on a role the caller does not hold, `GET …/roles` answers `403 authz.forbidden` without the value, which no log line holds, `authz.unknown_permission` logging that role's and tenant's ids; the member list is unaffected.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Each rule discriminates                | Each condition broken in turn, with `test_members.py` run after each: the managers' gate (`if True`), `disabled` inverted, the ended filter (dropped with the session's soft-end filter opted out, `include_ended=True`), emails' `NULLS LAST` and their id tie-break, the members' `lower`, `btrim` and person-id tie-break, the shipped-role order, and the roles' `lower`, `btrim` and id tie-break each failed at least one test. Dropping the explicit tenant filter left it green, since the memberships' row-level security scopes the read to the tenant as well; so would dropping the explicit ended filter alone, since the session's soft-end filter adds `ended_at IS NULL` to every ORM select (STY-111 D1 keeps both explicit). |
| Read-only, no write                    | `test_authorisation.py` (`test_every_non_exempt_get_route_makes_no_domain_write_and_cross_site_writes_nothing`) over both routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| No migration                           | `0002`'s grants and policies serve both reads as `roadmaps_app`: `people` to the tenant's members, `identities` to its active members, `memberships`, `roles` and `role_permissions` by tenant.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Contract                               | `pnpm api:contract` regenerated `openapi.json` and `@roadmaps/api-types`; `pnpm api:openapi:check` and `pnpm api-types:check` pass on the committed outputs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
