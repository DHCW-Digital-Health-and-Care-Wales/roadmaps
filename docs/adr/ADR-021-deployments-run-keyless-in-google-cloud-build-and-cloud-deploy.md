# ADR-021: Deployments run keyless in Google Cloud Build and Cloud Deploy, from Terraform, across three projects

- Status: Accepted (owner, 2026-12-01 and 2026-12-02, EPC-023 planning)
- Date: 2026-12-01 (last amended 2026-12-30, STY-265 / STY-266 / STY-312–STY-314)

## Binding rules

_Synced through: STY-265 / STY-266 / STY-312–STY-314 amendments; sections below are
authoritative on conflict._

- **Keyless GCP, zero GitHub creds**: Cloud Build builds and Cloud Build/Deploy promotes
  under keyless user-managed SAs (Terraform under `infra/`). GitHub Actions runs CI only
  (WIF, SA keys, PR `terraform plan` rejected). No Cloud Build PR triggers; 2nd-gen
  `europe-west2` repos (1st gen rejected) with out-of-band repo-scoped GitHub App/Secret
  Manager token (expiring self-refreshing browser token if narrower than classic `repo` PAT
  under per-secret `secretAccessor`/refresh-only `secretVersionAdder`, else classic PAT),
  Google-managed encryption (no CMEK).
- **Three `europe-west2` projects**: `dev` holds fake data only, no public endpoint
  (`wales.nhs.uk` IAP allow-list; no internal-only ingress), two ephemeral `0..1` Cloud Run
  services with seeded sidecar DB: `roadmaps` (`editor`, `dev-oidc`) and `roadmaps-public`
  (`public`, `dev-seed` `/health`, no `mock_oidc`/cookies, `roadmaps_site_reader_login`),
  sharing `dev-runtime` (no extra project grants), no `public-site` bundle. `pre-prod`
  mirrors `prod` (real data, DHCW Workspace sign-in, edge, approval, Phase 1 sign-off; no
  HA, 7d UK backups + 7d PITR, `STY-266`); `prod` is live.
- **Edge, promotion and approval**: Prove edge (custom domain, LB, Cloud Armor) on
  `pre-prod` before real data; promote verified digests, never rebuilt. Owner approves
  `pre-prod`/`prod` promotions in GCP from an account outside agent sessions (`STY-121` D2).
  In `pre-prod` (`STY-265`): owner publishes a `main` commit SHA to `promote-check-start`
  (no webhook/API key); `promote-check` (narrow read-only `dev` grants, zero pre-approval
  `actAs`) verifies `dev` revisions, SLSA v1.0 provenance, Trivy scan (archived SBOM, no
  separate signed attestation), `policy-check` and platform/purge currency, copies digest +
  DSSE envelope into `pre-prod`, and wakes `promote-deploy` (Cloud Build `approvalRequired`,
  96h freshness, offline provenance, `api-migrate` before digest patch).
- **Bootstrap boundaries**: `infra/bootstrap/` (`dev`) owns 7 SAs, project IAM,
  `actAs`/self-sign grants, audit configs (Secret Manager, Cloud Build, GCS,
  `iap.googleapis.com` `DATA_WRITE`), `infra-apply`/`policy-check` triggers, GCS
  `policy_check.py`, relay, 7 alerts and project IAP; `infra/envs/dev/` holds resources
  only (`dev-infra-apply` lacks `projectIamAdmin`, `serviceAccountAdmin`, `connectionAdmin`,
  `denyAdmin`, IAP-write, reading `dev.tfvars.json` alone; org admins apply IAM Deny where
  permitted). `infra/bootstrap-env/` (`pre-prod`/`prod`, `STY-312`) owns shared 6h
  `policy-check` (zero waivers, GA `roles/iap.viewer`, per-backend `iap_backends` +
  explicit invocation mode, project/SA watched IAM), permanent `iap.googleapis.com`/audit/
  alerts, `security-alerts`, secret shells/IAM (`google-client-secret`,
  `platform-operator-output`), and bounded `<env>-infra-apply` (custom `getAccessToken`,
  no `restoreBackup`/deletes; `pre-prod` bounds complete at `STY-268`; bypass/indirect
  secret-read risk accepted in `TM-63`).
- **Parallel `dev` pipeline and relay**: Parallel `^main$` triggers (`infra-apply` with
  `-lock-timeout`/older-commit guard, `build-prod`, `build-dev-tools`). Bootstrap's
  Eventarc+Workflows relay (`dev-build-relay`, no `actAs`) wakes `policy-check` (every
  terminal `infra-apply` + schedule) and `deploy-dev` (upstream builds); no trigger reads
  `cloud-builds` or self-wakes; alert watches relay edits/deletions. `deploy-dev` re-reads
  all 4 builds, deploys only newest `^main$` descendant (`etag`/post-update), verifying
  SLSA v1.0 DSSE against a repo-pinned key (never `keyid`).
- **Fail-closed `policy-check`, SA keys and IAP settings**: `policy-check` fetches
  `policy_check.py` under inline `filesha256`, stays project-scoped (org admins audit
  ancestor IAM out-of-band), inventories all Cloud Run regions+`global` (failing closed on
  extras, unreachable regions or missing declared services/triggers), forbids user SA keys
  (alert on create/upload), and skips `waived_org_policies` (`dev` alone, private record;
  none in `pre-prod`/`prod`). `dev` sets project `allow_http_options=false` via `gcloud`
  and checks all 4 IAP levels via `roadmapsIapPolicyReader` (`UpdateIapSettings` alert).
- **Accepted risks and transition gates**: Dropped `dev` relay events neither alert nor
  retry (`DEF-047` D5); public checks expose `dev` project ID/trigger (`STY-119` D6);
  Cloud-Build-only regions unread (`STY-126`); token outcomes private (`STY-126` D8).
  `pre-prod`/`prod` enforce per-environment `infra/org-policies.json`
  (`run.allowedIngress = internal-and-cloud-load-balancing`, `invoker_iam_disabled = true`
  except during temporary `pre-prod` IAP per `STY-291` D5 / `STY-312` `iap_backends`,
  `dev`-only `run.managed.requireInvokerIam`, zero waivers), runtime pulls from own
  immutable registry
  (`pre-prod-checker` alone reads `dev`), split VPC egress (public/migrate sealed; editor
  moves to static Google OIDC endpoints + `private.googleapis.com` `ALL_TRAFFIC` in
  `STY-314`, fallback `PRIVATE_RANGES_ONLY` until Entra), and passwordless IAM Data API
  `bootstrap.sql` (ephemeral `postgres` fallback). `pre-prod` awaits Phase 1 sign-off
  before API deploy and `STY-312`, `STY-266`, `STY-265`, `STY-267`, `STY-268`, `STY-314`,
  `STY-313` before real data (`prod`: `STY-121`, `STY-122`); ADR-007 serves GitHub Pages
  until EPC-028.

## Context

The API, its database and the editor it serves (ADR-020) need hosted environments in
Google Cloud (ADR-015, ADR-017). A read-only audit of DHCW's `dev` project found that the
organisation policy `constraints/iam.workloadIdentityPoolProviders` denies external
identity providers, so GitHub Actions cannot federate into Google Cloud without an
organisation-policy exception, while Cloud Build and Cloud Deploy are permitted. This
repository is public, and agent sessions hold the `main` ruleset's bypass credential
(`STY-087` D9), so neither a GitHub approval nor a push to `main` alone proves a human
chose to release.

## Decision

- **Deployments run inside Google Cloud**: Cloud Build builds the container image, and
  Cloud Build or Cloud Deploy promotes it, each under an explicit user-managed service
  account with no service account key. Infrastructure is Terraform under `infra/`.
- **GitHub Actions runs CI only** and holds no Google Cloud credential. Cloud Build never
  runs on a pull request; the `dev` build trigger fires only on pushes to `main`.
- **Three projects in `europe-west2`**:
  - `dev` holds fake data only and has no public endpoint: only NHS Wales
    (`wales.nhs.uk`) Workspace accounts granted access reach it, and that identity rule is
    the control, with no network restriction such as internal-only
    ingress. It is ephemeral: one Cloud Run service scaling to zero, its database a
    sidecar seeded on every start, with mock sign-in (ADR-018 _EPC-023 amendments_).
  - `pre-prod` mirrors `prod`, real data and DHCW Google Workspace sign-in included,
    behind the same edge, approval gate and Phase 1 cyber security sign-off (ADR-018).
  - `prod` is the live service.
- **The edge is first proven on `pre-prod`** (custom domain, load balancer, Cloud Armor),
  before it holds real data.
- **Images are promoted by digest, never rebuilt.** Their build provenance is verified
  before `pre-prod` or `prod` takes them, and the owner approves every promotion into
  `pre-prod` and `prod` through a gate in Google Cloud, independent of GitHub.
- **Rejected**:
  - GitHub Actions Workload Identity Federation: denied by the organisation policy, and an
    exception would put a cloud credential in the CI that runs on pull requests.
  - A service account key stored as a GitHub secret: a long-lived static credential.
  - **Cloud Build repositories 1st gen** (`STY-119` grilling, 2026-12-02): its authorisation
    mints a GitHub user token ("act on your behalf") that Google holds out of our sight;
    2nd gen stores the token in Secret Manager inside our project, where we control IAM,
    IAM Deny policies, audit logs and read alerts.
  - **Customer-managed Cloud KMS keys (CMEK)** (`STY-119` D16, `STY-121` D4): Google-managed
    encryption covers encryption at rest across `dev`, `pre-prod` and `prod` without
    non-destroyable KMS key-lifecycle and key-IAM lock-out overhead (superseding the earlier
    data-protection CMEK deferral).
  - **Pull-request `terraform plan` comments** (`STY-119` D23): incompatible with zero GCP
    credentials in GitHub Actions, no Cloud Build PR triggers, and public-repository
    hygiene (live plans expose project IDs, SA emails, `run.app` URLs and IAP user emails).

The controls that carry this out (separate build and deploy identities, the provenance
check, the approval account kept out of agents' reach, the GitHub connection's token)
are EPC-023's stories: `STY-124`–`STY-126` (superseding `STY-119`) for `dev`,
`STY-254`–`STY-258` and `STY-264` (superseding `STY-120`) for the edge and `pre-prod`,
`STY-265` for `pre-prod`'s promotion, and `STY-121` for `prod`.

### STY-119 amendments

From the owner's `STY-119` grilling and Round 1 security-review follow-up (2026-12-02,
`STY-119` D14–D32); the rest of _Decision_ stands.

- **Cloud Build repositories 2nd gen in `europe-west2`**: the connection and every trigger
  live in `europe-west2`. Installing the Cloud Build GitHub App (scoped solely to this
  repository) and creating the token stay out of band of Terraform (never in `secret_data`
  or Terraform state). The console/`gcloud` browser flow is tested once at bootstrap as the
  bot account and adopted only if narrower than a classic `repo` PAT, expiring and
  self-refreshing, and functional after revoking `secretmanager.admin` to per-secret
  `secretAccessor` (plus `secretVersionAdder` only if refresh needs it; returning to the
  owner if non-expiring); otherwise the out-of-band classic PAT stands (`STY-119` D14).
- **Bootstrap owns identities and guardrails**: `infra/bootstrap/` (with its own state
  bucket) owns user-managed SAs, project-level SA roles, SA-level `actAs`/self-sign grants,
  Secret Manager/Cloud Build/GCS Data Access audit configs, the `infra-apply` trigger, the
  inline `policy-check` trigger (loaded from `infra/bootstrap/`, never read from `main`),
  and the guard alerts (six since the _STY-126 amendments_), while `infra/envs/dev/` holds only resource-level
  infrastructure — so `dev`'s automated `infra-apply` SA holds neither `projectIamAdmin`,
  `serviceAccountAdmin`, `connectionAdmin` nor `denyAdmin`. Where DHCW permits deny
  policies, DHCW's organisation administrators apply the project-level IAM Deny policy on
  `dev` (`STY-119` D17, D26, D32).
- **Project-scoped `policy-check`, out-of-band ancestor check**: `policy-check` stays
  strictly inside `dev` (zero folder/org IAM read on any `dev` SA), while DHCW's
  organisation administrators verify ancestor folder/org IAM bindings out of band at
  bootstrap and whenever `dev` moves folder (`STY-119` D32).
- **`dev` builds and checks run in parallel per commit**: three independent `^main$` push
  triggers (`infra-apply`, `build-prod` and `build-dev-tools`) run on the same commit SHA
  (`infra-apply` with `-lock-timeout` and an in-lock older-commit guard), `policy-check`
  runs post-apply on every terminal `infra-apply` status plus a bootstrap-owned schedule,
  and `deploy-dev` re-reads all four builds (`infra-apply`, `policy-check`, `build-prod`
  and `build-dev-tools`) directly from the Cloud Build API, deploys only the newest
  `^main$` descendant commit (conditional on Cloud Run v2 `etag` or post-update check), and
  verifies each digest's SLSA v1.0 DSSE signature against a verifying public key pinned in
  the repository (never resolved from the envelope's `keyid`) and asserts fields from that
  same verified payload before updating `dev` (`STY-119` D18, D21, D27).

### STY-126 amendments

From the owner's decision while bootstrapping `dev` (2026-12-04, `STY-126` D3), and the
controls that change's reviews added beside it; the rest of _Decision_ and the _STY-119
amendments_ stands.

- **An organisation policy waived for `dev` alone**: the owner may accept that `dev` runs
  without one of the organisation policies `infra/org-policies.json` lists. Both
  stacks' private variables files list it (`waived_org_policies`), and neither
  `infra/envs/dev/` nor `policy-check` then reads or judges it. Which, if any, `dev`
  waives, and the compensating controls, are recorded in DHCW's private governance record
  alone. `pre-prod` and `prod` waive none.
- **Service account keys are checked as well as blocked**: `policy-check` fails on any
  user-managed key on any service account in `dev`, and a sixth guard alert fires on any
  key created or uploaded there, so the guard alerts are six. Any grant that can create a
  key is watched like one that can act as the account.
- **`policy-check` inventories every region**: it lists Cloud Build triggers and Cloud
  Run services in every region, following every page, and fails on any but the
  pipeline's, rather than relying on a locations policy to keep them in `dev`'s. A list
  that names a region it could not reach, or lacks `dev`'s region or service, fails
  closed. Cloud Build has no list of its locations, so triggers are read in every
  location Cloud Run lists, and global: a region only Cloud Build serves would go unread
  (none does today).

### DEF-047 amendments

From the owner's decision when the first bootstrap apply found that Cloud Build refuses a
trigger on its own `cloud-builds` topic (2026-12-04, `DEF-047` D1); the rest of _Decision_
and the amendments above stands.

- **A relay wakes the pipeline's chained triggers**: an Eventarc trigger on
  `cloud-builds` hands each message to a workflow. The workflow copies each finished
  build to the wake topic of every trigger that wakes on that build's trigger:
  `policy-check`'s on `infra-apply`, and `deploy-dev`'s on its upstream builds. No
  trigger listens on `cloud-builds`, nor wakes on its own builds. The bootstrap owns the
  relay. The `policy-check` guard alert fires on any change to or deletion of its workflow
  or Eventarc trigger, whose writes Eventarc logs.
- **A seventh service account**: the relay runs as `dev-build-relay`, which can start
  workflows and publish to the wake topics alone, and acts as no one.
- **The relay's residual risk, which the owner accepted (`DEF-047` D5)**: nothing alerts
  when a finished `infra-apply`'s notification does not reach `policy-check`, through an
  operator's change to the relay's Pub/Sub resources or through the build itself, and a
  failed relay run is not retried. The relay tries each wake topic even when another
  fails, so `deploy-dev`'s route cannot stop `policy-check`'s. `deploy-dev` then stays
  closed, and that `infra-apply` goes unchecked until the next scheduled `policy-check`.

### STY-159 amendments

From the owner's grilling of `STY-159` (2026-12-07, rounds 1–2, after consulting Opus;
`STY-159` D1–D5; delivered across `STY-162`, `STY-163` and `STY-159` after `refine-sizing`,
2026-12-08); the rest of _Decision_ and the amendments above stands.

- **Two ephemeral scale-to-zero Cloud Run services in `dev`**: refining _Decision_'s "one
  Cloud Run service scaling to zero", `dev` runs two IAP-gated `0..1` services in
  `europe-west2` — `roadmaps` (`ROADMAPS_SERVE_MODE=editor`, with `dev-oidc`) and
  `roadmaps-public` (`ROADMAPS_SERVE_MODE=public`, with `dev-seed` minimal `/health` and zero
  `mock_oidc` or cookies, connecting as `roadmaps_site_reader_login`), sharing `dev-runtime`
  SA (asserted to hold zero extra project grants in `policy-check`). `dev` hosts no static
  `apps/public-site` bundle (CI proves the API-built site in `STY-158`).
- **Bootstrap-owned GCS `policy_check.py` verified by inline `filesha256`**: refining
  _STY-119 amendments_'s inline `policy-check` delivery, `infra/bootstrap/` uploads
  `policy_check.py` to the bootstrap-owned config bucket, adds a separate
  `roles/storage.objectViewer` grant for `dev-policy-checker` alone conditioned strictly on
  that exact object (keeping the existing `dev-variables-only` condition on `dev.tfvars.json`
  unchanged so `dev-infra-apply` can read no other config object), and pins `filesha256`
  inline in the trigger step, verifying `sha256sum -c` before running Python. The inline
  hash — not bucket ACLs alone — is the integrity control (a replaced object fails
  `policy-check` closed), preserving the trust boundary that no commit on `main` can alter
  `policy-check` while retiring Cloud Build's 10,000-character per-arg limit for the
  evaluator.
- **Multi-service `policy-check`, multi-level IAP `allow_http_options` check, IAP
  `DATA_WRITE` audit logging and a seventh guard alert**: `infra/bootstrap/` sets
  `access_settings.cors_settings.allow_http_options = false` explicitly at
  `projects/{project_id}` with `gcloud iap settings set` from the operator's bootstrap apply
  (the pinned provider's `google_iap_settings` drops an explicit `false`, `STY-162` D5),
  overriding any org or folder ancestor without granting `dev-infra-apply` any IAP settings
  write right.
  `policy-check` verifies the declared list of `dev` services (`roadmaps`, `roadmaps-public`)
  and asserts project-level `allow_http_options` is explicitly `false` and lower levels
  (`iap_web`, `iap_web/cloud_run-<region>` and each service) are unset or `false` via
  `getSettings` permissions (`iap.projects.getSettings`, `iap.web.getSettings`,
  `iap.webTypes.getSettings`, `iap.webServices.getSettings`) on `roadmapsIapPolicyReader`.
  Because Google records `UpdateIapSettings` as a Data Access (`DATA_WRITE`) audit log rather
  than Admin Activity, `infra/bootstrap/audit.tf` enables `iap.googleapis.com` with log-type
  set `["DATA_WRITE"]` only (excluding `ADMIN_READ` and `DATA_READ`) to feed the seventh
  guard alert in `infra/bootstrap/alerts.tf` (matching `serviceName` and `methodName` with no
  `logName` clause).

### STY-120 amendments

From the owner's `STY-120` grilling (2026-12-21 Rounds 1–2, with Opus; `STY-120` D5,
D8–D11, D13, D16, split into `STY-254`–`STY-258`); the rest of _Decision_ and the
amendments above stands.

- **Per-environment organisation policies and LB-fronted backend auth** (D5):
  `infra/org-policies.json` splits per environment without adding waivers to `pre-prod`
  or `prod` (`STY-121` D6). `dev` keeps `constraints/run.managed.requireInvokerIam`;
  `pre-prod` and `prod` set `invoker_iam_disabled = true` on their two LB-fronted Cloud
  Run services (leaving `constraints/iam.allowedPolicyMemberDomains` untouched everywhere
  with zero `allUsers` exceptions), paired with `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER`,
  `default_uri_disabled = true`, and project-enforced `constraints/run.allowedIngress` =
  `internal-and-cloud-load-balancing`.
- **Reusable `infra/bootstrap-env/` and project-local immutable Artifact Registry** (D10,
  D16): non-`dev` projects bootstrap from `infra/bootstrap-env/` (adopting `STY-240`'s
  `$PROJECT_ID-bootstrap-state` without `dev`'s IAP or auto-apply triggers) and hold their
  own `--immutable-tags` Artifact Registry repository; promotion copies provenance-verified
  digests into the target project's registry rather than granting cross-project pull access
  on `dev`.
- **Split VPC egress and named editor residual risk** (D13): `roadmaps-public` and
  `api:migrate` run on an isolated `/26`+ subnet with Direct VPC Egress `ALL_TRAFFIC`, no
  Cloud NAT, Private Google Access OFF and a firewall allowing only `tcp:5432` to the
  Cloud SQL PSA range (zero internet egress); `roadmaps` (editor) uses
  `PRIVATE_RANGES_ONLY` with unrestricted outbound internet egress accepted as a named
  residual risk until any environment (`pre-prod` or `prod`) holds real data or Entra is
  added (when Cloud NGFW Standard FQDN rules + Cloud NAT are revisited).
- **Passwordless IAM `bootstrap.sql` via Cloud SQL Data API** (D11): hosted
  `bootstrap.sql` runs passwordlessly via Cloud SQL Data API (IAM sign-in) as a
  temporary operator `CLOUD_IAM_USER` granted `cloudsqlsuperuser` (`SET ROLE
cloudsqlsuperuser`, granting caller roles within that session before removing the
  temporary user and confirming `DISALLOW_DATA_API`); an ephemeral `postgres` password
  held in a regional secret for the run — followed by deleting the secret, re-rotating
  `postgres` to a discarded random password, and confirming `DISALLOW_DATA_API` — is the
  fallback if live proof shows Data API or `cloudsqlsuperuser` cannot complete it, and an
  IAP-tunnelled private VM (deleted afterwards with its firewall rules and tunnel IAM
  inventoried) only if DHCW blocks Data API.

### STY-265 / STY-266 amendments

From the owner's answers on 2026-12-23 (`STY-265` D1, D2; `STY-266` D2). The rest of
_Decision_ and the amendments above stands.

- **A GitHub release starts a `pre-prod` promotion; it never deploys one.** Publishing a
  release picks the commit. A GitHub webhook starts a run in `pre-prod` that finds the image
  already built for that commit, verifies its provenance, scans it, and refuses a commit that
  is not on `main`, that `dev` never ran, or that is older than what `pre-prod` runs.
- **The owner's approval comes after the checks** and is held by Cloud Deploy. Only then does
  the database migrate and the new version deploy.
- **A webhook, not a GitHub-connected trigger**: that trigger would publish the project's ID
  on the repository's public checks for good and put a GitHub token in `pre-prod`. It does
  need a Google Cloud API key and a secret held in GitHub's webhook settings, an exception
  to holding no Google Cloud credential in GitHub: assume an agent session can read both, so
  they may only start a run that waits. If DHCW's organisation policy refuses the key, the
  owner starts the promotion by hand, and the checks and approval stay the same.
- **`pre-prod` runs without regional high availability**, an exception to mirroring `prod`: it
  has UK backups and point-in-time recovery, and `prod` keeps the standby.
- **`pre-prod`'s gates before real data are `STY-265`–`STY-268`**, split from `STY-121` and
  `STY-122`, which now hold `prod`'s.

### STY-291 amendments

Under the owner's `STY-291` D1 and D5 and `STY-258` D12, `pre-prod` alone may temporarily
keep Cloud Run's invoker checks on. Only the project's IAP agent invokes both
services. On both serving backends (ADR-020), IAP may admit individual NHS Wales
accounts, every account in the Workspace customer that owns `wales.nhs.uk`
(`domain:wales.nhs.uk`), or both. The application
still authenticates users itself. Ingress, disabled default URLs, organisation
policy checks and the normal `STY-120` rules outside this mode stand.

### STY-265 / STY-266 / STY-312–STY-314 amendments

From the owner's `STY-265` and `STY-266` grilling (2026-12-30, R1–R2, with Opus),
superseding the GitHub release webhook, Cloud Deploy and `STY-265`–`STY-268` gate-list parts
of _STY-265 / STY-266 amendments_ above; the rest of _Decision_ and earlier amendments
stands.

- **Manual Pub/Sub start and two-trigger Cloud Build approval in `pre-prod` (`STY-265`
  D9–D10)**: the owner starts promotion from their isolated `STY-121` D2 host by publishing
  a 40-character `main` commit SHA to `promote-check-start` (`roles/pubsub.publisher` on
  that topic alone, zero API key, zero webhook secret, zero `builds.create` or `actAs`).
  `promote-check` (`pre-prod-checker`, zero `actAs` on deployer/runtime/migrate) runs all
  checks and publishes to `promote-deploy-wake`, creating a `PENDING` `promote-deploy`
  Cloud Build run (`approval_config { approval_required = true }`, inline bootstrap-owned
  script, zero Eventarc/Workflows relay, zero Skaffold/Cloud Deploy drift). The owner
  approves in Cloud Console (within 96 hours of `promote-check`'s `finishTime`, enforced in
  code; `promote-deploy` verifies its own `APPROVED` state and verifies the stored DSSE
  provenance offline without reading `dev`, then runs `api-migrate` and patches only image
  digest + `roadmaps-commit` label on `roadmaps` and `roadmaps-public`).
- **Narrow read-only `dev` grants for `pre-prod-checker` alone (`STY-265` D11)**: amends
  the earlier no-cross-project-read rule for `pre-prod-checker` alone (repo-scoped
  `roles/artifactregistry.reader` on `dev`'s `roadmaps` repo,
  `roles/containeranalysis.occurrences.viewer`, and service-scoped `roles/run.viewer` on
  `dev`'s two services, with `triggerUri` pinned). Runtime services still pull solely from
  their own project's immutable Artifact Registry.
- **Archived Trivy SBOM (`STY-265` D12)**: `promote-check` generates and archives an
  SPDX/CycloneDX SBOM in `pre-prod` with no separate signed SBOM attestation (owner
  confirmed non-material to Phase 1 cyber sign-off).
- **Guard rails, GA `roles/iap.viewer`, per-backend IAP and bounded `infra-apply`
  (`STY-312` D1–D5)**: `infra/bootstrap-env/` owns shared 6-hourly `policy-check` (zero
  waivers, predefined GA `roles/iap.viewer` settling `STY-121` D7, per-backend
  `iap_backends` + explicit invocation mode when off), permanent `iap.googleapis.com`
  enablement, `DATA_WRITE` audit logging and tamper alerts in both `pre-prod` and `prod`,
  and bounded `<env>-infra-apply` SAs impersonated via custom
  `iam.serviceAccounts.getAccessToken` (no `restoreBackup`/deletes; `google-client-secret`
  and `platform-operator-output` containers/IAM in `infra/bootstrap-env/`; promotion-bypass
  residual accepted in `TM-63`).
- **`pre-prod` backups and editor egress (`STY-266` D4–D5, `STY-314` D1)**: 7 daily
  automated UK backups + 7-day PITR with end-to-end PITR clone→restore drill and mandatory
  post-restore Terraform `backup_configuration` re-apply; editor egress pursues static
  Google OIDC endpoints + `ALL_TRAFFIC` `private.googleapis.com` (`199.36.153.8/30`) over
  Cloud NAT + Cloud NGFW Standard (falling back to `PRIVATE_RANGES_ONLY` until Entra if
  token exchange fails).
- **Four-story pre-real-data split (`STY-265` D15)**: `STY-312` (guard rails, bounded apply,
  `prod` bootstrap, budget), `STY-265` (promotion pipeline), `STY-314` (editor egress) and
  `STY-313` (pre-real-data access review, secret rotation and continuous audit-log
  reconciliation).

## Consequences

- The Cloud Build 2nd-gen GitHub connection holds one stored credential (an expiring,
  self-refreshing App-issued token via the browser flow if proven narrower at bootstrap,
  else a classic GitHub token), bounded in EPC-023's Design and `STY-119` (D14–D17); for
  `dev`, the outcome of `STY-119` D14's test and D15's check is recorded in DHCW's private
  governance record (`STY-126` D8). Cloud Build reports the `dev` project ID and trigger
  name on the repository's public checks, which the owner accepted (`STY-119` D6).
- Rejecting CMEK accepts Google-managed encryption keys across `dev`, `pre-prod` and `prod`
  (`STY-119` D16, `STY-121` D4); DHCW's org-level controls and per-secret IAM carry key
  access control.
- The owner both merges and approves, so the approval account's separation from agent
  sessions is the control (`STY-121` D2).
- `pre-prod` carries production's controls, and its cost except a standby database
  (`STY-266` D2). It waits for Phase 1 sign-off before its first API deployment (`STY-120`
  D2), and for guard rails, recovery, promotion, purges, security-event export, alerting,
  editor egress and access review (`STY-312`, `STY-266`, `STY-265`, `STY-267`, `STY-268`,
  `STY-314`, `STY-313`) before real data.
- ADR-007 still deploys the editor and public site to GitHub Pages until EPC-028's
  switch-over. `TM-63` in `docs/analysis/identity-threat-model.md` records the
  infrastructure controls.
