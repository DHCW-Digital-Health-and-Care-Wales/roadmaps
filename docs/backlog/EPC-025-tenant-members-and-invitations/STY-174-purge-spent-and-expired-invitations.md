# STY-174: Purge spent and expired invitations after 90 days

- **Status**: Proposed
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-173 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §ADR-018 and
  ADR-019 amendments; ADR-017 §Errors, §The contract with the editor; ADR-018 §Getting
  in, §Records and retention; ADR-019 §What members and assigned leads may do,
  §Enforcement; ADR-020 §STY-110 amendments
- **Suggested model**: Opus — provider, identity and invitation contracts
- **Delivered**: _(PR link in merge history)_

## Summary

Operators can remove old invitations without deleting active invitations or breaking a
sign-in transaction.

## Scope

Use the shared purge runner for `roadmaps-purge-invitations`. Add the dedicated
definer and deletion privileges here. Test both issuer kinds, the strict 90-day
boundary from the earliest terminal timestamp, transaction references and replay after
purge.

## Acceptance criteria

### S4: Retention purge CLI removes spent and expired invitations after 90 days

**Given** invitations redeemed, revoked or expired more than 90 days ago
**When** the retention purge CLI runs
**Then** it purges them through the dedicated definer function while leaving recent and
active invitations untouched

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S4 verbatim from
  [STY-110](../_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions).
  Its D2, D4 and D14 govern this scope.
