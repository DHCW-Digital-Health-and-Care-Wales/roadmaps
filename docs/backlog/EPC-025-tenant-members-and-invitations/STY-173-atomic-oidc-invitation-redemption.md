# STY-173: Redeem an invitation through OIDC

- **Status**: Proposed
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](README.md)
- **Depends on**: STY-172 (hard)
- **Binding ADRs**: ADR-015 §People, access and permissions, §History, §ADR-018 and
  ADR-019 amendments; ADR-017 §Errors, §The contract with the editor; ADR-018 §Getting
  in, §Records and retention; ADR-019 §What members and assigned leads may do,
  §Enforcement; ADR-020 §STY-110 amendments
- **Suggested model**: Opus — provider, identity and invitation contracts
- **Delivered**: _(PR link in merge history)_

## Summary

Signing in with the invited address joins the tenant once and starts a fresh session.
A refusal leaves membership and any prior session untouched.

## Scope

Deliver redeem start and callback together. Bind the invitation in the database,
enforce provider, transaction freshness and ASCII email checks, and keep identity
creation, audit, access change and session atomic. Add only redemption grants and
policies. Prove rollback, races, platform invitations, redirect and error precedence,
including D16. Regenerate OpenAPI and API types, cover route policy and isolation, and
update the relevant threat-model evidence.

## Acceptance criteria

### S3: Atomic OIDC redemption binds verified email and consumes the token once

**Given** an accepted invitation submitted to `POST /api/v1/auth/sign-in` with
`purpose=redeem`
**When** the user completes the OIDC callback for the provider the invitation names
**Then** the API verifies the provider's verified email matches the invited address
case-folded, ignores any pre-existing session cookie, and invokes the dedicated redemption
definer function which locks the invitation row, re-checks expiry/revocation/inviter
authority/tenant/roles, consumes the token atomically, creates the person and identity
(or reuses the existing person if that `(issuer, subject)` already exists), creates the
membership and role rows, records the access change set (and `platform_audit_log` if a
person was created), and starts a fresh session
**And** concurrent or repeated redemptions of the same token succeed at most once; an
unavailable or invalidated invitation (redeemed, revoked, expired, inviter lost
`members:manage`, tenant or role gone), wrong provider or disabled person writes nothing
and refuses with one uniform code (`invitation.unavailable`), and a verified-email
mismatch likewise writes nothing, leaves the invitation redeemable, never leaks the
expected email address, and refuses with the code chosen in Q3

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S3 verbatim from
  [STY-110](../_archive/EPC-025-tenant-members-and-invitations/STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions).
  Its D2–D7, D9–D10, D13–D14 and D16 govern this scope.
  Q3 means `STY-110` D7, with callback codes and precedence refined by D10 and D16.
