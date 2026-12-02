# STY-119: Terraform foundation and Cloud Build deployment pipeline for the dev environment

- **Status**: Superseded — split into `STY-124`, `STY-125` and `STY-126` by owner
  decision on 2026-12-02 (D33)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + API
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-118](../../EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md)
  (hard)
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

- **Terraform bootstrap (`infra/bootstrap/`, its own GCS state bucket)** (D17, D26): one-time
  operator-run root module per GCP project owning who the identities are, who can act as
  whom, and anything that checks or watches `dev-infra-apply`:
  - required GCP APIs (never disabled on destroy);
  - versioned, uniform-access `europe-west2` GCS buckets: a bootstrap state bucket, a `dev`
    state bucket, and a dedicated private config bucket for `.tfvars` (operators write;
    `dev-infra-apply` holds `objectViewer` only; GCS Data Access audit logs on);
  - the six user-managed service accounts (`dev-infra-apply`, `dev-prod-builder`,
    `dev-tools-builder`, `dev-app-deployer`, `dev-runtime`, `dev-policy-checker`), all
    project-level SA roles and SA-level `actAs` / self-sign grants;
  - Secret Manager, Cloud Build and GCS Data Access audit configs, the token secret
    resource and its per-secret `roles/secretmanager.secretAccessor` binding for
    `gcp-sa-cloudbuild` (plus per-secret `roles/secretmanager.secretVersionAdder` only if
    D14's bootstrap test proves an expiring, self-refreshing browser token needs it; token
    value always out of band, Google-managed encryption with no CMEK, D16), the Cloud Build
    2nd-gen GitHub connection and repo link (runbook/bootstrap, regional `europe-west2`;
    1st gen rejected), the `infra-apply` trigger, the `policy-check` trigger with its build
    config loaded inline from a file under `infra/bootstrap/` (never read from `main`, D32),
    and the five Cloud Monitoring log-match guard alert policies (allowed and IAM-denied
    secret reads outside `gcp-sa-cloudbuild` plus Cloud Build `accessReadWriteToken` /
    `accessReadToken` calls; secret IAM changes; IAM Deny policy changes; org-policy
    changes; any non-`SUCCESS` terminal `policy-check` status plus Cloud Build trigger
    delete/update events on `policy-check`) wired to a private email channel from `.tfvars`
    (D17, D30), plus a bootstrap-owned Cloud Scheduler schedule publishing to a
    bootstrap-owned topic to run `policy-check` periodically between merges. Where DHCW
    permits deny policies, DHCW's organisation administrators (holding org-level
    `roles/iam.denyAdmin`) apply the project-level IAM Deny policy on `dev` blocking
    `secretmanager.googleapis.com/versions.access` (and
    `cloudbuild.googleapis.com/repositories.accessReadWriteToken` if accepted) for every
    principal except `gcp-sa-cloudbuild` (D17).
  - Because bootstrap owns those items, `dev-infra-apply` needs neither `projectIamAdmin`,
    `serviceAccountAdmin`, `connectionAdmin` nor `denyAdmin` (D26).
- **Reusable Terraform modules (`infra/modules/`) & `dev` stack (`infra/envs/dev/`)** (D26):
  resource-level infrastructure only, deriving the 2nd-gen repo resource ID from
  `project_id` and fixed connection/repo names: Artifact Registry (`europe-west2`,
  `--immutable-tags`, writable only by `dev-prod-builder`), a separate immutable `dev`-only
  repository for the `dev` tools image (writable only by `dev-tools-builder`, readable by no
  other project), an Artifact Registry Docker Hub remote repository in `europe-west2` for
  stock `postgres:18@sha256:...` (D19), the `dev` Cloud Run service (below), IAP and
  per-resource IAM bindings, and the `build-prod`, `build-dev-tools` and `deploy-dev` Cloud
  Build triggers and Pub/Sub wiring. Terraform sets `ignore_changes` on the `app`,
  `dev-oidc` and `ingress` container images, which `deploy-dev` updates via
  `gcloud run services update --container=… --image=…` (D22). Cloud Build step images live
  with versioned tags and `@sha256:` digests in `infra/cloudbuild/step-images.compose.yaml`,
  refreshed by Dependabot (`docker-compose`, 7-day cooldown) and kept in lockstep with
  `infra/cloudbuild/*.yaml` and `infra/bootstrap/`'s inline `policy-check` config by CI
  (D31, D32); Dockerfiles and `.terraform.lock.hcl` follow the same 7-day cooldown. The
  multi-container service is defined in `infra/envs/dev/` alone; the shared Cloud Run module
  takes no extra containers (ADR-018 _EPC-023 amendments_).
- **The `dev` service** (D7, D19, D20, D29): one Cloud Run v2 Gen2 service
  (`EXECUTION_ENVIRONMENT_GEN2`, `cpu_idle = true`, `startup_cpu_boost = true`, scaling to
  zero, capped at one instance, `2 vCPU / 2 GiB` initial total calibrated to measured
  cold-start peak plus ~30% headroom at bootstrap), reached through IAP (`iap_enabled = true`),
  with four containers started in order via `depends_on`:
  1. `postgres` (`768 MiB` limit, stock `postgres:18@sha256:...` via AR Docker Hub remote
     repo, `empty_dir` `MEMORY` volume `size_limit = 256Mi`, listening on `127.0.0.1:5432`
     only, `tcp_socket` startup probe);
  2. `dev-oidc` (`512 MiB` limit, from `dev` tools image, `depends_on = ["postgres"]`):
     Python entrypoint `tools.dev_start` runs `bootstrap_database`, `roadmaps_api.migrate`
     and `tools.seed` using `local_db`'s guards, then `os.execvp`s `tools.mock_oidc` on
     `127.0.0.1:8001`; `http_get /health` startup probe (`period = 2s`,
     `failure_threshold = 60` = 120 s max, keeping seeded cold start well under ~60 s);
  3. `app` (`512 MiB` limit, exact `STY-118` production image digest started with
     `command = ["python", "-m", "roadmaps_api.server"]` and
     `args = ["--host", "127.0.0.1", "--port", "8000"]` per `STY-118` D7,
     `depends_on = ["dev-oidc"]`, `ROADMAPS_ENV=dev`, `/ready` startup and readiness probe
     passing explicit `httpHeaders` `Host` — verified at bootstrap, falling back to a TCP
     startup probe and omitting the HTTP readiness probe while verifying the fallback
     revision becomes ready and serves traffic, never widening `ROADMAPS_ALLOWED_HOSTS` —
     per `STY-118` D2);
  4. `ingress` (`256 MiB` limit, from `dev` tools image, port `8080`,
     `depends_on = ["app"]`): small Python/Starlette ASGI reverse proxy in
     `apps/api/tools/dev_ingress/` (`uvicorn` with `access_log=False` + `httpx2`),
     streaming bodies, dropping hop-by-hop headers, never following redirects (`Location`
     unchanged), preserving `Host`, `Origin` and `Sec-Fetch-Site`. It routes only
     `GET`/`POST /__dev-oidc/authorize` to `127.0.0.1:8001/authorize`, returns `404` for
     everything else under `/__dev-oidc/*` (discovery, `/token`, `/jwks`, `/_test/*`) and
     root `/_test/*`, strips IAP's identity headers (`X-Goog-Authenticated-User-Email`,
     `X-Goog-Authenticated-User-Id`, `x-goog-iap-jwt-assertion` and
     `x-serverless-authorization`), and forwards only the API's own auth cookies imported
     from `Settings` (`__Host-session` and `__Host-tx-*`), dropping `GCP_IAP_UID` and every
     other cookie (D11, D20). The API reaches the mock over loopback.
- **API and tools changes** (ADR-018 and ADR-017 _EPC-023 amendments_, D24):
  - `settings.py` gains `Environment.DEV = "dev"` and a single derived `Settings.admits_mock`
    predicate (true only for `local`/`test` off Cloud Run, or `dev` on Cloud Run), shared
    across `settings.py`, `identity/providers.py`, `tools/mock_oidc`, `tools/bootstrap_database.py`
    and `tools/seed/guards.py` (removing `local_db.py`'s optional `reject_cloud_run` flag).
    Under `dev` on Cloud Run, every production rule holds (`writes_messages=False`,
    `serves_live_openapi=False`, `cookie_secure=True` with `__Host-` cookies, `https://`
    `EDITOR_ORIGIN` in `ALLOWED_HOSTS`), Google/Entra client settings are refused, and
    `ROADMAPS_DATABASE_URL` and `ROADMAPS_LOCAL_MOCK_OIDC_URL` must be literal loopback IPs.
    Off Cloud Run, `ROADMAPS_ENV=dev` applies full production rules.
  - `ProviderConfig` pins expected origins for authorization, token and JWKS endpoints and
    `jwks._fetch_discovery` enforces them in every environment (mock origin locally; mock
    origin for token/JWKS and `ROADMAPS_EDITOR_ORIGIN/__dev-oidc` for authorization in `dev`).
  - `tools/mock_oidc` gains `hosted=True` mode for `ROADMAPS_ENV=dev`: binds `127.0.0.1`,
    advertises `authorization_endpoint` on `<editor origin>/__dev-oidc/authorize` and sets
    the picker `<form action>` to `/__dev-oidc/authorize`, accepts only
    `<editor origin>/api/v1/auth/callback/local_mock` as `redirect_uri`, sends
    `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and
    `Content-Security-Policy: default-src 'none'; form-action 'self'; frame-ancestors 'none'`,
    and leaves `/_test/*` routes and the `GET /authorize?persona=...` shortcut unregistered.
  - The `dev` tools image holds `apps/api/tools/` (`dev_start`, `dev_ingress`, `mock_oidc`,
    `seed`, `bootstrap_database`) and is built in its own `^main$` trigger (`build-dev-tools`)
    completely separate from the production image (`build-prod`), never promoted (D21).
- **Cloud Build pipeline on `^main$`** (no PR triggers on this public repository, no
  `includedFiles` filters on triggers in the join; D5 refined by D21, D27, D28, D32):
  1. **Three independent `^main$` GitHub push triggers** (same `COMMIT_SHA` by construction):
     - **`infra-apply`** (bootstrap-owned trigger, `dev-infra-apply` SA): runs
       `terraform apply` with `-lock-timeout` on `infra/envs/dev/`, enforcing the
       older-commit refusal inside the locked apply (e.g. a Terraform precondition comparing
       against the last applied SHA kept in state) and logging privately to Cloud Logging.
     - **`build-prod`** (`dev-prod-builder` SA, zero dev deps touched, no Cloud Run or
       `serviceAccountUser` rights): builds the production image, runs `STY-118`'s image
       proofs, and exits with only the production image in top-level `images:` and
       `options.requestedVerifyOption: VERIFIED` (canonical GitHub push SLSA v1.0 provenance
       for `STY-121`).
     - **`build-dev-tools`** (`dev-tools-builder` SA, writable only to the `dev`-only tools
       repo): builds the `dev` tools image and publishes it with `VERIFIED` provenance.
  2. **`policy-check`** (bootstrap-owned Pub/Sub trigger on **every terminal `infra-apply`
     status** plus a bootstrap-owned periodic schedule, with its build config inline in
     `infra/bootstrap/`, running directly as dedicated read-only `dev-policy-checker` SA
     with zero impersonation and zero folder/org IAM read; D27, D32): a **post-apply
     detective check** that gates `deploy-dev` (pre-merge enforcement is `terraform test`
     in PR CI; any non-`SUCCESS` terminal status or trigger delete/update triggers the 5th
     bootstrap guard alert). On an `infra-apply` wake-up it takes the `infra-apply` build
     ID from the message, re-reads `infra-apply` directly from the Cloud Build API
     (`roles/cloudbuild.builds.viewer`) to verify its trigger ID, status and `COMMIT_SHA`,
     and tags its own build with that `infra-apply` build ID and `COMMIT_SHA`. It checks
     strictly within `dev`:
     - effective org policies (`requireInvokerIam`, `disableServiceAccountKeyCreation`, UK
       `resourceLocations`);
     - all three IAP policy levels (`iap_web`, `iap_web/cloud_run-<region>`, and the `dev`
       service) via a narrow read-only IAP role (never `iap.admin`), allowing only the
       `wales.nhs.uk` accounts from `.tfvars` plus the single `dev-app-deployer` SA
       exception (D28);
     - the `dev` Cloud Run service's own IAM policy (IAP's service agent alone holds
       `roles/run.invoker`) and service config (no Google/Entra env vars, loopback DB,
       `invoker_iam_disabled = false`, `iap_enabled = true`);
     - project-level IAM and SA-level IAM across all six SAs for
       `iap.webServiceVersions.accessViaIAP`, `run.routes.invoke`, `signJwt`, `signBlob`,
       `getAccessToken`, `getOpenIdToken`, `actAs` and `implicitDelegation`, allowing only
       the exact bootstrap-declared grants (D28's self-`signJwt`, `dev-app-deployer`
       `actAs` on `dev-runtime`, `dev-infra-apply` `actAs` on the `dev`-managed triggers'
       SAs, and standard Google service agents) and refusing any extra binding or unreadable
       policy. Ancestor folder/org bindings are checked out of band by DHCW's organisation
       administrators at bootstrap and whenever `dev` moves folder (D32).
  3. **`deploy-dev`** (`dev-app-deployer` SA, Pub/Sub trigger on `cloud-builds` filtered to
     `status == SUCCESS` on the upstream trigger names, avoiding a circular self-trigger-ID
     reference; D18, D21, D22, D27, D28): treats the Pub/Sub message as a wake-up only,
     re-reads `infra-apply`, `policy-check` (tied to that `infra-apply` build ID),
     `build-prod` and `build-dev-tools` directly from the Cloud Build API — asserting each
     build's `buildTriggerId`, `serviceAccount`, config source and `COMMIT_SHA` — and
     deploys only when `COMMIT_SHA` is the newest `^main$` `build-prod` run and a
     descendant of the commit recorded on the `dev` service (updating conditionally on the
     Cloud Run v2 `etag`, or re-checking after update, and exiting cleanly as superseded
     otherwise). It verifies the DSSE signature of each digest's SLSA v1.0 provenance
     statement against a verifying public key **pinned in this repository** (the
     `verified-builder` KMS resource name and public-key checksum — never resolved from the
     envelope's `keyid`, using `gcloud`/`openssl` or a checksum-pinned maintained verifier
     with 7-day cooldown) and asserts `buildConfigSource.repository`, `refs/heads/main`,
     repo-tracked build config `path`, `triggerUri`, user-substitution allow-list and
     matching commit SHA (`resolvedDependencies` `gitCommit`) from **that same verified
     payload**, updates `dev` via `gcloud run services update --container=… --image=…`, and
     runs the post-deploy IAP smoke check (unauthenticated request refused by IAP;
     signed-JWT `GET /` → `200` with ADR-020 headers, `GET /ready` → `200`, mock sign-in
     redirect to `<origin>/__dev-oidc/authorize` → `200`, and `404` on blocked mock paths).
- **Access**: developers reach `dev` through IAP in the browser (`roles/iap.httpsResourceAccessor`
  granted only to NHS Wales `wales.nhs.uk` accounts, plus the single `dev-app-deployer` SA
  exception for the post-deploy smoke check, D28; IAP's service agent alone holds
  `roles/run.invoker`, Google's managed OAuth client, no OAuth client of ours; D8, D11, D12).
- **Runbook (`docs/operations/google-cloud-hosting.md`, started by CHO-068)**: one-time
  project bootstrap (`infra/bootstrap/`); installing the Google Cloud Build GitHub App
  scoped to `DHCW-Digital-Health-and-Care-Wales/roadmaps` (never org-wide) and taking its
  installation ID out of band; testing the 2nd-gen browser flow at bootstrap as the robot
  account (adopting only if its stored token is narrower than a classic `repo` PAT,
  **expiring and self-refreshing**, and working after revoking project-wide
  `secretmanager.admin` to per-secret `secretAccessor`, plus `secretVersionAdder` only if
  refresh needs it — returning to the owner if non-expiring, else classic PAT with
  expiry/rotation, D14; 1st gen rejected); verifying at most `Read` (and testing no explicit
  collaborator role on this public repo, D15); org-admin steps for the IAM Deny policy and
  out-of-band ancestor-binding check (at bootstrap and folder moves, D17, D32); guard alert
  delivery and the response action for a failed `policy-check` alert (remove/revert the bad
  binding or scale `dev` to zero); cold-start memory/timing calibration; reaching `dev`
  through IAP; `dev`'s ephemeral data and no-real-data rules.
- **CI checks (GitHub Actions, zero GCP credentials, no PR `terraform plan` comment)** (D23,
  D31): `terraform fmt -check -recursive`, `terraform validate` (`-backend=false`),
  `terraform test` (`mock_provider` asserting S3/S4 IAM negatives), `tflint` (Google plugin),
  checksum-verified `trivy config` binary (never `trivy-action`, inline no-CMEK suppressions),
  the D13 public-repo identifier regex check over `infra/` and the hosting runbook, and a
  lockstep check asserting every step `name:` in `infra/cloudbuild/*.yaml` and
  `infra/bootstrap/`'s inline `policy-check` config appears verbatim in
  `infra/cloudbuild/step-images.compose.yaml`.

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

- `apps/api/tests/` for S7: `Settings.admits_mock` and `dev` settings rules (on and off
  Cloud Run), `ProviderConfig` endpoint-origin pinning in `jwks._fetch_discovery`,
  `bootstrap_database` and `seed` guards (refusing Cloud Run markers unless `dev`),
  `mock_oidc` `hosted=True` mode (unregistered `/_test/*` and `?persona=`, `redirect_uri`,
  picker `<form action>`, response headers), `tools.dev_start`, and `tools.dev_ingress`
  (header stripping, cookie allow-list from `Settings`, body streaming, redirect
  pass-through, `404` routes).
- GitHub Actions CI checks (zero GCP credentials): `terraform fmt -check -recursive`,
  `terraform validate`, `terraform test` (`mock_provider` asserting S3/S4 IAM negatives),
  `tflint` (Google plugin), checksum-verified `trivy config`, the D13 public-repo
  identifier regex check, and the `step-images.compose.yaml` lockstep check.
- Observed run on the DHCW `dev` GCP project proving: bootstrap (`infra/bootstrap/`),
  browser-flow vs PAT token test (recording token type, scopes, expiry/refresh and
  revocation of `secretmanager.admin` if browser flow used), bot account at `Read`/no-role,
  IAM Deny blocking secret reads outside `gcp-sa-cloudbuild` (where permitted), delivery of
  all five guard alerts (including a failed `policy-check`, a partial `infra-apply` failure
  leaving a test binding caught by `policy-check`, and a Cloud Build token-access audit
  event), `infra-apply`, `policy-check` (proving refusal on test bindings at each higher
  IAP level — `iap_web` and `iap_web/cloud_run-<region>` — on the service, and on an extra
  `signJwt` grant, while bootstrap-declared SA grants pass), `build-prod`, `build-dev-tools`
  and `deploy-dev`, recording which key signs `europe-west2` `VERIFIED` SLSA v1.0 provenance
  and pinning it in the repository (proving verification on a `^main$` push and refusal on
  a manual `--sha` run and on a tools digest without provenance), two overlapping `main`
  commits proving `dev` neither rolls back nor corrupts state, a test principal with
  `roles/run.invoker` and an ID token refused at `run.app` behind IAP, negative IAM proofs
  (`dev-prod-builder` cannot deploy; `dev-app-deployer` cannot write to AR; `dev-infra-apply`
  cannot read the token secret, edit or run `policy-check`, or delete guard alerts, while
  deleting the `policy-check` trigger fails `deploy-dev` closed and fires alert 5),
  cold-start timing and peak-memory calibration, `STY-118` D2 probe `Host` header and edge
  malformed-HTTP verification (or fallback revision readiness proof if `Host` override is
  unsupported), post-deploy IAP smoke assertions
  (unauthenticated refusal, `/`, `/ready`, sign-in redirect, `404`s), and S6 end to end in
  a browser through IAP.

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
  [epic](../../EPC-023-hosting-and-infrastructure-security/README.md#projects-ci-and-deployment-owner-chose-cloud-build--cloud-deploy-2026-12-01)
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
- **D14** (owner, 2026-12-02, grilling Q1): Cloud Build 2nd-gen token flow (1st gen
  rejected because Google holds a user token outside our project's IAM/audit control;
  ADR-021 _STY-119 amendments_) → test the console/`gcloud` browser flow once at bootstrap
  as the bot account; adopt it only if its stored token is narrower than a classic `repo`
  PAT, expiring and self-refreshing, and keeps working after revoking project-wide
  `secretmanager.admin` to per-secret `secretAccessor` (plus `secretVersionAdder` only if
  refresh needs it; return to the owner if non-expiring); otherwise keep the out-of-band
  classic PAT with the epic's bounds. Refines S2.
- **D15** (owner, 2026-12-02, grilling Q2): bot account GitHub repository role after
  linking → at most `Read`, and at bootstrap also test whether no explicit collaborator role
  works on this public repository once the org owner installs the App (proving linking, push
  triggers and trigger edits).
- **D16** (owner, 2026-12-02, grilling Q3): customer-managed Cloud KMS keys (CMEK) → none
  anywhere; use Google-managed encryption across `dev`, `pre-prod` and `prod` (also recorded
  as `STY-121` D4 and in ADR-021 _STY-119 amendments_).
- **D17** (owner, 2026-12-02, grilling Q4): private Terraform inputs store and IAM Deny
  policy → store private `.tfvars` in a dedicated private GCS config bucket (operators write;
  `dev-infra-apply` holds `objectViewer` only; GCS Data Access audit logs on), keeping
  Secret Manager token-only in `dev`. Where DHCW permits deny policies, DHCW's organisation
  administrators (holding org-level `roles/iam.denyAdmin`) apply a project-level IAM Deny
  policy on `dev` blocking `secretmanager.googleapis.com/versions.access` (and
  `cloudbuild.googleapis.com/repositories.accessReadWriteToken` if accepted) with
  `exceptionPrincipals = [gcp-sa-cloudbuild]`; bootstrap enables Cloud Build and Secret
  Manager Data Access audit logs and alerts on secret reads, Cloud Build token-access
  methods, secret IAM changes and deny-policy changes either way (D26, D30).
- **D18** (owner, 2026-12-02, grilling Q5; tool-independence refined in review):
  SLSA v1.0 provenance verification → `deploy-dev` verifies the DSSE signature of each
  digest's SLSA v1.0 provenance statement against a verifying public key pinned in this
  repository (`verified-builder` KMS resource name plus public-key checksum — never
  resolved from the envelope's `keyid`, using `gcloud`/`openssl` or a checksum-pinned
  maintained verifier with 7-day cooldown, never relying on archived `slsa-verifier`), and
  asserts `buildConfigSource.repository`, `refs/heads/main`, repo-tracked build config
  `path`, `triggerUri`, user-substitution allow-list and equal commit SHA
  (`resolvedDependencies` `gitCommit`) from **that same verified payload**; bootstrap
  records which key signs `europe-west2` v1.0 provenance, pins it, proves a `^main$` push
  pass and manual `--sha` refusal, and records the observed schema for `STY-121`.
- **D19** (owner, 2026-12-02, grilling Q6): `dev` Cloud Run multi-container topology →
  4 containers in `depends_on` order: `postgres` (stock `postgres:18@sha256:...` via AR
  Docker Hub remote repo, `empty_dir` `MEMORY` volume, `tcp_socket` probe on `127.0.0.1:5432`)
  → `dev-oidc` (`dev` tools image running Python `tools.dev_start` for bootstrap + migrate +
  seed then `os.execvp`ing `tools.mock_oidc` on `127.0.0.1:8001` with `/health` startup
  probe) → `app` (unchanged `STY-118` production image on `127.0.0.1:8000`, `/ready` probe)
  → `ingress` (`dev` tools image on port `8080`). No sleeping init container.
- **D20** (owner, 2026-12-02, grilling Q7): `dev` ingress implementation → small
  Python/Starlette ASGI reverse proxy in `apps/api/tools/dev_ingress/` (`uvicorn` with
  `access_log=False` + `httpx2`), importing `Settings` directly for the forwarded-cookie
  allow-list and unit-tested in `apps/api/tests/`; updates `mock_oidc/app.py` picker
  `<form action>` to take the ingress prefix.
- **D21** (owner, 2026-12-02, grilling Q8): build isolation and pipeline ordering → three
  independent `^main$` GitHub push triggers (`infra-apply`, `build-prod` under
  `dev-prod-builder` SA, `build-dev-tools` under `dev-tools-builder` SA with no write access
  to the prod AR repo) plus `deploy-dev` Pub/Sub join on `COMMIT_SHA` (refining D5 from
  "before build starts" to "before deploy starts", so all three build the exact same commit
  and `build-prod` produces canonical GitHub push provenance for `STY-121`). `infra-apply`
  uses `-lock-timeout` and enforces the older-commit refusal inside the locked apply;
  `deploy-dev` deploys only when `COMMIT_SHA` is the newest `^main$` `build-prod` run and
  a descendant of what is deployed on `dev` (updating conditionally on the Cloud Run v2
  `etag`, or re-checking after update, else exiting superseded). Refines S4.
- **D22** (owner, 2026-12-02, grilling Q9): `dev` deploy mechanism → Cloud Build Pub/Sub
  trigger on `cloud-builds` running provenance checks and
  `gcloud run services update --container=… --image=…` (paired with Terraform
  `ignore_changes` on container images), never `services replace` and no `dev`-hosted Cloud
  Deploy pipeline.
- **D23** (owner, 2026-12-02, grilling Q10): Terraform CI checks → `terraform fmt -check -recursive`,
  `terraform validate`, `terraform test` (`mock_provider` asserting S3/S4 IAM negatives),
  `tflint` (Google plugin), checksum-verified `trivy config` binary (never `trivy-action`,
  inline no-CMEK suppressions), plus the D13 public-repo identifier regex check. No
  `terraform plan` PR comments (excluded by ADR-021 and public-repo hygiene). Refines S5.
- **D24** (owner, 2026-12-02, grilling Q11): `ROADMAPS_ENV=dev` API/tools design → single
  `Settings.admits_mock` predicate shared by `settings.py`, `providers.py`, `mock_oidc`,
  `bootstrap_database.py` and `seed/guards.py` (removing `local_db.py`'s optional
  `reject_cloud_run` flag); `ProviderConfig` pins endpoint origins enforced by
  `jwks._fetch_discovery` in every environment; `create_mock_oidc_app(..., hosted=True)`
  leaves `/_test/*` routes and `GET /authorize?persona=...` unregistered.
- **D25** (owner, 2026-12-02, grilling Q12; superseded by D32): initially planned a
  dedicated read-only `dev-policy-checker` SA with folder/org `roles/cloudasset.viewer`;
  superseded after Round 1 threat review because org-wide asset read from `dev` breaks
  isolation (D32).
- **D26** (owner, 2026-12-02, grilling Q13): bootstrap vs `dev` stack boundary →
  `infra/bootstrap/` (with its own state bucket) owns identities, project-level SA roles,
  SA-level `actAs`/self-sign grants, Secret Manager/Cloud Build/GCS Data Access audit
  configs, the token secret resource and `gcp-sa-cloudbuild` binding, the 2nd-gen GitHub
  connection/repo link, the `infra-apply` and inline `policy-check` triggers, and the five
  guard alerts; `infra/envs/dev/` manages only resource-level items and derives the 2nd-gen
  repo ID from `project_id` and fixed names, so `dev-infra-apply` needs neither
  `projectIamAdmin`, `serviceAccountAdmin`, `connectionAdmin` nor `denyAdmin`.
- **D27** (owner, 2026-12-02, grilling Q14; refined by D32 and review): where
  `policy-check` runs and Pub/Sub trust → bootstrap-owned inline `policy-check` Pub/Sub
  trigger runs post-apply as `dev-policy-checker` on every terminal `infra-apply` status
  and on a bootstrap-owned periodic schedule, re-reading `infra-apply` from the Cloud Build
  API, tagging its own build with that `infra-apply` build ID and `COMMIT_SHA`, and
  checking effective org policies, all three IAP levels (`iap_web`,
  `iap_web/cloud_run-<region>`, service), the `dev` service's `roles/run.invoker` policy,
  project and SA IAM for `accessViaIAP`, `run.routes.invoke`, `signJwt`, `signBlob`,
  `getAccessToken`, `getOpenIdToken`, `actAs` and `implicitDelegation` (allowing only the
  bootstrap-declared SA grants and standard Google service agents, plus `wales.nhs.uk`
  `.tfvars` users and `dev-app-deployer` on IAP), and `dev` Cloud Run config; `deploy-dev`
  filters its Pub/Sub subscription to `status == SUCCESS` on upstream trigger names, treats
  Pub/Sub as wake-up only, and re-reads `infra-apply`, `policy-check`, `build-prod` and
  `build-dev-tools` directly from the Cloud Build API (trigger ID, SA, config source,
  `COMMIT_SHA`), with no `includedFiles` filters on join triggers.
- **D28** (owner, 2026-12-02, grilling Q15): post-deploy IAP smoke check → grant
  `dev-app-deployer` `roles/iap.httpsResourceAccessor` on `dev` (the single explicit SA
  exception to S3's `wales.nhs.uk`-only accessor list; refines S3) and a narrow self-only
  `iam.serviceAccounts.signJwt` custom role (or `serviceAccountTokenCreator` on itself
  alone); after `gcloud run services update`, assert through IAP: (1) no-JWT request is
  refused by IAP, (2) signed-JWT `GET /` → `200` with ADR-020 headers, (3) `GET /ready` →
  `200`, (4) mock sign-in start redirects to `<origin>/__dev-oidc/authorize` returning `200`,
  and (5) blocked mock paths return `404`.
- **D29** (owner, 2026-12-02, grilling Q16): mock sign-in prefix and container sizing →
  prefix `/__dev-oidc` (collision-free against tenant slug regex `^[a-z0-9]+(?:-[a-z0-9]+)*$`);
  Cloud Run Gen2 with `cpu_idle = true`, `startup_cpu_boost = true`, `2 vCPU / 2 GiB`
  initial total (`postgres` `768 MiB` with `empty_dir` `MEMORY` `size_limit = 256Mi`,
  `dev-oidc` `512 MiB` with `/health` probe `period = 2s, failure_threshold = 60` = 120 s,
  `app` `512 MiB`, `ingress` `256 MiB`), calibrated at bootstrap to measured cold-start peak
  plus ~30% headroom with seeded cold start kept well under ~60 s.
- **D30** (owner, 2026-12-02, grilling Q17; expanded in review): `dev` guard alerts → five
  Cloud Monitoring log-match alert policies (`notification_rate_limit` and `auto_close`) in
  `infra/bootstrap/` matching (1) allowed and IAM-denied Secret Manager reads outside
  `gcp-sa-cloudbuild` plus Cloud Build `accessReadWriteToken` / `accessReadToken` calls,
  (2) secret IAM changes, (3) IAM Deny policy changes, (4) org-policy changes on `dev`, and
  (5) any non-`SUCCESS` terminal `policy-check` status plus Cloud Build trigger
  delete/update audit events on `policy-check`, wired to a private email channel from
  `.tfvars` and tested live at bootstrap (extended/replaced in `STY-122`).
- **D31** (owner, 2026-12-02, grilling Q18): Cloud Build step-image freshness → list every
  step image with a versioned tag and `@sha256:` digest (avoiding `latest`-only images) in
  `infra/cloudbuild/step-images.compose.yaml`, register Dependabot `docker-compose` on
  `/infra/cloudbuild` with `cooldown: 7 days` (matching Jaeger in `.github/dependabot.yml`),
  and enforce verbatim lockstep with `infra/cloudbuild/*.yaml` and `infra/bootstrap/`'s
  inline `policy-check` config in GitHub Actions CI (a Dependabot bump of a step image used
  by `policy-check` also requires an operator bootstrap apply, noted in the runbook).
- **D32** (owner, 2026-12-02, Round 1 threat-review follow-up; supersedes D25, refines S3):
  keep `policy-check` strictly project-scoped inside `dev` (zero folder/org IAM read on any
  `dev` SA), with its build config loaded from `infra/bootstrap/` into the trigger's inline
  `build {}` so no `main` commit can execute arbitrary code as `dev-policy-checker` or edit
  the check (`dev-infra-apply` could still delete the trigger via project-level
  `cloudbuild.builds.create`, which fails `deploy-dev` closed and fires guard alert 5).
  DHCW's organisation administrators verify folder/org ancestor IAM bindings out of band at
  bootstrap and whenever `dev` moves folder (recorded in DHCW's private governance record;
  org-level detection covers drift between checks). Residual risk accepted: because
  `allowedPolicyMemberDomains` is non-retroactive and a folder can relax it, between
  out-of-band checks only an ancestor grant made by a folder/org IAM admin (which no `dev`
  or agent-reachable identity holds) could admit extra principals or alter `dev`'s IAP, IAM
  or Cloud Run config — on fake data only.
- **D33** (owner, 2026-12-02): supersede `STY-119` into three agent-sized stories so each
  delivery and review stays inside a single context without mixing local code, greenfield
  IaC and human-gated live GCP execution:
  [STY-124](../../EPC-023-hosting-and-infrastructure-security/STY-124-dev-api-mode-hosted-mock-oidc-ingress-proxy-and-tools-image.md)
  (`S7`, `dev` API mode, hosted mock OIDC, `dev_start`, `dev_ingress` proxy and `dev`
  tools image),
  [STY-125](../../EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md)
  (`S1`, `S5`, and the IaC, Cloud Build configs, static/unit verification and hosting
  runbook for `S2`–`S4`), and
  [STY-126](../../EPC-023-hosting-and-infrastructure-security/STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md)
  (live `dev` GCP bootstrap, SLSA verifying-key pinning and end-to-end proofs of `S2`–`S4`
  and `S6`). Every decision `D1`–`D32` stands and is inherited by its successor stories.

## Starting point

- Audited against the DHCW `dev` GCP project on 2026-12-01 (see
  [EPC-023 Findings](../../EPC-023-hosting-and-infrastructure-security/README.md#findings) F1–F4):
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
- `apps/api/tools/bootstrap_database.py` currently calls `validated_local_admin_url(environ)`
  without `reject_cloud_run=True` (unlike `tools/seed/guards.py`); D24 removes that flag so
  both share the single `Settings.admits_mock` rule.
- Verified GCP facts shaping delivery (2026-12-02): Cloud Run v2 has no run-to-completion
  init containers (any exiting container terminates the instance), `empty_dir` `MEMORY`
  volumes count against the mounting container's memory limit, creating/updating a Cloud
  Build trigger with a user-managed SA requires `iam.serviceAccounts.actAs` on that SA,
  Cloud Asset Inventory `analyze-iam-policy` does not index resource-level
  `iap.googleapis.com/Web*` bindings and `gcloud iap web get-iam-policy` inspects only the
  single resource named (so `dev-policy-checker` reads all three IAP levels directly:
  `iap_web`, `iap_web/cloud_run-<region>`, and the service), `constraints/iam.allowedPolicyMemberDomains`
  is non-retroactive (blocks new bindings only), `slsa-verifier` is archived by its
  maintainers, and tenant/roadmap slugs match `^[a-z0-9]+(?:-[a-z0-9]+)*$`
  (`apps/api/src/roadmaps_api/models.py:62`).

## Out of scope

- Pull-request `terraform plan` comments: permanently excluded by ADR-021 and public-repo
  hygiene (zero GCP credentials in GitHub Actions, no Cloud Build PR triggers, and live plan
  output exposes private GCP identifiers and IAP user emails).
- Customer-managed Cloud KMS keys (CMEK): rejected across all environments (D16, `STY-121`
  D4).
- Cloud SQL, the VPC and Private Service Access, the migration job, the `pre-prod` project,
  custom domain, External HTTPS Load Balancer, Cloud Armor and Cloud CDN:
  [STY-120](../../EPC-023-hosting-and-infrastructure-security/STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md).
- The `prod` GCP project, Cloud Deploy promotion pipeline and Google Workspace
  OIDC client/Secret Manager:
  [STY-121](../../EPC-023-hosting-and-infrastructure-security/STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md).
- Platform operator Cloud Run Jobs, Cloud Scheduler retention purges, 2-year retention-locked
  audit log export, hosted tracing and DHCW security alerting:
  [STY-122](../../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md).
