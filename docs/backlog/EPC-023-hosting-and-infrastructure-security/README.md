# EPC-023: Hosting and infrastructure security — the protections that live outside the code

- **Status**: Active — Cloud Build + Cloud Deploy + Terraform chosen over GitHub Actions
  WIF after GCP organisation-policy audit (owner, 2026-12-01; ADR-021); `STY-123`,
  `STY-118`, `STY-124`, `STY-125`, `STY-126`, `STY-162`, `STY-163`, `STY-159`, `STY-240`,
  `STY-254`–`STY-257` and `STY-260` are Done (`STY-124`–`STY-126` superseding `STY-119`),
  `STY-258`, `STY-264` (superseding `STY-120`), `STY-270`, `CHO-069` and `CHO-145` are `Proposed`,
  `CHO-115` is `Needs grilling`, and remaining story-level decisions for
  placeholder stories `STY-261`, `STY-265`–`STY-269` and `STY-121`–`STY-122` stay open below
- **Progress**: 16 of 30 terminal (`STY-123`, `STY-118`, `STY-124`, `STY-125`, `STY-126`,
  `STY-162`, `STY-163`, `STY-159`, `STY-240`, `STY-254`–`STY-257`, `STY-260` Done; `STY-119`
  Superseded by `STY-124`–`STY-126`; `STY-120` Superseded by `STY-254`–`STY-258`; `STY-258`,
  `STY-264`, `STY-270`, `CHO-069` and `CHO-145` Proposed; `CHO-115` Needs grilling;
  `STY-261`, `STY-265`–`STY-269` and `STY-121`–`STY-122` Placeholder).
  Owner-recorded DHCW cyber security Phase 1 sign-off in
  [docs/analysis/identity-threat-model.md](../../analysis/identity-threat-model.md) §7
  gates any hosted API deployment or Google Workspace client, except isolated fake-data
  `dev` (ADR-018 _EPC-023 amendments_), and Phase 2 sign-off gates any hosted Entra
  registration or credential.
- **Binding ADRs**: ADR-021, ADR-015, ADR-016, ADR-017, ADR-018, ADR-019, ADR-020, ADR-007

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
**`pre-prod`** (mirrors `prod`: real data and DHCW Google Workspace sign-in behind the load
balancer and Cloud Armor, `STY-121` D3) and **`prod`** (live service). Both
receive only immutable, provenance-verified images through an independent GCP IAM approval
gate. Because DHCW's GCP organisation policy denies
external Workload Identity Federation providers
(`constraints/iam.workloadIdentityPoolProviders`), deployments run natively inside Google
Cloud with **Cloud Build** (and **Cloud Deploy** for `pre-prod`/`prod` promotion) using
dedicated user-managed service accounts and zero static keys, while GitHub Actions remains
strictly for CI with no GCP credentials. Product Leads see none of this beyond a new
address for the editor.

## Owner decisions waiting

- [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md) —
  `prod`'s promotion topology (per-project Cloud Build/Deploy vs dedicated higher-trust
  Cloud Deploy project) and how a `prod` promotion starts (all options requiring an
  independent GCP-side IAM approval gate; `pre-prod`'s is settled in `STY-265` D2)
- [STY-265](STY-265-pre-prod-change-control-and-approved-promotion.md) — Whether DHCW's
  organisation policy allows the release webhook's API key, how the promotion reads `dev`'s
  image, how `terraform apply` is bounded, what the owner compares when approving, which
  rights the steps before approval need, and who produces the SBOM attestation
- [STY-266](STY-266-pre-prod-backups-recovery-and-restore-drill.md) — How long `pre-prod`
  backups and recovery logs are kept
- [STY-267](STY-267-pre-prod-retention-purges-and-locked-audit-export.md) — Data protection
  assessment scope, the two-year lock, how long raw request logs are kept, and whether logs
  alone are a full enough lasting record
- [STY-269](STY-269-first-live-google-sign-in-to-a-pre-prod-test-tenant.md) — When
  testing ends, what happens to backups taken during it, and whether to prove
  `disable-person` on a tester
- [STY-122](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md) —
  Where security alerts go after day 1 (DHCW security monitoring destination and responder;
  `pre-prod`'s first recipients are settled in `STY-268` D2)
- [STY-268](STY-268-pre-prod-security-alerts-and-operator-start-rights.md) — Platform
  operator job-start access model (Privileged Access Manager JIT vs two-person IAM
  grant procedure)
- [STY-122](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md) —
  Hosted OpenTelemetry tracing destination, sampling, retention and load-balancer trace
  header trust
- [CHO-115](../chores/CHO-115-policy-check-allow-lists-all-human-project-iam-bindings.md)
  — Whether `policy-check` on `pre-prod` and `prod` allow-lists every non-`serviceAccount:`
  (or every non-service-agent) project IAM binding via private `operator_bindings`, how
  standing platform-team / organisation-level custom roles and `group:` bindings are
  handled, and the temporary-role clean-up sequence across bootstrap, re-apply and incident
  response (Q1–Q4)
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
  `constraints/iam.managed.disableServiceAccountKeyCreation` (`DEF-077`) and UK-only
  `constraints/gcp.resourceLocations` enforced, whatever it inherits: each set by DHCW's
  organisation-policy administrators as recorded runbook steps (setting one needs an
  organisation-level role no project identity holds), and each stack reads the effective
  policy and fails closed when it is not enforced, unless the owner waives it for `dev`
  alone (`STY-126` D3, recorded privately).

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
- For **`dev`**, this is compatible (and protective): developers reach the service through
  IAP using their corporate Google accounts (`STY-119` D8).
- The constraint restricts who may be granted access, not the network path: a Cloud Run
  `run.app` URL resolves on the internet and refuses an unauthenticated request with `403`,
  and Cloud Run's `invoker_iam_disabled` setting skips the invoker check without any IAM
  binding, so the constraint alone does not keep a service private.
- For **`pre-prod` and `prod`**, both the public read host (ADR-017/ADR-020) and the editor
  host behind the External HTTPS Load Balancer + Cloud Armor (ADR-018/ADR-020, where the
  API runs its own OIDC auth rather than GCP IAM) use Cloud Run's
  `invoker_iam_disabled = true` paired with `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER`,
  `default_uri_disabled = true` and project-enforced `constraints/run.allowedIngress` =
  `internal-and-cloud-load-balancing` (`STY-120` D5; leaving `allowedPolicyMemberDomains`
  untouched everywhere and scoping `constraints/run.managed.requireInvokerIam` to `dev`
  alone).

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
  Entra ID; local mock provider is refused on Cloud Run outside `dev` (`K_SERVICE`,
  `CLOUD_RUN_JOB`, `CLOUD_RUN_WORKER_POOL`) and excluded from the production image
  (ADR-018 _EPC-023 amendments_); security events to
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
     automatically on merge to `main` from a pull request, and **ephemeral** (`STY-119`
     D7, `STY-159` D1–D5): two Cloud Run services (`roadmaps` for `editor` mode and
     `roadmaps-public` for `public` mode, `ADR-021` _STY-159 amendments_), each scaling to
     zero and capped at one instance, running the production image beside its own PostgreSQL
     sidecar on in-memory storage migrated and seeded on every start (`dev-oidc` for
     `roadmaps`; `dev-seed` with no mock sign-in for `roadmaps-public`, both from the
     never-promoted `dev` tools image). Its data
     resets on every cold start, restart and deploy, and it holds no Cloud SQL, VPC or
     migration job. It has **no public endpoint**: developers reach it through IAP, whose
     accessor role (`roles/iap.httpsResourceAccessor`) only NHS Wales (`wales.nhs.uk`)
     Workspace accounts hold (plus the single `dev-app-deployer` SA exception for the
     post-deploy smoke check, `STY-119` D28), while IAP's service agent alone holds
     `roles/run.invoker`. `allowedPolicyMemberDomains` bars new grants to anyone outside
     the organisation (F4); the `dev` stack also keeps the invoker check on
     (`invoker_iam_disabled = false`, with `constraints/run.managed.requireInvokerIam`
     enforced like the other constraints, Design 2) and binds no `allUsers` or
     `allAuthenticatedUsers`. A bootstrap-owned inline `policy-check` verifies `dev`'s
     project IAM, all three IAP levels, SA signing/impersonation bindings and effective org
     policies post-apply (failing closed, blocking deploy and firing a guard alert), while
     DHCW's organisation administrators verify folder/organisation ancestor bindings out of
     band at bootstrap and on folder moves (`STY-119` S3, D27, D30, D32). That identity
     rule is the control: `dev` needs no network restriction such as internal-only ingress
     (`STY-119` D2).
   - **`pre-prod`**: mirrors `prod` (`STY-121` D3) but has no standby database (`STY-266`
     D2): real data and DHCW Google Workspace sign-in behind the custom domain, HTTPS Load
     Balancer and Cloud Armor (ADR-020), gated on Phase 1 cyber security sign-off; receives
     immutable, provenance-verified image digests through the approval gate.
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
   - **Separated build, policy-check and deploy stages & Artifact Registry integrity**:
     because Cloud Build attaches a single build-level `serviceAccount` and publishes
     top-level `images:` with `VERIFIED` SLSA provenance only after all `steps:` exit,
     `dev` runs three independent `^main$` push triggers on the exact same commit SHA
     (`infra-apply`, `build-prod` under `dev-prod-builder` SA, and `build-dev-tools` under
     `dev-tools-builder` SA; `STY-119` D21), followed by `policy-check` (on every terminal
     `infra-apply` status plus a bootstrap-owned schedule, as dedicated read-only
     `dev-policy-checker` SA; `STY-119` D27, D32) and `deploy-dev` (`dev-app-deployer` SA):
     1. **`build-prod` & `build-dev-tools` triggers** (`^main$` GitHub push, each under its
        own builder SA with zero Cloud Run/deploy or `serviceAccountUser` rights): `build-prod`
        builds only the production image, runs `STY-118`'s image security proofs, and exits
        with `options.requestedVerifyOption: VERIFIED` so Cloud Build pushes the immutable
        digest with canonical GitHub push SLSA v1.0 provenance into an `--immutable-tags`
        Artifact Registry repository writable only by `dev-prod-builder`; `build-dev-tools`
        publishes the `dev` tools image separately into its own immutable `dev`-only repo.
     2. **`deploy-dev` stage** (`dev-app-deployer` SA holding `roles/artifactregistry.reader`
        only — never `artifactregistry.writer` — plus Cloud Run update rights on `dev`,
        provenance read access and `roles/iam.serviceAccountUser` on `dev-runtime` SA
        alone): woken through the bootstrap's relay of Cloud Build's `cloud-builds`
        topic (`DEF-047`; filtered to `status == SUCCESS` on upstream trigger names), re-reads `infra-apply`, `policy-check`, `build-prod` and
        `build-dev-tools` directly from the Cloud Build API for the same `COMMIT_SHA`
        (deploying only the newest `^main$` descendant commit, exiting superseded
        otherwise), verifies each digest's SLSA v1.0 DSSE signature against a verifying
        public key pinned in the repository (never resolved from the envelope's `keyid`)
        and asserts repository, `refs/heads/main`, repo-tracked build config path,
        `triggerUri`, substitution allow-list and matching `gitCommit` from that same
        verified payload (`STY-119` D18, D21, D27), updates `dev` via
        `gcloud run services update --container=… --image=…` (`STY-119` D22), and runs an
        IAP smoke check (`STY-119` D28). In `pre-prod` and `prod`, the deployer's
        `serviceAccountUser` covers the API runtime, public-mode runtime and migration SAs
        only, never the platform or purge SAs, and the `api:migrate` Cloud Run job runs before traffic
        shifts.
   - **Service accounts and database logins**: the API runtime, public-mode runtime,
     migration, platform and purge SAs are user-managed SAs whose IAM database logins are
     each granted exactly one of `bootstrap.sql`'s no-login caller roles (`roadmaps_app`,
     `roadmaps_site_reader`, `roadmaps_migrator`, `roadmaps_platform`, `roadmaps_purge`;
     `STY-157`); the SAs are not the roles.
   - **Trust-preserving promotion with independent GCP approval gates**: `pre-prod` and
     `prod` never trust a Cloud Deploy pipeline hosted in lower-trust `dev` (they use
     per-project triggers or a dedicated higher-trust release project, which can also host
     the `pre-prod`/`prod` builder and Artifact Registry to remove `dev` from the `prod`
     build trust chain).
   - **Provenance verified by a step of our own**: neither Binary Authorization on Cloud
     Run (attestor rules only) nor `slsa-verifier` (archived, and source/builder only for
     Cloud Build) checks the ref or build config, so a verification step in the
     higher-trust project verifies the SLSA v1.0 DSSE signature against a verifying public
     key pinned in the repository (never resolved from the envelope's `keyid`), then
     asserts from that same verified payload `buildConfigSource.repository`, `ref`
     (`refs/heads/main`) and `path` (the repo-tracked `cloudbuild.yaml`, so an inline build
     config is refused), `triggerUri`, an allow-list of substitutions and that the commit
     is an ancestor of `main`; Binary Authorization, if used, enforces a custom attestor
     that only this step signs.
   - **An independent approval gate before every environment holding real data**, `pre-prod`
     included and in every promotion topology: the approver is the owner (`STY-121` D1),
     approving only from a Google account no agent session can reach (`STY-121` D2); no
     credential an agent session can reach (`STY-087` D9: agent sessions hold the ruleset
     bypass credential) can cause, approve
     or grant itself a deploy or IAM change on a real-data project (approver, trigger- or
     target-edit, project IAM admin or owner, token-creator or `actAs` on any deploy,
     runtime, migration or infra-apply SA, direct Cloud Run deploy, or requesting and
     approving its own just-in-time grant); and any change to an approval setting or its
     IAM raises an alert.
   - **The GitHub connection's token** (Cloud Build 2nd gen in `europe-west2`; 1st gen
     rejected, ADR-021 _STY-119 amendments_): the console/`gcloud` browser flow is tested
     once at bootstrap as a robot account and adopted only if its App-issued token is
     narrower than a classic `repo` PAT, expiring and self-refreshing, and keeps working
     after revoking project-wide `secretmanager.admin` to per-secret `secretAccessor` (plus
     `secretVersionAdder` only if refresh needs it; returning to the owner if non-expiring);
     otherwise the programmatic flow stores a classic personal access token (`repo`,
     `read:user`, `read:org`; Cloud Build does not take fine-grained tokens) with an expiry
     and rotation runbook (`STY-119` D14). Either way, the robot account holds at most
     `Read` after linking (testing no explicit collaborator role on this public repo at
     bootstrap; anything higher returns to the owner as a named residual risk, since an
     Admin could edit the ruleset), is never a ruleset bypass actor and is on no other
     repository (`STY-119` D15); custody of its password, 2FA and recovery is named; the
     token value is created out of band, never in Terraform state (for `dev`, the outcome
     of `STY-119` D14's test and D15's check is recorded in DHCW's private governance
     record, `STY-126` D8); Google-managed encryption is used (no CMEK anywhere,
     `STY-119` D16); `gcp-sa-cloudbuild` holds only per-secret
     `roles/secretmanager.secretAccessor` (plus `secretVersionAdder` only if browser refresh
     needs it); where DHCW permits deny policies, DHCW's organisation administrators apply a
     project-level IAM Deny policy blocking `secretmanager.googleapis.com/versions.access`
     (and `accessReadWriteToken` if accepted) for everyone else (`STY-119` D17); and Secret
     Manager + Cloud Build Data Access audit logs plus bootstrap-owned log-match guard
     alerts catch allowed and denied secret reads outside Cloud Build, Cloud Build
     token-access calls, secret IAM changes, deny-policy changes and failed `policy-check`
     runs (`STY-119` D26, D30), and any service account key created (`STY-126` D3).
   - **Zero service account keys**: every identity is an explicit user-managed Service
     Account inside its own project (F2), and
     `constraints/iam.managed.disableServiceAccountKeyCreation` (`DEF-077`) plus UK-only
     `constraints/gcp.resourceLocations` (and, in `dev`,
     `constraints/run.managed.requireInvokerIam`) are enforced in every environment,
     whatever is inherited: each set by DHCW's organisation-policy administrators as a
     recorded runbook step, since setting one needs an organisation-level role no project
     identity holds, and each stack reads the effective policy and fails closed when it is
     not enforced, with an alert on any organisation-policy change for the project. The
     owner may waive one for `dev` alone, recorded privately with its compensating
     controls (`STY-126` D3); `pre-prod` and `prod` waive none. Keys are checked as well
     as blocked: `policy-check` fails on any user-managed key in `dev`, and creating one
     alerts.
3. **Terraform infrastructure as code (`infra/`)** (F2, F3):
   - Reusable Terraform modules under `infra/modules/` with per-environment root stacks
     (`infra/envs/dev/`, later `pre-prod/` and `prod/`) and a minimal bootstrap root
     (`infra/bootstrap/` for `dev`, `infra/bootstrap-env/` for the others, run
     interactively via authenticated `gcloud` /
     Cloud Shell) that enables required APIs and creates the versioned, uniform-access
     `europe-west2` GCS Terraform state bucket and initial user-managed service accounts.
   - **Bounded `terraform apply` on real-data projects** (`STY-265`, `STY-121`): apply runs
     through a dedicated infra-apply SA reached only by a just-in-time or two-person grant,
     from a commit on `main` with a reviewed saved plan (or in Cloud Build behind the same
     approval gate as promotion), never from a local working tree under a standing personal
     credential; the runbook names who can read and write each state bucket, no secret value
     enters state, and IAM policy changes raise an alert — or the owner records the residual
     risk as accepted.
   - **Public-repo hygiene**: this repository is public; project IDs, project numbers,
     billing IDs, internal domains/customer IDs and OAuth client IDs are passed via
     untracked `.tfvars` or Cloud Build trigger substitutions / Secret Manager, never
     hardcoded in committed Terraform or docs.
4. **Container image, static serving and production server** (`STY-118`, F5):
   - Multi-stage minimal non-root image carrying both the API and the editor's production
     build (ADR-020), scanned with SBOM and build provenance attested; base images and Cloud
     Build step images pinned by digest and Terraform providers by a committed lock file,
     each with a 7-day update cooldown, as ADR-007 pins GitHub Actions (Cloud Build step
     images live with versioned tags and digests in `infra/cloudbuild/step-images.compose.yaml`
     for Dependabot `docker-compose`, kept in lockstep with `infra/cloudbuild/*.yaml` and
     `infra/bootstrap/`'s inline `policy-check` config by CI, `STY-119` D31, D32).
   - Installs without `[dependency-groups].dev`, excludes `apps/api/tools/`, proves
     `import faker`, `import tools.seed` and `import tools.mock_oidc` fail in the built
     image, and runs ADR-018's test proving the image refuses any non-HTTPS or loopback
     issuer and the local mock provider whenever `K_SERVICE`, `CLOUD_RUN_JOB` or
     `CLOUD_RUN_WORKER_POOL` is set with `ROADMAPS_ENV` other than `dev` (handed over from
     `STY-093` and `STY-106`; `dev`'s narrower rules are `STY-124` S1 / archived
     `STY-119` S7).
   - Production ASGI server and static serving (`STY-118` D2–D11, with runtime provider
     discovery split to `STY-123` per `STY-118` D12): two serving modes
     (`ROADMAPS_SERVE_MODE=editor|public`, two separate Cloud Run services behind the load
     balancer); exact `STATIC_ROUTES` + one `/assets` `StaticFiles` `Mount` preserving
     ADR-019's `verify_app_routes` invariant; runtime provider discovery via
     `GET /api/v1/auth/providers` (`STY-123`); four-tier endpoint-identity headers and caching (strict
     document CSP, report-only Trusted Types tracked to enforcement by `CHO-069`,
     `frame-ancestors 'none'`, HSTS kept at `max-age=31536000` without
     `includeSubDomains`/`preload` (`STY-120` D4, `ADR-020`),
     COOP, Referrer-Policy, Permissions-Policy); pinned `uvicorn` (`h11`, `ws="none"`,
     `workers=1`) relying on GFE/LB for malformed HTTP `400` with explicit `httpHeaders`
     `Host` on Cloud Run probes (`STY-090` S5) and allow-listed JSON logging (`STY-090` S7).

### The edge (`STY-254`–`STY-258` and `STY-264`, superseding `STY-120`)

- **First proven on `pre-prod`** (ADR-021, `STY-120` D1, D16): `STY-254`–`STY-258` and
  `STY-264` deliver the API's direct Private-IP Cloud SQL IAM auth, `infra/bootstrap-env/`,
  the `pre-prod` environment stack (holding zero real data and zero invitations),
  `infra/modules/edge/`, and live edge proof on `pre-prod`; `STY-265` and `STY-266` add
  `pre-prod`'s promotion and real-data hardening, and `STY-121` adds `prod`. `dev` keeps no
  load balancer.
- **The editor's custom domain**, with IPv4-only global static IP (`A` records, `STY-120`
  D4, D6), Certificate Manager DNS-01 Google-managed certificates, TLS 1.2 or later under
  a modern NCSC-aligned SSL policy, HTTP redirected to HTTPS, and HSTS (`max-age=31536000`,
  omitting `includeSubDomains` and `preload` on the shared parent registrable domain;
  `STY-120` D4, `ADR-020`). Delegated Cloud DNS zones with explicit CAA records (`STY-240`
  D1, D2); DNSSEC signing deferred until a parent `DS` chain of trust is available
  (`STY-240` D4, owner-accepted).
- **The services and the load balancer** ADR-020 describes: two separate single-container
  Cloud Run services (`roadmaps` in `editor` mode and `roadmaps-public` in `public` mode)
  behind the load balancer, whose URL map routes only the named editor and public-read
  hosts, sends unknown hosts to a separate `deny` backend service with Cloud Armor
  `deny(404)`, blocks `/health` and `/ready` via decoded-path `deny(404)` ahead of rate
  limits, and disables `*.run.app` addresses (`default_uri_disabled = true`, `STY-120` D5,
  D10). **The public read's host** sits behind Cloud CDN (`USE_ORIGIN_HEADERS`, existing
  `Cache-Control: public, max-age=300`, `serve_while_stale = 0`, query strings excluded
  from cache key, no `ETag`, no runtime API `invalidateCache`; manual operator
  `gcloud compute url-maps invalidate-cdn-cache` documented for emergency redaction,
  `STY-120` D7).
- **Cloud Armor & restricted request logs**: decoded-path (`request.path.urlDecode()`)
  per-`IP` (`enforce_on_key = "IP"`) `throttle` rate limits on the editor's sign-in start,
  callback and invitation-lookup routes plus a global ceiling, and per-`IP` origin rate
  limits on the public-read host (evaluating on CDN cache misses, accepted in `STY-120`
  D15), with concrete thresholds strictly in untracked private config; OWASP ASVS / API
  Security Top 10 / NCSC TLS mapped without preconfigured ModSecurity WAF rules
  (emergency virtual-patch hook documented in the runbook, `STY-120` D12). Both Load
  Balancer request logs and Cloud Run `run.googleapis.com/requests` logs route to a single
  restricted `europe-west2` log bucket excluded from `_Default` (30-day unlocked retention
  in `STY-257`; final retention reconsidered in `STY-267`, `STY-120` D14).
- **Cloud Run ingress & backend auth**: `invoker_iam_disabled = true`,
  `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER`, `default_uri_disabled = true`, and
  project-enforced `constraints/run.allowedIngress` = `internal-and-cloud-load-balancing`
  (`STY-120` D5); capped instance count; budget alerts.
- **Egress** (`STY-120` D13): `roadmaps-public` and `api:migrate` run on their own `/26`+
  subnet with Direct VPC Egress `ALL_TRAFFIC`, no Cloud NAT, Private Google Access OFF and
  a VPC firewall permitting only `tcp:5432` to the Cloud SQL PSA range (zero internet
  egress); `roadmaps` (editor) runs on `PRIVATE_RANGES_ONLY` with unrestricted outbound
  internet egress accepted as a named residual risk (mitigated by `EndpointPin` in code;
  Cloud NGFW Standard FQDN rules + Cloud NAT revisited before any environment holds real
  data or Entra is added, in `STY-265` for `pre-prod`).

### Identity providers (`STY-256`/`STY-258`, `STY-121` and EPC-028)

- **The Google OAuth client for sign-in**, Internal to DHCW's Workspace and separate from
  ADR-003's Sheets client; redirect URIs only for real environments, never `localhost` in
  production; client secret in Secret Manager (`user_managed` replication exclusively in
  `europe-west2`, created out of band, never in Terraform state), with per-secret IAM read
  access for the editor API's runtime SA only, rotation documented and Secret Manager Data
  Access audit logs on (`pre-prod`'s secret declared in `STY-256` and filled in `STY-258` once Phase
  1 §7 is recorded, `STY-120` D8; `prod`'s in `STY-121`; first real staff sign-in proven
  in `STY-269`).
- **The Entra app registration in the NHS Wales directory** (Phase 2, after EPC-028 spike),
  single-tenant, admitting any valid user (no group assignment or app-specific Conditional
  Access, ADR-018); federated credential or certificate in place of a client secret;
  redirect URIs only for real environments; authentication context once ADR-018 is amended
  for step-up.

### The database and secrets (`STY-254`–`STY-258`, `STY-264` and `STY-121`)

`dev` holds no Cloud SQL (`STY-119` D7); `pre-prod` is the first environment with it.

- **Cloud SQL for PostgreSQL 18 on a private IP only** (`europe-west2`, F3), explicit
  `edition = "ENTERPRISE"`, smallest dedicated core (`db-custom-1-3840`, `ZONAL` in
  `STY-256`, PITR in `STY-266`; HA for `prod` only, in `STY-121`; `STY-120` D9),
  `ENCRYPTED_ONLY` SSL with per-instance
  `GOOGLE_MANAGED_INTERNAL_CA` mounted via Secret Manager volume, `DISALLOW_DATA_API` by
  default, and IAM database authentication over direct Private-IP TCP with `psycopg` 3 +
  `sslmode=verify-ca` + GCE metadata-server OAuth2 tokens (preserving `ADR-017` `CHO-049`
  libpq TCP deadlines without a sidecar or Unix-socket proxy connector, `STY-120` D10).
  Separate user-managed service accounts for migration, API runtime, public-mode runtime,
  platform jobs and retention purges each hold `roles/cloudsql.instanceUser` and one
  no-login caller role (`roadmaps_migrator`, `roadmaps_app`, `roadmaps_site_reader`,
  `roadmaps_platform`, `roadmaps_purge`; `STY-157`), never `cloudsqlsuperuser` (which
  `/ready` refuses).
- **Bootstrap and migrations** (`STY-091` D3, D11, D24, D26, D30; `STY-103` D6, D7;
  `STY-120` D11): run `bootstrap.sql` passwordlessly via Cloud SQL Data API
  (IAM sign-in) as a temporary operator `CLOUD_IAM_USER` granted
  `cloudsqlsuperuser` (whose holder and audit trail are documented in the runbook;
  `SET ROLE cloudsqlsuperuser`, granting caller roles within that session before removing
  the temporary user and disabling Data API; ephemeral rotated `postgres` password or
  IAP-tunnelled private VM only as fallback) to create the roles, definer owner roles,
  memberships and database ownership, and again before any migration that grants to a new
  role (revision `0015` grants to `roadmaps_site_reader`, `STY-157`; `STY-166`'s migration
  grants to `roadmaps_scratch_definer`). Each deploy runs the permanent `api:migrate`
  Cloud Run Job as the migration IAM login before the new revision takes traffic, while
  the old revision keeps serving; `/ready` is the service's startup probe (`timeout=3s`,
  `period=5s`, `failure_threshold=48`).
- **Backups and restore drill** (`STY-266` for `pre-prod`, `STY-121` for `prod`):
  point-in-time recovery in every environment holding real data, backups verified in UK
  location (ADR-015), Data Access audit logs on, request-log access restricted (callback
  URLs carry OIDC codes), Google-managed encryption (no CMEK across any environment,
  `STY-119` D16 / `STY-121` D4), and a restore drill run and recorded before go-live and
  after backup changes.

### Operations (`STY-267`–`STY-269` for `pre-prod`, `STY-122` for `prod`)

- **Hosted tracing and metrics** (`STY-122` for both; `STY-100` D5, D6, D11, D15): trace
  destination, sampling, whether to trust the load balancer's trace header, allow-listed
  span attributes, retention and OpenTelemetry collector second-layer redaction.
- **Platform jobs** (ADR-019): one-command Cloud Run Jobs whose start rights are limited to
  named principals granted just in time (Privileged Access Manager or two-person IAM grant
  procedure), never standing; Cloud Run Data Access audit logs enabled and exported with
  Admin Activity logs to a 2-year retention-locked log bucket so `platform_audit_log`'s
  `execution_id` joins to the invoking IAM principal (demonstrated on a real job before
  real data); alert on any change to a job definition; written break-glass procedure.
- **Scheduled jobs**: Cloud Scheduler starts the API's retention purge jobs (transactions,
  sessions, invitations, ADR-018) and scratch expiry (ADR-015) under the purge SA.
- **Security alerting & assurance**: alerts on bursts of refused sign-ins, cross-tenant or
  policy refusals, mass session revocations, any `platform_audit_log` entry, any
  `platform.refused` event from a platform operator job (`STY-268` D3), Cloud Armor
  denials and 429 spikes, sent to the owner and a second person in `pre-prod` first
  (`STY-268` D2) and to DHCW security monitoring in `STY-122`; `security.txt` and
  vulnerability reporting route; mail authentication (SPF, DKIM, DMARC) if email invitations
  are added later; cyber security & IG sign-off and independent pen test before switch-over.

## Shared assumptions and contracts

### Public-repository infrastructure hygiene

- Because this repository is public, committed files under `infra/`, `docs/` and CI/build
  configs must never contain internal GCP project IDs or numbers, folder IDs, billing
  account IDs, cost codes, Google Workspace customer IDs, internal service account emails
  from other DHCW projects, personal staff emails/IDs, OAuth client secrets, internal
  WAF/rate-limit thresholds, or inventories of unset org-wide GCP policies and live project
  enabled APIs (`docs/analysis/identity-threat-model.md`); the APIs the design needs, which
  Terraform declares in `infra/` anyway, are not such an inventory.
- Environment-specific GCP identifiers are supplied at deploy time via Cloud Build trigger
  substitutions, Secret Manager or untracked operator `.tfvars` files.
- A Cloud Build GitHub trigger reports its project ID and trigger name (and build logs, if
  enabled) on GitHub's checks, which are public here, and enabling that data sharing
  cannot be undone: the owner accepted it for `dev` (`STY-119` D6), triggers keep neutral
  names and build logs are never sent; a GitHub-connected tag or release trigger would
  publish that project's ID too, so `pre-prod` uses a webhook (`STY-265` D2) and `STY-121`
  settles `prod`'s.

### Precondition for hosted deployments and cyber sign-off

- **Phase 1 (Google Workspace)** (`ADR-018` _EPC-024 amendments_, `STY-102` D4, D8, D10,
  D11): no hosted deployment of the API in any environment (non-production included,
  except the isolated fake-data `dev` project, ADR-018 _EPC-023 amendments_, `STY-119` D3),
  and no Google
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

| ID      | Story                                                                                                                                                                                                                                                            | Area                                     | Depends on                                                                                                             | State        |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------ |
| STY-123 | [Runtime sign-in provider discovery for the API-mode editor](../_archive/EPC-023-hosting-and-infrastructure-security/STY-123-runtime-sign-in-provider-discovery.md)                                                                                              | API + Features/UI + i18n (en + cy) + E2E | `STY-106`, `STY-109`, `STY-117`                                                                                        | ✅           |
| STY-118 | [Production container image and API static serving for editor and public hosts](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md)                                                            | API + Editor + CI/CD                     | `STY-106`, `STY-109`, `STY-117`, `STY-123`                                                                             | ✅           |
| STY-119 | [Terraform foundation and Cloud Build deployment pipeline for the dev environment](../_archive/EPC-023-hosting-and-infrastructure-security/STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md)                                                         | Infrastructure + CI/CD + API             | `STY-118`                                                                                                              | ✗ Superseded |
| STY-124 | [`dev` API mode, hosted mock OIDC, IAP-stripping ingress proxy and `dev` tools image](../_archive/EPC-023-hosting-and-infrastructure-security/STY-124-dev-api-mode-hosted-mock-oidc-ingress-proxy-and-tools-image.md)                                            | API + CI/CD                              | `STY-118`                                                                                                              | ✅           |
| STY-125 | [Terraform foundation, Cloud Build `dev` pipeline definitions, Terraform CI and hosting runbook](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md)                                        | Infrastructure + CI/CD + Docs            | `STY-118`, `STY-124`                                                                                                   | ✅           |
| STY-126 | [Live `dev` GCP bootstrap, SLSA verifying-key pinning and end-to-end deployment proof](../_archive/EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)                                        | Infrastructure + CI/CD + Docs            | `STY-125`                                                                                                              | ✅           |
| STY-162 | [Bootstrap GCS-pinned `policy-check`, multi-level IAP guard and audit alert](../_archive/EPC-023-hosting-and-infrastructure-security/STY-162-bootstrap-gcs-policy-check-multi-level-iap-guard-and-audit-alert.md)                                                | Infrastructure + CI/CD + Docs            | `STY-125`, `STY-126`                                                                                                   | ✅           |
| STY-163 | [Public-mode `dev-seed` sidecar, cookie-stripping `dev_ingress` and Docker stack proof](../_archive/EPC-023-hosting-and-infrastructure-security/STY-163-public-mode-dev-tools-seed-sidecar-and-docker-stack-proof.md)                                            | API + CI/CD                              | `STY-124`, `STY-161`                                                                                                   | ✅           |
| STY-159 | [Scale-to-zero `dev` public-read service (`roadmaps-public`)](../_archive/EPC-023-hosting-and-infrastructure-security/STY-159-dev-scale-to-zero-public-read-service-and-public-site-hosting.md)                                                                  | Infrastructure + CI/CD + Docs            | `STY-125`, `STY-126`, `STY-161`, `STY-162`, `STY-163`                                                                  | ✅           |
| STY-240 | [Delegated Cloud DNS zones and CAA records for `prod` and `pre-prod`](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md)                                                                        | Infrastructure + CI/CD + Docs            | `STY-125`                                                                                                              | ✅           |
| STY-120 | [Custom domain, HTTPS load balancer, Cloud Armor rate limits and public-read CDN](../_archive/EPC-023-hosting-and-infrastructure-security/STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md)                                                     | Infrastructure                           | `STY-125`, `STY-126`, `STY-240`                                                                                        | ✗ Superseded |
| STY-254 | [Direct private-IP Cloud SQL IAM authentication, `bootstrap.sql` runner exemption and HSTS cleanup](../_archive/EPC-023-hosting-and-infrastructure-security/STY-254-direct-private-ip-cloud-sql-iam-auth-bootstrap-exemption-and-hsts-cleanup.md)                | API                                      | —                                                                                                                      | ✅           |
| STY-255 | [Reusable non-`dev` project bootstrap, per-environment org policies and `pre-prod` Artifact Registry](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md)                      | Infrastructure + CI/CD + Docs            | `STY-125`, `STY-240`                                                                                                   | ✅           |
| STY-256 | [`pre-prod` foundation Terraform — VPC, private Cloud SQL, Cloud Run services, migration job and OAuth secret](../_archive/EPC-023-hosting-and-infrastructure-security/STY-256-pre-prod-foundation-terraform-vpc-cloud-sql-cloud-run-migrate-and-oauth.md)       | Infrastructure + CI/CD + Docs            | `STY-254`, `STY-255`                                                                                                   | ✅           |
| STY-257 | [Reusable edge Terraform module — HTTPS load balancer, DNS-01 TLS, Cloud Armor, CDN and restricted request logs](../_archive/EPC-023-hosting-and-infrastructure-security/STY-257-reusable-edge-module-https-lb-dns01-tls-cloud-armor-cdn-and-restricted-logs.md) | Infrastructure + CI/CD + Docs            | `STY-256`                                                                                                              | ✅           |
| STY-264 | [Live `pre-prod` foundation, database roles and clean baseline backup](STY-264-live-pre-prod-foundation-database-roles-and-clean-baseline.md)                                                                                                                    | Infrastructure + CI/CD + Docs            | `STY-126`, `STY-254`–`STY-256`, `DEF-077`                                                                              |              |
| STY-258 | [Live `pre-prod` application: provenance-verified digest copy, migration and end-to-end edge proof](STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md)                                                                                    | Infrastructure + CI/CD + Docs            | `STY-126`, `STY-254`–`STY-257`, `STY-259`, `STY-263`, `STY-264`                                                        |              |
| STY-260 | [`pre-prod` platform operator Cloud Run Jobs Terraform and `audit-logs` bucket](../_archive/EPC-023-hosting-and-infrastructure-security/STY-260-pre-prod-platform-operator-cloud-run-jobs-terraform-and-wrapper.md)                                              | Infrastructure + CI/CD + Docs            | `STY-254`, `STY-256`, `STY-257`, `STY-104`, `STY-263`, `STY-259`                                                       | ✅           |
| STY-270 | [Platform operator Cloud Run Job Python wrapper and invocation runbook](STY-270-platform-operator-cloud-run-job-python-wrapper.md)                                                                                                                               | Infrastructure + CI/CD + Docs            | `STY-104`, `STY-263`, `STY-259`                                                                                        |              |
| STY-261 | [Live `pre-prod` platform CLI proof, CDN `200` proof and clean baseline reset](STY-261-live-pre-prod-platform-cli-cdn-proof-and-clean-reset.md)                                                                                                                  | Infrastructure + CI/CD + Docs            | `STY-258`, `STY-260`, `STY-270`                                                                                        |              |
| STY-265 | [`pre-prod` change control and owner-approved promotion](STY-265-pre-prod-change-control-and-approved-promotion.md)                                                                                                                                              | Infrastructure + CI/CD + Docs            | `STY-240`, `STY-255`, `STY-258`, `STY-261`                                                                             |              |
| STY-266 | [`pre-prod` backups, point-in-time recovery and restore drill](STY-266-pre-prod-backups-recovery-and-restore-drill.md)                                                                                                                                           | Infrastructure + Docs                    | `STY-256`, `STY-264`, `STY-261`                                                                                        |              |
| STY-267 | [`pre-prod` retention purges and locked audit export](STY-267-pre-prod-retention-purges-and-locked-audit-export.md)                                                                                                                                              | Infrastructure + API + Docs              | `STY-257`, `STY-260`, `STY-261`                                                                                        |              |
| STY-268 | [`pre-prod` security alerts and operator start rights](STY-268-pre-prod-security-alerts-and-operator-start-rights.md)                                                                                                                                            | Infrastructure + Docs                    | `STY-260`, `STY-270`, `STY-261`, `STY-265`, `STY-267`                                                                  |              |
| STY-269 | [First live Google sign-in, to a temporary `pre-prod` test tenant](STY-269-first-live-google-sign-in-to-a-pre-prod-test-tenant.md)                                                                                                                               | Infrastructure + API + Editor + Docs     | `STY-261`, `STY-265`–`STY-268`                                                                                         |              |
| STY-121 | [Prod environment with Cloud Deploy promotion and Google Workspace OIDC](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md)                                                                                                                 | Infrastructure + CI/CD                   | `STY-125`, `STY-126`, `STY-240`, `STY-254`–`STY-258`, `STY-264`–`STY-266`                                              |              |
| STY-122 | [Platform operator Cloud Run Jobs, scheduled purge jobs, audit log export and security alerting](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md)                                                                                   | Infrastructure + API                     | `STY-104`, `STY-263`, `STY-259`, `STY-260`, `STY-270`, `STY-261`, `STY-125`, `STY-126`, `STY-121`, `STY-267`–`STY-269` |              |
| CHO-069 | [Enforce Trusted Types on the editor document once signed-in trials run clean](../chores/CHO-069-enforce-trusted-types-after-pre-prod-trial.md)                                                                                                                  | API + E2E                                | `STY-118`, `STY-126`, `STY-122`, `CHO-070`                                                                             |              |
| CHO-115 | [`policy-check` allow-lists all non-service-account project IAM bindings in `pre-prod` and `prod`](../chores/CHO-115-policy-check-allow-lists-all-human-project-iam-bindings.md)                                                                                 | Infrastructure + Docs                    | `STY-121`                                                                                                              |              |
| CHO-145 | [Request logs leave `_Default` only once their own bucket takes them](../chores/CHO-145-request-logs-leave-default-only-once-their-bucket-takes-them.md)                                                                                                         | Infrastructure                           | —                                                                                                                      |              |

## Sequencing

```mermaid
flowchart LR
  S123["STY-123: Runtime provider discovery"] --> S118["STY-118: Container image & static serving"]
  S118 --> S124["STY-124: dev API mode, ingress & tools image"]
  S118 --> S125["STY-125: Terraform, Cloud Build & CI"]
  S124 --> S125
  S125 --> S126["STY-126: Live dev bootstrap & proofs"]
  S126 --> S162["STY-162: Bootstrap GCS policy-check & IAP guard"]
  S124 --> S163["STY-163: Public dev-seed, dev_ingress & Docker proof"]
  S162 --> S159["STY-159: dev public-read service (roadmaps-public)"]
  S163 --> S159
  S125 --> S240["STY-240: Delegated Cloud DNS zones (prod & pre-prod)"]
  S125 --> S255["STY-255: Reusable non-dev bootstrap & org policies"]
  S240 --> S255
  S254["STY-254: Direct Cloud SQL IAM auth & bootstrap exemption"] --> S256["STY-256: pre-prod foundation Terraform"]
  S255 --> S256
  S256 --> S257["STY-257: Reusable edge module & restricted logs"]
  S259["STY-104, STY-263, STY-259 (EPC-024): Platform operator CLIs"] --> S260["STY-260: pre-prod platform jobs Terraform & audit-logs bucket"]
  S259 --> S270["STY-270: Platform operator Python wrapper"]
  S257 --> S260
  S126 --> S264["STY-264: Live pre-prod foundation & clean baseline"]
  S256 --> S264
  D077["DEF-077: Managed key & expanded UK org-policy check"] --> S264
  S264 --> S258["STY-258: Live pre-prod application & edge proof"]
  S257 --> S258
  S259 --> S258
  S258 --> S261["STY-261: Live pre-prod CLI, CDN 200 & reset proof"]
  S260 --> S261
  S270 --> S261
  S270 --> S268
  S270 --> S122
  S240 --> S121
  S126 --> S121["STY-121: prod, Cloud Deploy & Google OIDC"]
  S240 --> S265["STY-265: pre-prod change control & approved promotion"]
  S255 --> S265
  S258 --> S265
  S261 --> S265
  S261 --> S266["STY-266: pre-prod backups & restore drill"]
  S261 --> S267["STY-267: pre-prod purges & locked export"]
  S261 --> S268["STY-268: pre-prod alerts & start rights"]
  S265 --> S268
  S265 --> S269["STY-269: First Google sign-in, pre-prod test tenant"]
  S266 --> S269
  S267 --> S268
  S267 --> S269
  S268 --> S269
  S265 --> S121
  S266 --> S121
  S121 --> S122["STY-122: prod jobs, purges, export & alerting; dhcw tenant"]
  S269 --> S122
  S121 --> C115["CHO-115: Non-service-account IAM allow-list in pre-prod & prod"]
  S122 --> C069["CHO-069: Enforce Trusted Types"]
```

- **`STY-123` first**: lands `GET /api/v1/auth/providers` and deletes build-time
  `VITE_AUTH_PROVIDER` in the editor (split from `STY-118` S6 so one immutable bundle
  serves every environment; depends on already-delivered `STY-106`, `STY-109` and
  `STY-117`).
- **`STY-118` next**: builds and proves the production container image and same-origin
  static serving locally and in GitHub Actions CI before any GCP resources are provisioned.
- **`STY-124` -> `STY-125` -> `STY-126` (superseding `STY-119`)**:
  - **`STY-124`** delivers `ROADMAPS_ENV=dev`, discovery origin pinning, hosted
    `mock_oidc`, `dev_start`, the IAP-stripping `dev_ingress` proxy and the `dev` tools
    image locally and in CI with zero GCP dependencies.
  - **`STY-125`** creates the reusable Terraform modules (`infra/`), Cloud Build `dev`
    pipeline definitions (failing closed on an unpinned SLSA key until `STY-126`), GitHub
    Actions Terraform/infra CI checks and bootstrap runbook without touching live GCP.
  - **`STY-126`** runs the operator-assisted `dev` bootstrap, pins the observed SLSA
    verifying key that signs `europe-west2`'s builds, calibrates memory/probes (`STY-118`
    D2), and proves the IAP-gated ephemeral `dev` environment end to end; `dev` may deploy
    before Phase 1 sign-off (`STY-119` D3).
- **`STY-162`, `STY-163` and `STY-159` for the `dev` public-read service**:
  - **`STY-162`** (after `STY-126`, with no dependency on `EPC-028`)
    moves `policy_check.py` to a bootstrap-owned GCS object verified by inline `filesha256`,
    makes `policy-check` multi-service-ready (starting with `["roadmaps"]`), sets project-level
    IAP `allow_http_options = false` with 4-level `getSettings` verification, enables
    `iap.googleapis.com` `["DATA_WRITE"]` audit logging and adds the 7th guard alert on
    `UpdateIapSettings`.
  - **`STY-163`** (after `STY-124` and `EPC-028`'s `STY-161`) adds the `dev-seed` minimal
    `/health` sidecar (no `mock_oidc`), cookie-stripping public `dev_ingress` and Docker proof
    of both editor and public `dev` stacks (`verify-dev-stack.sh`).
  - **`STY-159`** (after `STY-161`, `STY-162` and `STY-163`) adds the second IAP-gated
    scale-to-zero `dev` Cloud Run service (`roadmaps-public`) running
    `ROADMAPS_SERVE_MODE=public` with per-service `containers/<service>.json`, switches `policy-check` to
    `["roadmaps", "roadmaps-public"]` and updates `deploy-dev` for both services (no static
    public site in `dev`; CI proves the API-built site in `STY-158`); holds fake data only, so
    it does not wait on `STY-120` or Phase 1 cyber sign-off.
- **`STY-240` ahead of `STY-254`–`STY-258`**: provisions the delegated `prod` root Cloud
  DNS zone, its apex `CAA` records, and the child `NS` delegation to `pre-prod`'s Cloud
  DNS zone in a standalone `infra/dns/` stack (running zero API code) so `prod`'s four
  Google-assigned nameservers can be handed to DHCW's DNS team immediately while the rest
  of the edge work is grilled and built.
- **`STY-254`–`STY-258` and `STY-264` (superseding `STY-120`) provision and prove
  `pre-prod` and the reusable edge**:
  - **`STY-254`** (Done) delivers direct Private-IP Cloud SQL IAM token + verified-CA TLS support
    across the API, `migrate` and `purge`, adapts `bootstrap.sql`'s mutual-exclusivity
    check for `SET ROLE cloudsqlsuperuser`, and cleans up the stale HSTS comment (zero GCP
    dependencies; can run in parallel with `STY-255`).
  - **`STY-255`** (Done) adds the reusable non-`dev` bootstrap stack (`infra/bootstrap-env/`),
    splits `infra/org-policies.json` per environment (`run.allowedIngress` on
    `pre-prod`/`prod`; `run.managed.requireInvokerIam` on `dev`), and declares
    `pre-prod`'s `--immutable-tags` Artifact Registry.
  - **`STY-256`** (Done) adds `infra/envs/pre-prod/`'s VPC, two subnets, private-IP Cloud SQL
    PG18, updated single-container `cloud-run-service` module with ADR-018 checks and
    nullable apply-order image guards, `api:migrate` job, and OAuth secret shell + audit
    logs.
  - **`STY-257`** (Done) adds the reusable `infra/modules/edge/` module (IPv4 HTTPS LB,
    Certificate Manager DNS-01 + Cloud DNS records, decoded-path per-IP Cloud Armor
    throttles, Cloud CDN, restricted `europe-west2` bucket for LB + Cloud Run request logs)
    wired into `pre-prod`.
  - **`STY-264`** (after `STY-256` and `DEF-077`, needing neither the edge nor the
    platform CLIs) runs
    the first live `pre-prod` session: org-policy and `dig +trace` checks, the bootstrap
    and non-API foundation applies, passwordless IAM `bootstrap.sql` granting all five
    caller roles (`roadmaps_app`, `roadmaps_site_reader`, `roadmaps_migrator`,
    `roadmaps_platform`, `roadmaps_purge`), and the on-demand `europe-west2` clean-empty
    baseline backup.
  - **`STY-258`** (after `STY-257` and `STY-264`, also hard-depending on `EPC-024`'s
    `STY-259` and `STY-263`, transitively covering `STY-104` and `STY-262`) copies a
    provenance-verified digest containing all seven platform CLIs, wires the `pre-prod`
    OAuth client/secret (gated on owner's §7 Phase 1 sign-off), runs `api:migrate`, and
    runs end-to-end edge proofs (holding zero real data and zero invitations; the live
    `200` CDN proof moves to `STY-261`).
- **Every gate runs in an environment before it holds real data**: real data and DHCW Google
  Workspace sign-in need the custom domain, HTTPS Load Balancer and Cloud Armor (ADR-020),
  owner-recorded Phase 1 cyber security sign-off (`STY-102` §7), change control and recovery,
  and retention purges, security-event export and alerting (ADR-018). In `pre-prod` those are
  `STY-254`–`STY-258`, `STY-264` and `STY-265`–`STY-268`; in `prod`, `STY-121` and `STY-122`.
- **`STY-265`–`STY-269` bring `pre-prod`'s first real sign-in forward ahead of `prod`**
  (owner, 2026-12-23), split from `STY-121` and `STY-122` with every gate kept. All are
  `Placeholder`; their Terraform can be written beside `STY-260` and `STY-261`, except the
  parts that act on `STY-260`'s jobs and secret, and goes live after `STY-261`'s reset, on
  synthetic data only:
  - **`STY-265`** adds checked, owner-approved promotion, bounded `terraform apply`,
    `policy-check` and editor egress in `pre-prod`, and IAM and DNS controls in both projects.
  - **`STY-266`** adds backups, point-in-time recovery and a restore drill (no regional high
    availability).
  - **`STY-267`** adds scheduled purges, unread-secret clean-up and the 2-year locked export.
  - **`STY-268`** (after `STY-265` and `STY-267`) adds alerts to the owner and a second
    person, and time-limited or two-person start rights.
  - **`STY-269`** (after all four) proves the first real Google sign-in on a temporary test
    tenant, then resets `pre-prod` and retires the clean backup and reset role.
- **`STY-260`, `STY-270` and `STY-261` bring `pre-prod` platform jobs, Python wrapper, CDN
  `200` proof and clean reset forward ahead of `STY-121`**:
  - **`STY-260`** (✅ Done, depends on `STY-254`, `STY-256`, `STY-257` plus
    `EPC-024`'s `STY-104`, `STY-263` and `STY-259`) extracts the reusable
    `infra/modules/platform-operator/` Terraform module (seven single-command Cloud Run
    Jobs, dedicated subnet + `/30` route + `secretmanager.googleapis.com` private DNS,
    VPC default-route removal, Terraform-managed `/run/roadmaps/platform.json` mount,
    write-only `platform-operator-output` Secret Manager secret) and adds the dedicated
    restricted `audit-logs` bucket (`run.googleapis.com` `DATA_WRITE` + all Data Access
    logs) with zero live GCP apply.
  - **`STY-270`** (`Proposed`, depends on `STY-104`, `STY-263` and `STY-259`, deliverable
    in parallel with `STY-260`) adds the executable stdlib-only Python operator wrapper
    (`infra/scripts/run_platform_job.py`), direct-data unit tests, and operator invocation,
    recovery and raw `gcloud` runbook sections.
  - **`STY-261`** (`Placeholder`, depends on `STY-258`, `STY-260` and `STY-270`) proves the
    hosted platform CLI jobs live in `pre-prod` inside `STY-258`'s zero-real-data boundary
    on a disposable smoke tenant (pulling `STY-258`'s live `200` Cloud CDN cache-hit and
    `?x=1`/`?x=2` proof forward from `STY-122`), checks `RunJob` `--email` capture for the
    DPIA, and proves the `pre-prod`-only Cloud SQL clean-empty baseline reset (retired in
    `STY-269` once testing on the temporary tenant ends).
- **`STY-122` before real data in `prod` and production cut-over**: carries cross-epic hard
  dependencies on `STY-104`, `STY-263` and `STY-259`
  ([EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md), platform operator
  CLIs) plus `STY-260`, `STY-270`, `STY-261`, `STY-267`–`STY-269` and `STY-121`, and delivers `prod`'s
  platform jobs, start rights, purges, locked export and first real sign-in, hosted tracing,
  DHCW security alerting for both environments, and `pre-prod`'s real `dhcw` tenant with the
  live person-command proofs, ahead of
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)'s
  penetration test and switch-over.
- **`CHO-115` after `STY-121`** (`Needs grilling`): considers extending `policy-check` on
  `pre-prod` and `prod` (where project access is more stable and restricted than `dev`) so
  every project-level member other than `serviceAccount:` — regardless of role — must
  match an explicit entry in private `operator_bindings`, catching leftover temporary
  bootstrap roles and unexpected `projectIamAdmin`, `domain:` or `principalSet://` grants
  automatically.
- **`CHO-069` after `STY-122` and `CHO-070`**: promotes `STY-118`'s report-only Trusted
  Types header to enforcing once signed-in editor journeys run clean in `dev` (`STY-126`)
  and `pre-prod` (`STY-122`, whose `dhcw` tenant lasts, unlike `STY-269`'s test tenant),
  reusing [CHO-070](../_archive/chores/CHO-070-run-full-stack-e2e-against-the-production-image.md)'s
  containerised `ROADMAPS_ENV=test` full-stack harness (`CHO-069` D2).
- Can run alongside [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)–[EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md);
  external `NS` propagation (`STY-240`) and the `pre-prod`/`prod` organisation-policy
  preflight are complete (2026-12-23, answers held privately; `DEF-077`, Done,
  aligned `infra/org-policies.json` ahead of `STY-264`), while the Phase 2 Entra registration
  request continues in parallel because external approval carries its own lead time.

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

| ID                                                                                                               | Defect                                                                                             | Status |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------ |
| [DEF-047](../_archive/defects/DEF-047-cloud-build-refuses-the-pipelines-triggers-on-its-own-topic.md)            | Cloud Build refuses the pipeline's triggers on its own topic, so `dev` cannot be bootstrapped      | Done   |
| [DEF-048](../_archive/defects/DEF-048-dev-s-sidecars-listen-where-cloud-run-s-probes-cannot-reach.md)            | `dev`'s sidecars listen where Cloud Run's startup probes cannot reach, so `dev` never starts       | Done   |
| [DEF-049](../_archive/defects/DEF-049-an-iap-accessor-with-a-capital-letter-fails-policy-check.md)               | An IAP accessor with a capital letter fails `policy-check`, so `deploy-dev` stays closed           | Done   |
| [DEF-050](../_archive/defects/DEF-050-deploy-dev-cannot-update-dev-without-reading-its-postgresql-image.md)      | `deploy-dev` cannot update `dev`, since it cannot read `dev`'s PostgreSQL image                    | Done   |
| [DEF-051](../_archive/defects/DEF-051-deploy-dev-fails-with-a-traceback-not-a-reason-when-a-read-fails-early.md) | `deploy-dev` fails with a traceback, not a reason, when a read fails early                         | Done   |
| [DEF-054](../_archive/defects/DEF-054-infra-apply-fails-on-commit-guard-cleanup-and-probes-bucket-layout.md)     | `infra-apply` fails on `commit-guard` temp-dir cleanup and probes bucket layout                    | Done   |
| [DEF-077](../_archive/defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md) | `infra/org-policies.json` rejects managed key-creation and expanded UK location effective policies | Done   |

## Related

- [Identity threat model](../../analysis/identity-threat-model.md)
- [Identity and authorisation analysis](../../analysis/identity-and-authorisation.md)
- [EPC-022](../_archive/EPC-022-monorepo-and-backend-foundation/README.md),
  [EPC-024](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
  [EPC-025](../EPC-025-tenant-members-and-invitations/README.md),
  [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md),
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)
- [ADR-021](../../adr/ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md),
  [ADR-018](../../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-016](../../adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-007](../../adr/ADR-007-github-pages-deployment.md)
