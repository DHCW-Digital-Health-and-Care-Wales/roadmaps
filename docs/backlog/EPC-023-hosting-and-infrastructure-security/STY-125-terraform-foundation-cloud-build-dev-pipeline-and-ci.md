# STY-125: Terraform foundation, Cloud Build `dev` pipeline definitions, Terraform CI and hosting runbook

- **Status**: Proposed — split from `STY-119` (`S1`, `S5` and IaC/pipeline definitions for
  `S2`–`S4`; `D1`–`D8`, `D12`–`D23`, `D26`–`D32`) by owner decision on 2026-12-02
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: [STY-118](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md)
  (hard),
  [STY-124](../_archive/EPC-023-hosting-and-infrastructure-security/STY-124-dev-api-mode-hosted-mock-oidc-ingress-proxy-and-tools-image.md) (hard)
- **Binding ADRs**: ADR-021 §Decision & §STY-119 amendments, ADR-018 §EPC-023 amendments,
  ADR-017 §EPC-023 amendments, ADR-015, ADR-019 §Platform operators, ADR-020
- **Suggested model**: Opus — GCP IAM least-privilege boundaries, bootstrap-vs-`dev`
  separation, DSSE SLSA v1.0 verification logic and multi-container Cloud Run IaC

## Summary

Creates the reusable Terraform foundation (`infra/bootstrap/`, `infra/modules/`,
`infra/envs/dev/`), the keyless Cloud Build `dev` pipeline definitions (including inline
project-scoped `policy-check` and DSSE SLSA v1.0 provenance verification), GitHub Actions
Terraform/infra CI checks with zero GCP credentials, and the operator bootstrap steps in
`docs/operations/google-cloud-hosting.md`. Everything in this story is verified statically
and via unit/mock tests in CI without touching the live GCP project; executing the
bootstrap, pinning the observed `europe-west2` SLSA verifying key and running live GCP
proofs follow in `STY-126`.

## Scope

- **Terraform bootstrap (`infra/bootstrap/`, own GCS state bucket)** (`STY-119` D14–D17,
  D26, D30, D32):
  - required GCP APIs (never disabled on destroy);
  - three versioned, uniform-access `europe-west2` GCS buckets: bootstrap state, `dev`
    state, and a dedicated private config bucket for `.tfvars` (operators write;
    `dev-infra-apply` holds `objectViewer` only; GCS Data Access audit logs on);
  - the six user-managed service accounts (`dev-infra-apply`, `dev-prod-builder`,
    `dev-tools-builder`, `dev-app-deployer`, `dev-runtime`, `dev-policy-checker`), all
    project-level SA roles and SA-level `actAs`/self-`signJwt` grants (keeping
    `dev-infra-apply` free of `projectIamAdmin`, `serviceAccountAdmin`, `connectionAdmin`
    and `denyAdmin`);
  - Secret Manager, Cloud Build and GCS Data Access audit configs, the token secret
    resource and per-secret `roles/secretmanager.secretAccessor` for `gcp-sa-cloudbuild`
    (with an opt-in variable for per-secret `secretVersionAdder` only if `STY-126`'s live
    bootstrap test under archived `STY-119` D14 proves an expiring, self-refreshing browser
    token needs it; token value always out of band; Google-managed encryption with no CMEK,
    `STY-119` D16), the Cloud Build
    2nd-gen GitHub connection and repo link in `europe-west2` (1st gen rejected), the
    `infra-apply` trigger, the `policy-check` trigger with its build config loaded inline
    from a file under `infra/bootstrap/` (never read from `main`, `STY-119` D32) plus a
    bootstrap-owned Cloud Scheduler schedule publishing to a bootstrap-owned topic, and
    the five Cloud Monitoring log-match guard alert policies (`notification_rate_limit`
    and `auto_close`) wired to a private email channel from `.tfvars`:
    1. allowed and IAM-denied Secret Manager reads outside `gcp-sa-cloudbuild` plus Cloud
       Build `accessReadWriteToken` / `accessReadToken` calls;
    2. secret IAM changes;
    3. IAM Deny policy changes;
    4. org-policy changes on `dev`;
    5. any non-`SUCCESS` terminal `policy-check` status plus Cloud Build trigger
       delete/update audit events on `policy-check`.
- **Reusable Terraform modules (`infra/modules/`) & `dev` stack (`infra/envs/dev/`)**
  (`STY-119` D19, D22, D26, D28, D29):
  - reusable modules (Artifact Registry, single-container Cloud Run service taking no
    extra containers per ADR-018 _EPC-023 amendments_, etc.) with committed
    `.terraform.lock.hcl` and Dependabot `terraform` 7-day cooldown;
  - `infra/envs/dev/` managing resource-level infrastructure only: derives the 2nd-gen
    repo ID from `project_id` and fixed names; reads effective org policies
    (`constraints/run.managed.requireInvokerIam`,
    `constraints/iam.disableServiceAccountKeyCreation`, UK
    `constraints/gcp.resourceLocations`) and fails closed when unenforced; provisions the
    immutable prod Artifact Registry repo (writable only by `dev-prod-builder`), separate
    immutable `dev`-only tools repo (writable only by `dev-tools-builder`, readable by no
    other project) and AR Docker Hub remote repo in `europe-west2` for stock
    `postgres:18@sha256:...`;
  - defines the ephemeral four-container Gen2 Cloud Run v2 `dev` service
    (`EXECUTION_ENVIRONMENT_GEN2`, `cpu_idle = true`, `startup_cpu_boost = true`, scale to
    zero, max 1 instance, `2 vCPU / 2 GiB` initial total: `postgres` 768 MiB listening on
    `127.0.0.1:5432` only with `empty_dir` `MEMORY` `256Mi` & `tcp_socket` probe ->
    `dev-oidc` 512 MiB with `/health` `period = 2s, failure_threshold = 60` -> `app` 512 MiB
    running `STY-118`'s image with `command`/`args` override, `ROADMAPS_ENV=dev`, `/ready`
    probes passing explicit `httpHeaders` `Host` per `STY-118` D2 -> `ingress` 256 MiB port
    `8080`; `iap_enabled = true`, `invoker_iam_disabled = false`, `ignore_changes` on
    container images, initializing `app`, `dev-oidc` and `ingress` to an explicit
    digest-pinned minimal placeholder image whose contract is documented in `infra/envs/dev/`
    and checked by `terraform test` — answering each container's initial startup probe on
    its configured port under its initial `command`/`args` so the first `infra-apply`
    creates a healthy revision without deploying any API or mock code, and neither echoing
    nor logging request headers or cookies — until `STY-126`'s first verified `deploy-dev`
    replaces them);
  - grants `roles/iap.httpsResourceAccessor` on `dev` strictly to `wales.nhs.uk` accounts
    from `.tfvars` plus the single `dev-app-deployer` SA exception (`STY-119` D28), and
    `roles/run.invoker` to IAP's service agent alone;
  - defines `build-prod`, `build-dev-tools` and `deploy-dev` triggers and Pub/Sub wiring
    (no PR triggers, every GitHub push trigger pinned to `^main$`, no `includedFiles`
    filters on join triggers) and runs `infra-apply` with `-lock-timeout` enforcing the
    older-commit refusal inside the locked apply (`STY-119` D21).
- **Cloud Build pipeline configs & verification scripts (`infra/cloudbuild/`,
  `infra/bootstrap/`)** (`STY-119` D18, D21, D22, D27, D28, D31, D32):
  - `infra-apply`, `build-prod` (runs `STY-118`'s shared proof script, publishes only the
    production image via top-level `images:` with `options.requestedVerifyOption: VERIFIED`),
    and `build-dev-tools` (`VERIFIED` to the `dev`-only repo);
  - inline `policy-check` config/script (`dev-policy-checker` SA, strictly project-scoped
    inside `dev`, zero folder/org IAM read): triggered on every terminal `infra-apply`
    status and on schedule; re-reads `infra-apply` via Cloud Build API, tags its build
    with that `infra-apply` build ID and `COMMIT_SHA`, and checks effective org policies,
    all three IAP levels (`iap_web`, `iap_web/cloud_run-<region>`, service) via a narrow
    read-only IAP role (never `iap.admin`), `dev` service IAM and config (no Google/Entra
    env vars, loopback DB, `invoker_iam_disabled = false`, `iap_enabled = true`), and
    project + SA IAM across all six SAs for `iap.webServiceVersions.accessViaIAP`,
    `run.routes.invoke`, `signJwt`, `signBlob`, `getAccessToken`, `getOpenIdToken`,
    `actAs` and `implicitDelegation` (allowing only bootstrap-declared grants, standard
    Google service agents, `.tfvars` `wales.nhs.uk` users and `dev-app-deployer` on IAP;
    failing closed on any extra binding or unreadable policy);
  - `deploy-dev` config/script (`dev-app-deployer` SA, Pub/Sub subscription filtered to
    `status == SUCCESS` on upstream trigger names, treated as wake-up only): re-reads
    `infra-apply`, `policy-check` (tied to that `infra-apply` build ID), `build-prod` and
    `build-dev-tools` directly from the Cloud Build API (`buildTriggerId`,
    `serviceAccount`, config source, `COMMIT_SHA`); deploys only when `COMMIT_SHA` is the
    newest `^main$` `build-prod` run and either a descendant of the commit recorded on
    `dev` or the first verified deploy while `dev` still runs the pinned initial
    placeholder digest (updating conditionally on the Cloud Run v2 `etag` or re-checking
    after update, else exiting superseded); verifies each digest's SLSA v1.0 DSSE signature against a
    verifying public key pinned in the repository (`verified-builder` KMS resource name
    and public-key checksum — never resolved from the envelope's `keyid`, failing closed
    while unpinned until `STY-126` pins the observed `europe-west2` key) and asserts
    `buildConfigSource.repository`, `refs/heads/main`, repo-tracked build config `path`,
    `triggerUri`, user-substitution allow-list and matching `gitCommit` from that same
    verified payload; updates `dev` via `gcloud run services update --container=… --image=…`;
    and runs the post-deploy IAP smoke check (unauthenticated refusal, signed-JWT `/`
    `200` with ADR-020 headers, `/ready` `200`, mock sign-in redirect to
    `<origin>/__dev-oidc/authorize` `200`, and `404` on blocked mock paths);
  - `infra/cloudbuild/step-images.compose.yaml` pinning every Cloud Build step image by
    versioned tag and `@sha256:` digest, registered with Dependabot `docker-compose`
    (7-day cooldown).
- **GitHub Actions CI (zero GCP credentials, no PR `terraform plan` comment)** (`STY-119`
  D13, D23, D31): `terraform fmt -check -recursive`, `terraform validate` (`-backend=false`),
  `terraform test` (`mock_provider` asserting IAM/IAP/trigger/no-sidecar negatives),
  `tflint` (Google plugin), checksum-verified `trivy config` binary (never `trivy-action`,
  inline no-CMEK suppressions), the `STY-119` D13 public-repo identifier regex check over
  `infra/` and `docs/operations/google-cloud-hosting.md`, the `step-images.compose.yaml`
  verbatim lockstep check over `infra/cloudbuild/*.yaml` and `infra/bootstrap/`'s inline
  `policy-check` config, and unit tests for the DSSE SLSA verifier and `policy-check`
  evaluator.
- **Hosting runbook (`docs/operations/google-cloud-hosting.md`)**: complete step-by-step
  instructions for `infra/bootstrap/`, installing the repo-scoped GitHub App and taking
  its installation ID out of band, `STY-119` D14 browser-flow vs classic PAT test,
  `STY-119` D15 bot `Read`/no-role check, naming by role who may write the private IAP
  list in the config bucket (`STY-119` D13), org-admin IAM Deny policy and out-of-band
  ancestor-binding check (at bootstrap and folder moves), guard alerts and the operator
  response action for a failed `policy-check` alert (remove/revert the bad binding or
  disable `dev` via manual scaling 0), noting that a Dependabot bump to a step image used
  by `policy-check` requires an operator bootstrap re-apply (`STY-119` D31), cold-start
  calibration, reaching `dev` through IAP, and `dev`'s ephemeral/no-real-data rules
  (marking steps awaiting `STY-126`'s first live run).

## Acceptance criteria

### S1: Public repository holds zero internal GCP identifiers, reconnaissance inventory or static credentials (`STY-119` S1)

**Given** the committed files under `infra/`, `docs/` and Cloud Build configs
**When** inspected and validated
**Then** no GCP project IDs or numbers, folder IDs, billing IDs, cost codes, Workspace
customer IDs, personal emails, unset org-policy inventories or service account keys appear
in the repository
**And** all environment-specific identifiers are supplied via variables/substitutions
**And** what Cloud Build reports on GitHub's checks is only what the owner accepted in
`STY-119` D6.

### S2: `terraform fmt`, `validate`, `test`, static scans and lockstep checks pass in GitHub Actions CI without GCP access (`STY-119` S5, D13, D23, D31)

**Given** any pull request touching `infra/` (or `docs/operations/google-cloud-hosting.md`)
**When** GitHub Actions CI runs
**Then** `terraform fmt -check -recursive`, `terraform validate` (`-backend=false`),
`terraform test` (`mock_provider`), `tflint` (Google plugin), checksum-verified
`trivy config`, the public-repo identifier regex check and the `step-images.compose.yaml`
lockstep check all run and pass with zero GCP credentials in GitHub Actions and no PR
`terraform plan` comment.

### S3: Terraform modules, IAM boundaries, `policy-check` and DSSE SLSA verification fail closed on policy violations (IaC & pipeline definitions for `STY-119` S2–S4)

**Given** the `infra/bootstrap/`, `infra/modules/`, `infra/envs/dev/` stacks and Cloud
Build verification scripts
**When** evaluated with `terraform test` (`mock_provider`) and unit tests with synthetic
fixtures and test keypairs
**Then** the shared Cloud Run module accepts no extra containers, `dev` binds no
`allUsers`/`allAuthenticatedUsers` or PR triggers, `dev-prod-builder` holds no deploy or
`serviceAccountUser` rights, `dev-app-deployer` holds `roles/artifactregistry.reader`
only (never `artifactregistry.writer`), Cloud Run deploy rights on the `dev` service and
`roles/iam.serviceAccountUser` on `dev-runtime` alone, and `dev-infra-apply` holds none of
`projectIamAdmin`, `serviceAccountAdmin`, `connectionAdmin` or `denyAdmin`
**And** `policy-check`'s evaluator rejects any extra IAP binding at `iap_web`,
`iap_web/cloud_run-<region>` or service level, any extra `run.invoker`/signing/impersonation
binding, any Google/Entra env var, non-loopback DB, `invoker_iam_disabled = true`, or
unreadable policy
**And** the DSSE SLSA v1.0 verifier accepts a validly signed `refs/heads/main` payload
matching the pinned key and rejects a missing/unpinned key (failing closed until `STY-126`
pins the real `europe-west2` key), a tampered signature, an envelope signed by any key
other than the pinned verifying key (ignoring the envelope's `keyid`, per `STY-119` D18),
or any mismatched repository, ref, build config path, `triggerUri`, substitution or
`gitCommit`.

## Tests

- **GitHub Actions CI (wired into `ci-result`, zero GCP credentials)**:
  `terraform fmt -check -recursive`, `terraform validate`, `terraform test`
  (`mock_provider` asserting S3 IAM/IAP/trigger/no-sidecar negatives and that `dev`'s
  initial `app`/`dev-oidc`/`ingress` images equal the pinned minimal placeholder digest),
  `tflint` (Google plugin), checksum-verified `trivy config` binary, `STY-119` D13
  public-repo identifier regex check (with a unit test or planted-violation check proving
  it catches each forbidden pattern), and the `step-images.compose.yaml` verbatim lockstep
  check.
- **Verification-script unit tests**: deterministic unit tests for the DSSE SLSA v1.0
  verifier (synthetic keypair: valid pass; unpinned/missing key, tampered signature,
  envelope `keyid` ignored, wrong repo/ref/config path/triggerUri/substitution/commit all
  fail closed) and for `policy-check`'s policy evaluator (all three IAP levels, service
  `run.invoker`, project/SA IAM permissions, Cloud Run config, org policies and unreadable
  policy refusal).

## Decisions

- **D1** (owner, 2026-12-02, from archived `STY-119` D1–D8, D12–D23, D26–D32): inherits
  all architecture, IAM, bootstrap-vs-`dev` boundary, 2nd-gen GitHub connection, no-CMEK,
  private GCS `.tfvars` bucket, five guard alerts, project-scoped inline `policy-check`,
  three parallel `^main$` triggers + `deploy-dev` Pub/Sub join, DSSE SLSA verification,
  CI check list and `step-images.compose.yaml` lockstep decisions recorded in archived
  [STY-119](../_archive/EPC-023-hosting-and-infrastructure-security/STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md)
  and `ADR-021 §STY-119 amendments`.
- **D2** (owner, 2026-12-02, archived `STY-119` D33): split `STY-119` into `STY-124`
  (Python/container `dev` mode & tools), `STY-125` (IaC, Cloud Build configs, CI &
  runbook) and `STY-126` (live GCP bootstrap, pinning the observed `europe-west2` SLSA
  verifying key and live end-to-end proofs). Until `STY-126` pins the observed key,
  `deploy-dev`'s verifier fails closed on the unpinned key configuration rather than
  skipping signature verification.

## Starting point

- Audited against the DHCW `dev` GCP project on 2026-12-01 and 2026-12-02 (inherited from
  archived `STY-119` and [EPC-023 Findings](README.md#findings) F1–F4):
  - Enforced org policies: `cloudbuild.disableCreateDefaultServiceAccount`,
    `iam.automaticIamGrantsForDefaultServiceAccounts`,
    `iam.disableCrossProjectServiceAccountUsage`, `sql.restrictPublicIp`,
    `compute.skipDefaultNetworkCreation`, `compute.vmExternalIpAccess`,
    `storage.uniformBucketLevelAccess`, `storage.publicAccessPrevention` and
    `iam.allowedPolicyMemberDomains`.
  - Verified GCP facts: Cloud Run v2 has no run-to-completion init containers (any exiting
    container terminates the instance); `empty_dir` `MEMORY` volumes count against the
    mounting container's memory limit; creating/updating a Cloud Build trigger with a
    user-managed SA requires `iam.serviceAccounts.actAs` on that SA; Cloud Asset Inventory
    `analyze-iam-policy` does not index resource-level `iap.googleapis.com/Web*` bindings
    and `gcloud iap web get-iam-policy` inspects only the single resource named (so
    `dev-policy-checker` reads all three IAP levels directly: `iap_web`,
    `iap_web/cloud_run-<region>`, and the service); `allowedPolicyMemberDomains` is
    non-retroactive (blocks new bindings only); `slsa-verifier` is archived by its
    maintainers.
  - `build/ci-workflow.test.ts` fails if any new CI job is missing from `ci-result`'s
    `needs:`.

## Out of scope

- Executing `infra/bootstrap/` against the live `dev` project, pinning the observed
  `europe-west2` SLSA verifying key, calibrating live cold-start memory/probes and running
  live IAM/IAP/alert proofs:
  [STY-126](STY-126-live-dev-gcp-bootstrap-provenance-key-pinning-and-verification.md).
- Pull-request `terraform plan` comments and CMEK: permanently excluded (`ADR-021`,
  `STY-119` D16, D23).
- Cloud SQL, VPC, Private Service Access, migration job, `pre-prod`, custom domain, HTTPS
  Load Balancer, Cloud Armor and Cloud CDN:
  [STY-120](STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md).
- `prod`, Cloud Deploy promotion and Google Workspace OIDC:
  [STY-121](STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md).
- Platform operator jobs, scheduled purges, 2-year audit export, hosted tracing and DHCW
  security alerting:
  [STY-122](STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md).
