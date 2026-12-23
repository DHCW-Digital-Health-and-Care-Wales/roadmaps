# STY-263: Platform operator CLI to reissue Admin invitations and revoke open ones

- **Status**: Done — `roadmaps-invite-admin` and `roadmaps-revoke-invitation` on
  `STY-104`'s runner
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](../../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
- **Depends on**: [STY-104](STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
  (hard — shared runner, config loader, Secret Manager delivery and platform audit),
  [STY-262](STY-262-promote-an-existing-member-on-platform-admin-invitation-redemption.md)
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
  ([STY-259](../../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md)).
- `pre-prod` Cloud Run Jobs and the operator wrapper (`STY-260`), and live proof
  (`STY-261`).

## Delivery

### Departures

- `revoke-invitation --email` takes any ASCII address, not only one in a domain the
  provider admits: a domain no longer admitted may still hold an open invitation.
- `POST …/invitations/{id}/reissue` changed too. It counted the invitation it replaces, so
  once `invite-admin` had taken a tenant past its pending limit (`STY-104` D13), a pending
  invitation could not be reissued. Only an expired one now meets the limit, as `STY-110`
  D13 and ADR-020 say.

### Contract for dependents

- **`STY-259`** takes its shared rules from `platform/arguments.py` (`require_valid`, which
  refuses options by name, `is_provider`, `is_reason`) and its `--reason` and `--provider`
  options from `platform/launch.py`. A pair of which one is needed is optional in
  `launch` and checked in the work, as `revoke_invitation` does. Its definers may answer a
  `refusal` code that the caller raises as `PlatformRefusedError`, which rolls back.
- The `hosted` and `local_environ` fixtures and `Hosted` are in `tests/platform/hosted.py`,
  for the integration tests too; `Hosted.assert_only_an_event_printed` is the standing
  capture check. Add a new entry module to `test_launch.py`'s import test.
- `revoke_open_invitations_internal` is the one routine that revokes as a platform job, and
  writes an `invitation.revoked` row for each, including those `invite-admin` revokes for
  their inviter (`STY-104` D6). Only the platform's definers may call it. Both events log
  what it revoked in `revoked_invitation_ids`. It selects by ID or email in one tenant, so
  `disable-person` needs a selector by inviter, and `SELECT` on `invited_by_person_id`.
- `roadmaps_platform_definer` now also holds `SELECT` on named columns of `tenants`,
  `roles` and `invitations`, the four columns that revoke an invitation, each with its
  policy, and `EXECUTE` on `lookup_invitation`. Its update policy admits only an unrevoked,
  unredeemed invitation, revoked by a platform job, which `disable-person` can use as it is.
  A revocation takes `clock_timestamp()`, since an invitation made while the job waited for
  the access lock is later than its `now()`, and none may be revoked before it was made.
- **`STY-260`**: `invite-admin` needs all four keys of the mounted file, and hands its link
  over as `create-tenant` does, its line being `platform.invitation_issued`.
  `revoke-invitation` needs only `database_url`, delivers nothing and logs
  `platform.invitations_revoked`; the file's other keys are still checked where present,
  which reads the project's ID from the metadata server. `invite-admin` holds the tenant's
  access lock while it calls Secret Manager, so a slow answer can make that tenant's own
  access writes answer `503` until it ends.
- **An operator** whose `invite-admin` answers `invitation.already_pending` runs
  `revoke-invitation` for that email first. `invitation.none_open` means nothing in the
  tenant matched that is unrevoked, unredeemed and unexpired; `tenant.not_found` that no
  tenant has the slug. `STY-104`'s note on an execution lost as it commits holds here too:
  after a lost `invite-admin`, a second answers `invitation.already_pending`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1       | `apps/api/tests/integration/test_schema_and_privileges.py` (`roadmaps_app` refused, `roadmaps_platform` alone, the definer's exact grants and policies)                                                      |
| S2       | `apps/api/tests/integration/test_platform_invitations.py` (the rows past the pending limit, the refusals, demote then restore with its audit rows, the replay, a failed delivery, the standing capture test) |
| S4       | `apps/api/tests/platform/test_invitations.py`, `test_tenants.py` (the shared rules), `test_launch.py`; `scripts/container/verify-image.sh`                                                                   |
| S6       | `apps/api/tests/integration/test_platform_invitations.py` (whoever issued it, by email and by ID, what is not open, either command queued behind an Admin's invitation, `invite-admin` after it)             |
