# STY-172: Preview an invitation without redeeming it

- **Status**: Done — invitation preview for whoever holds its token
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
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
  [STY-110](STY-110-invitation-create-list-revoke-lookup-and-oidc-redemption-api.md#decisions).
  Its D2, D5, D7, D9, D11 and D13–D14 govern this scope.

## Delivery

### Departures

- **Column-scoped definer reads.** `STY-110` D14 lists table-wide `SELECT` for
  `roadmaps_auth_definer`. `0018_invitation_lookup` grants `SELECT` only on the columns
  the lookup reads, never an invitation's email, so each later migration widens only what
  its operation needs (`STY-110` D17).
- **Non-ASCII and over-long tokens.** A non-ASCII token answers the uniform
  `404 invitation.unavailable` before it is hashed. An empty token, one over 256
  characters, a missing body or an unknown key answers `422 request.invalid`: a shape
  refusal that says nothing about any invitation (`STY-110` D11 bounds the body).
- **Role name.** `role.name` is the role's one stored name. Roles hold no Welsh name, so
  the bilingual role names `STY-110` D2 first mentioned are not sent (D11's final shape).

### Contract for dependents

- **Lookup (`STY-112`).** `POST /api/v1/invitations/lookup` takes `{ token }` and answers
  `{ tenant: { slug, name: { en, cy } }, invitedByKind, invitedByDisplayName,
role: { name, systemKey }, provider, expiresAt }`. `invitedByDisplayName` is `null` for a
  platform job's invitation. Every other token answers `404 invitation.unavailable`,
  which the editor maps to `{ kind: "not-found", retryable: false }`.
- **Definer (`STY-173`).** `public.lookup_invitation(bytea)` holds `STY-110` D9's
  valid-pending test in SQL, the redemption definer's starting point.
  `roadmaps_auth_definer` reads only the columns listed in `0018_invitation_lookup.py`
  (`DEFINER_READS`): redemption grants itself `invitations.email` and anything else it
  reads or writes, and the `TO roadmaps_auth_definer` select policies on `invitations`,
  `tenants`, `roles`, `role_permissions` and `memberships` already exist.

### Scenario evidence

| Scenario                        | Held by                                                                                                                                                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S2 preview                      | `test_invitation_lookup.py` checks the whole answer for a person's invitation and that it holds no email, id or token. A platform job's invitation previews with no inviter name, and a tenant with no Welsh name sends `cy: null`.                                                                                                  |
| S2 valid pending (D9)           | `test_invitation_lookup.py` runs each state through the lookup and `InvitationsRepository`: available exactly when the repository's `valid_pending` holds. The states are person- and platform-issued, revoked, redeemed, expired, and an inviter ended, demoted, disabled or an Admin of another tenant alone.                      |
| S2 uniform refusal, zero writes | `test_invitation_lookup.py` refuses an unknown, revoked, redeemed, expired, inviter-invalidated or non-ASCII token with a body equal to an unknown token's, every table's rows unchanged. As `roadmaps_app`, the definer answers where the app's own read finds no invitation, and no transaction id is assigned.                    |
| S2 token hygiene                | `test_invitation_lookup.py`: a token only in the query string, an extra key, an empty token and one over 256 characters answer 422 without echoing it; neither a token nor its hash reaches a log line.                                                                                                                              |
| Route policy and grants         | `test_authorisation.py`'s `CALL_SPECS` hold the route: every principal previews, and a write without same-origin proof is refused. `test_schema_and_privileges.py` holds the routine's owner, `search_path` and `roadmaps_app`-only `EXECUTE`, the definer's column grants and policies, and the platform and purge logins' refusal. |

`test_invitation_lookup.py` was written first and ran red against no route: 18 failed,
and 7 passed, each an unavailable state that no route also refuses. All 25 passed once
the definer, service and route landed; review then folded the separate non-ASCII test
into the uniform-refusal cases, whose non-ASCII case alone turns red without the guard.
The definer's SQL took its tests after the code: removing each condition of its `WHERE`
in a copy turned tests red (the token hash,
revocation, redemption, expiry, the platform branch, the inviter's id, enabled flag and
membership person, the membership's tenant and end, the permission and the role join).
`rp.tenant_id = m.tenant_id` alone stayed green: role ids are unique across tenants, so
it narrows nothing. It stays for parity with `_valid_pending` and so the lookup uses
`role_permissions`' `(tenant_id, role_id, permission)` index.
