# STY-263: Platform operator CLI to reissue Admin invitations and revoke open ones

- **Status**: Proposed — split from `STY-104` S2 and S6 (owner, 2026-12-23); ready now,
  `STY-104` and `STY-262` being Done
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](README.md)
- **Depends on**: [STY-104](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
  (hard — shared runner, config loader, Secret Manager delivery and platform audit),
  [STY-262](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-262-promote-an-existing-member-on-platform-admin-invitation-redemption.md)
  (hard — an existing member can redeem what `invite-admin` issues)
- **Binding ADRs**: ADR-015 §Tenancy, §People, access and permissions; ADR-018 §Getting
  in, §STY-104 / STY-259 amendments; ADR-019 §Platform operators, §STY-104 / STY-259
  amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Gives platform operators the two commands that recover a tenant's access: issuing a
replacement Admin invitation, and revoking any open invitation in a tenant, whoever issued
it. Both run on `STY-104`'s fail-closed runner, and the new link is handed back out of band
exactly as `create-tenant` does it. Person lookup, disable, enable and identity removal
stay in `STY-259`.

## Scope

`invite-admin` and `revoke-invitation` entrypoints and repositories in
`apps/api/src/roadmaps_api/platform/`, their platform definer procedures (in an incremental
migration), local `api.sh` wrappers, `verify-image.sh` `--help` checks, and
real-PostgreSQL integration tests running as the platform login role. No HTTP routes.

## Acceptance criteria

### S1: Only the platform role can call these procedures (STY-104 S1's caller clause)

**Given** the `invite-admin` and `revoke-invitation` platform procedures
**When** `roadmaps_app` calls either one
**Then** it is refused
**And** `roadmaps_platform` holds `EXECUTE` alone, with zero direct table grants

### S2: Issue a replacement Admin invitation (STY-104 S2)

**Given** an existing tenant
**When** an operator runs the `invite-admin` command with the tenant slug, email,
provider and execution ID
**Then** it creates a single-use Admin invitation as an access change set, logs the
operation in `platform_audit_log`, and hands back the one-time link once via the same
channel as S1

### S4: Fail-closed environment and argument validation (STY-104 S4, for these two commands)

**Given** `roadmaps-invite-admin` or `roadmaps-revoke-invitation`
**When** invoked with an unexpected environment variable set, missing required argument or
invalid email/slug
**Then** it exits non-zero, writes nothing to the database, and logs only allow-listed
fields without echoing submitted values

### S6: Revoke any open invitation in a tenant (STY-104 S6, D11)

**Given** an existing tenant holding an unrevoked, unredeemed, unexpired invitation
(platform-issued or person-issued)
**When** an operator runs `roadmaps-revoke-invitation` naming `--tenant-slug` and either
`--invitation-id` or `--email` (plus optional `--reason`)
**Then** the procedure revokes the matching open invitation(s) in an `'access'` change set
(`revoked_by_kind = 'platform_job'`, `revoked_by_platform_execution_id = execution_id`),
writes `platform_audit_log`, and emits an allow-listed post-commit audit event
**And** a subsequent `roadmaps-invite-admin` for that email succeeds

## Tests

- The fd 1/2 capture test (`STY-104` D9) covers `invite-admin` on success and failure.
- `verify-image.sh` runs each command's exact isolated argv (`STY-104` D8) as well as
  `--help`.
- `test_schema_and_privileges.py` asserts S1's grants and the definer's own.
- A PostgreSQL integration test covers demote → `invite-admin` → restore (`STY-104` D6).

## Decisions

- **D1** (owner, 2026-12-23, refine-sizing 1a): move `STY-104` S2 and S6 verbatim into this
  story, so the shared runner and Secret Manager delivery are reviewed with `create-tenant`
  alone. Scenarios keep their `STY-104` numbers: S1 and S4 hold the parts of those two that
  apply to these commands, and S2's "same channel as S1" means `STY-104` S1's.
- **D2** (owner, 2026-12-23, refine-sizing 1a): these `STY-104` decisions are built here:
  D6's valid-pending refusal and automatic revocation of inviter-invalidated rows, D11,
  D13's bypass of `PENDING_LIMIT` and D15's reuse of `public.lookup_invitation`. These also
  bind both commands: D1 (no link on `stdout` or `stderr`), D2 (platform actor and execution
  columns), D8, D9, D12 (no `--execution-id`: the runner supplies S2's), D13, D15's replay
  refusal and D16.

## Out of scope

- Promoting an existing member on redemption (`STY-262`).
- Person lookup, disable, enable and identity removal
  ([STY-259](STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md)).
- `pre-prod` Cloud Run Jobs and the operator wrapper (`STY-260`), and live proof
  (`STY-261`).
