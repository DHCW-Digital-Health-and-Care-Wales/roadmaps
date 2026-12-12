# STY-173: Redeem an invitation through OIDC

- **Status**: Done — OIDC redemption and a fresh session in one database transaction
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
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
  [STY-110](STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions).
  Its D2–D7, D9–D10, D13–D14 and D16 govern this scope.
  Q3 means `STY-110` D7, with callback codes and precedence refined by D10 and D16.

## Delivery

### Departures

- D10 and D16 refine S3. Disabled people and people required to use Entra keep
  their existing refusal codes. A verified-email mismatch has its own callback
  code. The invitation and any prior session survive a refusal. As for ordinary
  sign-in, a matched callback spends its OIDC state before the code exchange,
  even on cancellation. No redemption write survives a refusal.
- D16 also changes one ordinary sign-in case from STY-106 D9. If the user cancels
  after state has expired, `access_denied` has no matching transaction and returns
  `sign_in_failed`. A matched ordinary cancellation still returns `sign_in_cancelled`.
- Migration `0018` left out both `invitations.id` and `email`. Migration `0019`
  grants the definer those two reads to bind the invitation and check the address.
  It reuses the existing session, transaction and internal access routines' grants.
  The threat model lives in `docs/analysis/identity-threat-model.md`.

### Contract for dependents

- **STY-112** sends `POST /api/v1/auth/sign-in` with `provider`, `purpose: "redeem"`,
  `invitationToken` and the previewed tenant's `returnPath`, for example `"/alpha/"`.
  Omit the token for ordinary sign-in, the default purpose. Missing, misplaced,
  null, empty or over-256-character tokens fail validation with 422. A non-ASCII
  token answers `404 invitation.unavailable` before provider discovery. For ASCII
  tokens a disabled provider answers `400 auth.provider_not_enabled`. For an enabled
  provider an unknown or unavailable invitation or a provider mismatch answers
  `404 invitation.unavailable`.
- Success sets a new session cookie and redirects through `/#/auth/callback` with
  the usual encoded `returnTo`. Refusals use `/#/sign-in?error=<code>`. A matched
  redeem transaction can yield `invitation_unavailable`, `invitation_email_mismatch`,
  `person_disabled`, `entra_required`, `invitation_sign_in_cancelled` or
  `invitation_sign_in_failed`. Before a match the code is `sign_in_failed`.
- **STY-174** owns deletion. The bound `sign_in_transactions.invitation_id` reference
  remains after consumption. The migration grants no invitation deletion.
- The editor UI and the shared roadmap data format are unchanged.

### Scenario evidence

- **S3 start.** `test_invitation_redemption.py` checks binding, refusal without writes,
  caller-supplied id refusal as `roadmaps_app`, log and storage hygiene and provider
  URLs. `test_auth.py` checks request shape, the transaction lifetime and refusal of
  `link`. `test_authorisation.py` exercises redeem start across the public policy
  matrix and same-origin guard.
- **S3 callback.** The local OIDC provider drives a wrong-address refusal, a Kelvin
  sign refusal, then success with the same link and ASCII case differences. The
  tests compare stored rows across refusals, exercise state replay and redirects,
  replace a different person's session only on success and check the sole tenant
  returned by `/me`. A platform invitation grants the first Admin role.
  `test_auth.py` also drives the Google callback for a person holding an Entra identity.
  On a matched redemption refusal the log carries the invitation ID from the
  consumed transaction. This lets operators correlate attempts without either email or token.
- **S3 atomicity.** As `roadmaps_app`, the definer tests cover consumption and freshness,
  provider and issuer, person and active membership precedence, former membership,
  the fallback name, non-ASCII email and rollback even on a failed final session insert.
  They check the new person's audit, access actor, summaries and sign-off.
  Independent connections queue on real locks for one token, one new identity in
  two tenants and a revocation holding the access lock. `test_schema_and_privileges.py`
  checks exact grants, RLS policies, routine ownership, search path and callers.
- **Red checks.** The first three HTTP tests failed against the original API.
  Four direct database tests then failed on missing routine signatures. With
  start wired, the callback tests still failed on redirect codes. Removing each
  token validator branch turned the shape test red. In isolated test databases,
  changing the SQL conditions one at a time turned tests red for binding, TTL,
  valid pending, transaction checks, identity, advisory and invitation locks,
  lock order, actor and key, person and membership checks, ASCII comparison,
  attribution and sign-off. The two-tenant race caught a missing invitation join
  that the single-invitation fixture could not distinguish. The purpose and
  non-null consumption checks were inverted because the binding constraint and
  freshness comparison already exclude other purposes and null consumption.
- **Review checks.** The two wrong-account log lines lacked the invitation ID before
  the correlation check passed. A separate check failed for matched provider errors
  until the same ID was logged for them too. The generated Zod schema accepted a null
  token before regeneration. It now rejects null for both purposes and still accepts
  ordinary sign-in without the field and redemption with a token.
