# STY-262: Promote an existing member who redeems a platform Admin invitation

- **Status**: Done — a platform-issued Admin invitation promotes an active member, ending
  their roadmap assignments and keeping their scratches
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](../../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
- **Depends on**: [STY-173](../EPC-025-tenant-members-and-invitations/STY-173-atomic-oidc-invitation-redemption.md)
  (hard — `redeem_invitation`)
- **Binding ADRs**: ADR-015 §Tenancy, §People, access and permissions; ADR-018 §Getting
  in, §STY-104 / STY-259 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a platform-issued Admin invitation rescue a tenant through someone already in it:
when an active member (for example a Product Lead) redeems one, they become Admin instead
of being refused. Their roadmap assignments end and their private edits are kept.
Invitations a person issues still refuse existing members. No operator command issues
these invitations yet; those follow in `STY-104` and `STY-263`.

## Scope

An incremental migration replacing `redeem_invitation` and adding `roadmaps_auth_definer`'s
narrow grants and row-level security policies, with real-PostgreSQL tests. No CLI, HTTP
route or wire-contract change.

## Acceptance criteria

### S5: Promote an existing active member on platform Admin invitation redemption (STY-104 S5, D10)

**Given** a tenant with an existing active member (e.g. a Product Lead with active roadmap
assignments and a scratch, or an existing Admin) and a pending platform-issued Admin
invitation to their verified email
**When** that member redeems the invitation through OIDC sign-in
**Then** `redeem_invitation` checks the verified ASCII lower-cased email before the
membership branch, promotes their active membership to Admin in the redemption `'access'`
change set (skipping a no-op `UPDATE` when already Admin), soft-ends their active
`roadmap_assignments` in ADR-015 lock order (`memberships`, then `roadmap_assignments`)
while keeping their scratches, marks the invitation redeemed, and issues a new session
**And** person-issued invitations continue to refuse existing active members unchanged

## Tests

- Real-PostgreSQL redemption tests issue the platform invitation through the existing seed
  factory (`issued_by_platform_execution_id`), so they need no platform CLI.
- The new grants and policies are asserted in `test_schema_and_privileges.py`
  (`STY-104` D10).

## Decisions

- **D1** (owner, 2026-12-23, refine-sizing 1a): move `STY-104` S5 verbatim into this story
  under its own number, ahead of and independent of the platform CLI. `STY-104` D10 still settles the
  mechanism: the email check before the membership branch, the no-op `UPDATE` skipped when
  already Admin, the lock order, and the exact grants and policies.
  `STY-258` D3's Phase 1 sign-off answer already covers this promotion.

## Out of scope

- Issuing platform invitations: `create-tenant` (`STY-104`) and `invite-admin`
  ([STY-263](../../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md)).
- Live promotion proof with a real account (`STY-122`).

## Delivery

### Departures

None.

### Contract for dependents

- `0022_platform_admin_promotion` replaces `redeem_invitation` with the same signature,
  owner and grants. Only `invited_by_kind = 'platform_job'` with a role whose `system_key`
  is `'admin'` promotes: a platform-issued invitation to any other role refuses an active
  member, as a person-issued one does.
- `STY-263`: an active member who redeems what `invite-admin` issues keeps their membership
  row, and its change set holds no `membership` summary when they were already Admin. The
  promotion writes nothing to `platform_audit_log`; its record is the redemption's
  `'access'` change set, whose actor is the member.

### Scenario evidence

| Scenario | Held by                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S5       | `apps/api/tests/integration/test_invitation_redemption.py` (promotion of a Product Lead and an Admin, the email check, every other offer's refusal, the lock order) |
| S5       | `apps/api/tests/integration/test_schema_and_privileges.py` (the exact grants, policies and their predicates)                                                        |
