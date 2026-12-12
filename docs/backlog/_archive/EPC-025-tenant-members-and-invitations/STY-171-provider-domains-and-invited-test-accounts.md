# STY-171: Enabled sign-in providers and invited test accounts

- **Status**: Done — enabled provider domains and invited accounts in the local and hosted development mock
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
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
  [STY-110](../../EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions).
  Its D11 (providers) and D12 govern this scope.

## Delivery

### Departures

The local-only flag in STY-110 D12 is now called `serves_get_shortcuts` because
it governs both persona and email selection. Its scope is unchanged.

### Contract for dependents

- `GET /api/v1/auth/providers` and the editor's loaded `getProviders().providers`
  carry `{ id, allowedEmailDomains }` in sign-in order. Google lists its exact
  Workspace domains in sorted order. The mock lists `["*.example"]`. Sign-in
  and reconnect still use the ID alone. STY-110 owns invitation write checks.
- On the mock picker, **Invited test account** posts `email` and optional
  `display_name` with the existing OIDC fields. Locally an E2E test can add
  `email` to the authorisation URL. Hosted development always shows the picker.
  An address in the picker keeps that persona's name and subject. Other test
  addresses use up to 256 characters of the supplied name and get
  `local-invited-` followed by the SHA-256 hex digest of its lower-case ASCII
  address. This grants no membership. STY-173 owns redemption.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `test_auth_providers.py` checks the whole response for all enablement combinations. `test_identity.py` refuses subdomains. `test_authorisation.py` covers the public route in the role matrix and read-only sweep, and tenant routes in the cross-tenant sweep. `composition.test.ts`, `api-auth-client.test.ts` and `sign-in-page.test.tsx` cover loading, sign-in choices, retries and reconnect. |
| S2       | `test_mock_oidc.py` checks signed claims, picker personas, invalid addresses, the name limit, escaped fields and the hosted callback and shortcut restrictions. The full-stack `sign-in.spec.ts` exercises both forms through the real API.                                                                                                                                                         |

The provider tests failed on the old ID list and the editor tests failed on
the new response before the consumers changed. The mock tests failed without
the form and resolver, with a suffix check alone and without the name limit.

In isolated copies the tests failed when the Google domain comparison admitted
subdomains, or when the mock skipped its suffix check, seeded lookup, rejection
of mixed choices, either field escape or hosted shortcut restriction.
