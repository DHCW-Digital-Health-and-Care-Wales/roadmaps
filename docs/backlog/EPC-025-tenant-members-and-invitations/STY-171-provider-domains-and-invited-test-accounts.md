# STY-171: Enabled sign-in providers and invited test accounts

- **Status**: Proposed
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-093 (hard), STY-102 (hard), STY-106 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §ADR-018 and
  ADR-019 amendments; ADR-017 §Errors, §The contract with the editor; ADR-018 §Getting
  in, §Records and retention; ADR-019 §What members and assigned leads may do,
  §Enforcement; ADR-020 §STY-110 amendments
- **Suggested model**: Opus — provider, identity and invitation contracts
- **Delivered**: _(PR link in merge history)_

## Summary

The editor receives the email domains each enabled provider accepts. Developers can
sign in with an invited test address locally and in hosted development without
changing production sign-in.

## Scope

Change GET `/auth/providers` and the editor auth client together, preserving ordinary
sign-in. Cover exact Google domains, the strict single-`@` mock suffix, disabled
providers, escaped display names, seeded personas, stable new subjects and the
local-only shortcut. Regenerate OpenAPI and API types, cover route policy and
isolation, and update the relevant threat-model evidence.

## Acceptance criteria

### S1: The editor receives the allowed domains (STY-110 D11)

**Given** enabled and disabled providers
**When** the editor requests `/auth/providers`
**Then** it reads only enabled providers with their IDs and allowed email domains
**And** ordinary sign-in still works without exposing provider secrets.

### S2: Test an invited account without creating a seeded persona (STY-110 D12)

**Given** the local or hosted development mock
**When** someone submits an invited test account
**Then** a valid `*.example` address resolves consistently to its seeded or deterministic identity
**And** other domains and malformed addresses are refused and the shortcut stays local.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes the provider contract from
  [STY-110](STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions).
  Its D11 (providers) and D12 govern this scope.
