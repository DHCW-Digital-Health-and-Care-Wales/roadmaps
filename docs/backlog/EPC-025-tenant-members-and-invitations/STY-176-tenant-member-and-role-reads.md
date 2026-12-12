# STY-176: Read tenant members and available roles

- **Status**: Proposed
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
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

### S1: Every member sees member names and roles; only `members:manage` sees emails and last sign-in

**Given** a tenant with Admins, Product Leads and Viewers
**When** a Product Lead or Viewer calls `GET /api/v1/tenants/{tenantSlug}/members`
**Then** the response returns each active member's ID, display name and roles — with no
email address or last sign-in timestamp
**And** when a Tenant Admin holding `members:manage` calls the same endpoint, the
response also includes each member's identity email address(es) and latest sign-in
timestamp (plus last access-review confirmation date once `STY-114` adds it)
**And** non-members receive 404

### S4: Only member managers can list roles (STY-111 D6)

**Given** a tenant with available roles
**When** a caller requests the tenant’s roles
**Then** a member with `members:manage` receives the tenant’s roles and permissions
**And** another member receives 403 and a non-member receives 404.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S1 verbatim from
  [STY-111](STY-111-tenant-members-list-role-changes-and-membership-removal-api.md#decisions).
  Its D1, D5–D6 and D8 govern this scope.
