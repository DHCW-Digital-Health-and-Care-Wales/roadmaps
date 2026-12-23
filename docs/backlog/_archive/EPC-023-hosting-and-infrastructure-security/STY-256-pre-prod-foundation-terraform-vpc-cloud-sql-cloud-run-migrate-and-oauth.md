# STY-256: `pre-prod` foundation Terraform — VPC, private Cloud SQL, Cloud Run services, migration job and OAuth secret

- **Status**: Done — delivered in code; first applied live by `STY-264`
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-254](STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md) (hard),
  [STY-255](STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard)
- **Binding ADRs**: ADR-015, ADR-017 §CHO-049 amendments, ADR-018 §EPC-023 amendments, ADR-020, ADR-021 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Defines the `pre-prod` foundation Terraform stack and updates the single-container Cloud
Run service module: standalone VPC with two isolated subnets and Private Service Access,
private-IP Cloud SQL for PostgreSQL 18 (`ENTERPRISE`, dedicated core, zonal, per-instance
CA, Data API off by default), `roadmaps` and `roadmaps-public` Cloud Run services behind
nullable apply-order image guards, the permanent `api:migrate` Cloud Run Job, and
`pre-prod`'s Google Workspace OAuth Secret Manager shell with Data Access audit logging.
Runs zero live GCP changes; live foundation proof follows in
`STY-264`, the edge in `STY-257` and the live application in `STY-258`.

## Scope

Updated `infra/modules/cloud-run-service/`, new `infra/envs/pre-prod/` foundation files
(networking, Cloud SQL, IAM DB users, Secret Manager shells, audit logging, Cloud Run
services and migration job, effective org-policy and ADR-018 checks), mocked `terraform
test` suites, and hosting runbook procedures for `bootstrap.sql` and OAuth secret
rotation.

## Acceptance criteria

### S1: Single-container Cloud Run module enforces LB-only ingress, disabled `run.app`, wider probes and ADR-018 guards (STY-120 D5, D10)

**Given** `infra/modules/cloud-run-service/`
**When** `infra/ci/verify.sh` runs
**Then** the module defines exactly one container, sets `invoker_iam_disabled = true`,
`ingress = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"` and `default_uri_disabled = true`
(removing the unused `invokers` variable and binding), configures Direct VPC Egress,
mounts the Cloud SQL server CA via a standard Secret Manager volume (`user_managed`
replication in `europe-west2` — never a regional secret, which Cloud Run does not
support) and optional Secret Manager env secrets, sets the `/ready` startup probe to
`timeout_seconds = 3`, `period_seconds = 5`, `failure_threshold = 48` with explicit
`Host`, and fails Terraform validation on `ROADMAPS_ENV` other than `production` or unset,
on `ROADMAPS_LOCAL_MOCK_OIDC_URL`, or on any non-digest image reference or image outside
the project's own Artifact Registry repository prefix.

### S2: Standalone VPC and two subnets isolate `roadmaps-public` and `api:migrate` from the internet (STY-120 D13)

**Given** `infra/envs/pre-prod/`
**When** `infra/ci/verify.sh` runs
**Then** Terraform declares a custom VPC (no default network, `EPC-023` F3), Private
Service Access peering for Cloud SQL, and two `/26` or larger `europe-west2` subnets:

- an editor subnet for `roadmaps` using Direct VPC Egress `PRIVATE_RANGES_ONLY` (accepting
  unrestricted outbound internet egress as a named residual risk until any environment
  holds real data or Entra is added); and
- an isolated subnet for `roadmaps-public` and `api:migrate` with Private Google Access
  OFF, no Cloud NAT, Direct VPC Egress `ALL_TRAFFIC`, and VPC egress firewall rules
  denying all egress except `tcp:5432` to the Cloud SQL Private Service Access range.

### S3: Private-IP Cloud SQL PostgreSQL 18 enforces Enterprise edition, dedicated core, verified CA and IAM logins (STY-120 D9, D10, D11)

**Given** `infra/envs/pre-prod/`
**When** `infra/ci/verify.sh` runs
**Then** Cloud SQL is configured as `POSTGRES_18` in `europe-west2` with explicit
`edition = "ENTERPRISE"`, `tier = "db-custom-1-3840"`, `availability_type = "ZONAL"`,
private IP only (public IP disabled, `EPC-023` F3), `ssl_mode = "ENCRYPTED_ONLY"`,
`server_ca_mode = "GOOGLE_MANAGED_INTERNAL_CA"`, `cloudsql.iam_authentication = on`,
`data_api_access = "DISALLOW_DATA_API"`, Google-managed encryption (no CMEK, `STY-121`
D4), and `CLOUD_IAM_SERVICE_ACCOUNT` users for editor runtime, public-read runtime and
migrations (each SA holding `roles/cloudsql.instanceUser` and zero password secrets), with
the instance's server CA certificate provisioned into its own standard Secret Manager
secret (`user_managed` replication exclusively in `europe-west2`) readable by those three
SAs alone.

### S4: Apply-order image guards, runtime env/secret wiring, `api:migrate` job and org-policy precondition enforce D2 and startup contracts (STY-120 D2, D8, D10)

**Given** `infra/envs/pre-prod/`
**When** `migration_image` and `service_image` are `null` (pre-sign-off / pre-bootstrap
apply), only `migration_image` is set, or both are set to provenance-verified digests from
`pre-prod`'s own Artifact Registry repository
**Then** the stack fails closed if any `pre-prod` policy in `infra/org-policies.json`
(`iam.disableServiceAccountKeyCreation`, UK-only `gcp.resourceLocations`,
`run.allowedIngress = internal-and-cloud-load-balancing`) is not enforced (zero waivers,
`STY-121` D6), and fails Terraform validation if `service_image != null && migration_image == null`
or if either digest does not name `pre-prod`'s own Artifact Registry repository
**And** with both digests `null`, only non-API infrastructure (VPC, Cloud SQL, Secret
Manager shells and audit logs) is planned; `api:migrate` is created once `migration_image`
is set, and `roadmaps` / `roadmaps-public` only once `service_image` is also set (after a
verified `api:migrate` execution)
**And** `roadmaps`, `roadmaps-public` and `api:migrate` receive their complete startup
configuration with URL-encoded IAM service-account usernames (`%40`, `.gserviceaccount.com`
omitted) and Cloud SQL private IP with `?sslmode=verify-ca&sslrootcert=<mounted CA path>`
matching the mounted CA Secret Manager volume: `roadmaps` receives
`ROADMAPS_DATABASE_URL`, `ROADMAPS_EDITOR_ORIGIN`, `ROADMAPS_ALLOWED_HOSTS`, private
untracked `ROADMAPS_GOOGLE_CLIENT_ID` and `ROADMAPS_GOOGLE_ALLOWED_HD`, and
`ROADMAPS_GOOGLE_CLIENT_SECRET` mounted from its standard Secret Manager secret
(`user_managed` replication exclusively in `europe-west2`, version created out of band,
never in Terraform state, per-secret `roles/secretmanager.secretAccessor` to `pre-prod`'s
editor runtime SA alone, Secret Manager Data Access audit logs enabled); `roadmaps-public`
receives only `PUBLIC_SETTINGS` (`ROADMAPS_SERVE_MODE=public`, `ROADMAPS_DATABASE_URL`,
`ROADMAPS_ALLOWED_HOSTS`); and `api:migrate` alone receives
`ROADMAPS_MIGRATION_DATABASE_URL` (never set on `roadmaps` or `roadmaps-public`)
**And** `docs/operations/google-cloud-hosting.md` documents the passwordless IAM
`bootstrap.sql` procedure (`SET ROLE cloudsqlsuperuser` via Data API, granting caller
roles before removing the temporary user and confirming `DISALLOW_DATA_API`, naming the
admin holder and audit trail, plus the ephemeral `postgres` password fallback requiring
re-rotation of `postgres` to a discarded random password after deleting the secret and
confirming `DISALLOW_DATA_API`, and the IAP-tunnelled private VM fallback) and the Google
OAuth secret rotation runbook.

## Tests

- Mocked `terraform test` suites in `infra/modules/cloud-run-service/tests/` and
  `infra/envs/pre-prod/tests/` covering ADR-018 env/image/registry-prefix validation
  refusals, `service_image`-without-`migration_image` refusal, nullable staging, editor/public/migrate
  runtime env and Secret Manager secret/CA-volume wiring, two-subnet firewall isolation
  and `pre-prod` org-policy precondition evaluation (no literal-attribute copy tests per
  `infra/AGENTS.md`).
- `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs`.

## Decisions

- **D1** (owner, 2026-12-21, `STY-120` D8, D9, D11, D13, Opus consulted): bring `pre-prod`'s
  Google OAuth secret shell, per-secret IAM, Secret Manager Data Access logs and rotation
  runbook forward from `STY-121`; size Cloud SQL as `ENTERPRISE` / `db-custom-1-3840` /
  `ZONAL`; seal `roadmaps-public` and `api:migrate` off from the internet while accepting
  editor `PRIVATE_RANGES_ONLY` egress as a named residual risk until any environment holds
  real data or Entra is added.
- **D2** (agent, 2026-12-21, `STY-120` D10, Opus consulted): mount the per-instance Cloud
  SQL CA cert via a standard Secret Manager secret (`user_managed` replication exclusively
  in `europe-west2`, matching `infra/bootstrap/github.tf`, because Cloud Run cannot mount
  plain env vars as files or Secret Manager regional secrets); enforce `migration_image`
  before `service_image` via Terraform validation to uphold D2's Phase 1 gate and the
  bootstrap → migrate → serve apply order; remove unused `invokers` from
  `infra/modules/cloud-run-service/`.
- **D3** (owner, 2026-12-22, with Opus; refines S3): also declare the dormant `platform`
  and `purge` service accounts and their `CLOUD_IAM_SERVICE_ACCOUNT` Cloud SQL users here
  (with `roles/cloudsql.instanceUser`, zero jobs and zero start rights; CA secret access
  stays with `STY-260` and `STY-122`) so `STY-264` can grant all five caller roles in one
  Data API session without reopening Data API later; pin
  `backup_configuration.location = "europe-west2"` (leaving automated backups off until
  `STY-121`) so `STY-264`'s on-demand clean-empty baseline backup stays in the UK per
  ADR-015.
- **D4** (owner, 2026-12-23, refine-sizing 3a): keep this story whole. If delivery outgrows
  one reviewable diff, split S2–S3 (network and Cloud SQL) from S1 and S4 (Cloud Run
  services, migration job, OAuth secret and guards).
- **D5** (agent, 2026-12-23, `STY-254` delivery and security review): mount the instance's
  certificate authority at `/run/cloud-sql/server-ca.pem`, the one `sslrootcert` the API
  admits, since its image also holds the public authorities; and give `api:migrate` a
  timeout that allows 315 s to connect beside its revisions (`STY-254` _Contract for
  dependents_).
- **D6** (owner, 2026-12-23): D3's automated backups for `pre-prod` move from `STY-121` to
  `STY-266`, and its purge jobs from `STY-122` to `STY-267`. The instance stays zonal
  (`STY-266` D2).

## Starting point

Audited at `26cd610bf`:

- `infra/modules/cloud-run-service/` has zero callers in `infra/` today, so removing
  `invokers` and updating its defaults breaks no existing stack.
- PostgreSQL 16+ defaults `google_sql_database_instance.edition` to `ENTERPRISE_PLUS` if
  omitted, which rejects `db-custom-*` tiers at apply time — `edition = "ENTERPRISE"` must
  be set explicitly.
- Cloud Run does not support mounting Secret Manager regional secrets
  (`google_secret_manager_regional_secret`); both the CA secret and the OAuth secret must
  be standard `google_secret_manager_secret` resources with `user_managed` replication
  restricted exclusively to `europe-west2` (as `infra/bootstrap/github.tf` already uses).

## Out of scope

- Load balancer, Certificate Manager, Cloud Armor, Cloud CDN and restricted edge/Cloud Run
  request logging (`STY-257`).
- Live `pre-prod` apply and proof (`STY-264`, then `STY-258`).
- `pre-prod` PITR and restore drill (`STY-266`), Cloud Deploy promotion and `policy-check`
  automation (`STY-265`), the `prod` stack with regional HA (`STY-121`) and the strict IAM
  allow-list (`CHO-115`).

## Delivery

### Departures

- **`gcloud` has no `--auto-iam-authn`** (agent): the epic's records name that flag, but
  `gcloud sql instances execute-sql` signs in by IAM whenever no user or password is given,
  so the runbook gives neither.
- **Egress is denied across the whole network** (agent): S2 asks for the rule on the isolated
  subnet. The rule names no target, so a later subnet starts closed too. The editor still
  reaches the internet, since `PRIVATE_RANGES_ONLY` sends only private addresses this way.
- **PostgreSQL's and the network's own logs are on** (agent): connections, disconnections,
  lock waits, checkpoints and temporary files, and each subnet's flow logs. Trivy asks for
  them. `log_error_verbosity = terse` keeps the detail line, which can quote a row's values,
  out of the server log.
- **Cloud SQL's Data Access audit logs are on too** (agent, security review), ahead of
  `STY-267`: without them nothing records a request to the Data API, which is how
  the administrator's session reaches the database.
- **The Google client secret's version is a number in the private variables** (agent), never
  `latest`, so a new value reaches the service by a reviewed plan.
- **`service_image` also waits for the five sign-in and host settings** (agent): validation
  names a missing one, where the API would only fail to start.
- **The stack creates the empty `roadmaps` database** (agent), which `bootstrap.sql` then
  hands to its owner role. The job is named `api-migrate`, as Cloud Run takes no colon.
- **`dev`'s organisation-policy scripts moved** to `infra/scripts/` (agent), as `STY-255`
  asked. An operator's `gcloud` now reads each policy itself, so their token is on no command
  line; Cloud Build reads them as before. The Cloud Run module no longer has a `uri` output,
  since its services have no `run.app` address.

### Contract for dependents

- `STY-257`: the two services are `module.service["roadmaps"]` and
  `module.service["roadmaps-public"]` in `infra/envs/pre-prod/application.tf`, each with a
  `name` output and none before `service_image` is set, so gate each backend the same way.
  Hosts are `var.editor_host` and `var.public_host`.
- `STY-264`: follow the runbook's _Set up `pre-prod`'s network, database and services_, from
  its first stage to the clean backup. Nobody has run it against Google. Google does not
  document whether one Data API request is one transaction, so the runbook opens its own;
  nor whether `cloudsqlsuperuser` holds `CREATEROLE` and `CREATEDB`, for which it gives the
  fallbacks. Its session was run whole on a local PostgreSQL 18, which stands in for neither.
  Google's reference puts a database's error inside an answer that succeeded, so
  `infra/scripts/sql_answer.py` reads each one, but no real answer has been seen. Nor does
  Google say which account reads the `postgres` fallback's password secret: that path may
  need a grant.
- `STY-258`:
  - Run the runbook's migration and service stages, with the client secret's version set
    before `service_image`.
  - Give the live proofs this story could not, which its D9 lists: the egress rules bind
    Cloud Run, the isolated workloads still reach the metadata server, and Cloud Run takes
    `default_uri_disabled` with no launch stage, which one Google sample calls a preview.
- `STY-260`: add `platform` to `local.secret_readers["cloud-sql-server-ca"]` in `secrets.tf`,
  whose binding removes any reader it does not list, and mount that secret at
  `local.sql_ca_path`. The firewall lets a third subnet reach only the database until it has
  an allow rule of its own, numbered below 65534 and limited to that subnet's range. Both
  rules are IPv4, so keep every subnet so.
- `STY-266`: change `backup_configuration` in `database.tf` and remove its Trivy exception
  (`AVD-GCP-0024`) with it. The location is already pinned.
- `STY-267`: the account and login are `pre-prod-purge`, with no job, start right or CA
  access: add it to the same readers.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `infra/modules/cloud-run-service/tests/cloud_run_service.tftest.hcl`, with `infra/ci/verify.sh`'s validation, TFLint and Trivy                                                                                                                                                                                                                                                |
| S2 ✅    | `infra/envs/pre-prod/tests/pre_prod.tftest.hcl` (`through_the_network_everything_reaches_postgresql_alone`, and the workloads' subnet and egress in `the_migration_comes_before_the_services` and `each_service_takes_its_own_settings`); live proof is `STY-258`'s (D9)                                                                                                      |
| S3 ✅    | `pre_prod.tftest.hcl` (`each_login_and_secret_reader_is_named`); the instance's settings are read in `database.tf` and first applied by `STY-264`                                                                                                                                                                                                                             |
| S4 ✅    | `pre_prod.tftest.hcl` (apply order, each service's settings, refused migration images, hosts and secret aliases, and that a policy of either kind fails closed); `cloud_run_service.tftest.hcl` (refused service images); `infra/modules/org-policies/tests/org_policies.tftest.hcl` (all three policies); the runbook's _Set up `pre-prod`'s network, database and services_ |
