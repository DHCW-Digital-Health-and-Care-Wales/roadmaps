# STY-126: Live `dev` GCP bootstrap, SLSA verifying-key pinning and end-to-end deployment proof

- **Status**: Done — `dev` bootstrapped and deployed through the pipeline; Stage 3's
  proofs recorded, departures in Delivery. Split from
  `STY-119` by owner decision on 2026-12-02: live execution of `S2`–`S4` and `S6`,
  `D14`–`D18`, `D21`, `D27`–`D30`, `D32`; plus `STY-118` D2 probe check.
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard)
- **Binding ADRs**: ADR-021 §Decision, §STY-119 amendments & §STY-126 amendments, ADR-018 §EPC-023 amendments,
  ADR-017 §EPC-023 amendments, ADR-015, ADR-020
- **Suggested model**: Opus — live GCP bootstrap verification, SLSA key pinning, negative
  IAM/IAP security proofs and threat-model evidence
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/424
  (pre-Stage-1), https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/426,
  https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/429 (Stage 1),
  https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/430,
  https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/432 (Stage 2),
  https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/434 (Stage 3's
  calibration), https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/435
  (Stage 3's record)

## Summary

Runs `STY-125`'s bootstrap and `dev` stack against the live DHCW `dev` Google Cloud
project with the operator in staged merges: first bootstrapping and observing `deploy-dev`
fail closed specifically because the verifying key is unpinned, then landing a small
key-pinning PR (and a probe-fallback PR first if needed under `STY-118` D2) so
`deploy-dev` deploys verified digests on `^main$`, and finally running live security,
calibration, probe and browser sign-in proofs against that verified deployment, merging
any calibrated Terraform limits before the final docs-only PR carrying proven runbook
updates, verified threat-model rows and `Done`. No hand deploy or manual `deploy-dev` run
supplies any positive measurement or proof.

## Scope

- **Stage 1 — Live bootstrap, out-of-band governance & unpinned fail-closed proof**
  (`STY-119` D14–D18, D26, D32):
  - run `infra/bootstrap/` interactively using authenticated `gcloud` credentials;
  - install the Google Cloud Build GitHub App scoped solely to
    `DHCW-Digital-Health-and-Care-Wales/roadmaps` (taking its installation ID out of band),
    test the 2nd-gen browser flow once as the robot account per `STY-119` D14 (adopting
    only if its stored token is narrower than a classic `repo` PAT, expiring and
    self-refreshing, and working after revoking `secretmanager.admin` to per-secret
    `secretAccessor` + optional `secretVersionAdder`; returning to the owner if
    non-expiring, else classic PAT with expiry/rotation), and verify the bot account works
    at `Read` or with no explicit collaborator role (`STY-119` D15);
  - coordinate with DHCW's organisation administrators for the project-level IAM Deny
    policy (where permitted, `STY-119` D17), enforcement of `requireInvokerIam` /
    `disableServiceAccountKeyCreation` / UK `resourceLocations`, and the out-of-band
    folder/org ancestor IAM binding check (recorded in DHCW's private governance record,
    `STY-119` D32);
  - run the initial `infra-apply` (leaving `dev` healthy on `STY-125`'s pinned minimal
    placeholder image — never a hand-deployed API or tools image — and creating the
    `build-prod`, `build-dev-tools` and `deploy-dev` triggers), then trigger a `^main$`
    push (e.g. a small docs commit) so `build-prod` and `build-dev-tools` run on `^main$`,
    observing `deploy-dev` **fail closed specifically because the verifying key is
    unpinned** (not an `infra-apply` failure), and capture the `europe-west2` `VERIFIED`
    SLSA v1.0 payload schema (for `STY-121`) while fetching the verifying public key from
    Cloud KMS by its resource name in Google's `verified-builder` project (never copying
    key material from an envelope).
- **Stage 2 — Key-pinning PR & first verified `^main$` deploy** (`STY-119` D18, D21;
  `STY-118` D2):
  - open and merge a PR that **only pins the observed verifying public key** in the
    repository (its KMS resource name and public-key checksum re-derived independently by
    the PR's reviewer, passing `STY-125`'s CI checks and `S5`), observing `deploy-dev`
    verify and deploy both `^main$` digests onto `dev` from the placeholder revision
    through the normal push pipeline, and proving refusal on a manual `--sha` run and on a
    tools digest without provenance;
  - if Cloud Run does not honour `STY-118` D2's `httpGet` probe `Host` header override on
    that first deploy, merge a dedicated Terraform PR switching `app` to the TCP startup
    probe fallback (omitting the HTTP readiness probe, never widening
    `ROADMAPS_ALLOWED_HOSTS`) so Stage 2 completes with a verified, serving `dev`
    revision. If any stage cannot complete through the pipeline, stop and return to the
    owner rather than bypassing `deploy-dev`.
- **Stage 3 — Calibration, live security proofs, runbook completion & final PR**
  (`STY-119` D21, D27–D30, D32; `STY-118` D2):
  - against the verified `dev` deployment (never a hand `gcloud run services update` or
    manual `deploy-dev` run), run and record every live negative IAM, IAP, `policy-check`,
    guard-alert, overlapping-commit, cold-start calibration, edge malformed-HTTP and
    browser sign-in proof (see `Tests`);
  - if cold-start peak-memory/timing calibration (peak plus ~30% headroom, seeded cold
    start well under ~60 s) requires Terraform limit changes, merge that Terraform PR
    first and confirm the final IAP smoke and browser proofs on the deployed revision it
    produces;
  - land the final docs-only PR carrying proven updates to
    `docs/operations/google-cloud-hosting.md` (striking through hand-made 2026-12-02
    changes Terraform adopted), threat-model promotions (`TM-05` and `TM-63` in
    `docs/analysis/identity-threat-model.md`, leaving owner-only §7 untouched), and
    `STY-126` `Done` + Delivery. Every PR, commit message, PR body, Delivery entry,
    runbook update and threat-model edit satisfies `S5` (`STY-119` D13).

## Acceptance criteria

### S1: One-time bootstrap provisions remote state, keyless user-managed service accounts and scoped GitHub connection secrets (`STY-119` S2)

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

### S2: The `dev` stack provisions an ephemeral, IAP-only Cloud Run service and immutable Artifact Registry (`STY-119` S3, refined by D28 & D32)

**Given** the bootstrapped `dev` project and untracked environment variables
**When** `infra/envs/dev/` is applied
**Then** an Artifact Registry repository with `--immutable-tags` (writable only by the
builder SA, never by people), a separate immutable `dev`-only repository for the tools
image, writable only by the builder SA and readable by no other project, the `dev` Cloud
Run service (scale to zero, at most one instance, the four containers in order) and the
Cloud Build triggers exist
**And** the builder SA holds no Cloud Run deploy or `serviceAccountUser` rights, while the
app-deployer SA holds `roles/artifactregistry.reader` only, Cloud Run deploy rights on the
`dev` service and `roles/iam.serviceAccountUser` on the `dev` runtime SA alone
**And** the `dev` service has no public endpoint: only NHS Wales (`wales.nhs.uk`)
Workspace accounts hold IAP's accessor role on it (plus the single `dev-app-deployer` SA
exception per `STY-119` D28), IAP's service agent alone holds `roles/run.invoker`, the
invoker check stays on (`invoker_iam_disabled = false`, and
`constraints/run.managed.requireInvokerIam` enforced by DHCW's organisation-policy
administrators, which the stack reads and fails closed on), and no `allUsers` or
`allAuthenticatedUsers` binding exists, verified inside `dev` by bootstrap-owned
`policy-check` and above `dev` by DHCW's organisation administrators out of band
(`STY-119` D32)
**And** `policy-check` refuses any Google or Entra sign-in client setting and any database
outside the instance in `dev` (ADR-018 _EPC-023 amendments_).

### S3: Merge to `main` applies, builds and deploys `dev` with no PR triggers on this public repository (`STY-119` S4)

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

### S4: A developer signs in to `dev` as a seeded person and uses the editor, and a restart resets the data (`STY-119` S6)

**Given** a developer in the NHS Wales Workspace granted access to `dev`
**When** they open `dev` through IAP after a cold start
**Then** the editor shows the seeded tenants and roadmaps
**And** signing in shows the mock provider's page on the service's own origin, listing the
seeded people, and choosing one signs them in with that person's memberships
**And** after the service restarts or redeploys, edits made before are gone and the seeded
data is back.

### S5: Public repository holds zero internal GCP identifiers, reconnaissance inventory or private governance facts (by reference to `STY-125` S1 / `STY-119` S1, D13)

**Given** every PR, commit message, PR body, `STY-126` Delivery section, runbook update
and threat-model row written by this story
**When** checked with `STY-125`'s identifier regex CI check, the hosting runbook's regex
sweep (`docs/operations/google-cloud-hosting.md`, _What stays out of this runbook_), and
a named read by the security review lane of each Stage 2 and Stage 3 PR (changed files,
commit messages and PR body) for control-absence and private token facts
**Then** zero private identifiers (project IDs/numbers, `run.app` URLs, SA or staff
emails, billing/folder/org/Workspace IDs), zero control-absence facts (such as whether IAM
Deny was permitted), and zero private token facts (observed scopes, expiry dates, or which
option `STY-119` D14's bootstrap test adopted — while public token bounds stay in the
runbook's table) appear in the repository or PR metadata; those facts are recorded only in
DHCW's private governance record, with Delivery stating only that each proof was run,
passed and recorded there (and recording any S1 token departure as "the token choice under
`STY-119` D14 is recorded in DHCW's private governance record").

## Tests

- **Observed run on the DHCW `dev` GCP project** (recording only pass/fail confirmation
  and private-record pointer in this record's public Delivery; raw output, identifiers,
  private token facts and whether IAM Deny was permitted go strictly in DHCW's private
  governance record per S5):
  - **Stage 1**: bootstrap (`infra/bootstrap/`), browser-flow vs PAT token test (recording
    which option was adopted, observed scopes, expiry/refresh and `secretmanager.admin`
    revocation in the private governance record), bot account at `Read`/no-role, IAM Deny
    check (where permitted) and org-admin ancestor-binding verification, initial
    `infra-apply` leaving `dev` healthy on `STY-125`'s pinned minimal placeholder image,
    and a subsequent `^main$` push observing `deploy-dev` **fail closed with the refusal
    reason recorded specifically as the unpinned verifying key**;
  - **Stage 2**: pinning the Cloud KMS verifying key (fetched from Google's
    `verified-builder` project, checksum re-derived by the PR reviewer) in its own PR and
    proving verification and deployment on that `^main$` push (from the placeholder
    revision), plus negative refusal proofs on a manual `--sha` run and on a tools digest
    without provenance (merging the `STY-118` D2 TCP probe fallback PR before Stage 2
    closes if Cloud Run rejects the `httpGet` `Host` override);
  - **Stage 3 (against the verified `dev` deployment — never a hand deploy or manual
    positive `deploy-dev` run)**:
    - delivery of all five guard alerts (including a failed `policy-check`, a partial
      `infra-apply` failure leaving a test binding caught by `policy-check`, and a Cloud
      Build token-access audit event);
    - `policy-check` refusal on test bindings at `iap_web`,
      `iap_web/cloud_run-<region>`, the service, and an extra `signJwt` grant, while
      bootstrap-declared SA grants pass;
    - two overlapping `main` commits proving `dev` neither rolls back nor corrupts state;
    - a test principal with `roles/run.invoker` and an ID token refused at `run.app`
      behind IAP;
    - negative IAM proofs (`dev-prod-builder` cannot deploy; `dev-app-deployer` cannot
      write to AR; `dev-infra-apply` cannot read the token secret, edit or run
      `policy-check`, or delete guard alerts; deleting the `policy-check` trigger fails
      `deploy-dev` closed and fires the `policy-check` guard alert);
    - cold-start timing and peak-memory calibration (merging any Terraform limit update
      before the final docs-only PR and re-verifying on its deployed revision);
    - `STY-118` D2 probe `Host` header and edge malformed-HTTP verification;
    - post-deploy IAP smoke assertions (unauthenticated refusal, `/`, `/ready`, sign-in
      redirect, `404`s), and S4 end to end in a browser through IAP.
- **Follow-up PRs' CI & security check**: every PR in Stages 2 and 3 passes all `STY-125`
  Terraform/infra CI checks, the hosting runbook's public-repo identifier regex sweep over
  changed files, commit messages and PR bodies, and the security lane's S5 read for
  control-absence and private token facts (`S5`, `STY-119` D13).

## Decisions

- **D1** (owner, 2026-12-02, from archived `STY-119` D2–D3, D6–D8, D11–D12, D14–D18,
  D21–D22, D26–D30, D32, D33, and `STY-118` D2): inherits the live-proof, token-flow test,
  robot-role, IAM Deny, out-of-band ancestor check, SLSA key-pinning, probe-verification
  and IAP smoke decisions recorded in archived
  [STY-119](STY-119-terraform-foundation-and-cloud-build-dev-pipeline.md)
  and [STY-118](STY-118-production-container-image-and-api-static-serving.md). Note on S1:
  if `STY-119` D14's live browser-flow test proves an expiring, self-refreshing App-issued
  token narrower than a classic `repo` PAT that works after revoking `secretmanager.admin`,
  it replaces S1's classic PAT per `STY-119` D14 (recorded privately per S5).
- **D2** (agent, 2026-12-02, from split review): Stage 1–3 merge order is mandatory
  because `deploy-dev` fails closed while unpinned (`STY-125` D2) and triggers fire only
  on `^main$`. `deploy-dev` accepts an absent recorded commit SHA on `dev` only while the
  service still runs `STY-125`'s pinned initial placeholder digest (the newest `^main$`
  `build-prod` check still holds); if `STY-118` D2 requires the TCP probe fallback, that
  Terraform PR merges before Stage 2 closes; any calibration limit change merges before
  the final docs-only `Done` PR; and any stage that cannot complete through the pipeline
  returns to the owner rather than running a hand deploy or manual positive `deploy-dev`
  run, keeping `TM-63` evidence grounded in real pipeline-verified revisions.
- **D3** (owner, 2026-12-04, delivery chat): may the owner waive a constraint
  `infra/org-policies.json` lists, for `dev` alone → yes: a waiver lives in the private
  variables files (`waived_org_policies`), and which, if any, `dev` waives, with its
  compensating controls, is recorded in DHCW's private governance record alone (S5).
  `pre-prod` and `prod` waive none. Beside it, `policy-check` now fails on any
  user-managed service account key and a sixth guard alert fires on any key created,
  defence in depth for the keyless design (EPC-023 Design 2; ADR-021 _STY-126
  amendments_). Changes: every clause requiring a listed policy enforced (S2's and
  Stage 1's step), and the Tests' alert count.
- **D4** (owner, 2026-12-04, delivery chat): run the bootstrap by impersonating a
  least-privilege service account, as the organisation administrator suggested → no, for
  `dev`: an operator runs it under their own credentials. The account would need the
  bootstrap's IAM rights, a standing IAM-admin identity, while operators keep Owner on
  `dev` anyway. Revisit for `pre-prod` and `prod` in `STY-121`.
- **D5** (owner, 2026-12-04, delivery chat): runbook step 7's out-of-band controls (an
  IAM Deny policy where DHCW permits one, and the ancestor folder and organisation check)
  may follow the bootstrap's first apply; the guard alert a deny-policy change then
  raises is expected and recorded privately.
- **D6** (owner, 2026-12-04, delivery chat): the agent merges each `STY-126` PR once its
  reviews and CI pass on its head, so each stage reaches `main` without waiting on the
  owner.
- **D7** (owner, 2026-12-04, delivery chat): Stage 1's first bootstrap apply found that
  Cloud Build refuses the pipeline's triggers on its own `cloud-builds` topic. The fix is
  a relay, delivered as `DEF-047` before Stage 1 resumes (`DEF-047` D1).
- **D8** (agent, 2026-12-04, Stage 1, per S5): `STY-119` D14's token test and D15's
  robot-account check have run for `dev`. Which option was adopted, the account, and any
  residual risk the owner accepted are recorded in DHCW's private governance record alone.
- **D9** (owner, 2026-12-04, delivery chat): Stage 1's first `infra-apply` found that
  Cloud Run's startup probes cannot reach `dev`'s sidecars on loopback. They listen on the
  instance's interfaces instead, reached on loopback alone, delivered as `DEF-048`
  (`DEF-048` D1).
- **D10** (owner, 2026-12-04, delivery chat): the second `infra-apply` created `dev`, but
  `policy-check` failed on an IAP accessor written with a capital letter, which IAM stores
  in lowercase. `dev`'s variables file was lowercased by hand, and both the stack and
  `policy-check` now require lowercase, delivered as `DEF-049` (`DEF-049` D1).
- **D11** (owner, 2026-12-04, delivery chat): with the key pinned, `deploy-dev` verified
  both images, but Cloud Run refused its update: `dev-app-deployer` could not read the
  PostgreSQL image `dev` keeps. It reads the Docker Hub remote repository, delivered as
  `DEF-050` (`DEF-050` D1).
- **D12** (owner, 2026-12-04, delivery chat): Stage 2's refusal proofs may run in `dev`
  by hand: a manual `--sha` run of `build-prod`, and a one-off build as
  `build-dev-tools`' account pushing a tools image with no provenance, deleted
  afterwards. Tag immutability refuses the deletion of a tagged image, so both images
  stay (Departures).
- **D13** (owner, 2026-12-04, delivery chat): Stage 3 measured each container's peak
  memory on `dev`'s deployed revisions, well under `STY-119` D29's limits: `app` 96–108
  MiB, `dev-oidc` 92–95, `ingress` 61–64, `postgres` 102–108, about 95 of them its
  in-memory data. The peak plus 30% would put PostgreSQL's limit below its in-memory
  volume's 256 MiB, which counts against it (`STY-119` D19) → set each limit to a floor
  above its peak plus 30%: `app` 256 MiB, `dev-oidc` 160, `ingress` 128 and `postgres`
  512, which holds the volume. About 1 GiB in all, where D29 set 2 GiB. Cloud Run
  accepted the template in a validate-only update.
- **D14** (owner, 2026-12-04, delivery chat): Stage 3's proofs may run in `dev` by hand,
  each undone at once: grants `policy-check` must refuse, a throwaway invoker account,
  one-off builds as three pipeline accounts, the actions each guard alert watches,
  deleting and restoring `policy-check`'s trigger, and two overlapping merges to `main`.
- **D15** (owner, 2026-12-04, delivery chat): mark `STY-126` Done once Stage 3 is
  recorded. Changes: Stage 1's out-of-band controls with DHCW's administrators (runbook
  step 7; Tests' IAM Deny and ancestor check; S2's check above `dev`) leave this story;
  they and their outcome stay with DHCW's administrators and the private governance record
  (D5).

## Starting point

- Changed by hand in `dev` on 2026-12-02 for the IAP test (`STY-119` D11,
  `docs/operations/google-cloud-hosting.md`): `run.googleapis.com` and
  `iap.googleapis.com` are enabled and IAP's service agent created, after which the
  default compute service account appeared (no project roles); the throwaway service, its
  bindings and temporary SA were deleted. Terraform adopts the two APIs without disabling
  them on destroy.
- Prerequisites provided by DHCW's platform team before starting: see
  `docs/operations/google-cloud-hosting.md` (_What DHCW's platform team provides_).

## Out of scope

- Writing the Terraform modules, Cloud Build configs and Terraform CI checks themselves:
  [STY-125](STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md).
- `pre-prod` and `prod` environments, Cloud SQL, VPC, custom domain, Load Balancer, Cloud
  Armor, CDN and Google Workspace OIDC:
  [STY-120](../../EPC-023-hosting-and-infrastructure-security/STY-120-custom-domain-load-balancer-cloud-armor-and-public-cdn.md),
  [STY-121](../../EPC-023-hosting-and-infrastructure-security/STY-121-pre-prod-and-prod-environments-cloud-deploy-and-google-oidc.md).
- Platform operator jobs, scheduled purges, 2-year audit export and DHCW security
  alerting:
  [STY-122](../../EPC-023-hosting-and-infrastructure-security/STY-122-platform-operator-jobs-scheduled-purges-audit-export-and-alerting.md).
- Enforcing Trusted Types after signed-in `dev` and `pre-prod` trials:
  [CHO-069](../../chores/CHO-069-enforce-trusted-types-after-pre-prod-trial.md).

## Delivery

Stage 1: the bootstrap, re-applied with `DEF-047`'s relay, created `policy-check`'s
trigger and the six guard alerts. The GitHub connection exists, managed by
`infra/bootstrap/`, which linked this repository and created `infra-apply`. The
subscription Cloud Build made for `policy-check`'s wake topic never expires (checked live).
After `DEF-048`, `infra-apply` created `dev`, which starts on the placeholder. After
`DEF-049`'s accessors were lowercased, `policy-check` passed, and `deploy-dev` refused the
first images built on `main`, whose provenance no pinned key verifies (S3). The bootstrap,
re-applied with `dev_applied`, started `policy-check`'s schedule (checked `ENABLED`) and
put `DEF-049`'s rule in it; on the next push to `main`, `policy-check` passed again and
`deploy-dev` refused again for the same reason. The verifying key was then fetched
from Cloud KMS by its resource name, and a dry run of `deploy-dev`'s check with it, outside
the repository, verified both images' SLSA v1.0 envelopes and the statements in them.

Stage 2: the key was pinned in its own PR, each reviewer re-deriving it from Cloud KMS or
from `slsa-verifier` and Google's documentation. On the push that merged it, `deploy-dev`
verified both images' provenance, and Cloud Run refused its update on `DEF-050` (D11), so
`dev` stayed on the placeholder. On the push that merged `DEF-050`'s fix, `deploy-dev`
verified both images and deployed them onto `dev` from the placeholder revision, and its
post-deploy check through IAP passed; the new revision serves all traffic. Cloud Run sent
`app`'s startup probe's `Host` header, which `ROADMAPS_ALLOWED_HOSTS` requires, so `app`
keeps its HTTP probe (`STY-118` D2): that half of the probe check closed here, and the
malformed-HTTP half stays in Stage 3. Both refusals were proved (S3, D12), with
`deploy-dev`'s own checks run outside the pipeline (Departures): on a manual `--sha` run
of `build-prod`, its build check refused a build of no branch, and its provenance check a
signed statement naming no ref; on a tools digest with no provenance, its image check
refused it. `dev` still served the deployed revision afterwards (checked). The builds'
identifiers stay out of this record (S5).

Stage 3, against the deployed revisions, by hand where D14 allows, each change undone:

- `policy-check` failed on each of four test grants (at both IAP levels, on the service,
  and an extra `signJwt`) while passing the bootstrap's own, and passed once they were
  removed.
- A principal holding `roles/run.invoker`, with an ID token, was refused by IAP.
- One-off builds as `dev-prod-builder`, `dev-app-deployer` and `dev-infra-apply` asked
  IAM what each may do: each lacked what the Tests list (deploying or acting as the
  deploy accounts; writing, tagging or deleting images; reading the token's secret;
  running or changing `policy-check`; changing or deleting the guard alerts). Reading the
  secret, running `policy-check` and changing its trigger were also tried, and refused.
- Each of the six guard alerts opened an incident, and the owner received their emails.
- Deleting `policy-check`'s trigger left `deploy-dev` failing closed with `dev` on its
  revision (`DEF-051` records how its log said so), and matched the `policy-check`
  alert's filter; a bootstrap apply restored the trigger, and `policy-check` passed.
- Malformed requests were refused or normalised by Google's front end before IAP; none
  reached `app`.
- Calibration measured each container's peak memory and a seeded cold start of 18–26 s;
  the limits were lowered to D13's (#434). On them, each calibrated revision started in
  about 23 s, with each container's peak unchanged.
- Two merges eight seconds apart (#434, then `DEF-051`'s #433): `infra-apply` put the new
  limits on the running images first, then `deploy-dev` waited for the newer commit's
  builds and checks, deployed the newer commit straight over the one `dev` ran before the
  merges, and its post-deploy check through IAP passed. No deploy went back to an older
  commit.
- S4 (the owner, in a browser through IAP): signing in as a seeded person showed the
  seeded tenants and roadmaps; after a redeploy, an edit made before was gone and the
  seeded data back. The owner ran it again on the calibrated revision, and `dev` was seen
  at zero instances afterwards.

Every identifier, and each outcome S5 keeps private, is recorded in DHCW's private
governance record.

### Departures

- **A pre-Stage-1 PR** (agent, from D3): adds `waived_org_policies` to both stacks, the
  key check in `policy-check` and the sixth guard alert before Stage 1's first
  `infra-apply`, so D2's merge order gains a first PR. Its reviews found that
  `policy-check`'s inventory covered `dev`'s region alone, which only a UK-only locations
  policy made exhaustive. It now lists triggers and services in every region, following
  every page, and fails closed on a list that names a region it could not reach or lacks
  what must be in it (`dev`'s region, its service, bootstrap's accounts). It also fails
  when the two variables files waive differently, and watches any grant that can create
  a service account key.
- **S2's organisation-policy clause and Stage 1's enforcement step** hold per D3: a
  constraint the owner waived for `dev` is neither read nor judged by the stack or
  `policy-check`; which, if any, is waived is recorded privately (S5).
- **Tests' "all five guard alerts"** are six: the sixth fires on any service account key
  created (D3).
- **Stage 1 stopped at its first bootstrap apply** on `DEF-047` (D7). `policy-check` and
  `deploy-dev` now wake on a relay of Cloud Build's notifications, which the bootstrap
  owns, and S2's and S3's wake-ups come from it. The bootstrap gains a seventh service
  account, `dev-build-relay`.
- **S1's token**: the token choice under `STY-119` D14 is recorded in DHCW's private
  governance record (D8).
- **Stage 1's first `infra-apply` failed** on `DEF-048` (D9): it made everything but the
  `dev` service, and the relay woke `policy-check`, which passed. S2's sidecars listen on
  the instance's interfaces, reached on loopback alone.
- **Stage 1's second `infra-apply` created `dev`, and `policy-check` failed** on
  `DEF-049` (D10): `deploy-dev` stayed closed, as S3 requires. IAP accessors are written
  in lowercase.
- **The SLSA v1.0 envelope's key is global, not `europe-west2`'s**: Google signs each
  image's SLSA v1.0 envelope with
  `projects/verified-builder/locations/global/keyRings/attestor/cryptoKeys/google-hosted-worker`
  (version 1). Each image also carries an SLSA v0.1 envelope, signed with other keys, a
  `europe-west2` one among them. A post-quantum key, `pqcProvenanceSigner`, signs both
  envelopes too; `provenance.py` checks ECDSA and RSA signatures over SHA-256 alone, so it
  never verifies that one, and need not. Stage 2 pins the global key, the one the observed
  v1.0 envelopes verify against. Google's provenance documentation names the same key in
  its SLSA v1.0 example, and `slsa-verifier` ships the same public key as its SLSA v1.0
  global key. Where archived `STY-125` says the `europe-west2` key, read the key that signs
  `europe-west2`'s builds. `deploy-dev` tries
  each envelope, so while no key was pinned, each refusal named the unpinned key once per
  envelope, twice.
- **Stage 2's first deploy needed `DEF-050`** (D11): Cloud Run reads every image in a
  service as whoever updates it, so `dev-app-deployer` reads the Docker Hub remote
  repository too, as well as its two image repositories.
- **Stage 2's refusal proofs ran `deploy-dev`'s checks outside the pipeline** (D12):
  images are tagged by commit, under immutable tags, and every commit with a successful
  `infra-apply` already had its images. The manual `--sha` run therefore took a commit on
  `main` that `build-prod` had never built, whose `infra-apply` had failed. The
  `deploy-dev` it woke stopped before either check, with nothing to deploy, waiting on
  that `infra-apply`; by the code, it deploys nothing until a newer `build-prod` run, the
  next push's, supersedes it. Its build and provenance checks were then run with this
  repository's scripts and pinned key, read only, on that build's record and its image's
  envelopes. `deploy-dev` takes digests only from its triggers' builds, so the digest
  with no provenance came from a one-off build run as `build-dev-tools`' account under a
  proof tag, and its image check was run on it the same way. Immutable tags keep both
  images; neither is a trigger's build of `main`, so `deploy-dev` deploys neither.
- **Stage 3's test grants were made by hand, not left by a failed `infra-apply`**
  (D14): `policy-check` judged them on a run by hand. It runs on every terminal
  `infra-apply` status as well, which Stage 1 saw when an `infra-apply` failed.
- **The token-access alert fired on a refused read of the token's secret** (D14) by
  `dev-infra-apply`, not on a fetch of a Cloud Build repository token, which no one made
  by hand.
- **`deploy-dev` was woken by one message on its wake topic** (agent, within D14) when
  `policy-check`'s trigger was deleted: Cloud Build answered a manual run of `deploy-dev`
  with an error. The wake carries nothing `deploy-dev` trusts; it reads every build from
  the API. It deployed nothing, so D2's bar on a manual positive run holds. The
  `policy-check` alert's incident was already open from the test grants' failure, so the
  deletion matched an open incident rather than opening a new one.
- **`TM-05` and `TM-63` stay `Mitigated by design`** (agent, reported to the owner):
  Scope's call for promotions conflicts with the threat model's legend, which governs.
  Each row also names controls `STY-120` and `STY-121` build for `pre-prod` and `prod`,
  and the threat model's `Mitigated` means every control is in the repository with a
  standing check. Each row now cites `dev`'s live proof; the story that delivers the rest
  promotes it, as archived `STY-102` sets for every row.
- **The runbook's last `policy-check` response, scaling `dev` to zero, was not run**
  (agent, reported to the owner): it takes `dev` out of service, a hand change D14 did not
  cover. Every other step in it was run.

### Contract for dependents

- **The SLSA v1.0 statement Cloud Build signs in `europe-west2`** (for `STY-121`), as
  observed: an in-toto `https://in-toto.io/Statement/v1` with `predicateType`
  `https://slsa.dev/provenance/v1`; `subject[]` of `name` and `digest.sha256`;
  `predicate.buildDefinition` holding `buildType`
  (`https://cloud.google.com/build/gcb-buildtypes/google-worker/v1`), `externalParameters.buildConfigSource`
  (`path`, `ref`, `repository`) and `externalParameters.substitutions`,
  `internalParameters.systemSubstitutions` (among them `COMMIT_SHA`, `REF_NAME`,
  `TRIGGER_NAME`, `TRIGGER_BUILD_CONFIG_PATH`, `SERVICE_ACCOUNT_EMAIL`) and
  `internalParameters.triggerUri`, and `resolvedDependencies[]` of `uri` and
  `digest.gitCommit`; and `predicate.runDetails` holding `builder.id`
  (`https://cloudbuild.googleapis.com/GoogleHostedWorker`), `metadata` (`invocationId`,
  `startedOn`, `finishedOn`) and `byproducts`. A real statement is private: its
  `triggerUri` and `systemSubstitutions` carry the project's number and ID and a service
  account's address (S5).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | Observed: Stage 1's bootstrap and GitHub connection, and the token test (D8). `infra/bootstrap/tests/bootstrap.tftest.hcl` holds the stack's shape                                                  |
| S2       | Observed: `infra-apply` made `dev`, and `policy-check` passed on every run but Stage 3's deliberate failures and `DEF-049`'s. `infra/envs/dev/tests/dev.tftest.hcl` holds the stack's shape         |
| S3       | Observed: Stage 2's first verified deploy, both refusals, and Stage 3's overlapping merges. `infra/tests/test_provenance.py` (including the committed key) and `test_deploy_dev.py` hold the checks |
| S4       | Observed by the owner, in a browser through IAP (Delivery)                                                                                                                                          |
| S5       | `build/public-identifiers.test.ts` on every PR, and the security lane's S5 read of each Stage 2 and Stage 3 PR                                                                                      |
