# STY-264: Live `pre-prod` foundation, database roles and clean baseline backup

- **Status**: Proposed — split from `STY-258` S1, S2 and S4 (owner, 2026-12-23); external
  `NS` publication is live and the org-policy preflight completed on 2026-12-23;
  `DEF-077` and `DEF-079` are Done
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-126](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md) (hard),
  [STY-254](../_archive/EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md) (hard),
  [STY-255](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  [STY-256](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [DEF-077](../_archive/defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md) (hard),
  [DEF-079](../_archive/defects/DEF-079-bootstrap-sql-rejects-cloudsqlsuperuser-on-rerun.md) (hard)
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

## Out of scope

- Image digest copy, OAuth client, `api:migrate`, Cloud Run services and edge proof
  ([STY-258](STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md)).
- Platform operator Cloud Run Jobs Terraform (`STY-260`), Python operator wrapper
  (`STY-270`) and the live CLI and reset proof (`STY-261`).
- `prod` project bootstrap and foundation (`STY-121`).
