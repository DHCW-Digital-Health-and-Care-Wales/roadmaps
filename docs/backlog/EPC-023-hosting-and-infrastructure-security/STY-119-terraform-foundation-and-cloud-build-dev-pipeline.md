# STY-119: Terraform foundation and Cloud Build deployment pipeline for the dev environment

- **Status**: Needs grilling — Cloud Build + Terraform chosen (owner, 2026-12-01); waiting
  on Q1 (Phase 1 gate vs `dev`), Q2 (VPC), Q3 (`terraform apply` boundary) and Q4 (Cloud
  Build data shared on public GitHub checks)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: [STY-118](STY-118-production-container-image-and-api-static-serving.md) (hard)
- **Binding ADRs**: ADR-021, ADR-015, ADR-017 §CHO-049 amendments, ADR-018 §EPC-024 amendments,
  ADR-019 §Platform operators, ADR-020
- **Suggested model**: Opus — GCP IAM least-privilege boundaries, private Cloud SQL IAM
  auth and Terraform module architecture

## Summary

Creates the reusable Terraform infrastructure modules and keyless Cloud Build deployment
pipeline for the **`dev`** Google Cloud environment (fake data only), automatically
deploying whenever a pull request merges to `main`. Because DHCW's GCP organisation policy
denies external Workload Identity Federation providers, builds and deploys run inside GCP
under separated user-managed service accounts with zero static keys while GitHub Actions
stays CI-only with no GCP credentials. Provisions Artifact Registry, private-IP Cloud SQL
PostgreSQL 18 with IAM auth, the migration job, IAM-protected Cloud Run and a bootstrap
runbook. Leaves custom domains and edge rate limits to `STY-120` and `pre-prod`/`prod`
promotion to `STY-121`. Waiting on the owner's answers to Q1–Q4.

## Scope

- **Terraform bootstrap (`infra/bootstrap/`)**: one-time operator-run root module per GCP
  project enabling required APIs and creating the versioned, uniform-access `europe-west2`
  GCS Terraform state bucket and initial user-managed service accounts.
- **Reusable Terraform modules (`infra/modules/`) & `dev` stack (`infra/envs/dev/`)**:
  VPC/Private Service Access (per `skipDefaultNetworkCreation` and `sql.restrictPublicIp`),
  Artifact Registry (`europe-west2`, `--immutable-tags`), Cloud SQL PostgreSQL 18 (private
  IP, SSL required, IAM DB auth, `bootstrap.sql` login wiring, hosted connector/wait
  deadlines per ADR-017 _CHO-049 amendments_), separated user-managed service accounts
  (builder SA, app-deployer SA, migration SA, API runtime SA; the migration and runtime
  SAs' IAM database logins granted `bootstrap.sql`'s no-login caller roles
  `roadmaps_migrator` and `roadmaps_app`), Cloud Run migration job
  (`api:migrate`), Cloud Run API+editor service (capped instances, `/ready` startup &
  readiness probes, VPC egress, IAM-only invoker under `allowedPolicyMemberDomains`),
  per-secret Secret Manager IAM bindings with Data Access audit logs enabled, and a
  two-stage Cloud Build automation for `dev` (a `^main$` GitHub push build trigger with no
  PR triggers on this public repository, followed by a separate post-build deploy stage).
  Cloud Build step images are pinned by digest and Terraform providers by a committed
  `.terraform.lock.hcl`, each with an update cooldown, as ADR-007 pins GitHub Actions.
- **Two-stage Cloud Build / deploy pipeline**:
  1. **Build trigger** (`^main$` GitHub push, running as `builder SA` with zero Cloud
     Run/deploy or `serviceAccountUser` rights): builds `STY-118`'s image, runs image
     security proofs and exits with top-level `images:` and
     `options.requestedVerifyOption: VERIFIED` so Cloud Build pushes the immutable digest
     with signed SLSA provenance to Artifact Registry (using `CLOUD_LOGGING_ONLY` or a
     dedicated log bucket).
  2. **Deploy stage** (running as `app-deployer SA` with `roles/artifactregistry.reader`
     only — never `artifactregistry.writer` — plus per-resource Cloud Run deploy roles and
     per-SA `roles/iam.serviceAccountUser` strictly on the API runtime and migration SAs,
     never project-wide and never on the platform or purge SAs): triggered after build
     completion (e.g. a Cloud Build Pub/Sub trigger on `cloud-builds` filtered strictly to
     `status == SUCCESS` and the `^main$` build trigger ID using a Terraform-managed deploy
     config, or Cloud Deploy targeting `dev`) to run the `api:migrate` Cloud Run Job and
     deploy the exact immutable digest to Cloud Run. Because a manual trigger run can take
     any `--branch`, `--sha` or `--tag`, the stage first checks the digest's provenance
     names this repository, `refs/heads/main` and the repo-tracked build config.
- **Runbook (`docs/operations/`)**: documents one-time project bootstrap, installing the
  Google Cloud Build GitHub App scoped strictly to
  `DHCW-Digital-Health-and-Care-Wales/roadmaps` (never org-wide), authorising the
  connection through the programmatic (`gcloud`/Terraform) flow with a robot GitHub
  account's classic personal access token, bounded as the epic's Design 2 sets (least
  repository role, never a bypass actor, expiry and rotation, created out of band so it
  never enters Terraform state, an alert on reads outside Cloud Build), the flow granting
  `gcp-sa-cloudbuild` only per-secret `roles/secretmanager.secretAccessor` on the GitHub
  connection secret (never `roles/secretmanager.admin`), who can read or re-bind that
  secret, running `bootstrap.sql` once under the Cloud SQL admin (with holder/audit
  details), and accessing `dev` via `gcloud run services proxy` (or IAP). Hosted `dev` is
  not seeded: the seeder's fail-closed guards (`STY-093` S4, D14) stay, and `dev` proves
  startup, migrations, `/ready` and static asset/header serving.
- **CI checks**: Terraform formatting (`terraform fmt -check`) and validation
  (`terraform validate`) in GitHub Actions without requiring GCP credentials.

## Acceptance criteria

### S1: Public repository holds zero internal GCP identifiers, reconnaissance inventory or static credentials

**Given** the committed files under `infra/`, `docs/` and Cloud Build configs
**When** inspected and validated
**Then** no GCP project IDs or numbers, folder IDs, billing IDs, cost codes, Workspace
customer IDs, personal emails, unset org-policy inventories or service account keys appear
in the repository
**And** all environment-specific identifiers are supplied via variables/substitutions
**And** what Cloud Build reports on GitHub's checks is only what the owner accepts in Q4.

### S2: One-time bootstrap provisions remote state, keyless user-managed service accounts and scoped GitHub connection secrets

**Given** a fresh GCP project in `europe-west2` with DHCW's enforced organisation policies
(`disableCreateDefaultServiceAccount`, `automaticIamGrantsForDefaultServiceAccounts`,
`uniformBucketLevelAccess`, `publicAccessPrevention`)
**When** an operator runs `infra/bootstrap/` using their authenticated `gcloud` credentials
and completes the Cloud Build 2nd gen GitHub connection
**Then** the required GCP APIs are enabled, a versioned `europe-west2` GCS state bucket
with uniform bucket-level access and public access prevention is created, least-privilege
user-managed service accounts exist with zero service account keys created, the GitHub App
is scoped solely to this repository and authorised by a robot account whose classic token
has an expiry and never enters Terraform state, `gcp-sa-cloudbuild` holds only per-secret
`roles/secretmanager.secretAccessor` on the GitHub connection secret (never project-wide
`secretmanager.admin`), and Secret Manager Data Access audit logs are enabled.

### S3: Dev Terraform stack provisions private Cloud SQL, immutable Artifact Registry and isolated Cloud Run IAM

**Given** the bootstrapped `dev` project and untracked environment variables
**When** `infra/envs/dev/` is applied
**Then** a private-IP-only Cloud SQL PostgreSQL 18 instance (SSL required, IAM DB auth,
`europe-west2`, never `cloudsqlsuperuser` for app/migration logins), an Artifact Registry
repository with `--immutable-tags` (writable only by the `^main$` builder SA, never human
developers), a Cloud Run migration job, a capped-instance Cloud Run service on the VPC and
the `^main$` Cloud Build build trigger and separate post-build deploy trigger/stage are
provisioned cleanly
**And** `builder SA` holds zero Cloud Run deploy or `serviceAccountUser` rights, while
`app-deployer SA` holds `roles/artifactregistry.reader` only (no `artifactregistry.writer`),
Cloud Run deploy roles per target resource and `roles/iam.serviceAccountUser` strictly on
the API runtime and migration SAs (never project-wide and never on the platform or purge
SAs)
**And** the `dev` service has no public endpoint: only NHS Wales (`wales.nhs.uk`)
Workspace accounts granted `roles/run.invoker` reach it, the invoker check stays on
(`invoker_iam_disabled = false`, and `constraints/run.managed.requireInvokerIam` enforced by
DHCW's organisation-policy administrators, which the stack reads and fails closed on) and no
`allUsers` or `allAuthenticatedUsers` binding (nor, with IAP, any IAP accessor outside that
organisation) exists, which a Terraform or CI check enforces (`allowedPolicyMemberDomains`
bars only who may be granted access).

### S4: Merge to `main` builds and deploys `dev` in two isolated stages with no PR triggers on this public repository

**Given** the Cloud Build GitHub App is connected strictly to this repository and a pull
request merges to `main`
**When** the `dev` build trigger and post-build deploy stage run
**Then** no Cloud Build PR trigger exists (all PR checks remain in GitHub Actions with zero
GCP credentials) and the GitHub push trigger fires only on `^main$`
**And** Stage 1 runs under `builder SA` (never the default SA), builds the image, executes
`STY-118`'s image security checks, and exits with top-level `images:` +
`requestedVerifyOption: VERIFIED` so Cloud Build publishes the immutable digest with signed
SLSA provenance to Artifact Registry
**And** Stage 2 runs separately under `app-deployer SA` after Stage 1 succeeds, refuses a
digest whose provenance does not name this repository, `refs/heads/main` and the
repo-tracked build config, runs the
`api:migrate` Cloud Run Job before traffic shifts, and deploys that exact immutable digest
to the Cloud Run service revision with `/ready` passing.

### S5: `terraform fmt` and `terraform validate` pass in GitHub Actions CI without GCP access

**Given** any pull request touching `infra/`
**When** GitHub Actions CI runs
**Then** `terraform fmt -check -recursive` and `terraform validate` (with `-backend=false`)
run and pass with zero GCP credentials in GitHub Actions.

## Tests

- GitHub Actions CI checks (`terraform fmt -check`, `terraform validate`, plus static
  policy/security lint such as `tflint` or `checkov` if agreed during grilling).
- Observed run on the DHCW `dev` GCP project proving bootstrap, per-secret Secret Manager IAM
  on `gcp-sa-cloudbuild`, `terraform apply`, `^main$` build trigger + post-build deploy
  stage execution, `VERIFIED` SLSA provenance on the published digest, negative IAM proofs
  (`builder SA` cannot deploy Cloud Run; `app-deployer SA` cannot push to Artifact
  Registry), `api:migrate` job completion and `/ready` returning `200` via
  `gcloud run services proxy`.

## Open questions

- **Q1**: [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md)
  (_EPC-024 amendments_) and
  [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md) §5
  (`RR-09`) and §7 currently state that owner-recorded Phase 1 cyber security sign-off
  gates _"any hosted deployment of the API in any environment"_, non-production included.
  `Phase 1` is still `Pending`.
  - (a) **Amend ADR-018 (alongside owner-only updates to `identity-threat-model.md` §5 `RR-09` and §7) so an isolated, IAM/IAP-gated `dev` project holding fake data only (zero real staff identities, no Google Workspace OAuth client) may deploy ahead of Phase 1 sign-off, enforced by a Terraform/CI check barring public ingress and real OIDC credentials on `dev`, while keeping real data, Google Workspace OAuth and `pre-prod`/`prod` strictly gated on Phase 1** (recommended if you want `dev` live immediately to prove Terraform + Cloud Build) — unblocks `dev` deployment now without putting real personal data or public attack surface online.
  - (b) **Keep the gate as written** — write and validate `infra/` and Cloud Build configs in PRs now, and wait to apply/deploy the API to `dev` until Phase 1 is signed off in §7.
- **Q2**: Networking for private-IP Cloud SQL (`skipDefaultNetworkCreation`,
  `sql.restrictPublicIp`): does DHCW want `dev` to create its own standalone VPC inside the
  project, or attach to an existing DHCW Shared VPC?
  - (a) **Standalone VPC + subnet + Private Service Access per project in Terraform** (recommended default unless DHCW platform provides a Shared VPC) — self-contained per environment, zero cross-project networking dependencies, and permitted by org policy.
  - (b) **Attach to a DHCW Shared VPC host project** — requires host-project subnet names and `compute.networkUser` grants from the platform team.
- **Q3**: Should `terraform apply` for `dev` be operator-run (`gcloud` / Cloud Shell) while
  Cloud Build deploys only the application image, migrations and Cloud Run revision, or
  automated inside Cloud Build on merge to `main`? (In both options, `terraform plan` never
  runs in Cloud Build on untrusted public PRs, and auto-`apply` is barred in `pre-prod` and
  `prod`.)
  - (a) **Operator-run Terraform (`plan` and `apply` by an authorised engineer via `gcloud`), while Cloud Build automates app image build, migration job and Cloud Run deploy on `^main$`** (recommended) — keeps CI's builder and app-deployer SAs narrowly scoped with zero project IAM-write or infrastructure-admin permissions.
  - (b) **Cloud Build runs `terraform apply` on `^main$` in `dev` only, using a separate infra-apply SA (never on PRs and never in `pre-prod`/`prod`)** — automates `dev` infra updates on merge, at the cost of granting an automated `dev` build SA broad infra/IAM write permissions in `dev`.
  - Either way, real-data projects bound `terraform apply` as the [epic](README.md#projects-ci-and-deployment-owner-chose-cloud-build--cloud-deploy-2026-12-01) sets (`STY-121`).
- **Q4**: A Cloud Build GitHub trigger sends GitHub the project ID and trigger name (and build
  logs, if enabled) for its checks, which anyone can read on this public repository, and
  enabling that data sharing cannot be undone. This is the one exception to S1.
  - (a) **Accept it for `dev`** (recommended) — neutral trigger names and build logs never sent; the `dev` project ID is the only identifier published, unless `STY-121` chooses a GitHub tag or release trigger for `pre-prod`/`prod`, which would publish that project's ID too.
  - (b) **Use a trigger path that reports nothing to GitHub** — e.g. a Pub/Sub or webhook trigger, at the cost of more setup and no build status on the commit.

## Decisions

- **D1** (owner, 2026-12-01): Use **Cloud Build** (and **Cloud Deploy** for `pre-prod`/`prod`
  in `STY-121`) with reusable **Terraform** modules rather than GitHub Actions WIF, after
  verifying `constraints/iam.workloadIdentityPoolProviders` denies external OIDC providers
  while Cloud Build and Cloud Deploy are permitted. GitHub Actions remains CI-only with zero
  GCP credentials. Recorded as ADR-021.
- **D2** (owner, 2026-12-01): `dev` needs no network restriction (such as internal-only
  ingress) beyond the identity rule in S3: only NHS Wales (`wales.nhs.uk`) accounts granted
  the invoker role reach it, and the invoker check stays on.

## Starting point

- Audited against the DHCW `dev` GCP project on 2026-12-01 (see
  [EPC-023 Findings](README.md#findings) F1–F4):
  - `cloudbuild.disableCreateDefaultServiceAccount`,
    `iam.automaticIamGrantsForDefaultServiceAccounts`,
    `iam.disableCrossProjectServiceAccountUsage`, `sql.restrictPublicIp`,
    `compute.skipDefaultNetworkCreation`, `compute.vmExternalIpAccess`,
    `storage.uniformBucketLevelAccess`, `storage.publicAccessPrevention` and
    `iam.allowedPolicyMemberDomains` are enforced.
  - Connecting Cloud Build (2nd gen) to `DHCW-Digital-Health-and-Care-Wales/roadmaps`
    requires installing/approving the official **Google Cloud Build** GitHub App scoped
    solely to this repository (needs a GitHub org admin); the programmatic flow stores a
    classic personal access token (`repo`, `read:user`, `read:org`; fine-grained tokens are
    not supported) in Secret Manager.
  - Because `dev` has `allowedPolicyMemberDomains` enforced (no `allUsers`), `dev` Cloud Run
    is accessed by DHCW developers via `gcloud run services proxy` or IAP.
  - `ADR-017` _CHO-049 amendments_ hands off hosted Cloud SQL connector choice and
    connection/wait deadlines (TCP vs Unix socket) to `EPC-023`.
  - Under `STY-118` Q1(a) and `STY-119` Q1(a), grilling must align fake-data `dev`'s startup
    configuration with `apps/api/src/roadmaps_api/settings.py` `strict_mode` (which
    requires non-empty `ROADMAPS_GOOGLE_*` env vars whenever `K_SERVICE` is set) without
    weakening `strict_mode`, and verify Terraform `google_cloud_run_v2_service` probe
    fields (`startup_probe` vs `readiness_probe`).

## Out of scope

- Custom domain, External HTTPS Load Balancer, Cloud Armor and Cloud CDN:
  [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md).
- `pre-prod` and `prod` GCP projects, Cloud Deploy promotion pipeline and Google Workspace
  OIDC client/Secret Manager:
  [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md).
- Platform operator Cloud Run Jobs, Cloud Scheduler retention purges, 2-year retention-locked
  audit log export, hosted tracing and DHCW security alerting:
  [STY-122](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md).
