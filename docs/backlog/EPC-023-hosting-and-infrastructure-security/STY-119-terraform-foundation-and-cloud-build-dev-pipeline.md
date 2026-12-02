# STY-119: Terraform foundation and Cloud Build deployment pipeline for the dev environment

- **Status**: Needs grilling — Cloud Build + Terraform chosen (owner, 2026-12-01); Q1–Q5
  answered (D3–D7, 2026-12-02), with ADR-018, ADR-017 and ADR-015 amended (_EPC-023
  amendments_); grilling turns the shape below into the build plan; `RR-10` accepted and
  §7 updated for D3 (D9, D10); D8 confirmed (D12)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + API
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: [STY-118](STY-118-production-container-image-and-api-static-serving.md) (hard)
- **Binding ADRs**: ADR-021, ADR-018 §EPC-023 amendments, ADR-017 §EPC-023 amendments,
  ADR-015, ADR-019 §Platform operators, ADR-020
- **Suggested model**: Opus — GCP IAM least-privilege boundaries, a multi-container Cloud
  Run service and the `dev`-only sign-in and seeding boundary

## Summary

Creates the reusable Terraform foundation and keyless Cloud Build pipeline, and a usable,
ephemeral **`dev`** environment that redeploys whenever a pull request merges to `main`.
`dev` is one Cloud Run service that scales to zero: the production image beside a
PostgreSQL sidecar that is migrated and seeded with fake data on every start, and the mock
sign-in provider, so developers can sign in as seeded people and use the editor (D7). Its
data resets on every cold start, restart and deploy. Builds and deploys run inside GCP
under separated user-managed service accounts with no keys, while GitHub Actions stays
CI-only. Cloud SQL, private networking and the migration job are first built and proven on
`pre-prod` in `STY-120`; promotion to `pre-prod`/`prod` is `STY-121`'s.

## Scope

- **Terraform bootstrap (`infra/bootstrap/`)**: one-time operator-run root module per GCP
  project enabling required APIs and creating the versioned, uniform-access `europe-west2`
  GCS Terraform state bucket and initial user-managed service accounts.
- **Reusable Terraform modules (`infra/modules/`) & `dev` stack (`infra/envs/dev/`)**:
  Artifact Registry (`europe-west2`, `--immutable-tags`), with a separate `dev`-only
  repository for the `dev` tools image, also immutable and writable only by the builder
  SA, that no other project can read; separated
  user-managed service accounts (builder, app-deployer, `dev` runtime and `dev` infra-apply
  SAs); the `dev` Cloud Run service (below); per-secret Secret Manager IAM bindings with
  Data Access audit logs; and the Cloud Build triggers. Terraform ignores the images of
  the app and tools containers, which the deploy stage sets. Cloud Build step images, the
  PostgreSQL image and the tools image's base are pinned by digest, and Terraform providers
  by a committed `.terraform.lock.hcl`, each with an update cooldown, as ADR-007 pins
  GitHub Actions. The multi-container service is defined in `infra/envs/dev/` alone; the
  shared Cloud Run module takes no extra containers (ADR-018 _EPC-023 amendments_).
- **The `dev` service** (D7): one Cloud Run service, scaling to zero and capped at one
  instance (each instance holds its own database), reached through IAP (below), with
  containers started in order:
  1. PostgreSQL 18 on in-memory storage, listening on loopback only;
  2. from the `dev` tools image, the steps `pnpm api:dev` runs locally (`bootstrap.sql`,
     migrations as the migration login, then the seeder), before the app starts (whether
     it must then stay running is settled at grilling);
  3. the app: the exact production image digest (`STY-118`), with `ROADMAPS_ENV=dev`,
     `/ready` as its startup and readiness probe;
  4. the ingress, from the `dev` tools image: it routes exactly the mock's sign-in page
     (its GET and POST) under a prefix that cannot shadow `/api/`, `/health`, `/ready` or
     an editor path, never the mock's discovery, `/token`, `/jwks` or `/_test/*`, and
     passes everything else to the app with `Host`, `Origin` and `Sec-Fetch-Site`
     unchanged. It strips IAP's identity headers (`X-Goog-Authenticated-User-Email`,
     `X-Goog-Authenticated-User-Id`, `x-goog-iap-jwt-assertion` and
     `x-serverless-authorization`) and forwards only the API's own auth cookies (the session and transaction cookies
     `Settings` names), dropping every other, IAP's `GCP_IAP_UID` included (D11), to the app
     or the mock, so no developer's real identity reaches either, and logs no
     query string, header or IAP identity. The API reaches the
     mock over loopback.
- **API and tools changes** (ADR-018 and ADR-017 _EPC-023 amendments_):
  - `settings.py` gains `ROADMAPS_ENV=dev`, keeping every production rule except that,
    on Cloud Run, it admits the mock's fixed issuer. Under `dev` it refuses any Google or
    Entra client setting, and requires the mock URL and database URL to be literal
    loopback IPs, the mock's token and JWKS endpoints on that origin, and its sign-in page
    on `ROADMAPS_EDITOR_ORIGIN`. The mock stays refused on Cloud Run under any other
    value. Every site that keys on `Environment.PRODUCTION` is checked for `dev`.
  - `tools/mock_oidc` advertises its sign-in page on the editor's origin while answering
    the API over loopback; when hosted it accepts only
    `<editor origin>/api/v1/auth/callback/local_mock` as `redirect_uri`, still binds
    `127.0.0.1`, admits a Cloud Run marker only with `ROADMAPS_ENV=dev`, and its pages
    send `no-store`, `nosniff` and a CSP with `frame-ancestors 'none'`.
  - The seeder and the bootstrap tool admit a Cloud Run marker only with
    `ROADMAPS_ENV=dev`; their loopback-host and superuser guards stand (no Cloud SQL
    login is a superuser).
  - The `dev` tools image holds `apps/api/tools/` and the ingress; it is built from the
    same commit as the app image, in its own build step after the production image, and is
    never promoted. Grilling settles whether it builds in a separate build, or no step
    after the production image's build runs dev-dependency code outside a container
    build, since build steps share the Docker daemon that holds the unpushed production
    image.
- **Cloud Build pipeline on `^main$`** (no PR triggers on this public repository):
  1. **Infra apply** (D5): the `dev` infra-apply SA runs `terraform apply` for
     `infra/envs/dev/`, finishing before the build starts.
  2. **Build** (builder SA, with no Cloud Run, deploy or `serviceAccountUser` rights):
     builds the production image, then the `dev` tools image, runs `STY-118`'s image
     proofs, and exits with both in top-level `images:` and
     `options.requestedVerifyOption: VERIFIED`, so both digests carry signed SLSA
     provenance (`CLOUD_LOGGING_ONLY` or a dedicated log bucket).
  3. **Deploy** (app-deployer SA: `roles/artifactregistry.reader`, never writer; read
     access to provenance; Cloud Run deploy rights on the `dev` service; and
     `roles/iam.serviceAccountUser` on the `dev` runtime SA alone): triggered after the
     build succeeds (a Cloud Build Pub/Sub trigger on `cloud-builds` filtered to
     `status == SUCCESS` and the build trigger's ID, or Cloud Deploy targeting `dev`). It
     takes both digests from the verified build's results and first checks that their
     provenance names this repository, `refs/heads/main` and the repo-tracked build
     config, since a manual trigger run can take any `--branch`, `--sha` or `--tag`, then
     deploys them.
- **Access**: developers reach `dev` through IAP in the browser, which gives the editor an
  HTTPS origin. IAP's accessor role (`roles/iap.httpsResourceAccessor`) is the gate,
  granted only to NHS Wales (`wales.nhs.uk`) accounts, and IAP's service agent alone holds
  `roles/run.invoker`. IAP uses Google's managed OAuth client, so `dev` holds no OAuth
  client of its own; `gcloud run services proxy` and developers' own ID tokens do not pass
  IAP, and Cloud Build's post-deploy check calls `dev` with a JWT its service account
  signs (D11).
- **Runbook (`docs/operations/google-cloud-hosting.md`, started by CHO-068)**: one-time
  project bootstrap; installing the Google Cloud
  Build GitHub App scoped to `DHCW-Digital-Health-and-Care-Wales/roadmaps` (never
  org-wide) and authorising the connection through the programmatic (`gcloud`/Terraform)
  flow with a robot GitHub account's classic personal access token, bounded as the epic's
  Design 2 sets (least repository role, never a bypass actor, expiry and rotation, created
  out of band so it never enters Terraform state, an alert on reads outside Cloud Build);
  the flow granting `gcp-sa-cloudbuild` only per-secret
  `roles/secretmanager.secretAccessor` on that secret, and who can read or re-bind it;
  reaching `dev` through IAP; that `dev`'s data is lost on every restart; and that no real
  colleague's name, email or draft is typed into `dev` (ADR-018 _EPC-023 amendments_).
- **CI checks**: Terraform formatting (`terraform fmt -check`) and validation
  (`terraform validate`) in GitHub Actions without GCP credentials, and a failing check
  over `infra/` and the hosting runbook for the identifier shapes the runbook's search
  names (D13).

## Acceptance criteria

### S1: Public repository holds zero internal GCP identifiers, reconnaissance inventory or static credentials

**Given** the committed files under `infra/`, `docs/` and Cloud Build configs
**When** inspected and validated
**Then** no GCP project IDs or numbers, folder IDs, billing IDs, cost codes, Workspace
customer IDs, personal emails, unset org-policy inventories or service account keys appear
in the repository
**And** all environment-specific identifiers are supplied via variables/substitutions
**And** what Cloud Build reports on GitHub's checks is only what the owner accepted in D6.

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

### S3: The `dev` stack provisions an ephemeral, IAP-only Cloud Run service and immutable Artifact Registry

**Given** the bootstrapped `dev` project and untracked environment variables
**When** `infra/envs/dev/` is applied
**Then** an Artifact Registry repository with `--immutable-tags` (writable only by the
builder SA, never by people), a separate immutable `dev`-only repository for the tools
image, writable only by the builder SA and readable by no other project, the `dev` Cloud
Run service (scale to zero, at most one instance,
the four containers in order) and the Cloud Build triggers exist
**And** the builder SA holds no Cloud Run deploy or `serviceAccountUser` rights, while the
app-deployer SA holds `roles/artifactregistry.reader` only, Cloud Run deploy rights on the
`dev` service and `roles/iam.serviceAccountUser` on the `dev` runtime SA alone
**And** the `dev` service has no public endpoint: only NHS Wales (`wales.nhs.uk`)
Workspace accounts hold IAP's accessor role on it, IAP's service agent alone holds
`roles/run.invoker`, the invoker check stays on (`invoker_iam_disabled = false`, and
`constraints/run.managed.requireInvokerIam` enforced by DHCW's organisation-policy
administrators, which the stack reads and fails closed on), and no `allUsers` or
`allAuthenticatedUsers` binding exists, which a Terraform or CI check enforces by reading
the effective IAP and invoker policies, folder and organisation bindings included, through
a read grant DHCW's organisation administrators record for the checking identity, failing
closed when it cannot read above the project (`allowedPolicyMemberDomains` bars only who
may be granted access)
**And** the same check refuses any Google or Entra sign-in client setting and any database
outside the instance in `dev` (ADR-018 _EPC-023 amendments_).

### S4: Merge to `main` applies, builds and deploys `dev` with no PR triggers on this public repository

**Given** the Cloud Build GitHub App is connected strictly to this repository and a pull
request merges to `main`
**When** the `dev` triggers run
**Then** no Cloud Build PR trigger exists (all PR checks remain in GitHub Actions with zero
GCP credentials) and every GitHub push trigger fires only on `^main$`
**And** the infra-apply SA applies `infra/envs/dev/`
**And** the build runs under the builder SA (never the default SA), executes `STY-118`'s
image security checks, and publishes the production digest and the `dev` tools digest,
each with `VERIFIED` SLSA provenance, to their repositories
**And** the deploy stage runs separately under the app-deployer SA after the build
succeeds, takes both digests from the verified build's results, refuses either whose
provenance does not name this repository, `refs/heads/main` and the repo-tracked build
config, and deploys both, with `/ready` passing.

### S5: `terraform fmt` and `terraform validate` pass in GitHub Actions CI without GCP access

**Given** any pull request touching `infra/`
**When** GitHub Actions CI runs
**Then** `terraform fmt -check -recursive` and `terraform validate` (with `-backend=false`)
run and pass with zero GCP credentials in GitHub Actions.

### S6: A developer signs in to `dev` as a seeded person and uses the editor, and a restart resets the data

**Given** a developer in the NHS Wales Workspace granted access to `dev`
**When** they open `dev` through IAP after a cold start
**Then** the editor shows the seeded tenants and roadmaps
**And** signing in shows the mock provider's page on the service's own origin, listing the
seeded people, and choosing one signs them in with that person's memberships
**And** after the service restarts or redeploys, edits made before are gone and the seeded
data is back.

### S7: The mock, the seeder and the bootstrap tool stay inside `dev`

**Given** the production image and the API's settings
**When** the API starts with a Cloud Run marker and `ROADMAPS_ENV` set to anything but
`dev`, or with `ROADMAPS_ENV=dev` and any Google or Entra client setting, a mock or
database URL that is not a literal loopback IP, or mock endpoints off the mock's origin
or sign-in page off the editor's origin
**Then** startup fails closed, naming only the refused settings
**And** with `ROADMAPS_ENV=dev` and no Cloud Run marker, every production rule still
applies
**And** the seeder and the bootstrap tool refuse any non-loopback host, any non-superuser
login, and a Cloud Run marker without `ROADMAPS_ENV=dev`, and the mock refuses a Cloud Run
marker without `ROADMAPS_ENV=dev`
**And** hosted, the mock refuses any `redirect_uri` but the editor's own callback, the
ingress answers `404` for the mock's discovery, `/token`, `/jwks` and `/_test/*` under its
prefix and at the root, and neither the app nor the mock receives IAP's identity headers
or any cookie but the API's own auth cookies
**And** the production image still fails `import tools.mock_oidc`, `import tools.seed` and
`import faker` (`STY-118` S3).

## Tests

- `apps/api/tests/` for S7: the `dev` settings rules, the mock refused on Cloud Run under
  any other environment, the seeder's, bootstrap tool's and mock's guards, the mock's
  browser-facing URL and `redirect_uri` rule; and the ingress's routing for S7.
- GitHub Actions CI checks (`terraform fmt -check`, `terraform validate`, plus static
  policy/security lint such as `tflint` or `checkov` if agreed during grilling).
- Observed run on the DHCW `dev` GCP project proving bootstrap, per-secret Secret Manager
  IAM on `gcp-sa-cloudbuild`, the infra-apply, build and deploy stages, `VERIFIED` SLSA
  provenance on both published digests, a deploy refused for a tools digest without it,
  negative IAM proofs (the builder SA cannot deploy;
  the app-deployer SA cannot push to Artifact Registry), and S6 end to end through IAP.

## Decisions

- **D1** (owner, 2026-12-01): Use **Cloud Build** (and **Cloud Deploy** for `pre-prod`/`prod`
  in `STY-121`) with reusable **Terraform** modules rather than GitHub Actions WIF, after
  verifying `constraints/iam.workloadIdentityPoolProviders` denies external OIDC providers
  while Cloud Build and Cloud Deploy are permitted. GitHub Actions remains CI-only with zero
  GCP credentials. Recorded as ADR-021.
- **D2** (owner, 2026-12-01): `dev` needs no network restriction (such as internal-only
  ingress) beyond the identity rule in S3: only NHS Wales (`wales.nhs.uk`) accounts granted
  the invoker role reach it, and the invoker check stays on.
- **D3** (owner, 2026-12-02, Q1): isolated fake-data `dev` may deploy before Phase 1 cyber
  security sign-off: no real staff identity, no Google Workspace OAuth client, no public
  endpoint, enforced by a Terraform/CI check, while real data, the Google Workspace client
  and `pre-prod`/`prod` stay gated on Phase 1. Recorded in ADR-018 _EPC-023 amendments_
  and `identity-threat-model.md` §7 (D10).
- **D4** (owner, 2026-12-02, Q2): each project that holds Cloud SQL gets its own standalone
  VPC, subnet and Private Service Access in Terraform, over a DHCW Shared VPC.
- **D5** (owner, 2026-12-02, Q3): Cloud Build runs `terraform apply` for `dev` on `^main$`
  as a separate `dev`-only infra-apply SA, never on pull requests and never in
  `pre-prod`/`prod` (which bound apply as the
  [epic](README.md#projects-ci-and-deployment-owner-chose-cloud-build--cloud-deploy-2026-12-01)
  sets). The cost: that SA can change any IAM in `dev`, the GitHub connection secret
  included, so the token's bounds (least repository role, expiry, read alert) and pinned
  Terraform providers carry that risk.
- **D6** (owner, 2026-12-02, Q4): accept Cloud Build reporting the `dev` project ID and
  trigger name on the repository's public GitHub checks; trigger names stay neutral and
  build logs are never sent.
- **D7** (owner, 2026-12-02, Q5): `dev` is usable and ephemeral: one Cloud Run service
  scaling to zero and capped at one instance, the production image beside a PostgreSQL
  sidecar on in-memory storage that is migrated and seeded on every start, and the mock
  sign-in provider served on the service's own origin, both from a `dev`-only image never
  promoted; over a prod-like `dev` with Cloud SQL and a reset job, which bills while idle.
  Cloud SQL, private networking and the migration job are first proven on `pre-prod` in
  `STY-120` before it holds real data. Amends ADR-018, ADR-017 and ADR-015 (_EPC-023
  amendments_); `STY-093` D14's seeder guards change as S7 sets. D4's own VPC now applies
  from `pre-prod`, since `dev` holds no Cloud SQL.
- **D8** (agent, 2026-12-02; confirmed by the owner, D12): developers reach `dev`
  through IAP alone. IAP's accessor role (`roles/iap.httpsResourceAccessor`) is the gate,
  granted only to `wales.nhs.uk` accounts, and IAP's service agent alone holds
  `roles/run.invoker`, over granting developers the invoker role as D2 phrased it, because
  IAP gives the editor an HTTPS origin, fronts every path including `run.app`, and is the
  only way the browser reaches the mock's sign-in page. D2's rule (identity, not network)
  stands.
- **D9** (owner, 2026-12-02): accept `RR-10` in `identity-threat-model.md`: the production
  image carries the `ROADMAPS_ENV=dev` setting that admits the loopback mock, since abusing
  it in `pre-prod` or `prod` needs deploy rights there to set `ROADMAPS_ENV=dev`, add a
  container beside the app and point the database at loopback, which their Terraform and
  promotion checks refuse.
- **D10** (owner, 2026-12-02): `identity-threat-model.md` §7's Phase 1 gate applies to
  every hosted deployment of the API in `pre-prod` and `prod`, the environments that hold
  real data, from the first one and before either holds real data, and to any other
  environment holding real data; not to the isolated fake-data `dev` of D3. At the owner's
  direction, the agent made that edit to the owner-only section.
- **D11** (agent, 2026-12-02, tested with a throwaway service in `dev`, since deleted):
  IAP on Cloud Run, deployed with `--iap`, grants IAP's service agent `roles/run.invoker`
  as the only invoker and needs no OAuth client of ours: `wales.nhs.uk` is the project's
  organisation, so Google's managed client signs developers in through the browser, and
  a second account was admitted by granting it the accessor role. Programmatic access is
  narrower: `gcloud run services proxy` and a user's or service account's ID token are
  refused (wrong audience), and IAP refuses to allowlist gcloud's OAuth client because it
  is outside the organisation; a JWT a service account with the accessor role signs, with
  `aud` set to the service URL followed by `/*`, passes. Behind IAP the app receives the
  three identity headers, a caller's `Authorization` moved into
  `x-serverless-authorization`, and the browser's `GCP_IAP_UID` cookie (the account's
  numeric Google ID), so the ingress strips those headers and forwards only the API's own
  auth cookies, an allow-list that holds if IAP renames or adds a cookie.
- **D12** (owner, 2026-12-02): D8 confirmed. IAP's accessor role is granted to individual
  `wales.nhs.uk` users for now, as a Terraform input held outside this public repository
  (never a committed file, since it lists staff email addresses); a Google group may replace them
  later, once DHCW says where its groups are managed (Cloud Identity or synced from its
  directory).
- **D13** (agent, 2026-12-02, from CHO-068's review): the hosting runbook's identifier
  search becomes a failing check (CI checks above); the private list of people IAP admits
  has its writers named by role in the runbook and by account in DHCW's private governance
  record, and Data Access audit logs cover whichever store holds it (state bucket or
  Secret Manager), not Secret Manager alone.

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
  - Changed by hand on 2026-12-02 for the IAP test (D11): `run.googleapis.com` and
    `iap.googleapis.com` are enabled and IAP's service agent created, after which the
    default compute service account appeared (no project roles; the enforced
    `iam.automaticIamGrantsForDefaultServiceAccounts` stops only Google's automatic Editor
    grant, so the runbook checks for any other). The test's service,
    bindings and service account are deleted; Terraform adopts the two APIs, never
    disabling them on destroy.
- `apps/api/src/roadmaps_api/settings.py` sets `strict_mode` whenever `ROADMAPS_ENV` is
  `production` or a Cloud Run marker is set, requiring the `ROADMAPS_GOOGLE_*` settings
  and refusing `ROADMAPS_LOCAL_MOCK_OIDC_URL`, which must be a loopback `http` origin
  (`parse_loopback_http_origin`); `Environment` has `local`, `test` and `production`.
- `apps/api/tools/mock_oidc/app.py` advertises `authorization_endpoint` at its own base
  URL, so today the browser and the API must reach it at the same loopback origin.
- `apps/api/tools/seed/guards.py` holds `STY-093` D14's five guards: `ROADMAPS_ENV` `local`
  or `test`, no Cloud Run marker, a valid admin URL, a loopback host and a superuser login.
- `apps/api/tools/local_db.py` and `apps/api/scripts/api.sh` run the local bootstrap,
  migrate and seed sequence the `dev` start reuses.
- Grilling also settles the Cloud Run container-dependency and probe fields
  (`google_cloud_run_v2_service`), the ingress's implementation, and how a migration that
  takes longer than the startup probe allows is handled.

## Out of scope

- Cloud SQL, the VPC and Private Service Access, the migration job, the `pre-prod` project,
  custom domain, External HTTPS Load Balancer, Cloud Armor and Cloud CDN:
  [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md).
- The `prod` GCP project, Cloud Deploy promotion pipeline and Google Workspace
  OIDC client/Secret Manager:
  [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md).
- Platform operator Cloud Run Jobs, Cloud Scheduler retention purges, 2-year retention-locked
  audit log export, hosted tracing and DHCW security alerting:
  [STY-122](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md).
