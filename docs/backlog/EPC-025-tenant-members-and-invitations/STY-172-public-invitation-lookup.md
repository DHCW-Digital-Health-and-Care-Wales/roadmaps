# STY-172: Preview an invitation without redeeming it

- **Status**: Proposed
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-110 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §ADR-018 and
  ADR-019 amendments; ADR-017 §Errors, §The contract with the editor; ADR-018 §Getting
  in, §Records and retention; ADR-019 §What members and assigned leads may do,
  §Enforcement; ADR-020 §STY-110 amendments
- **Suggested model**: Opus — provider, identity and invitation contracts
- **Delivered**: _(PR link in merge history)_

## Summary

Invitees can check the organisation, inviter, role, provider and expiry without
signing in or disclosing their email address.

## Scope

Deliver the public JSON lookup, allow-list entry, token-hash lookup definer and only
its read grants and policies. Reuse the administration validity rule, prove
platform-issued previews and uniform refusal without writes, and map the unavailable
error in the editor. Regenerate OpenAPI and API types, cover route policy and
isolation, and update the relevant threat-model evidence.

## Acceptance criteria

### S2: Invitation lookup previews tenant and inviter without revealing status details

**Given** a raw invitation token posted in a JSON body (never in a URL query string,
keeping it out of request logs)
**When** the editor calls the public lookup endpoint
**Then** for a valid, pending, unexpired invitation whose tenant, roles and inviter's
`members:manage` right (or platform issuer) still hold, it returns the tenant's name,
the inviter's display name (or platform label), the offered role names, provider and
expiry — never the invited email address or internal IDs beyond what redemption needs
**And** for an unknown, redeemed, revoked, expired or invalidated token, it refuses with
one uniform error code (`invitation.unavailable`)

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S2 verbatim from
  [STY-110](../_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions).
  Its D2, D5, D7, D9, D11 and D13–D14 govern this scope.
