# STY-260: `pre-prod` platform operator Cloud Run Jobs Terraform and `audit-logs` bucket

- **Status**: Done — delivered in code; first applied live by `STY-264` (stage 1) and
  `STY-261` (stage 5)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-254](STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md) (hard),
  [STY-256](STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md) (hard),
  [STY-257](STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md) (hard),
  [STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md) (hard),
  [STY-263](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-263-platform-operator-cli-to-reissue-and-revoke-invitations.md) (hard),
  [STY-259](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-259-platform-operator-cli-for-person-lookup-disable-enable-and-identity-removal.md) (hard)
- **Binding ADRs**: ADR-015, ADR-017, ADR-018 §STY-104 / STY-259 amendments, ADR-019
  §Platform operators, §STY-104 / STY-259 & §STY-260 / STY-270 amendments, ADR-020,
  ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the reusable platform-operator Terraform module and `pre-prod` wiring for all seven
single-command ADR-019 Cloud Run Jobs (`roadmaps-create-tenant`, `roadmaps-invite-admin`,
`roadmaps-revoke-invitation`, `roadmaps-lookup-person`, `roadmaps-disable-person`,
`roadmaps-enable-person`, `roadmaps-remove-identity`), with a dedicated subnet and
`secretmanager.googleapis.com` private DNS, VPC default-route removal, Terraform-managed
mounted configuration, a write-only output secret, and a dedicated restricted `audit-logs`
bucket routing Data Access audit logs ahead of `STY-267`. Runs zero live GCP changes; the
Python operator wrapper is in `STY-270` and live `pre-prod` proof follows in `STY-261`.

## Scope

New reusable `infra/modules/platform-operator/` module (subnet, explicit PGA route,
private Cloud DNS zone, egress firewall rule, config and output secrets with authoritative
IAM bindings, and seven Cloud Run v2 Jobs), root `infra/envs/pre-prod/` updates (VPC
default-route removal, `cloud-sql-server-ca` reader list, dedicated `audit-logs` bucket
with `run.googleapis.com` `DATA_WRITE`, Stage 5 module wiring and image/input guards),
mocked `terraform test` suites, and provisioning runbook updates in
`docs/operations/google-cloud-hosting.md`. Zero live GCP applies.

## Acceptance criteria

### S1: Dedicated platform subnet, `restricted.googleapis.com` private DNS, `source_ranges` egress rule and VPC default-route removal (D4)

**Given** `infra/envs/pre-prod/network.tf` and `infra/modules/platform-operator/`
**When** `infra/ci/verify.sh` runs
**Then** `google_compute_network.this` sets `delete_default_routes_on_create = true` (leaving
`isolated` with no internet route at all, while `roadmaps` on `PRIVATE_RANGES_ONLY` and the
IAP VM fallback on `35.235.240.0/20` stay unaffected)
**And** the platform module provisions a dedicated `/26` IPv4 subnet (`platform`,
`10.10.0.128/26`, `private_ip_google_access = true`, flow logs `INCLUDE_ALL_METADATA`), an
explicit `google_compute_route` for `199.36.153.4/30` to `default-internet-gateway`, a
private Cloud DNS zone attached to the `roadmaps` VPC scoped solely to
`secretmanager.googleapis.com.` (`A` record pointing to `199.36.153.4`, `199.36.153.5`,
`199.36.153.6`, `199.36.153.7` — never `*.googleapis.com`, with an inline comment noting
that `PRIVATE_RANGES_ONLY` treats `199.36.153.4/30` as internal), and a VPC `EGRESS`
firewall rule `allow-secret-manager-vip` (`priority = 1000`, `tcp:443`) scoped by
`source_ranges = [platform subnet CIDR]` and `destination_ranges = ["199.36.153.4/30"]`
with no network tags
**And** `editor` and `isolated` subnets keep `private_ip_google_access = false`, and the
existing `deny-egress` and `allow-cloud-sql` rules remain unchanged.

### S2: Dedicated restricted `audit-logs` bucket and `run.googleapis.com` `DATA_WRITE` audit logging (D5)

**Given** `infra/envs/pre-prod/audit-logs.tf` and `infra/modules/edge/request-logs.tf`
**When** `infra/ci/verify.sh` runs
**Then** `audit-logs.tf` enables `run.googleapis.com` with `DATA_WRITE` audit logging alone
(leaving `cloudsql.googleapis.com` and `secretmanager.googleapis.com` on `ADMIN_READ`,
`DATA_READ`, `DATA_WRITE`)
**And** `audit-logs.tf` provisions a dedicated `europe-west2` restricted log bucket
(`audit-logs`, `retention_days = 30`, `locked = false`), an authoritative
`google_logging_log_view_iam_binding` on `_AllLogs` for `roles/logging.viewAccessor`
defaulting to `[]` (stripping unconditional standing grants while leaving conditional
time-bound grants intact), and **separate** `google_logging_project_sink` and `_Default`
`google_logging_project_exclusion` expressions routing
`log_id("cloudaudit.googleapis.com/data_access")` so `STY-267` can widen the sink to Admin
Activity, API security events and platform events, raise retention to two years and lock
this exact bucket
**And** `infra/modules/edge/request-logs.tf` remains untouched, continuing to capture 100%
of Load Balancer (`http_load_balancer`) and Cloud Run (`run.googleapis.com/requests`) HTTP
requests with client source IPs in `request-logs`.

### S3: Terraform-managed `platform-config` secret version, write-only `platform-operator-output` secret and CA reader grant (D6)

**Given** `infra/modules/platform-operator/` and `infra/envs/pre-prod/secrets.tf`
**When** `infra/ci/verify.sh` runs
**Then** `secrets.tf` adds `platform` to `local.secret_readers["cloud-sql-server-ca"]`
(leaving `purge` excluded until `STY-267` and `google-client-secret` restricted to
`editor-runtime` alone)
**And** the platform module provisions `platform-config` as a standard
`google_secret_manager_secret` (`user_managed` replication exclusively in `europe-west2`),
manages its `google_secret_manager_secret_version` with `create_before_destroy = true`
containing a JSON object with **exactly** the four required string keys (`database_url`,
`editor_origin` equal to `https://${var.editor_host}`, `google_allowed_hd`, and
`operator_output_secret` equal to
`projects/${var.project_id}/secrets/platform-operator-output`), exposes the non-confidential
config JSON in a non-sensitive output or `terraform_data` so reviewed `terraform plan`
diffs show config changes rather than `(sensitive value)`, and binds
`roles/secretmanager.secretAccessor` authoritatively to the `platform` service account
alone
**And** the platform module defines the minimal project custom operator output role
(`roadmapsPlatformOutputReader`: `secretmanager.versions.list`,
`secretmanager.versions.get`, `secretmanager.versions.access`,
`secretmanager.versions.destroy` — zero `versions.add`), provisions
`platform-operator-output` as a standard `google_secret_manager_secret` (`user_managed`
replication exclusively in `europe-west2`, no `version_destroy_ttl`), binds
`roles/secretmanager.secretVersionAdder` authoritatively to the `platform` service account
alone, and binds empty authoritative `members = []` on `roadmapsPlatformOutputReader`,
`roles/secretmanager.secretAccessor` and `roles/secretmanager.secretVersionManager` so the
`platform` service account can never read it and Terraform removes any unconditional grant
of those three named roles on apply (leaving conditional time-bound grants intact; other
roles and inherited grants are caught by S5's inventory check).

### S4: Reusable `infra/modules/platform-operator/` module defines all seven hardened Cloud Run v2 Jobs behind a Stage 5 guard (D7)

**Given** `infra/modules/platform-operator/` and `infra/envs/pre-prod/`
**When** `var.platform_image` is `null` or set to a provenance-verified digest from
`pre-prod`'s own Artifact Registry repository
**Then** with `var.platform_image == null`, zero platform jobs, platform secrets, platform
subnet or private DNS zone are planned
**And** Terraform validation refuses `var.platform_image` if it is not a `sha256:` digest
from `pre-prod`'s own Artifact Registry repository or if any of `var.migration_image`,
`var.editor_host` or `var.google_allowed_hd` is `null`
**And** with `var.platform_image` and its prerequisites set, the module creates all seven
single-command `google_cloud_run_v2_job` resources (`roadmaps-create-tenant`,
`roadmaps-invite-admin`, `roadmaps-revoke-invitation`, `roadmaps-lookup-person`,
`roadmaps-disable-person`, `roadmaps-enable-person`, `roadmaps-remove-identity`) under the
`platform` service account, each with:

- `execution_environment = "EXECUTION_ENVIRONMENT_GEN2"`, `task_count = 1`,
  `parallelism = 1`, `max_retries = 0`, `timeout = "600s"`, `launch_stage` unset, and
  `deletion_protection` left at its `true` default;
- Direct VPC Egress `ALL_TRAFFIC` on the `platform` subnet;
- a single container whose immutable `command` is
  `["/opt/roadmaps/venv/bin/python", "-I", "/opt/roadmaps/venv/bin/roadmaps-<cmd>"]` with
  `args` unset and **zero** `env` blocks;
- two separate Secret Manager volume mounts pinned to exact numeric versions (never
  `latest`): `cloud-sql-server-ca` mounted at `/run/cloud-sql/server-ca.pem` and
  `platform-config` mounted at `/run/roadmaps/platform.json`.

### S5: Provisioning runbook and verification checks cover Stages 1–5 without private identifiers (D4–D7)

**Given** `docs/operations/google-cloud-hosting.md` and `infra/`
**When** `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs` run
**Then** every check passes with zero Google credentials and zero internal identifiers
**And** `docs/operations/google-cloud-hosting.md` updates `pre-prod`'s stage table and
apply procedure to add Stage 5 (`platform_image`), adds `roles/logging.admin` to Stage 1,
grants Stage 5 time-bound `roles/iam.roleAdmin` (for `roadmapsPlatformOutputReader`) and
`roles/iam.serviceAccountUser` on the `platform` service account (keeping `roles/dns.admin`
out of Stage 1 and in Stages 4–5, and removing apply grants before testing the restricted
operator identity), splits Stage 2's Data API audit read-back into two queries — Admin
Activity (`cloudsql.instances.update`) and Data Access (`cloudsql.instances.executeSql`,
`cloudsql.users.*` with `--bucket=audit-logs --location="$REGION" --view=_AllLogs`) so
Data API toggles, user changes and SQL requests all remain visible — updates the
"If a secret may have leaked" step to read Secret Manager Data Access audit logs from
`--bucket=audit-logs --location="$REGION" --view=_AllLogs`, updates resource counts,
documents verifying zero `0.0.0.0/0` routes on `roadmaps` (and deleting an existing
default route by hand if `STY-264` created the VPC before `STY-260` merged), documents the
direct/project/ancestor secret-reader check for `platform-config` and
`platform-operator-output` and the `logging.views.access` reader check for `audit-logs`
(matching `google-client-secret`'s and `request-logs`'s patterns), notes the expected
`create_before_destroy` replacement of `platform-config`'s version when inputs
intentionally change, notes that `platform_image` must not require a newer database schema
than `migration_image` has applied, notes safe re-apply on first-apply IAM eventual
consistency, and states that revoking start rights (not setting `platform_image = null`,
which `deletion_protection` refuses) is the off-switch.

## Tests

- Mocked `terraform test` suites in `infra/modules/platform-operator/tests/` and
  `infra/envs/pre-prod/tests/` covering non-trivial expressions, `validation` blocks,
  `for_each` job invariants (exact `python -I` argv, `args` unset, zero `env`, separate
  `/run/cloud-sql/server-ca.pem` and `/run/roadmaps/platform.json` mounts with pinned
  numeric versions, `task_count = 1`, `parallelism = 1`, `max_retries = 0`, `ALL_TRAFFIC`
  on `platform` subnet), exact 4-key `platform-config` JSON matching `editor_origin`,
  authoritative secret IAM bindings, `source_ranges` egress rule and `restricted.googleapis.com`
  DNS scope, `audit-logs` sink/`_Default` exclusion separation, and Stage 5 image/input
  refusals (no literal-attribute copy tests per `infra/AGENTS.md`).
- `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs`.

## Decisions

- **D1** (owner, 2026-12-22, with Opus): split `pre-prod` platform jobs Terraform and the
  shellchecked `infra/scripts/run-platform-job.sh` wrapper out of `STY-122` so they can
  build ahead of `STY-121`'s `prod` rollout; keep the ~24-hour unread Secret Manager
  version cleanup/alert backstop in `STY-122` (hard gate before real invitations or lookup
  hits) while the wrapper warns on leftover enabled versions before and after each run.
- **D2** (owner, 2026-12-23, refine-sizing 3a): keep this story whole for now. Its grilling
  decides whether `infra/scripts/run-platform-job.sh` and its shell tests split from the
  Terraform, since the wrapper needs only the CLIs' post-commit log and payload contract.
- **D3** (owner, 2026-12-23): D1's unread-version backstop moves from `STY-122` to `STY-267`
  for `pre-prod`. It is still a hard gate before real invitations or lookup hits.
- **D4** (owner, 2026-12-23, grilling R1 #1a, with Opus; settles Q1): use a dedicated `/26`
  IPv4 `platform` subnet (`private_ip_google_access = true`) with a private Cloud DNS zone
  scoped solely to `secretmanager.googleapis.com.` (`199.36.153.4/30`,
  `restricted.googleapis.com`), VPC egress firewall rule `allow-secret-manager-vip` scoped
  by `source_ranges` (no network tags), and `delete_default_routes_on_create = true` on
  `google_compute_network.this` paired with an explicit `199.36.153.4/30` route to
  `default-internet-gateway` (accepting the residual risk that `tcp:443` to
  `199.36.153.4/30` can reach other VPC-SC-supported Google APIs in other projects).
- **D5** (owner, 2026-12-23, grilling R1–R2 #2b, with Opus; settles Q2, supersedes `STY-257`
  _Contract for dependents_): enable `run.googleapis.com` `DATA_WRITE` and create a
  dedicated restricted `europe-west2` `audit-logs` bucket in `audit-logs.tf` (30 days,
  unlocked, empty authoritative `viewAccessor`, separate sink and `_Default` exclusion
  routing `cloudaudit.googleapis.com/data_access`) for `STY-267` to widen, extend and lock,
  leaving `STY-257`'s `request-logs` bucket untouched for 100% HTTP request and client
  source-IP logging.
- **D6** (owner, 2026-12-23, grilling R1 #3a, with Opus; amends `ADR-019`): Terraform
  manages `platform-config`'s Secret Manager version (`create_before_destroy = true`,
  pinned by exact numeric version in every job, never `latest`, with a non-sensitive diff
  output for reviewed plans) because all four keys are non-confidential values already in
  Terraform state, removing `platform_config_version` and `STY-261`'s two-step apply; no
  runtime or operator SA holds standing write access (time-bound operator apply creates
  versions until `STY-265` grants its bounded apply identity add/get/destroy on
  `platform-config` alone). `platform-operator-output` binds `secretVersionAdder` to
  `platform` SA and empty authoritative bindings on the custom
  `roadmapsPlatformOutputReader` role, `secretAccessor` and `secretVersionManager`.
- **D7** (owner, 2026-12-23, grilling R1 #4a, with Opus): extract a reusable
  `infra/modules/platform-operator/` module (subnet, `/30` route, private DNS zone,
  firewall rule, both secrets + IAM, and all seven Cloud Run v2 Jobs) gated in
  `infra/envs/pre-prod/` on `var.platform_image != null` (requiring `migration_image`,
  `editor_host`, `google_allowed_hd`) as Stage 5, keeping `roles/dns.admin` out of Stage 1
  and giving `STY-122` an identical security boundary for `prod`.
- **D8** (owner, 2026-12-23, grilling R2 #2a, with Copilot Astra 6.3 & Opus; settles Q3 /
  D2): split the operator wrapper into
  [STY-270](../../EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md) as a stdlib-only
  Python script (`infra/scripts/run_platform_job.py`), keeping `STY-260` focused on the
  Terraform module, `audit-logs` bucket, mocked tests and provisioning runbook.

## Starting point

Audited at `ce42f6f51`:

- GCP Compute Engine VPC `EGRESS` firewall rules (`google_compute_firewall`, REST
  `v1.firewalls`) accept `source_ranges` alongside `destination_ranges` (same IP version),
  so `allow-secret-manager-vip` scopes cleanly by subnet CIDR without network tags.
- `CHO-144` renamed `google_service_account.dormant` to `google_service_account.operations`
  in `infra/envs/pre-prod/database.tf` and added the direct/project/ancestor secret-reader
  check pattern to `docs/operations/google-cloud-hosting.md` under
  _Set or rotate the Google sign-in secret_.
- `google_compute_network.delete_default_routes_on_create` in provider `8.12.0`
  (`resource_compute_network.go`) runs on network **creation only** and is **not**
  `ForceNew` (an update records `true` in state without deleting an existing `0.0.0.0/0`
  route). If `STY-264` creates `roadmaps` before `STY-260` merges, S5's runbook deletes
  the default `0.0.0.0/0` route by hand and verifies `gcloud compute routes list` shows
  none.
- `google_cloud_run_v2_job.deletion_protection` defaults to `true` in provider `8.12.0`.
- Cloud Run Direct VPC Egress `PRIVATE_RANGES_ONLY` treats `199.36.153.4/30` as internal,
  so the private DNS zone for `secretmanager.googleapis.com.` carries an inline comment
  explaining that if `roadmaps` (editor) ever called Secret Manager directly from code,
  that call would enter the VPC and be dropped by `deny-egress`.
- `dns.googleapis.com` is already enabled by `infra/dns/` (`STY-240`), not
  `infra/bootstrap-env/apis.tf`.

## Out of scope

- Python operator wrapper (`infra/scripts/run_platform_job.py`) and invocation/recovery
  runbook ([STY-270](../../EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md)).
- Live `pre-prod` apply, CLI/CDN `200` proof, DPIA audit-log check and clean baseline reset
  ([STY-261](../../EPC-023-hosting-and-infrastructure-security/STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md)).
- ~24-hour unread `platform-operator-output` cleanup/alerting and widening/locking
  `audit-logs` to two years ([STY-267](../../EPC-023-hosting-and-infrastructure-security/STY-267-pre-prod-retention-purges-and-locked-audit-export.md)).
- Operator start-right governance (PAM vs two-person IAM) and security alerting
  ([STY-268](../../EPC-023-hosting-and-infrastructure-security/STY-268-pre-prod-security-alerts-and-operator-start-rights.md)).
- `prod` instantiation of `infra/modules/platform-operator/`
  ([STY-122](../../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md)).

## Delivery

### Departures

- **S4's own-repository digest check sits on the module's `image`** (agent), as `service_image`'s
  does on its own module, so `prod` takes it too. The missing settings are refused on
  `var.platform_image` itself.
- **`audit_log_readers` can name a standing reader** (agent), people and groups alone, as
  `request_log_readers` does. It is empty by default, as S2 asks.
- **The configuration is shown by an output of the module and of the stack** (agent), over
  `terraform_data`: a plan shows only the stack's own outputs, and the stack's test reads it.
- **The jobs depend on everything else the module makes** (agent, quality review), so setting
  `platform_image` back to null is refused at the jobs before their network path or secrets go.
- **The exclusion from `_Default` waits for the sink** (agent, correctness and security
  reviews), so an apply that fails partway duplicates audit logs rather than losing them.
  `request-logs.tf`, which S2 leaves alone, has the same gap: `CHO-145`.
- **The runbook also checks who may add to the two secrets, and who may already start or change
  a job** (agent, correctness and security reviews), beside S5's check of who may read them:
  `roles/editor` can add a version and not read one. Which start rights to give is `STY-268`'s.
- **`roles/logging.viewer` left stage 3's list** (agent), since stage 1's `roles/logging.admin`
  now includes it.
- **Trivy's all-log-types check (`AVD-GCP-0079`) is off for Cloud Run's audit configuration**
  (agent), which D5 limits to `DATA_WRITE`, as it is for `dev`'s IAP.

### Contract for dependents

- [STY-264](../../EPC-023-hosting-and-infrastructure-security/STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md): its
  first stage is the first to send Google a role binding with no members, on the
  `audit-logs` view. The provider sends one as it is, and Google does not say whether it takes
  it. Stage 5's three on `platform-operator-output` and the edge's one rest on the same answer.
- [STY-261](../../EPC-023-hosting-and-infrastructure-security/STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md): follow the
  runbook's _Apply the platform operator jobs_. Only a live run can show that Direct VPC
  egress resolves the private zone and reaches Secret Manager with no default route, that an
  egress rule's source range binds Cloud Run, that Cloud Run takes both mounts, and what a
  `RunJob` entry in `audit-logs` holds. Google's audit page also lists `RunJob` under system
  events, which stay in `_Required`, where every `roles/logging.viewer` can read them: check
  whether that copy holds the arguments typed too.
- [STY-265](../../EPC-023-hosting-and-infrastructure-security/STY-265-pre-prod-change-control-and-approved-promotion.md): Google lists
  `roles/cloudbuild.builds.builder` among the roles that hold `logging.views.access`, which
  would let a promotion account read both restricted buckets. Confirm it before granting one.
- [STY-267](../../EPC-023-hosting-and-infrastructure-security/STY-267-pre-prod-retention-purges-and-locked-audit-export.md): widen
  `google_logging_project_sink.audit`'s filter alone in `infra/envs/pre-prod/audit-logs.tf`,
  with `OR` only: Google binds `OR` before `AND`, so a later `AND` would narrow the whole. The
  test holds the two filters equal, so change it to hold that the exclusion's filter is still
  a branch of its own. Set the retention and lock on the bucket beside them, and add `purge` to
  the readers in `secrets.tf`. Reads of the bucket itself are not logged.
- [STY-268](../../EPC-023-hosting-and-infrastructure-security/STY-268-pre-prod-security-alerts-and-operator-start-rights.md): an operator's
  read right is `projects/<project>/roles/roadmapsPlatformOutputReader` on
  `platform-operator-output`, always with a condition: the next apply removes one without.
  Grant start rights on each job, never on the project, where they would reach `api-migrate`,
  whose database account and environment are the migration's.
- [STY-270](../../EPC-023-hosting-and-infrastructure-security/STY-270-platform-operator-cloud-run-job-python-wrapper.md): the jobs carry the
  seven names S4 lists, in `europe-west2`. Its runbook section follows _Apply the platform
  operator jobs_.
- [STY-122](../../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md):
  the module takes a network that has no default route and denies egress, a `/26` for its own
  subnet, and an account that can already read the certificate authority's secret. `prod`'s
  stack must output the module's `config` too, or its plans hide a change to it, and needs
  its own `audit-logs.tf`, which is not in the module.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `infra/modules/platform-operator/tests/platform_operator.tftest.hcl` (`the_subnet_reaches_secret_manager_alone`, and each job's subnet and egress); `infra/envs/pre-prod/tests/pre_prod.tftest.hcl` (`through_the_network_everything_reaches_postgresql_alone`, unchanged); the network's setting is read in `network.tf` |
| S2 ✅    | `pre_prod.tftest.hcl` (`what_default_leaves_out_the_audit_bucket_takes`, `an_audit_reader_that_is_everyone_is_refused`); the bucket and audit types are read in `audit-logs.tf`; `infra/modules/edge/` is unchanged                                                                                                       |
| S3 ✅    | `platform_operator.tftest.hcl` (`a_job_reads_two_pinned_files`, `the_jobs_write_an_output_that_nobody_may_keep_reading`); `pre_prod.tftest.hcl` (`each_login_and_secret_reader_is_named`, `the_platform_operator_jobs_take_their_own_login`)                                                                              |
| S4 ✅    | `platform_operator.tftest.hcl` (each job's command, runs, mounts and refused images); `pre_prod.tftest.hcl` (nothing planned without an image, refused missing settings)                                                                                                                                                  |
| S5 ✅    | the runbook's _Set up `pre-prod`'s network, database and services_, _Apply the platform operator jobs_ and _Read the audit logs_; `build/public-identifiers.test.ts`                                                                                                                                                      |
