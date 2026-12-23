# STY-259: Platform operator CLI for person lookup, disable/enable and identity removal

- **Status**: Done — `roadmaps-lookup-person`, `roadmaps-disable-person`,
  `roadmaps-enable-person` and `roadmaps-remove-identity` on `STY-104`'s runner
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](README.md)
- **Depends on**: [STY-104](STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
  (hard — shared platform CLI runner, mounted config loader, audit logging and Secret
  Manager output delivery), [STY-263](STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md)
  (hard — `invite-admin` recovers a tenant whose last Admin is disabled, `STY-104` D7)
- **Binding ADRs**: ADR-015 §Tenancy, §People, access and permissions; ADR-018 §Linking
  identities and the move to Entra, §STY-104 / STY-259 amendments; ADR-019 §Platform
  operators, §STY-104 / STY-259 amendments
- **Delivered**: _(PR link in merge history)_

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

## Delivery

### Departures

- S2's "roadmap/list writes" holds for every write that calls `hold_caller_membership`,
  which is every roadmap write.
  [CHO-101](../../chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md)
  adds the call to the tenant lists' writes, and the disabled check with it.
- `disable-person` refuses with `person.access_changed`, writing nothing, when the person
  joined a further tenant while it waited for its locks. Taking that
  tenant's lock after the person's could deadlock, so the operator runs it again.
- Each command that changes someone finds them again once it holds their row, and changes
  nobody if a sign-in changed the email that chose them meanwhile.
- Each command that changes someone refuses to apply twice for one execution
  (`execution.already_applied`), as `STY-104` D15's do. S2 and S3's idempotence is between
  executions: a late repeat of a disable cannot undo an enable that followed it.
- A caller disabled while their write was queued is answered `404`, as a member removed
  meanwhile is.

### EPC-024's delivery notes

This delivery archives the epic, so its notes that hold repo-wide go to its retrospective,
which owns the guides they belong in:

- `apps/api/AGENTS.md`: a thread's request trace, `TRUNCATE` and `REFERENCES` outside
  row-level security, `ApiRequestModel`'s docstring, trigger exemptions by role, the purge
  runner, and how to build a platform operator command.
- `apps/api/tests/integration/AGENTS.md`: both teardown sites, and planted-value log tests.
- `docs/AGENTS.md`: public-repository security hygiene, and the threat model kept in step.

### Contract for dependents

- **Choosing a person**: a new command about one person belongs in
  `platform/person_commands.py` and `platform/people.py`, which hold the shared options and
  their checks. In the database, call `find_person_to_change_internal`, which also refuses a
  replayed execution, then `lock_person_to_change_internal`, which finds them again under
  the lock. An email matches any identity of a current or former member of the
  tenant, in any domain.
- **`caller_role_id` and `hold_caller_role_id`** (`repositories/authorisation.py`) read a
  write's own caller, and answer nothing once they are disabled. `active_role_id` reads the
  person a write is about, and must never say whether they are disabled (`STY-167` D7, D8).
- **Lock order**: the execution's, which `find_person_to_change_internal` takes, so call
  it first; then every affected tenant's `'access'` scope by `tenant_id`, then `people`.
  A routine that makes someone a member of a tenant locks their `people` row, as
  `create_session` does within `redeem_invitation`, or `disable_person`'s last look at
  their tenants would miss it.
- **`EPC-028`**: `sessions.identity_id` is null only on a revoked session whose identity was
  removed. `EPC-028`'s delivery notes say what self-service unlinking must do.
  `identity_provider_internal` repeats `provider_for_issuer`'s rule, with a test that the
  two agree.
- **`roadmaps_platform_definer`** may read no identity's `subject`, and may lock
  `tenant_scopes` rows but never change one: its update policy's check is `false`.
- **`STY-260`**: `lookup-person` needs `database_url` and `operator_output_secret`, and logs
  `platform.person_looked_up` with the version, naming nobody. The other three need only
  `database_url` and deliver nothing. A lookup that finds nobody exits 1 with
  `person.not_found` and delivers nothing, though it is audited, so its wrapper has no
  version to fetch.
- **An operator** reads what to do next from the refusal's code:

  | Code                                   | Meaning and next step                                         |
  | -------------------------------------- | ------------------------------------------------------------- |
  | `tenant.not_found`, `person.not_found` | Nobody matched. Check the slug, email or ID.                  |
  | `person.ambiguous`                     | Several people matched. Look them up, then use `--person-id`. |
  | `person.access_changed`                | Their tenants, or whose email it is, changed. Run it again.   |
  | `identity.not_found`                   | They have no identity from that provider.                     |
  | `identity.ambiguous`                   | They have several from that provider, so none can be chosen.  |
  | `identity.sole_remaining`              | It is their last. Run the command `instead` names.            |
  | `execution.already_applied`            | This execution has already committed.                         |

  `platform.failed` naming `OutputTooLargeError` means the lookup was audited but its output
  is past Secret Manager's quota. Look each person up by ID.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_platform_people.py` (every tenant, former members, several matches, no subject, an audit row that survives a failed delivery, audited misses); `apps/api/tests/platform/test_delivery.py` (the quota's boundary)                                                                                                  |
| S2       | `apps/api/tests/integration/test_platform_people.py` (sessions, invitations and memberships, the kept timestamp, the lock order, what was made while it waited); `test_access_change_races.py` (queued and later writes by a disabled caller); `test_roadmap_assignment_writes.py` (a disabled target)                                             |
| S3       | `apps/api/tests/integration/test_platform_people.py`                                                                                                                                                                                                                                                                                               |
| S4       | `apps/api/tests/integration/test_platform_people.py` (the kept history, the sole, missing and ambiguous identity, a session started while it waited, the constraint)                                                                                                                                                                               |
| S5       | `apps/api/tests/platform/test_people.py`, `test_launch.py`; `apps/api/tests/integration/test_platform_people.py` (one person, once, found again under the lock, one run of an execution at a time, and the standing capture test); `test_schema_and_privileges.py` (grants, policies, `roadmaps_app` refused); `scripts/container/verify-image.sh` |
