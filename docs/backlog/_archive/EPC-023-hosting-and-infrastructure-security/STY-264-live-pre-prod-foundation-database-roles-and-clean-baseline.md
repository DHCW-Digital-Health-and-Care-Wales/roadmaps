# STY-264: Live `pre-prod` foundation, database roles and clean baseline backup

- **Status**: Done — live `pre-prod` foundation, passwordless database roles and clean-empty
  `europe-west2` baseline backup verified from `main`, cleaned up and credentials revoked
  (2026-12-24)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-126](STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md) (hard),
  [STY-254](STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md) (hard),
  [STY-255](STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  [STY-256](STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [DEF-077](../defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md) (hard),
  [DEF-079](../defects/DEF-079-bootstrap-sql-rejects-cloudsqlsuperuser-on-rerun.md) (hard)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018, ADR-020 §STY-120 amendments, ADR-021 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Runs the first operator-assisted live session on the `pre-prod` Google Cloud project, with
no API code, real data or invitations: confirms organisation policies and public DNS,
applies the bootstrap and foundation stacks, sets up the database roles without a
password, and takes the clean, empty backup `pre-prod` is later reset to. It proves the
least certain live steps early, without waiting for the edge or the platform CLI. The
application and edge follow in `STY-258`.

## Scope

Operator-executed live `pre-prod` apply and verification strictly under `STY-121` D2 host
isolation (no live credentials on any agent host, clean checkout of `main`, reviewed saved
plans, before/after full IAM and key diffs recorded privately), and runbook refinements
from live findings (never editing `identity-threat-model.md` §7).

## Acceptance criteria

### S1: Effective org policies, external `NS` propagation and non-API `pre-prod` foundation verified (STY-258 S1; STY-120 D2, D4, D5)

**Given** the `pre-prod` Google Cloud project and `STY-240`'s delegated Cloud DNS zones
**When** the operator reads `pre-prod`'s effective organisation policies (checking
`constraints/run.managed.requireInvokerIam`, legacy `constraints/run.requireInvokerIam`,
`constraints/iam.allowedPolicyMemberDomains`, `constraints/run.allowedIngress`,
`constraints/iam.disableServiceAccountKeyCreation` and `constraints/gcp.resourceLocations`),
checks external `NS` publication via `dig +trace`, and applies `infra/bootstrap-env/`
(importing `$PROJECT_ID-bootstrap-state` without touching prefix `dns`) and
`infra/envs/pre-prod/` with `migration_image = null` and `service_image = null`
**Then** all required `pre-prod` organisation policies are confirmed enforced (requesting
org-admin updates where needed before continuing), `dig +trace` resolves `pre-prod`'s
delegated zone cleanly from the public root, and VPC, Private Service Access, private-IP
Cloud SQL PG18, IAM DB users, CA secret and OAuth secret shell exist with zero API code
running.

### S2: Passwordless IAM `bootstrap.sql` and caller-role grants succeed (STY-258 S2; STY-120 D2, D11)

**Given** owner-recorded Phase 1 sign-off in `docs/analysis/identity-threat-model.md` §7
(never edited by an agent) and S1's non-API foundation
**When** the operator runs `bootstrap.sql` via Cloud SQL Data API (`--auto-iam-authn`
under a temporary operator `CLOUD_IAM_USER` with `SET ROLE cloudsqlsuperuser`, falling
back to built-in `postgres` with an ephemeral regional Secret Manager password or an
IAP-tunnelled private VM only if live proof shows Data API or `cloudsqlsuperuser` cannot
complete it), **grants each IAM service account its single caller role within that same
admin session before** removing the temporary admin login, disabling Data API
(`DISALLOW_DATA_API`) and (if the fallback ran) rotating `postgres` to a discarded random
password and deleting the temporary secret
**Then** `bootstrap.sql` and caller-role grants succeed atomically with zero lingering
admin users, Data API disabled and zero usable passwords.

### S3: Clean-empty baseline backup taken before any migration (STY-258 D4)

**Given** S2's temporary admin login removed and `DISALLOW_DATA_API` confirmed
**When** the operator takes one on-demand Cloud SQL backup (`--location=europe-west2`)
before any `api:migrate` execution
**Then** a successful clean-empty baseline backup exists in `europe-west2` for `STY-261`'s
`pre-prod` reset.

### S4: Operator clean-up, full inventory diff and host-isolation compliance (STY-258 S4; STY-121 D2, D8)

**Given** S1–S3 complete
**When** temporary operator roles are removed and before/after inventories are compared
**Then** full project IAM policies, service accounts, user-managed keys (`0`), state and
config bucket IAM, Artifact Registry repository IAM, Secret
Manager IAM, Cloud DNS zone IAM, Cloud SQL user list (`cloudsqlsuperuser` memberships
equal to the expected built-in set alone, `postgres` password rotated to a discarded
value if the fallback ran), `data_api_access = DISALLOW_DATA_API`, and (if the
IAP-tunnelled private-VM fallback ran) Compute Engine instances (`0`), VPC firewall rules
and IAP tunnel IAM confirm zero unexpected or lingering resources or grants (recorded
privately), private temp dirs/plans are deleted, `gcloud` and ADC credentials are
revoked, `pre-prod` holds zero real user data and zero invitations, and any live runbook
lessons (including striking the `STY-240` hand-made `$PROJECT_ID-bootstrap-state` entry
for `pre-prod`) are updated without touching §7.

## Tests

- Live operator verification commands (`dig +trace`, effective organisation policies, Cloud
  SQL user and role inventory, backup location, and before/after IAM/key/SQL/compute
  diffs), with only public-safe summaries recorded in Delivery and the PR body
  (`infra/AGENTS.md`).
- `pnpm repo:test` and `pnpm test:docs` (plus `pnpm infra:verify` if live proof prompts any
  Terraform/runbook adjustment).

## Decisions

- **D1** (owner, 2026-12-23, refine-sizing 2a): split `STY-258`'s live foundation into this
  story, so organisation policies and passwordless `bootstrap.sql` are proven without
  waiting for `STY-257` or the platform CLIs. Accepted costs: a second operator session and
  clean-up, and Cloud SQL billed while idle until `STY-258`.
- **D2** (owner, 2026-12-22, `STY-258` D4): S2's single admin session grants all five caller
  roles, `roadmaps_platform` and `roadmaps_purge` to `STY-256`'s dormant logins included,
  and S4's SQL user inventory verifies all five logins.
- **D3** (owner, `STY-258` D1 and D2): zero real data and zero invitations; full `STY-121`
  D2 host isolation applies; passwordless Data API is tried first, checking
  `cloudsqlsuperuser` attributes and single-transaction execution before any fallback.
- **D4** (agent, 2026-12-23, security review): S4 records its before- and after-inventories
  privately, the baseline backup's identity, time and location included, and Delivery names
  the `main` commit the session ran from. `STY-258` D6 and D7 check both before it applies anything.
- **D5** (agent, 2026-12-23, `STY-254` delivery and reviews): the session runs
  `bootstrap.sql` again after granting the caller roles, so its check covers a login that
  holds one beside `cloudsqlsuperuser`. The check sees only the role the file runs as, so
  the built-in `postgres` fallback depends on its cause (`STY-120` D11): where the Data API
  refuses the file, it also takes `SET ROLE cloudsqlsuperuser`; where `cloudsqlsuperuser`
  lacks `CREATEROLE` or `CREATEDB`, that would fail the same way, so the file runs as
  `postgres` and a query over `pg_auth_members` proves no caller login holds
  `cloudsqlsuperuser`, directly or through another role.
- **D6** (owner, 2026-12-23, `STY-255` D4): S1's reading of the organisation policies is the
  first one, since the owner cleared the check planned before the Terraform was written.
  Follow the runbook's _Bootstrap `pre-prod` or `prod`_, which no one has yet run live.
- **D7** (agent, 2026-12-23, `STY-256` delivery): `gcloud` has no `--auto-iam-authn` flag, which
  S2 names; `gcloud sql instances execute-sql` signs in by IAM when given no user or
  password. Follow the runbook's _Set up `pre-prod`'s network, database and services_, also not
  yet run live. S4 also reads back the session's Data API requests from Cloud SQL's Data
  Access audit logs, which `STY-256` turns on.
- **D8** (owner, 2026-12-23, org-policy preflight and DNS confirmation): supersedes D6's
  statement that S1 is the first reading of the organisation policies — the `pre-prod`
  (and `prod`) organisation-policy preflight completed on 2026-12-23 (answers held in
  DHCW's private governance record) and external parent `NS` delegation is live. S1 still
  re-reads the effective policies and runs `dig +trace` as formal live proof, reading
  `iam.managed.disableServiceAccountKeyCreation` in place of S1's legacy name, as
  `infra/org-policies.json` now does (`DEF-077`).
- **D9** (owner, 2026-12-23, `STY-260` D4 & D5): if `STY-260` merges before `STY-264` runs
  live, Stage 1 also creates `roadmaps` with no `0.0.0.0/0` default route and creates the
  `audit-logs` bucket (adding `roles/logging.admin`), and Stage 2 reads Admin Activity
  (`cloudsql.instances.update`) separately from Data Access (`--bucket=audit-logs
--location="$REGION" --view=_AllLogs`). If `STY-264` runs first, `STY-260`'s Stage 5
  runbook deletes the existing `0.0.0.0/0` route on `roadmaps` by hand and verifies
  `gcloud compute routes list` shows none (`delete_default_routes_on_create` acts on
  network creation only).
- **D10** (owner, 2026-12-24, `DEF-079` D1): S2's double-run `bootstrap.sql` (D5) and S3's
  clean-empty baseline backup depend on `DEF-079` (fixing `bootstrap.sql`'s Cloud SQL PG18
  `cloudsqlsuperuser` re-run check) landing on `main` first, so Stage 2 runs verbatim from a
  clean `main` commit without triggering a repeat under `STY-258` D7.
- **D11** (owner, 2026-12-24, session start): accept a one-time exception to `STY-121` D2's
  operator-host isolation rule strictly for `STY-264`'s empty-project foundation session
  (zero real data, zero users, zero invitations, mirroring `STY-240` D5 and recorded in
  `STY-121` D15), bounded by step-by-step owner supervision and saved-plan approval,
  private evidence staged outside the checkout (`0700`/`0600`, separating Unix users only)
  for transfer to DHCW's private governance record and deletion from the host, full
  `pre-prod` before/after inventory diffs, temporary-directory deletion, and end-of-session
  revocation of all `gcloud` and application-default credentials. Accepted exposure:
  user credentials could reach every scope the operator account held (not only `pre-prod`),
  raw command outputs and inventories passed through the executing agent's session
  transcript, and credentials stayed signed in across the mid-session `DEF-079` pause while
  all temporary `pre-prod` IAM bindings were removed (`STY-121` D15 extends D8's
  re-qualification, host browser sign-out and cross-project operator audit-log review before
  real data enters). The exception ended with this session; `STY-121` D2 applies in full to
  `STY-258` and all subsequent sessions.

## Out of scope

- Image digest copy, OAuth client, `api:migrate`, Cloud Run services and edge proof
  ([STY-258](../../EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md)).
- Platform operator Cloud Run Jobs Terraform (`STY-260`), Python operator wrapper
  (`STY-270`) and the live CLI and reset proof (`STY-261`).
- `prod` project bootstrap and foundation (`STY-121`).

## Delivery

### Departures

- **One-time host-isolation exception (S1–S4, D11)**: per D11, the agent executed the
  operator commands step by step under explicit owner supervision and saved-plan approval
  while `pre-prod` held zero real data, zero users and zero invitations. User credentials
  remained signed in across the mid-session `DEF-079` pause (all temporary `pre-prod` IAM
  bindings were removed during that pause) until final revocation at close (`0` accounts,
  no ADC file); all temporary work directories and saved plans were deleted, and the
  private evidence bundle was staged outside the checkout (`0700`/`0600`) for the owner to
  move into DHCW's private governance record and delete from the host. The owner confirms
  host browser sign-out and reviews operator audit logs across `dev`, `prod` and inherited
  scopes for the session window under `STY-121` D15 before any real data enters.
- **`DEF-079` delivered mid-session before Stage 2 (S2, D10, `DEF-079` D1)**: the initial
  Stage 2 Data API session at `main` `1586646e7` ran `powers` (`cloudsqlsuperuser` holds
  `CREATEROLE`, `CREATEDB` and owns `roadmaps`) and the first `bootstrap.sql` plus all five
  grants cleanly, then rolled back on the second `bootstrap.sql` pass because Cloud SQL
  PG18's `cloudsqlsuperuser` administers roles it creates without writing a direct
  `admin_option = true` row in `pg_auth_members`. Under `DEF-079` D1 (owner), one
  rolled-back `pg_auth_members` diagnostic (at `1586646e7`) and one rolled-back dry-run of
  the unmerged `DEF-079` fix (exact SQL later merged as `cd3c61964`) ran and confirmed `0`
  leftover `roadmaps_*` roles after rollback (recorded privately), temporary `pre-prod` IAM
  roles were removed, `DEF-079` landed on `main` (`cd3c61964`), and Stage 2 plus S3 ran
  verbatim from clean `main` (`cd3c61964`).
- **Least-privilege role refinements documented in the runbook**: Stage 1 required
  temporary `roles/serviceusage.serviceUsageConsumer` once ADC's quota project pointed to
  `pre-prod` after `bootstrap-env`'s `roles/serviceusage.serviceUsageAdmin` was removed;
  removing the two temporary bucket-level `roles/storage.objectAdmin` bindings required
  temporary time-bound `roles/storage.admin` (removed immediately afterwards) because
  `roles/resourcemanager.projectIamAdmin` lacks `storage.buckets.setIamPolicy`; and the
  post-session read-only inventory needed temporary `roles/cloudsql.viewer` beside
  `roles/iam.securityReviewer` (both removed and project IAM re-verified before credential
  revocation). All three findings and the observed `check.sql` output (`cloudsqladmin`
  alone listing the caller roles beside `cloudsqlsuperuser`) are now documented in
  [Google Cloud hosting](../../../operations/google-cloud-hosting.md).

### Contract for dependents

- **`main` commits executed (D4, `STY-258` D6–D7)**:
  - `infra/bootstrap-env/` and `infra/envs/pre-prod/` Stage 1 applied from clean `main`
    commit `1586646e7` (which already included `STY-260`, so D9 applied: `roadmaps` VPC
    was created with `0` `0.0.0.0/0` default routes and the `audit-logs` bucket, sink and
    `_Default` exclusion are live).
  - Stage 2 (`bootstrap.sql`, all five caller-role grants and second `bootstrap.sql` pass)
    and S3's clean-empty `europe-west2` baseline backup ran from clean `main` commit
    `cd3c61964` (`DEF-079`).
- **Live behaviours answered for `STY-260` and `STY-258` D10**: Google accepted
  `google_logging_log_view_iam_binding` with `audit_log_readers = []` (an empty member list,
  leaving `0` bindings on `audit-logs`'s `_AllLogs` view), and the `audit-logs` sink wrote
  Cloud SQL Data Access logs into the `audit-logs` bucket with no sink-writer grant of its
  own. `cloudsqlsuperuser` created roles and transferred database ownership cleanly over
  passwordless Data API (`powers` and `session` succeeded with zero fallback).
- **Live `pre-prod` state**: `$PROJECT_ID-bootstrap-state` is imported under prefix
  `bootstrap` with prefix `dns` untouched; `$PROJECT_ID-pre-prod-state` holds Stage 1
  state; `$PROJECT_ID-config` holds `bootstrap.tfvars.json`, `dns.tfvars.json` and Stage 1
  `pre-prod.tfvars.json`; the `roadmaps` Artifact Registry repository (`immutable_tags`),
  five IAM runtime/operator service accounts (`0` user-managed keys), private-IP Cloud SQL
  PG18 (`DISALLOW_DATA_API`, five IAM logins each holding its single caller role, zero
  temporary admin logins), `cloud-sql-server-ca` v1 and empty `google-client-secret` shell
  exist with zero Cloud Run services, zero Cloud Run jobs and zero real data or invitations.
- **Private governance handoff (`STY-258` D6, `STY-261`)**: full before/after JSON
  inventories, the before/after diff summary, rollback verification, audit-log readbacks
  and the clean-empty baseline backup's identity, timestamps and `europe-west2` location
  were staged outside the checkout for the owner to move into DHCW's private governance
  record and delete from the host (zero private identifiers committed).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | Observed live on 2026-12-24 from clean `main` (`1586646e7`). Effective organisation-policy check completed on 2026-12-24 under the runbook's procedure (answers held privately). `dig +trace` resolved cleanly from the public root through the delegated parent zone to `pre-prod`'s zone for `NS`, `SOA` and all three apex `CAA` records. Reviewed saved plans applied cleanly for `infra/bootstrap-env/` (`21` added, `0` changed, `0` destroyed; `bootstrap-state` imported with prefix `dns` intact; `dns.tfvars.json` copied to config bucket; default compute SA `0` roles) and `infra/envs/pre-prod/` Stage 1 (`34` added, `0` changed, `0` destroyed; `0` `0.0.0.0/0` default routes on `roadmaps`; `0` Cloud Run services or jobs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| S2 ✅    | Observed live on 2026-12-24 from clean `main` (`cd3c61964`, after `DEF-079`) with Phase 1 sign-off confirmed in `identity-threat-model.md` §7 (untouched). Passwordless IAM Cloud SQL Data API (`gcloud sql instances execute-sql` with no user/password, zero fallback, zero passwords) ran `powers`, atomic single-transaction `session` (`bootstrap.sql`, all five caller-role grants, second `bootstrap.sql`) and `check` cleanly (`SESSION FINISHED AND CLOSED`). `check` confirmed each of the five `pre-prod-*` logins holds its exact single caller role and none holds `cloudsqlsuperuser`; `DISALLOW_DATA_API` and six-user list (`postgres` + five `pre-prod-*` SAs) verified; Admin Activity (`cloudsql.instances.update`) and `audit-logs` Data Access (`users.create`, `instances.executeSql`, `users.delete`) logs read back cleanly.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| S3 ✅    | Observed live on 2026-12-24 after S2 closed (`DISALLOW_DATA_API` confirmed, before any `api:migrate`): on-demand Cloud SQL backup completed with status `SUCCESSFUL` in `europe-west2`, with backup ID, window/end timestamps and location recorded privately for `STY-261` and `STY-258` D6.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| S4 ✅    | Observed live on 2026-12-24 (under D11's one-time empty-project host-isolation exception, ended at close; `STY-121` D15): all temporary project and bucket bindings removed (`0` conditional/temporary bindings remaining); full before/after diff (staged privately for the owner's governance record) confirmed only the five expected `roles/cloudsql.instanceUser` bindings, seven standard Google-managed service agents and five Terraform-declared Data Access audit configs added to project IAM, `0` user-managed keys across all six service accounts (the five `pre-prod-*` accounts and the roleless default compute account), default project-only IAM on all three buckets, `0` bindings on Artifact Registry `roadmaps`, Cloud DNS `roadmaps` and `audit-logs` `_AllLogs` view, expected Secret Manager bindings (`cloud-sql-server-ca` v1, `google-client-secret` `0` versions), `DISALLOW_DATA_API`, six expected SQL users, `0` Cloud Run services/jobs, `0` Compute instances, `0` `0.0.0.0/0` VPC routes and only `allow-cloud-sql` and `deny-egress` firewall rules; all temporary work dirs and `.tfplan` files deleted; ADC and all `gcloud` credentials revoked (`0` accounts, no ADC file); hosting runbook updated and `STY-240`'s `pre-prod` hand-made bucket entry struck without touching `identity-threat-model.md` §7. |
