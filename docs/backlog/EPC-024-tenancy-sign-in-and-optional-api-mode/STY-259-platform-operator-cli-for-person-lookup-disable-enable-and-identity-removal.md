# STY-259: Platform operator CLI for person lookup, disable/enable and identity removal

- **Status**: Proposed — split from `STY-104` during grilling (2026-12-22); ready now,
  `STY-104` and `STY-263` being Done
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](README.md)
- **Depends on**: [STY-104](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
  (hard — shared platform CLI runner, mounted config loader, audit logging and Secret
  Manager output delivery), [STY-263](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md)
  (hard — `invite-admin` recovers a tenant whose last Admin is disabled, `STY-104` D7)
- **Binding ADRs**: ADR-015 §Tenancy, §People, access and permissions; ADR-018 §Linking
  identities and the move to Entra, §STY-104 / STY-259 amendments; ADR-019 §Platform
  operators, §STY-104 / STY-259 amendments

## Summary

Provides the four cross-tenant person-control platform operator CLI commands on top of
`STY-104`'s fail-closed runner and Secret Manager output delivery: looking up a person by
UUID or tenant+email (so operators can verify identity and cross-tenant memberships before
acting), disabling a person across all tenants (revoking every active session and
unexpired person-issued invitation, plus closing the queued-write race on the access
lock), re-enabling a mistakenly disabled person, and removing a sign-in identity (making
`sessions.identity_id` nullable with `ON DELETE SET NULL` while revoking and recording
affected sessions). No HTTP routes or operator web UI.

## Scope

`apps/api/src/roadmaps_api/platform/` (`lookup-person`, `disable-person`, `enable-person`
and `remove-identity` entrypoints and repositories), platform definer procedures and
`sessions.identity_id` nullable `ON DELETE SET NULL` schema change (in an incremental
migration), caller-only enabled-person revalidation in `TenantAuthorisationRepository`
(`open_access_change` and `hold_caller_membership`, leaving assignment-target eligibility
unchanged), local `api.sh` wrappers, `verify-image.sh` `--help` checks, and
real-PostgreSQL integration tests running as `roadmaps_platform`.

## Acceptance criteria

### S1: Look up a person by UUID or tenant and email

**Given** a migrated database and `roadmaps_platform`
**When** an operator runs `roadmaps-lookup-person` with either `--person-id <uuid>` or
`--tenant-slug <slug> --email <email>` (plus optional `--reason`)
**Then** the procedure reads matching people (current or former members of the named
tenant by ASCII lower-cased `identities.email` when looking up by email), writes
`platform_audit_log` (`action = 'person.looked_up'`) and **commits before delivery**
**And** delivers a uniform JSON envelope (`execution_id`, `command`, and `people` list
with `personId`, `displayName`, `disabledAt`, `identities` carrying `provider`,
last-seen `email`, `linkedAt`, `lastSignInAt` and no raw `subject`, and `memberships`
across **all** tenants with `tenantSlug`, `roleName`, `roleSystemKey`, `createdAt`,
`endedAt`) via `STY-104`'s Secret Manager `platform-operator-output` secret on Cloud Run
(checking encoded payload size against Secret Manager's 64 KiB quota before delivery and
failing closed non-zero on oversized output with zero silent truncation, logging only
`secret_version`, never person details to `stdout`/`stderr`) or to `stdout` in local mode
alone
**And** when a valid UUID or known tenant matches zero people, commits the miss audit row
(`found: false` / `matched_person_ids: []`) and exits non-zero without echoing the email
(while invalid arguments or an unknown tenant slug exit non-zero writing nothing)

### S2: Disable a person across all tenants and revoke sessions and pending invitations

**Given** an existing person with active sessions, memberships across one or more tenants
and unexpired person-issued pending invitations (plus already-expired invitations)
**When** an operator runs `roadmaps-disable-person` with `--person-id <uuid>` or an
exact-one-match `--tenant-slug <slug> --email <email>` (plus optional `--reason`)
**Then** the procedure locks `tenant_scopes('access')` for every tenant where the person
has an active membership or open invitation in deterministic `tenant_id` order before
locking `people`, sets `people.disabled_at` if unset (succeeding idempotently when
already disabled while preserving the original timestamp), revokes every unrevoked session
immediately (so subsequent requests fail 401 and OIDC callbacks refuse them), opens and
signs off one `'access'` change set per tenant with unexpired person-issued invitations to
revoke (`revoked_by_kind = 'platform_job'`, `revoked_by_platform_execution_id =
execution_id`) leaving already-expired invitations and tenant memberships untouched,
writes `platform_audit_log` (`action = 'person.disabled'`) and emits an allow-listed
post-commit audit event
**And** caller revalidation (`open_access_change` on the access lock and
`hold_caller_membership` on roadmap/list writes) requires `people.disabled_at IS NULL`
via an `EXISTS` check (leaving assignment-target eligibility checks unchanged per
`STY-167` D7–D8 so assigning a disabled active Viewer still returns
`409 assignment.not_eligible`), so an access write already queued on the access lock
fails once `disable-person` commits and subsequent roadmap/list writes fail once disabled
**And** no last-admin guard blocks disabling (recovery runs through `roadmaps-invite-admin`)

### S3: Re-enable a disabled person

**Given** a disabled (or already enabled) person
**When** an operator runs `roadmaps-enable-person` with `--person-id <uuid>` or an
exact-one-match `--tenant-slug <slug> --email <email>` (plus optional `--reason`)
**Then** the procedure clears `people.disabled_at` (succeeding idempotently if already
enabled), restores neither previously revoked sessions nor previously revoked invitations,
writes `platform_audit_log` (`action = 'person.enabled'`) and emits an allow-listed
post-commit audit event

### S4: Remove a sign-in identity while preserving session retention and hostile-link evidence

**Given** an existing person holding two sign-in identities, including active and
retained historical sessions referencing the target identity
**When** an operator runs `roadmaps-remove-identity` with (`--person-id <uuid>` or an
exact-one-match `--tenant-slug <slug> --email <email>`), `--provider <provider>` and
optional `--reason`
**Then** the migration makes `sessions.identity_id` nullable with `ON DELETE SET NULL` and
`CHECK (revoked_at IS NOT NULL OR identity_id IS NOT NULL)`
**And** the procedure locks the `people` row first (matching `create_session`), refuses
removing the person's sole remaining identity (writing nothing and pointing to
`roadmaps-disable-person`), revokes every unrevoked session started with that identity,
records the removed identity's `issuer` and revoked `session_ids` in
`platform_audit_log.details` (`action = 'identity.removed'`), deletes the `identities` row
(leaving retained `sessions` rows and any `sign_in_transactions` intact with
`identity_id = NULL`), and emits an allow-listed post-commit audit event

### S5: Fail-closed target resolution, environment checks and least-privilege grants

**Given** any person-control command
**When** invoked with unexpected environment variables, invalid arguments, an ambiguous
`--tenant-slug --email` match (0 or >1 people on a mutating command), a missing identity
for `--provider`, or as `roadmaps_app`
**Then** it exits non-zero, writes nothing (except S1's audited zero-match lookup on a
valid UUID or known tenant), never echoes submitted values, and `roadmaps_app` cannot call
any platform procedure while `roadmaps_platform` holds `EXECUTE` alone with zero direct
table grants

## Decisions

- **D1** (owner, 2026-12-22, `STY-104` grilling R1 #7a, with Opus): split `STY-104` `S3`
  (`disable-person` and `remove-identity`) plus `lookup-person` and `enable-person` into
  `STY-259`, hard-depending on `STY-104`'s shared runner, mounted config, audit logging
  and Secret Manager delivery adapter.
- **D2** (owner, 2026-12-22, `STY-104` grilling R1 #5a, settles `STY-104` Q4, with Opus):
  `roadmaps-disable-person` revokes all unexpired, unrevoked, unredeemed person-issued
  invitations across tenants in the same transaction (locking affected
  `tenant_scopes('access')` in deterministic `tenant_id` order before locking `people` to
  avoid deadlocks with `redeem_invitation`, leaving expired invitations and tenant
  memberships intact per `STY-111` D8 & D10), succeeds idempotently when already disabled,
  applies no last-admin guard (`STY-104` D7), and scopes an `EXISTS` enabled-person check
  (`Person.disabled_at.is_(None)`, never joining `people` into the `FOR SHARE` query so
  `hold_active_role_id` never attempts to lock `people`, on which `roadmaps_app` holds no
  `UPDATE` grant) strictly to **caller** revalidation (`open_access_change` and
  `hold_caller_membership`) — never to `_refuse_unless_eligible`'s assignment-target
  lookup, preserving `STY-167` D7–D8 (`409 assignment.not_eligible` for an ineligible
  active disabled target), narrowing `test_a_lead_can_assign_a_disabled_co_lead…`'s SQL
  assertion to the target eligibility query, and adding tests for both a disabled Viewer
  target (`409`) and a queued disabled caller.
- **D3** (owner, 2026-12-22, `STY-104` grilling R1 #6a, with Opus): `roadmaps-remove-identity`
  makes `sessions.identity_id` nullable (`ON DELETE SET NULL`) with
  `CHECK (revoked_at IS NOT NULL OR identity_id IS NOT NULL)` (preserving 30-day session
  retention and `sign_in_transactions.initiating_session_id` FKs and unblocking `EPC-028`
  self-service unlinking), locks `people` first, revokes every unrevoked session for that
  identity, records revoked `session_ids` and `issuer` in `platform_audit_log.details`,
  targets by `--provider` (amending `STY-104` S3's identity ID), and refuses removing a
  person's sole remaining identity outright (no override flag).
- **D4** (owner, 2026-12-22, `STY-104` grilling R2 #3a & #4a, with Opus): accept mutually
  exclusive `--person-id <uuid>` or `--tenant-slug <slug> --email <email>` (exact-1 match
  across current or former members on mutating commands) across `disable-person`,
  `enable-person` and `remove-identity`, and add `roadmaps-enable-person` so a mistaken
  disable has an audited undo without manual SQL.
- **D5** (owner, 2026-12-22, `STY-104` grilling R2 #3 & R3 #1a, with Opus; amends `ADR-018`
  and `ADR-019`): add `roadmaps-lookup-person` returning a uniform JSON envelope
  (`execution_id`, `command` for wrapper verification, and `people` list with
  cross-tenant memberships, last-seen identity emails, and no raw `subject`), reusing
  `STY-104`'s Secret Manager `platform-operator-output` secret on Cloud Run (checking
  encoded payload size against Secret Manager's 64 KiB quota before delivery and failing
  closed non-zero on oversized output with a boundary test and no silent truncation; local
  `stdout` only when `is_local_machine` holds), **committing the `platform_audit_log` row
  before delivery** (including zero-match misses on valid UUIDs or known tenants) so no
  person details are disclosed without a committed audit trail and probing raises alerts.
- **D6** (owner, 2026-12-22, `STY-104` grilling R3 #2a, with Opus): omit typed emails from
  `platform_audit_log.details` (same rule as `STY-104` D12); accept for now that `--email`
  arguments passed via Cloud Run `RunJob` overrides may be captured in Cloud Run Data
  Access audit logs and on Cloud Run Execution resources (noted for the DPIA and verified
  on a real entry in `STY-261` / `STY-122`).
- **D7** (agent, 2026-12-22, Opus consulted): add explicit `TO roadmaps_platform_definer`
  forced-RLS policies (`SELECT` on `people`, `identities`, `memberships`, `roles`,
  `tenants` and `INSERT` on `platform_audit_log`, plus the narrow write policies each
  procedure needs) and assert them alongside zero direct table grants on
  `roadmaps_platform` in `test_schema_and_privileges.py`.
- **D8** (owner, 2026-12-23, refine-sizing 3a): keep this story whole. If delivery outgrows
  one reviewable diff, split out S4 (`remove-identity` and the `sessions.identity_id`
  change).

## Out of scope

- `pre-prod` Cloud Run job definitions, IAM bindings, Secret Manager provisioning and
  `gcloud` operator wrapper script (`infra/scripts/run-platform-job.sh`): `EPC-023`
  (`STY-260`, live proof in `STY-261`); ~24-hour unread secret-version cleanup/alerting and
  2-year Cloud Audit Log export: `EPC-023` (`STY-267`; `prod`'s, with its jobs, `STY-122`).
- Self-service identity linking and unlinking (`EPC-028`).
