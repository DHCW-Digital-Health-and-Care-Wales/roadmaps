# STY-104: Platform operator CLI runner, out-of-band link delivery and tenant creation

- **Status**: Done — the shared fail-closed runner, out-of-band Secret Manager delivery and
  `roadmaps-create-tenant` (S1 and S4; D14 and D17 moved the rest)
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-024-tenancy-sign-in-and-optional-api-mode](../../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)
- **Depends on**: STY-102 (hard — threat model written first, ADR-018 _EPC-024
  amendments_), STY-103 (hard), STY-106 (hard — OIDC provider config, session creation in
  `redeem_invitation` and purge-CLI env refusal precedent),
  [STY-254](../EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md)
  (hard — shared Cloud SQL IAM DB auth hook, hosted URL validator, scoped metadata-token
  helper and connect-only cold-VPC retry)
- **Binding ADRs**: ADR-015 §Tenancy, §People, access and permissions; ADR-018 §Getting
  in, §Linking identities and the move to Entra; ADR-019 §Platform operators
- **Delivered**: _(PR link in merge history)_

## Summary

Provides the shared fail-closed platform operator CLI runner, out-of-band Secret Manager
output delivery, and the first command on them: creating a tenant with its three shipped
roles and its first Admin invitation. Each command is a single-purpose console script
running under `roadmaps_platform` via `roadmaps_platform_definer` procedures, reading an
immutable mounted config file on Cloud Run (refusing `ROADMAPS_*` overrides) and writing
`platform_audit_log`. Replacement Admin invitations and revocation follow in
[STY-263](../../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md), and person
commands in
[STY-259](../../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md).

## Scope

`apps/api/src/roadmaps_api/platform/` (shared runner, mounted/local config loader, Secret
Manager REST delivery adapter, and the `create-tenant` entrypoint and repository), its
platform definer procedure plus the reserved-slug `CHECK` constraint (in an incremental
migration), `load_settings()` refusal of `ROADMAPS_PLATFORM_DATABASE_URL`, the local
`api.sh` wrapper, `verify-image.sh` checks, and real-PostgreSQL integration tests running
as the platform login role. No HTTP routes and no operator web UI.

## Acceptance criteria

### S1: Create tenant and issue its first Admin invitation

**Given** a migrated database and the platform login role
**When** an operator runs the `create-tenant` command with a tenant name, slug, first
admin email, provider and execution ID
**Then** the procedure atomically creates the tenant, seeds its three shipped roles
(Admin, Product Lead, Viewer) with ADR-019's permissions, creates a single-use 256-bit
Admin invitation (storing only its SHA-256 hash, 7-day expiry) as an access change set by
the platform actor, writes a `platform_audit_log` entry, and hands back the invitation link
once via the channel settled in Q3 (printing to stdout in local mode only, never in
application structured logs or, unless explicitly accepted in Q3, Cloud Run's stdout log
stream)
**And** `roadmaps_app` cannot create a tenant or call any platform procedure

### S3: Disable a person and remove a sign-in identity

**Given** an existing person with active sessions and one or more sign-in identities
**When** an operator runs `disable-person` or `remove-identity` with the person ID (and
identity ID) and execution ID
**Then** `disable-person` marks the person disabled, revokes every active session of that
person immediately (so subsequent requests fail 401 and callbacks refuse them), and
writes `platform_audit_log`; `remove-identity` deletes the named identity and writes
`platform_audit_log`

### S4: Fail-closed environment and argument validation

**Given** any platform operator command
**When** invoked with an unexpected environment variable set, missing required argument,
invalid email/slug, or duplicate tenant slug
**Then** it exits non-zero, writes nothing to the database, and logs only allow-listed
fields without echoing submitted values

## Decisions

- **D1** (owner, 2026-11-26, STY-102 review follow-up #3 / `STY-102` D15; narrows S1 and
  Q3): hosted `create-tenant` and `invite-admin` jobs deliver one-time Admin invitation
  links out of band — never to `stdout` or `stderr` outside local mode, proven by a
  standing test — keeping raw tokens out of Cloud Logging and two-year log exports
  (recorded in ADR-019 _STY-102 amendments_). The exact out-of-band mechanism stays open
  in Q3 for `STY-104` grilling.
- **D2** (owner, 2026-11-26, `STY-103` D2, D5, D6, D7, D10, D12, D13, D14, D15):
  `invitations`, `roadmaps_platform` and `roadmaps_platform_definer` exist from `STY-103`;
  `STY-104` adds its platform definers in an incremental migration, takes bilingual `name_en`
  / optional `name_cy`, seeds `tenant_scopes` and `system_key` roles, writes `actor_kind =
'platform_job'` / `actor_ref` and `issued_by_platform_execution_id`, and refuses `'local_mock'` outside local/test.
- **D3** (owner, 2026-11-27, `STY-093` grilling R2 #2a): `STY-104` reuses the canonical
  `Permission` `StrEnum` and immutable `SHIPPED_ROLES` mapping in
  `apps/api/src/roadmaps_api/authz/permissions.py` (introduced by `STY-093` or `STY-105`)
  when seeding a new tenant's three shipped roles in `create-tenant`.
- **D4** (owner, 2026-11-27, `STY-106` grilling R1 #3a / `STY-106` D6; introduced in
  `STY-105` D7): `STY-105` introduces the required bare-origin `ROADMAPS_EDITOR_ORIGIN`
  setting (`https` required whenever `ROADMAPS_ENV` is `production`, unset/invalid or any
  Cloud Run marker is set; `apps/api/scripts/api.sh dev` reads `DEV_PORT` from
  `.env.worktree` with a `5173` fallback outside a worktree), which `STY-104` Q2 can reuse
  for local invitation link formatting.
- **D5** (owner, 2026-11-30, `STY-109` grilling R1 #7a / `STY-109` D15): `create-tenant`
  refuses the editor's reserved root path segments (`sign-in`, `auth`, `account`,
  `invitations`, `families`, `roadmaps`, `api`; extended whenever a new root editor route
  is added) as tenant slugs, enforced beside `TENANT_SLUG_PATTERN`
  (`apps/api/src/roadmaps_api/models.py`) and a database `CHECK` constraint so
  `/#/$tenantSlug/…` routes stay collision-free without client-side guards.
- **D6** (owner, 2026-12-10, `STY-110` grilling R1 #1a, with Opus / `STY-110` D9):
  `create-tenant` and `invite-admin` validate and store invited emails as ASCII-only,
  trimmed and lower-cased, and `invite-admin` applies `STY-110` D9's shared valid-pending
  test under the tenant's `'access'` scope lock to refuse issuing a second invitation
  when the email already has a valid pending invitation (person- or platform-issued) in
  that tenant, while automatically revoking any unrevoked, unredeemed, unexpired
  inviter-invalidated person-issued rows for the same `lower(email)` in that tenant inside
  the same `'access'` change set (`revoked_by_kind = 'platform_job'`), proven by a
  PostgreSQL integration test covering demote → `invite-admin` → restore.
- **D7** (owner, 2026-12-11, `STY-111` grilling R1 #4a / `STY-111` D8, with Opus):
  `disable-person` applies no last-admin guard by design; if disabling a person leaves a
  tenant with zero enabled Admins (including concurrently with another Admin's
  demotion/removal), recovery runs through `invite-admin` (`ADR-019` Option 10).
- **D8** (owner, 2026-12-22, grilling R1 #1a, with Opus; refines S4): under production
  rules (including whenever `/run/roadmaps/platform.json` or any Cloud Run marker is
  present, or `ROADMAPS_ENV` is unset), hosted Cloud Run Jobs invoke each fixed command
  in isolated mode via Cloud Run's immutable `command` field with `args` unset
  (`["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/roadmaps-<cmd>"]`),
  and the runner refuses unless `sys.flags.isolated == 1` (unit-tested), checks the
  environment and pins `HOME=/nonexistent` before third-party imports, refuses all
  `ROADMAPS_*` env vars, allow-lists only the exact Cloud Run runtime env vars (plus
  runtime-supplied `HOME`) and the production image's baked env vars (`PATH` and `LANG`
  pinned to the image's exact baked values alongside `PYTHONDONTWRITEBYTECODE=1` and
  `PYTHONUNBUFFERED=1`, plus `PYTHON_VERSION`, `PYTHON_SHA256`, blocking `PG*`, proxy, CA
  and any other `PYTHON*`/`LD_*` overrides; the hosted URL validator sets `sslrootcert`
  explicitly and disables libpq `~/.pgpass`/service-file lookups), and reads one shared
  Terraform-mounted Secret Manager JSON file at `/run/roadmaps/platform.json` (pinned to
  a numeric secret version, strict known keys `database_url`, `editor_origin`,
  `operator_output_secret`, `google_allowed_hd`; required keys enforced per command;
  validating `editor_origin` is a bare `https` origin and `operator_output_secret` sits
  in the job's own GCP project — read from the metadata server, never env/config — under
  its fixed name, unit-tested for foreign-project refusal), since `RunJob` overrides
  cannot alter mounted volumes or `command`. `verify-image.sh` runs that exact
  `["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/roadmaps-<cmd>"]` argv
  with `env -u HOSTNAME` (since `docker run` injects `HOSTNAME`) proving isolated-mode
  startup past environment validation in the built image, alongside `--help` checks
  (which exit 0 off Cloud Run without DB or network access). Off Cloud Run in
  `local`/`test`, they read `ROADMAPS_*` env vars (refusing unexpected `ROADMAPS_*` and
  `PG*`). `load_settings()` refuses `ROADMAPS_PLATFORM_DATABASE_URL`.
- **D9** (owner, 2026-12-22, grilling R1 #2a, settles Q1–Q3, with Opus; refines S1, S2):
  expose dedicated single-command console scripts (`roadmaps-create-tenant`,
  `roadmaps-invite-admin`, `roadmaps-revoke-invitation` here; four person commands in
  `STY-259`) with custom non-echoing `argparse` (`allow_abbrev=False`) and `verify-image.sh`
  `--help` checks; format links as `<editor_origin>/#/invitations/accept?token=<token>`
  (`api.sh` sets `http://localhost:$DEV_PORT` locally); deliver hosted links out of band
  via one pre-provisioned `europe-west2` Secret Manager secret (`platform-operator-output`,
  write-only `roles/secretmanager.secretVersionAdder` on the job SA) as a JSON payload
  carrying `execution_id`, `command` and `invitation_url` (so the operator wrapper verifies
  the secret version matches the execution it started), calling `:addVersion` via
  `requests` (amended to stdlib `urllib.request` in D16; ~10 s timeout, under
  `ROUTE_DEADLINES`) inside the transaction **before `COMMIT`** and logging only
  `secret_version`, while printing as a bare final line on `stdout` only when
  `is_local_machine` holds (proved by a standing fd 1/2 capture test on success and failure).
- **D10** (owner, 2026-12-22, grilling R1 #3a & R2 #1a, with Opus; adds S5, amends
  `ADR-018`): extend `redeem_invitation` so redeeming a **platform-issued Admin
  invitation** (`invited_by_kind = 'platform_job'` and role `system_key = 'admin'`) checks
  verified ASCII lower-cased email before the membership branch and promotes an existing
  active member to Admin (skipping a no-op membership `UPDATE` if already Admin),
  soft-ending active `roadmap_assignments` in ADR-015 lock order while keeping scratches,
  with narrow `roadmaps_auth_definer` `UPDATE (role_id, updated_at)` on `memberships`
  (`UPDATE` `USING (ended_at IS NULL) WITH CHECK (true)`) and column-scoped
  `SELECT (id, tenant_id, roadmap_id, person_id, ended_at, updated_at)` (`USING (true)`,
  since PostgreSQL checks `SELECT` policies against updated rows) +
  `UPDATE (ended_at, updated_at)` (`USING (ended_at IS NULL) WITH CHECK (true)`) on
  `roadmap_assignments`, asserted in `test_schema_and_privileges.py`. Person-issued
  invitations keep refusing active members.
- **D11** (owner, 2026-12-22, grilling R1 #4a & R2 #2a, with Opus; adds S6, amends
  `ADR-019`): add `roadmaps-revoke-invitation` accepting `--tenant-slug` and mutually
  exclusive `--invitation-id` or `--email` (plus optional `--reason`) to revoke any open
  (unrevoked, unredeemed, unexpired) invitation in the tenant — platform- or person-issued —
  so a wrong/leaked platform invite or a locked-out sole Admin's pending Viewer invite can
  be cleared without weakening D6's duplicate-pending refusal.
- **D12** (owner, 2026-12-22, grilling R1 #7a & R3 #2a, with Opus; refines S1, S2, S4,
  amends `ADR-019`): drop `--execution-id` from the CLI — on Cloud Run require validated
  `CLOUD_RUN_EXECUTION`, refuse production rules off Cloud Run, and generate a UUIDv7
  locally (sharing a hardened `run_id` helper with `sheets_import`); accept optional
  `--reason` (max `NOTE_MAX_LENGTH`, no NUL, help text asking for a ticket ref and no PII)
  stored in `platform_audit_log.reason`. Omit invited emails from `platform_audit_log.details`
  (recording `invitation_id`, `tenant_id`, `tenant_slug`, `provider`); accept that
  `--email` CLI overrides may reach Cloud Run Data Access audit logs and Execution
  resources (noted for the DPIA and checked against a real entry in `STY-261` / `STY-122`).
  Emit one allow-listed JSON audit event
  after commit (`execution_id`, `identity_id`, `secret_version` added to
  `ALLOWED_EXTRA_FIELDS`).
- **D13** (owner, 2026-12-22, grilling R1 #7a, with Opus): refuse `provider = 'entra'`
  until `EPC-028` settles the Entra verified-email spike, and refuse `provider = 'local_mock'`
  outside `local`/`test` off Cloud Run (D2); enforce `*.example` for `'local_mock'` and
  `google_allowed_hd` (required for `'google'` in hosted config, optional locally) via
  `parse_ascii_address` / `domain_admitted`; bypass the 100-invitation `PENDING_LIMIT` in
  `invite-admin`; keep D5's exact seven reserved tenant slugs (`sign-in`, `auth`,
  `account`, `invitations`, `families`, `roadmaps`, `api`).
- **D14** (owner, 2026-12-22, grilling R1 #7a, with Opus; moves S3): split person control
  (`S3`: `disable-person` and `remove-identity`, plus `lookup-person` and `enable-person`)
  into [STY-259](../../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md)
  (hard-depending on `STY-104`), keeping `STY-104` focused on the shared platform runner,
  Secret Manager delivery, tenant creation, Admin invitation and revocation.
- **D15** (agent, 2026-12-22, Opus consulted): pass `SHIPPED_ROLES` and `SHIPPED_ROLE_NAMES`
  from Python into `create-tenant`'s definer as JSONB (requiring the exact three shipped
  `system_key`s in SQL) rather than duplicating role permissions as SQL literals; reuse
  `public.lookup_invitation` (granting `EXECUTE` to `roadmaps_platform_definer`) for D6's
  valid-pending test rather than writing a third SQL copy; leave tenant lists empty on
  `create-tenant` so `roadmaps-import-sheets` can import into a freshly created tenant;
  exit non-zero ("already applied") if an execution replays an existing idempotency key.
- **D16** (owner, 2026-12-22, with Opus; refines D8, D9, S4): hard-depend on `STY-254` to
  reuse its Cloud SQL IAM `do_connect` hook, hosted URL TLS validator, scoped metadata
  token helper and connect-only cold-VPC retry; call Secret Manager `:addVersion` via
  stdlib `urllib.request` with `ProxyHandler({})` and an explicit no-redirect handler
  instead of `requests` (honouring `import-linter`'s confinement of `requests` to
  `roadmaps_api.identity`); refuse `CLOUD_RUN_TASK_COUNT != 1` (since `RunJob` overrides
  can alter `taskCount`); and mount the Cloud SQL server CA in its own directory separate
  from `/run/roadmaps/platform.json`.
- **D17** (owner, 2026-12-23, refine-sizing 1a): split by size, with every scenario moved
  verbatim. S5 moves to
  [STY-262](STY-262-promote-an-existing-member-on-platform-admin-invitation-redemption.md)
  (building D10); S2 and S6 move to
  [STY-263](../../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md) (building
  D11 and the `invite-admin` parts of D6, D13 and D15). S1 and S4 stay (D14 already
  moved S3), with the shared runner and delivery of D8, D9, D12 and D16 proven through
  `create-tenant`. Where D9 and D14 place `invite-admin` and `revoke-invitation` here, this
  entry supersedes them.
- **D18** (agent, 2026-12-23, `STY-254` review; refines D16): the URL in
  `/run/roadmaps/platform.json` names `sslrootcert=/run/cloud-sql/server-ca.pem`, the one
  path `admits_database_url` takes (`STY-254` _Contract for dependents_).

## Out of scope

- Replacement Admin invitations and revocation (`roadmaps-invite-admin`,
  `roadmaps-revoke-invitation`):
  [STY-263](../../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md); promoting
  an existing member on redemption:
  [STY-262](STY-262-promote-an-existing-member-on-platform-admin-invitation-redemption.md).
- Person lookup, disable/enable and identity removal (`roadmaps-lookup-person`,
  `roadmaps-disable-person`, `roadmaps-enable-person`, `roadmaps-remove-identity`):
  [STY-259](../../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md).
- `pre-prod` Cloud Run job definitions, IAM bindings, Secret Manager provisioning and
  `gcloud` operator wrapper script (`infra/scripts/run-platform-job.sh`): `EPC-023`
  (`STY-260`, live proof in `STY-261`); ~24-hour unread secret-version cleanup/alerting and
  2-year Cloud Audit Log export: `EPC-023` (`STY-267`; `prod`'s, with its jobs, `STY-122`).
- Redaction escalation job (`EPC-026`).
- Per-tenant list-limit overrides ([IDA-008](../../../ideas/IDA-008-override-tenant-list-limits-for-large-organisations.md), which would plug into `CHO-082`'s `refuse_past_cap` seam once multi-tenant hosting needs per-organisation limits).

## Delivery

### Departures

- D9 names `ROUTE_DEADLINES` and `STY-254`'s contract gives `JOB_DEADLINES` as its example;
  D9 holds, so a statement or lock wait past its deadline ends the command.
- Off Cloud Run under `ROADMAPS_ENV=test` a command neither prints nor delivers its link:
  D9 prints only where `is_local_machine` holds.
- `MetadataTokenError`, which `STY-254` names to its dependents, is now `MetadataError`,
  since `google_metadata` also answers the project's ID.
- `--help` answers 0 before the environment is checked, on Cloud Run too: it prints fixed
  text, reads nothing and imports no third-party code.
- `parse_origin` now refuses a backslash, which a browser reads as a path's start, and a
  host that is neither an IP address nor an ASCII DNS name (an international name is given
  in its `xn--` form), for every caller: whatever reads `ROADMAPS_EDITOR_ORIGIN`, a hosted
  job's mounted `editor_origin`, the local mock provider's URL, and the discovery endpoints
  the API uses to sign a person in.

### Contract for dependents

- **A new command (`STY-263`, `STY-259`)** is a console script whose module imports only
  the standard library and `platform.launch` at the top, calls `launch(command,
description, options, argv, environ)`, then imports its work and returns
  `run(started, work, requires=…)`, as `platform/create_tenant.py` does. `launch` knows
  only `--name value` options: a mutually exclusive pair is optional there and checked in
  the work, which raises `InvalidArgumentsError` with the options' names, or
  `PlatformRefusedError` with a code.
- The work writes inside `job.transaction()` and calls `job.deliver(name=value, …)` inside
  it, before its commit, then logs one event and calls `job.print_locally(line)`.
  `lookup-person`, which commits its audit row first (`STY-259` D5), calls `deliver` after
  the block.
- Add the command to `platform_commands` in `scripts/container/verify-image.sh`, its
  routine to `PLATFORM_CALLABLE_ROUTINES` and its grants to
  `EXPECTED_PLATFORM_DEFINER_COLUMN_PRIVILEGES` in `test_schema_and_privileges.py`, and a
  run of it to a capture test like `test_create_tenant.py`'s. The first command to need
  that test's `hosted` fixture moves it, with `Hosted`, to a shared module, giving it the
  command's `main` and building on `tests/platform/conftest.py`'s `mount` and `isolated`; `invite-admin` shares `platform/tenants.py`'s provider and address
  rules, not a copy.
- `roadmaps_platform_definer` now holds `INSERT` on named columns of `tenants`,
  `tenant_scopes`, `roles`, `role_permissions`, `invitations` and `platform_audit_log`, and
  `SELECT (action, actor_ref)` on `platform_audit_log`, each with its own policy.
- **`STY-260`**: the mounted file holds the four keys of D8, each a string, with
  `google_allowed_hd` separated by commas. `operator_output_secret` is
  `projects/<project ID>/secrets/platform-operator-output`, with the ID the metadata server
  gives, not the project's number, and no version, so the secret is a global one with
  user-managed replication in `europe-west2`, reached at `secretmanager.googleapis.com`.
  A job sets one task and none of its own environment variables, and its name is short
  enough that its executions' names stay within 63 characters. One more variable set by
  Cloud Run than its documentation lists, or an image built on another `PATH` or `LANG`,
  stops every command, naming the variable (`STY-261` proves it live).
- An operator reads the version whose number the `platform.tenant_created` line holds, not
  the newest: an execution that failed after delivery leaves a version of its own.
- **An execution that ends in `platform.failed`, or with no last line, may still have
  committed**, if the connection or the process was lost as the commit was answered. A
  later run then answers `execution.already_applied` or `tenant.slug_taken`, and the link
  is in the version whose payload holds the first run's `execution_id`; if it did not
  commit, that link opens nothing. `STY-260` sets each job's retries to none, so that one
  execution delivers once, and its wrapper looks for the version this way.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_create_tenant.py` (the rows, the replay, the duplicate slug, a failed delivery, the standing capture test of D1)                         |
| S1       | `apps/api/tests/integration/test_schema_and_privileges.py` (`roadmaps_app` refused, the definer's exact grants and policies)                                              |
| S1, S4   | `apps/api/tests/platform/test_delivery.py` (no proxy or redirect, an answer that names no version)                                                                        |
| S4       | `apps/api/tests/platform/test_launch.py`, `test_config.py`, `test_tenants.py` (the environment, isolated mode, the mounted file, another project's secret, the arguments) |
| S4       | `scripts/container/verify-image.sh` (each command by its job's exact argv in the built image)                                                                             |
