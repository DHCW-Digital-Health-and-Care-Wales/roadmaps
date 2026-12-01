# EPC-023: Hosting and infrastructure security — the protections that live outside the code

- **Status**: Needs grilling — Cloud Build + Cloud Deploy + Terraform chosen over GitHub
  Actions WIF after GCP organisation-policy audit (owner, 2026-12-01); remaining owner
  decisions below block grilling `STY-118` and `STY-119` to `Proposed`
- **Progress**: 0 of 5 terminal; next selectable: none (blocked on grilling `STY-118` and
  `STY-119`, plus owner-recorded DHCW cyber security Phase 1 sign-off in
  [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md) §7
  before any hosted API deployment or Google Workspace client unless amended for isolated
  fake-data `dev`, and Phase 2 sign-off before any hosted Entra registration or credential)
- **Binding ADRs**: ADR-015, ADR-016, ADR-017, ADR-018, ADR-019, ADR-020, ADR-007

## Summary

EPC-022 built the monorepo and API foundation, and EPC-024–EPC-028 build the API and its
database to run locally and in CI; this epic provisions the Google Cloud environments they
run in, their Terraform infrastructure as code, their container image (including same-origin
static editor serving with ADR-020 document headers) and deployment pipeline, and the
protections that cannot live inside application code: the editor's custom domain, edge rate
limits, private networking for PostgreSQL, identity provider registrations, keyless cloud
deployment identities, audited platform operator jobs and security alerting.

Environments progress across three separate Google Cloud projects in `europe-west2`:
**`dev`** (fake data only, auto-deployed on merge to `main` from a pull request),
**`pre-prod`** (production's controls behind the load balancer and Cloud Armor; whether it
holds real staff identities is an owner decision below) and **`prod`** (live service). Both
receive only immutable, provenance-verified images through an independent GCP IAM approval
gate. Because DHCW's GCP organisation policy denies
external Workload Identity Federation providers
(`constraints/iam.workloadIdentityPoolProviders`), deployments run natively inside Google
Cloud with **Cloud Build** (and **Cloud Deploy** for `pre-prod`/`prod` promotion) using
dedicated user-managed service accounts and zero static keys, while GitHub Actions remains
strictly for CI with no GCP credentials. Product Leads see none of this beyond a new
address for the editor.

## Owner decisions waiting

- [STY-118 Q1](STY-118-production-container-image-and-api-static-serving.md#open-questions)
  — How hosted `dev` authenticates (keeping ADR-018 unchanged with no mock OIDC on Cloud
  Run vs a separate `dev`-only mock OIDC exception)
- [STY-118 Q2](STY-118-production-container-image-and-api-static-serving.md#open-questions)
  — ASGI server bad-request header handling and Cloud Run probe `Host` header strategy
- [STY-119 Q1](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md#open-questions)
  — Whether isolated fake-data `dev` (behind GCP IAM/IAP, no real staff identities) may
  deploy before Phase 1 cyber security sign-off (amending ADR-018 _EPC-024 amendments_ and
  owner-only updates to `identity-threat-model.md` §5/§7), or waits for Phase 1 sign-off
- [STY-119 Q2](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md#open-questions)
  — Whether `dev` provisions a standalone VPC or attaches to a DHCW Shared VPC
- [STY-119 Q3](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md#open-questions)
  — Whether `terraform apply` for `dev` is operator-run while Cloud Build deploys the app
  image and runs migrations, or automated inside Cloud Build on merge to `main`
- [STY-119 Q4](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md#open-questions)
  — Whether to accept Cloud Build reporting the `dev` project ID and trigger name on this
  public repository's GitHub checks, or use a trigger path that reports nothing to GitHub
- [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md) — Where the
  edge is first applied and proven (fake-data `dev`, keeping its no-public-endpoint rule, or
  `pre-prod` before it holds real data), since `dev` otherwise has no load balancer and
  `pre-prod` arrives in `STY-121`
- [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md) — The
  editor's custom domain, who owns its DNS, and DHCW's pattern for public/unauthenticated
  Cloud Run backends under `constraints/iam.allowedPolicyMemberDomains`
- [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md) — Whether
  Cloud Armor includes preconfigured WAF rules or Adaptive Protection beside per-address
  rate limits
- [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md) —
  Cross-environment promotion topology (per-project Cloud Build/Deploy vs dedicated
  higher-trust Cloud Deploy project) and release trigger mechanism (all options requiring
  an independent GCP-side IAM approval gate)
- [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md) — Who
  holds the approver role on each real-data environment, given an agent session holds the
  ruleset bypass credential (`STY-087` D9), or the owner accepts the residual risk
- [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md) —
  Whether `pre-prod` holds real staff identities (a production-grade pre-production
  environment, e.g. for the penetration test) or testing happens on `prod` before cut-over;
  the local mock provider is never admitted on Cloud Run (ADR-018)
- [STY-122](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md) —
  Where security alerts go (DHCW security monitoring destination and responder)
- [STY-122](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md) —
  Platform operator job-start access model (Privileged Access Manager JIT vs two-person IAM
  grant procedure)
- [STY-122](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md) —
  Hosted OpenTelemetry tracing destination, sampling, retention and load-balancer trace
  header trust
- Phase 2 Entra registration ([EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md))
  — Who in NHS Wales approves the Entra app registration and its lead time

## Findings

Greenfield for infrastructure code (`infra/` does not exist yet). Inputs from accepted ADRs
(ADR-015 to ADR-017 at `86afe40`; ADR-018 to ADR-020 as accepted 2026-11-21) and a
read-only audit of the DHCW `dev` Google Cloud project's binding organisation policies on
2026-12-01 (at `f0d61ad`):

### F1 — External Workload Identity Federation is denied; Cloud Build and Cloud Deploy are available

- `constraints/iam.workloadIdentityPoolProviders` denies external OIDC providers on the
  project, which blocks creating a GitHub Actions Workload Identity Pool Provider without a
  folder/org policy override.
- **Cloud Build** (including GitHub integration and Google-hosted workers), **Cloud
  Deploy**, **Artifact Registry**, **Cloud Run** and **private-IP Cloud SQL** are all
  permitted without requiring an organisation-policy exception.
- Exported static service account JSON keys are rejected for this repository's security
  posture; Cloud Build + Cloud Deploy holds no service account key, and its one stored
  credential is the GitHub connection's token (Design 2). Every environment has
  `constraints/iam.disableServiceAccountKeyCreation` and UK-only
  `constraints/gcp.resourceLocations` enforced, whatever it inherits: each set by DHCW's
  organisation-policy administrators as recorded runbook steps (setting one needs an
  organisation-level role no project identity holds), and each stack reads the effective
  policy and fails closed when it is not enforced.

### F2 — User-managed service accounts and project-local SA attachment are enforced

- `constraints/cloudbuild.disableCreateDefaultServiceAccount` and
  `constraints/iam.automaticIamGrantsForDefaultServiceAccounts` are enforced: legacy default
  service accounts are neither created for Cloud Build nor auto-granted broad roles. Every
  build trigger, Cloud Deploy target, Cloud Run service and Cloud Run job must attach an
  explicit, least-privilege user-managed service account and configure explicit Cloud Build
  logging (`CLOUD_LOGGING_ONLY` or a dedicated log bucket).
- `constraints/iam.disableCrossProjectServiceAccountUsage` is enforced, blocking attachment
  of a service account from Project A directly to a resource in Project B. Promotion across
  `dev`, `pre-prod` and `prod` must keep every attached execution and runtime service
  account inside the project that owns the resource, and must preserve the trust hierarchy
  (never hosting a `prod`-capable pipeline in the lower-trust `dev` project).

### F3 — Private networking and bucket hardening are enforced by org policy

- `constraints/sql.restrictPublicIp`, `constraints/compute.skipDefaultNetworkCreation`,
  `constraints/compute.vmExternalIpAccess`, `constraints/storage.uniformBucketLevelAccess`
  and `constraints/storage.publicAccessPrevention` are enforced.
- Terraform cannot rely on a default VPC or public-IP Cloud SQL; it must provision a custom
  VPC/subnet with Private Service Access peering (or attach to a DHCW Shared VPC) and route
  Cloud Run egress (including the migration job) onto that VPC. No public-IP bastion VMs
  can be created.

### F4 — Domain Restricted Sharing blocks `allUsers` on Cloud Run

- `constraints/iam.allowedPolicyMemberDomains` restricts IAM members to DHCW/NHS Workspace
  organisations, which blocks granting `roles/run.invoker` to `allUsers`.
- For **`dev`**, this is compatible (and protective): developers reach the service over IAM
  (`gcloud run services proxy`) or IAP using their corporate Google accounts.
- The constraint restricts who may be granted access, not the network path: a Cloud Run
  `run.app` URL resolves on the internet and refuses an unauthenticated request with `403`,
  and Cloud Run's `invoker_iam_disabled` setting skips the invoker check without any IAM
  binding, so the constraint alone does not keep a service private.
- For **`pre-prod` and `prod`**, both the public read host (ADR-017/ADR-020) and the editor
  host behind the External HTTPS Load Balancer + Cloud Armor (ADR-018/ADR-020, where the
  API runs its own OIDC auth rather than GCP IAM) require clarifying DHCW's approved pattern
  (e.g. a tag-based conditional org-policy exception on `allowedPolicyMemberDomains`, or
  Cloud Run's `invoker_iam_disabled` where org policy permits, paired with Cloud Run ingress
  restricted to `Internal and Cloud Load Balancing` and `default_uri_disabled = true`, or an
  internet-facing folder).

### F5 — Existing ADR constraints that bind infrastructure and deployment

- **ADR-015**: Cloud SQL for PostgreSQL 18 in `europe-west2`, backups and point-in-time
  recovery in the UK, non-superuser roles that never bypass RLS, `pgaudit` optional; a
  database restore bypasses immutability triggers.
- **ADR-016**: A custom domain for the editor is a precondition of switching the deployed
  editor to the API (GitHub Pages shares an origin with the public site and cannot set
  response headers).
- **ADR-017**: JSON logs on stdout, `/health` and `/ready`, OpenTelemetry, migrations as
  their own step under a role with DDL rights, scheduled jobs as CLI commands called by an
  external scheduler, hosted Cloud SQL connector/wait deadlines (_CHO-049 amendments_), and
  edge caching/rate limiting for the public read.
- **ADR-018**: Sign-in through the API with DHCW Google Workspace first, then NHS Wales
  Entra ID; local mock provider is refused on Cloud Run (`K_SERVICE`, `CLOUD_RUN_JOB`,
  `CLOUD_RUN_WORKER_POOL`) and excluded from the production image; security events to
  structured stdout logs for 2-year export; retention purges via scheduled jobs; OIDC codes
  in callback URLs reach edge request logs (restricted access); Phase 1/Phase 2 cyber
  sign-off gates in [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md)
  §7.
- **ADR-019**: Fail-closed route-policy verification (`verify_app_routes`,
  _STY-105 amendments_) on startup; platform operations as one-command Cloud Run Jobs that
  only named principals may start (JIT/two-person), under their own service account and
  database role, with the invoking principal joined from Cloud Audit Logs (Data Access
  writes, off by default).
- **ADR-020**: Editor and API share one origin in every environment (one Cloud Run service
  serving both until the custom domain exists, routed by host from the public read); the API
  sets the editor's document headers; rate limits live at the edge; environments without the
  load balancer and Cloud Armor hold no real data.
- HSTS preload applies only to a registrable domain, not a subdomain of a shared one;
  `Clear-Site-Data: "cookies"` clears every site on the registrable domain.

## Design

### Projects, CI and deployment (owner chose Cloud Build + Cloud Deploy, 2026-12-01)

1. **Three separate Google Cloud projects (`dev`, `pre-prod`, `prod`) in `europe-west2`**
   (F1, F5):
   - **`dev`**: fake data only, no real staff personal data (ADR-018, ADR-020), deployed
     automatically on merge to `main` from a pull request, with **no public endpoint**:
     only NHS Wales (`wales.nhs.uk`) Workspace accounts granted `roles/run.invoker` reach
     it, through GCP IAM (`gcloud run services proxy`) or IAP. `allowedPolicyMemberDomains`
     bars granting access to anyone else (F4); the `dev` stack also keeps the invoker check
     on (`invoker_iam_disabled = false`, with `constraints/run.managed.requireInvokerIam`
     enforced like the other constraints, Design 2), binds no `allUsers` or
     `allAuthenticatedUsers` (nor, if IAP is used, any IAP accessor outside that
     organisation), and a check fails the change otherwise (`STY-119` S3).
   - **`pre-prod`**: production's controls behind the custom domain, HTTPS Load Balancer
     and Cloud Armor (ADR-020); real staff identities and DHCW Google Workspace sign-in only
     if the owner chooses it (`STY-121`), and then gated on Phase 1 cyber security sign-off;
     receives immutable, provenance-verified image digests through the approval gate.
   - **`prod`**: live production project, matching `pre-prod`'s controls behind the same
     independent GCP IAM approval gate.
2. **Keyless deployment with Cloud Build and Cloud Deploy; GitHub Actions for CI only**
   (F1, F2):
   - GitHub Actions continues to run PR and `main` CI (lint, typecheck, unit/contract/E2E
     tests, OpenAPI contract checks, supply-chain checks, Terraform `fmt`/`validate`) with
     **zero GCP credentials**.
   - **No Cloud Build PR triggers on this public repository**: Cloud Build never runs on
     untrusted external pull requests. The `dev` Cloud Build trigger is pinned strictly to
     pushes to `^main$` (protected by `main`'s branch ruleset), connected through Cloud
     Build Repositories (2nd gen) with the Google Cloud Build GitHub App scoped solely to
     this repository (`DHCW-Digital-Health-and-Care-Wales/roadmaps`).
   - **Two-stage separated build and deploy triggers & Artifact Registry integrity**:
     because Cloud Build attaches a single build-level `serviceAccount` and publishes
     top-level `images:` with `VERIFIED` SLSA provenance only after all `steps:` exit,
     `dev` splits into two distinct stages:
     1. **Build trigger** (`^main$` GitHub push, running as a dedicated **builder SA**
        with zero Cloud Run/deploy or `serviceAccountUser` rights): builds the image, runs
        the image security proofs and exits with top-level `images:` and
        `options.requestedVerifyOption: VERIFIED` so Cloud Build pushes the immutable
        digest with signed SLSA provenance into an Artifact Registry repository configured
        with `--immutable-tags` where only the `^main$` builder SA holds
        `roles/artifactregistry.writer`.
     2. **Deploy stage** (running as a separate **app-deployer SA** holding
        `roles/artifactregistry.reader` only — never `artifactregistry.writer` — plus
        per-resource Cloud Run deploy roles, read access to the image's provenance
        (`roles/containeranalysis.occurrences.viewer`) and per-SA
        `roles/iam.serviceAccountUser` strictly on the API runtime and migration SAs, never
        project-wide and never on the platform or purge SAs): triggered after build
        completion (e.g. a Cloud Build Pub/Sub trigger on `cloud-builds` filtered strictly
        to `status == SUCCESS` and the `^main$` build trigger ID using a Terraform-managed
        deploy config, or Cloud Deploy targeting `dev`) to run the `api:migrate` Cloud Run
        Job and deploy the exact immutable digest. A trigger ID does not prove the ref, since a manual trigger run
        can take any `--branch`, `--sha` or `--tag`, so the stage first checks the digest's
        provenance names this repository, `refs/heads/main` and the repo-tracked build
        config.
   - **Service accounts and database logins**: the API runtime, migration, platform and
     purge SAs are user-managed SAs whose IAM database logins are each granted exactly one
     of `bootstrap.sql`'s no-login caller roles (`roadmaps_app`, `roadmaps_migrator`,
     `roadmaps_platform`, `roadmaps_purge`); the SAs are not the roles.
   - **Trust-preserving promotion with independent GCP approval gates**: `pre-prod` and
     `prod` never trust a Cloud Deploy pipeline hosted in lower-trust `dev` (they use
     per-project triggers or a dedicated higher-trust release project, which can also host
     the `pre-prod`/`prod` builder and Artifact Registry to remove `dev` from the `prod`
     build trust chain).
   - **Provenance verified by a step of our own**: neither Binary Authorization on Cloud
     Run (attestor rules only) nor `slsa-verifier` (source and builder only, for Cloud
     Build) checks the ref or build config, so a verification step in the higher-trust
     project checks the provenance signature and builder, then asserts
     `buildConfigSource.repository`, `ref` (`refs/heads/main`) and `path` (the repo-tracked
     `cloudbuild.yaml`, so an inline build config is refused), `triggerUri`, an allow-list
     of substitutions and that the commit is an ancestor of `main`; Binary Authorization,
     if used, enforces a custom attestor that only this step signs.
   - **An independent approval gate before every environment holding real data**, `pre-prod`
     included and in every promotion topology: the approver is a named principal distinct
     from whoever merged or created the release; no credential an agent session can reach
     (`STY-087` D9: agent sessions hold the ruleset bypass credential) can cause, approve
     or grant itself a deploy or IAM change on a real-data project (approver, trigger- or
     target-edit, project IAM admin or owner, token-creator or `actAs` on any deploy,
     runtime, migration or infra-apply SA, direct Cloud Run deploy, or requesting and
     approving its own just-in-time grant); and any change to an approval setting or its
     IAM raises an alert — or the owner records the residual risk as accepted in `STY-121`'s
     Decisions and `TM-63`.
   - **The GitHub connection's token**: the programmatic (`gcloud`/Terraform) connection
     flow stores a classic GitHub personal access token (`repo`, `read:user`, `read:org`;
     Cloud Build does not take fine-grained tokens), and `repo` is full access to the
     repository, so it is bounded: a robot account, never a person's own, holding the least
     repository role that keeps the connection working (proven at bootstrap), never a
     ruleset bypass actor and on no other repository; custody of its password, 2FA and
     recovery named; the token given an expiry and a rotation runbook; its value created
     out of band, never in Terraform state; `gcp-sa-cloudbuild` granted only per-secret
     `roles/secretmanager.secretAccessor` on that secret, never `roles/secretmanager.admin`;
     the runbook naming who can read or re-bind it; Secret Manager Data Access audit logs
     on from `STY-119`, with an alert on any read of the secret outside Cloud Build.
   - **Zero service account keys**: every identity is an explicit user-managed Service
     Account inside its own project (F2), and
     `constraints/iam.disableServiceAccountKeyCreation` plus UK-only
     `constraints/gcp.resourceLocations` (and, in `dev`,
     `constraints/run.managed.requireInvokerIam`) are enforced in every environment,
     whatever is inherited: each set by DHCW's organisation-policy administrators as a
     recorded runbook step, since setting one needs an organisation-level role no project
     identity holds, and each stack reads the effective policy and fails closed when it is
     not enforced, with an alert on any organisation-policy change for the project.
3. **Terraform infrastructure as code (`infra/`)** (F2, F3):
   - Reusable Terraform modules under `infra/modules/` with per-environment root stacks
     (`infra/envs/dev/`, later `pre-prod/` and `prod/`) and a minimal one-time
     `infra/bootstrap/` root per project (run interactively via authenticated `gcloud` /
     Cloud Shell) that enables required APIs and creates the versioned, uniform-access
     `europe-west2` GCS Terraform state bucket and initial user-managed service accounts.
   - **Bounded `terraform apply` on real-data projects** (`STY-121`): apply runs through a
     dedicated infra-apply SA reached only by a just-in-time or two-person grant, from a
     commit on `main` with a reviewed saved plan (or in Cloud Build behind the same
     approval gate as promotion), never from a local working tree under a standing personal
     credential; the runbook names who can read and write each state bucket, no secret
     value enters state, and IAM policy changes raise an alert — or the owner records the
     residual risk as accepted.
   - **Public-repo hygiene**: this repository is public; project IDs, project numbers,
     billing IDs, internal domains/customer IDs and OAuth client IDs are passed via
     untracked `.tfvars` or Cloud Build trigger substitutions / Secret Manager, never
     hardcoded in committed Terraform or docs.
4. **Container image, static serving and production server** (`STY-118`, F5):
   - Multi-stage minimal non-root image carrying both the API and the editor's production
     build (ADR-020), scanned with SBOM and build provenance attested; base images and Cloud
     Build step images pinned by digest and Terraform providers by a committed lock file,
     each with an update cooldown, as ADR-007 pins GitHub Actions (Dependabot does not read
     `cloudbuild.yaml`, so its step images need their own update check).
   - Installs without `[dependency-groups].dev`, excludes `apps/api/tools/`, proves
     `import faker`, `import tools.seed` and `import tools.mock_oidc` fail in the built
     image, and runs ADR-018's test proving the image refuses any non-HTTPS or loopback
     issuer and the local mock provider whenever `K_SERVICE`, `CLOUD_RUN_JOB` or
     `CLOUD_RUN_WORKER_POOL` is set (handed over from `STY-093` and `STY-106`).
   - Production ASGI server configuration settles: editor host routing (`/api/v1/*`,
     `/health`, `/ready` to API, rest to editor files, preserving ADR-019's
     `verify_app_routes` invariant) vs public-only host routing (ADR-020); editor document
     headers (strict CSP, `frame-ancestors 'none'`, HSTS, COOP, Referrer-Policy,
     Permissions-Policy); Cloud Run probe `Host` header handling (`httpHeaders` on probes
     and public-route probe shielding, `STY-090` S5); server logger allow-listing
     (`STY-090` S7); and bad-HTTP-request `400` header handling before ASGI middleware.

### The edge (`STY-120`)

- **The editor's custom domain**, with a Google-managed certificate, TLS 1.2 or later under
  a modern SSL policy, HTTP redirected to HTTPS, and HSTS; preload only if the domain is a
  registrable one of the editor's own. DNS ownership named, with CAA records and DNSSEC.
- **The services and the load balancer** ADR-020 describes: one Cloud Run service per
  environment for the editor and the API, and a public-only service for the public read
  until the load balancer exists; then the load balancer fronts them, names its hosts with
  no default backend, and the services' `run.app` addresses are disabled. **The public
  read's host** sits behind Cloud CDN that caches current publications, purged on publish,
  unpublish, redaction and any change to a tenant's lists (ADR-015 Option 2).
- **Cloud Armor**: per-address rate limits on the API's sign-in routes and on the public
  read, with a global per-address ceiling; request logging on. Preconfigured WAF rules and
  Adaptive Protection evaluated in preview only if proportionate for a JSON API at this
  scale, with path normalisation tested.
- **Cloud Run ingress** limited to internal traffic and the load balancer once there is
  one; capped instance count; budget alerts.
- **Egress**: the API calls only pinned provider URLs and Google Cloud; VPC routing or
  accepted risk settled as proportionate.

### Identity providers (`STY-121` and EPC-028)

- **The Google OAuth client for sign-in**, Internal to DHCW's Workspace and separate from
  ADR-003's Sheets client; redirect URIs only for real environments, never `localhost` in
  production; client secret in Secret Manager, with per-secret IAM read access for the
  API's service account only, rotation documented and Data Access audit logs on.
- **The Entra app registration in the NHS Wales directory** (Phase 2, after EPC-028 spike),
  single-tenant, admitting any valid user (no group assignment or app-specific Conditional
  Access, ADR-018); federated credential or certificate in place of a client secret;
  redirect URIs only for real environments; authentication context once ADR-018 is amended
  for step-up.

### The database and secrets (`STY-119` and `STY-121`)

- **Cloud SQL for PostgreSQL 18 on a private IP only** (`europe-west2`, F3), SSL required,
  IAM database authentication so no database password exists, with separate user-managed
  service accounts for migration, API runtime, platform jobs and retention purges, whose
  IAM database logins are each granted one no-login caller role (`roadmaps_migrator`,
  `roadmaps_app`, `roadmaps_platform`, `roadmaps_purge`), never `cloudsqlsuperuser` (which
  `/ready` refuses).
- **Bootstrap and migrations** (`STY-091` D3, D11, D24, D26, D30; `STY-103` D6, D7): run
  `bootstrap.sql` once per database under the non-superuser Cloud SQL administrator (whose
  holder and audit trail are documented in the runbook) to create the roles, definer owner
  roles, memberships and database ownership. Each deploy runs `api:migrate` via a Cloud Run
  Job as the migration IAM login before the new revision takes traffic, while the old
  revision keeps serving; `/ready` is the service's startup and readiness probe.
- **Backups and restore drill** (`STY-121`): point-in-time recovery in every environment
  holding real data, backups verified in UK location (ADR-015), Data Access audit logs on,
  request-log access restricted (callback URLs carry OIDC codes), customer-managed key
  decided with the data protection assessment, and a restore drill run and recorded before
  go-live and after backup changes.

### Operations (`STY-122`)

- **Hosted tracing and metrics** (`STY-100` D5, D6, D11, D15): trace destination, sampling,
  whether to trust the load balancer's trace header, allow-listed span attributes, retention
  and OpenTelemetry collector second-layer redaction.
- **Platform jobs** (ADR-019): one-command Cloud Run Jobs whose start rights are limited to
  named principals granted just in time (Privileged Access Manager or two-person IAM grant
  procedure), never standing; Cloud Run Data Access audit logs enabled and exported with
  Admin Activity logs to a 2-year retention-locked log bucket so `platform_audit_log`'s
  `execution_id` joins to the invoking IAM principal (demonstrated on a real job before
  real data); alert on any change to a job definition; written break-glass procedure.
- **Scheduled jobs**: Cloud Scheduler starts the API's retention purge jobs (transactions,
  sessions, invitations, ADR-018) and scratch expiry (ADR-015) under the purge SA.
- **Security alerting & assurance**: alerts on bursts of refused sign-ins, cross-tenant or
  policy refusals, mass session revocations, any `platform_audit_log` entry, Cloud Armor
  denials and 429 spikes, routed to DHCW security monitoring; `security.txt` and
  vulnerability reporting route; mail authentication (SPF, DKIM, DMARC) if email invitations
  are added later; cyber security & IG sign-off and independent pen test before switch-over.

## Shared assumptions and contracts

### Public-repository infrastructure hygiene

- Because this repository is public, committed files under `infra/`, `docs/` and CI/build
  configs must never contain internal GCP project IDs or numbers, folder IDs, billing
  account IDs, cost codes, Google Workspace customer IDs, internal service account emails
  from other DHCW projects, personal staff emails/IDs, OAuth client secrets, internal
  WAF/rate-limit thresholds, or inventories of unset org-wide GCP policies and live project
  enabled APIs (`docs/analysis/identity-threat-model.md`).
- Environment-specific GCP identifiers are supplied at deploy time via Cloud Build trigger
  substitutions, Secret Manager or untracked operator `.tfvars` files.
- A Cloud Build GitHub trigger reports its project ID and trigger name (and build logs, if
  enabled) on GitHub's checks, which are public here, and enabling that data sharing cannot
  be undone: it is an owner decision (`STY-119` Q4), triggers keep neutral names and build
  logs are never sent; a GitHub tag or release trigger for `pre-prod`/`prod` (`STY-121`)
  would publish that project's ID too.

### Precondition for hosted deployments and cyber sign-off

- **Phase 1 (Google Workspace)** (`ADR-018` _EPC-024 amendments_, `STY-102` D4, D8, D10,
  D11): no hosted deployment of the API in any environment (non-production included — unless
  the owner explicitly amends ADR-018 and updates `identity-threat-model.md` §5 `RR-09` and
  §7 in `STY-119` Q1 for an isolated, IAM/IAP-gated fake-data `dev` project), and no Google
  Workspace OAuth client, secret or real data (real staff sign-ins store real personal
  data), may be provisioned or receive traffic until
  [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md)
  ([STY-102](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/STY-102-threat-model-for-sign-in-sessions-invitations-and-linking.md))
  records **Phase 1** as `Status: Signed off` with disposition `Approved` or
  `Approved — conditions met` (open conditions remain `Pending`), the date and the
  `Reviewed revision` commit SHA, entered only by the owner (never an agent); reviewer
  names, internal ticket references and raw findings remain in DHCW's private governance
  record.
- **Phase 2 (Entra & linking addendum)**: no Entra app registration with a hosted redirect
  URI, no hosted Entra credential, and no Entra issuer in hosted settings may be provisioned
  or configured until **Phase 2** is recorded under the same owner-only rule. The `EPC-028`
  Entra spike may run before Phase 2 only with a spike-only registration, operators' own
  accounts, and nothing persisted to a hosted database (or waits for its own owner-recorded
  cyber approval if NHS Wales requires one).
- **Reopen rule**: any material change to a signed-off phase's flows or controls returns
  that phase to `Pending` until the owner records it as reviewed or not material.
- **Keep threat-model dispositions current**: when an `EPC-023` delivery verifies an
  infrastructure control marked `Mitigated by design` in
  [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md),
  promote that row to `Mitigated` with its proof (never edit the owner-only §7 sign-off
  table).

### Precondition for hosted platform operator jobs

- (`ADR-019` _STY-102 amendments_, `STY-102` D14): no platform operator job runs in an
  environment holding real data until job-start rights are just-in-time or two-person, the
  `execution_id` → IAM principal join in Cloud Audit Logs is demonstrated on a real job, and
  mandatory alerting on every `platform_audit_log` entry is routed.

## Stories

| ID      | Story                                                                                                                                                                          | Area                   | Depends on                      | State |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------- | ----- |
| STY-118 | [Production container image and API static serving for editor and public hosts](STY-118-production-container-image-and-api-static-serving.md)                                  | API + CI/CD            | `STY-106`, `STY-109`, `STY-117` |       |
| STY-119 | [Terraform foundation and Cloud Build deployment pipeline for the dev environment](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md)                               | Infrastructure + CI/CD | `STY-118`                       |       |
| STY-120 | [Custom domain, HTTPS load balancer, Cloud Armor rate limits and public-read CDN](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md)                           | Infrastructure         | `STY-119`                       |       |
| STY-121 | [Pre-prod and prod environments with Cloud Deploy promotion and Google Workspace OIDC](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md)                 | Infrastructure + CI/CD | `STY-119`, `STY-120`            |       |
| STY-122 | [Platform operator Cloud Run Jobs, scheduled purge jobs, audit log export and security alerting](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md) | Infrastructure + API   | `STY-104`, `STY-119`, `STY-121` |       |

## Sequencing

```mermaid
flowchart LR
  S118["STY-118: Container image & static serving"] --> S119["STY-119: Terraform & Cloud Build (dev)"]
  S119 --> S120["STY-120: Custom domain, LB, Cloud Armor & CDN"]
  S119 --> S121["STY-121: pre-prod & prod, Cloud Deploy & Google OIDC"]
  S120 --> S121
  S121 --> S122["STY-122: Operator jobs, purges, audit export & alerting"]
```

- **`STY-118` first**: builds and proves the production container image and same-origin
  static serving locally and in GitHub Actions CI before any GCP resources are provisioned
  (depends on already-delivered `STY-106`, `STY-109` and `STY-117`).
- **`STY-119` next**: establishes the reusable Terraform modules (`infra/`), one-time
  bootstrap runbook and Cloud Build `dev` auto-deploy pipeline on merge to `main` (fake data
  only, IAM/IAP-gated under `allowedPolicyMemberDomains`).
- **`STY-120`, `STY-121` and `STY-122` before any real data**: real data and DHCW Google
  Workspace sign-in in any environment require the custom domain, HTTPS Load Balancer and
  Cloud Armor (`STY-120`, ADR-020), owner-recorded Phase 1 cyber security sign-off
  (`STY-102` §7), and `STY-122`'s retention purges, security-event export and alerting
  running in that environment (ADR-018). So `STY-121` proves everything short of a real
  sign-in, and the first real Google Workspace sign-in in an environment is proven in
  `STY-122`, once those run there.
- **`STY-122` before real data and production cut-over**: carries a cross-epic hard dependency on
  `STY-104` ([EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md), platform
  operator CLI), and delivers ADR-019's audited platform operator jobs, scheduled retention
  purges, retention-locked audit log export, hosted tracing and DHCW security alerting ahead
  of [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)'s
  penetration test and switch-over.
- Can run alongside [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)–[EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md);
  DNS ownership, the DHCW `allowedPolicyMemberDomains` edge pattern, the Entra registration
  request and Phase 1 cyber review of `STY-102` can start in parallel because approvals
  carry their own lead time.

## Out of scope

- The API's own application protections (sessions, CSRF, route policies, the invitation cap
  and security events): ADR-018, ADR-019, ADR-020 and EPC-024–EPC-028's stories (note:
  same-origin static editor serving and ADR-020's editor document headers moved into this
  epic in `STY-118`).
- GitHub Actions Workload Identity Federation (WIF) to GCP: blocked by DHCW's
  `constraints/iam.workloadIdentityPoolProviders` org policy (`F1`); revisit only if DHCW
  platform later prefers WIF over Cloud Build and grants an org-policy exception.
- SCIM provisioning from Entra: dropped, over-built for a handful of editors per tenant;
  the invitation is the gate and the access review (ADR-019) keeps memberships current.
  Reconsider if a tenant grows to hundreds of members.
- Switching the deployed editor to the API and retiring GitHub Pages / Google Sheets:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md),
  which this epic enables.

## Defects

None.

## Related

- [Identity threat model](../../analysis/identity-threat-model.md)
- [Identity and authorisation analysis](../../analysis/identity-and-authorisation.md)
- [EPC-022](../_archive/EPC-022-monorepo-and-backend-foundation/README.md),
  [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md),
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)
- [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-016](../../adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-007](../../adr/ADR-007-github-pages-deployment.md)
