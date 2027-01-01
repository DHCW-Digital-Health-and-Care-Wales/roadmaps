# STY-265: `pre-prod` owner-approved promotion pipeline

- **Status**: Proposed — grilled with owner and split with `STY-312`, `STY-313` and
  `STY-314` (2026-12-30, R1–R2, with Opus); ready once prerequisites are delivered
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard),
  [STY-255](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  [STY-258](../_archive/EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) (hard),
  `STY-261` (hard for the live half),
  `STY-312` (hard — supplies `policy-check`, `security-alerts` and bounded apply),
  `STY-266` (hard for the live half — restore drill and clean baseline reset precede the
  first promotion)
- **Binding ADRs**: ADR-021, ADR-018 §EPC-023 amendments, ADR-019 §Platform operators,
  ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Replaces `STY-258`'s hand-run `pre-prod` deploy with a two-step, owner-approved Cloud Build
promotion pipeline inside `pre-prod`. From an isolated host, the owner publishes a `main`
commit SHA to one Pub/Sub topic; an unprivileged checker verifies `dev`'s revision history,
SLSA v1.0 provenance, Trivy scan (archiving an SBOM), `policy-check` and platform/purge
currency, then queues a pending `promote-deploy` build with zero pre-approval `actAs`. Only
after the owner approves in Cloud Console (within 96 hours) does the deployer verify
provenance offline, run `api-migrate` and update both services by digest. `prod`'s
promotion stays in `STY-121`.

## Scope

Narrow read-only cross-project `dev` grants for `pre-prod-checker`, two bootstrap-owned
inline Pub/Sub Cloud Build triggers (`promote-check` and approval-gated `promote-deploy`)
with bootstrap-pinned `provenance-key.json` plus a scoped `_Default` `cloud-build-logs`
view in `infra/bootstrap-env/`, reusable `ignore_changes` on image and `roadmaps-commit`
label in `infra/modules/cloud-run-service/` and `api-migrate`, `policy-check` trigger and
digest-baseline inventory updates, stdlib Python unit and mocked Terraform tests, live
isolated-host proof on `pre-prod`, and hosting runbook + `ADR-021` updates.

## Acceptance criteria

### S1: Narrow read-only cross-project grants on `dev` for `pre-prod-checker` alone (D11)

**Given** `infra/bootstrap/`, `infra/envs/dev/` and `infra/bootstrap-env/`
**When** `pnpm infra:verify` runs and `dev` and `pre-prod` apply
**Then** `pre-prod-checker` alone (never `pre-prod-app-deployer` or any runtime SA) holds
three read-only grants on `dev`:

- repo-scoped `roles/artifactregistry.reader` on `dev`'s `roadmaps` repository alone
  (never `roadmaps-dev-tools`), declared in `infra/envs/dev/`;
- `roles/containeranalysis.occurrences.viewer` on `dev`, declared in `infra/bootstrap/`
  (billing quota to `pre-prod`; if GCP requires `roles/serviceusage.serviceUsageConsumer`
  on `dev`, return to the owner before widening);
- `roles/run.viewer` scoped to `dev`'s `roadmaps` and `roadmaps-public` services alone
  (if GCP refuses revision listing under service-scoped `roles/run.viewer`, return to the
  owner before widening to project scope), with `build-prod`'s `triggerUri` pinned in
  private bootstrap variables so `pre-prod-checker` holds zero `cloudbuild.builds.viewer` on
  `dev`;

**And** `pre-prod`'s Cloud Run services and jobs continue to pull exclusively from
`pre-prod`'s own `--immutable-tags` Artifact Registry
(`infra/modules/artifact-registry/main.tf` comment updated alongside `ADR-021`).

### S2: Manual Pub/Sub start and `promote-check` verify provenance, scan, archive SBOM and enforce lag/policy gates (D9, D10, D11, D12, D14)

**Given** `infra/bootstrap-env/` declaring `pre-prod-checker`, the `promote-check-start`
and `promote-deploy-wake` Pub/Sub topics, and the inline bootstrap-owned `promote-check`
Pub/Sub trigger (loading its script and `provenance-key.json` from the bootstrap config
bucket under inline `filesha256` verification — never reading scripts or keys from the
target commit, executing zero code from the target commit, holding zero `actAs` on
`pre-prod-app-deployer` or any runtime/migration SA, and needing zero Eventarc/Workflows
relay)
**When** the owner publishes `{"commit":"<40-char-sha>"}` to `promote-check-start` from
their isolated `STY-121` D2 account (holding `roles/pubsub.publisher` on that one topic
alone, zero `builds.create` or `actAs`)
**Then** `promote-check` (accepting commit SHA only, with no trigger-level filter so
malformed messages run and fail visibly with an alert) validates the input via `env` (never
interpolated into shell, `CHO-073`) and fails closed unless all of the following pass:

1. the commit exists on public GitHub `main` and is a descendant of every commit
   `pre-prod` currently runs (judged by git ancestry on `main`, never by date; where a
   service has no `roadmaps-commit` label yet — the initial Stage 4 baseline — its commit
   is read from the bootstrap-declared initial Stage 4 commit alongside the initial digest
   in S4). In an **authorised partial-deploy state** (where a prior approved
   `promote-deploy` build failed mid-rollout so every workload holds either the last
   successful baseline `C1` or that failed approved build's verified digest `C2`), both
   retrying `C2` and rolling forward to a newer fix commit `C3` that descends from **both**
   `C1` and `C2` on `main` are admitted;
2. `dev`'s `roadmaps` and `roadmaps-public` Cloud Run revision history both contain a
   `Ready` revision running that exact image digest (quality check; handles `dev` having
   moved on);
3. the bootstrap-pinned `provenance-key.json` matches the public key Cloud KMS currently
   serves for Cloud Build's `verified-builder` key (matching `STY-258`'s cross-check), and
   the digest's SLSA v1.0 DSSE provenance verifies against that pinned key (never resolving
   `keyid`, never `slsa-verifier`), asserting builder, repository, `refs/heads/main`,
   repo-tracked `build-prod.yaml`, pinned `triggerUri`, empty user-substitution allow-list
   and matching `gitCommit` (refusing manual `--sha` runs, inline configs and the `dev`
   tools image);
4. a fail-closed Trivy scan (`scripts/container/trivy-scan.sh` rules, `STY-121` D5) finds
   zero unignored fixable `HIGH`/`CRITICAL` vulnerabilities, and pinned Trivy generates and
   archives a machine-readable SPDX/CycloneDX SBOM in `pre-prod` for that digest (no
   separate signed SBOM attestation; non-material to Phase 1 per D12);
5. the latest `policy-check` build in `pre-prod` exited `SUCCESS` within **12 hours**
   (2× the 6-hour schedule, failing closed on a stalled schedule; during an authorised
   partial-deploy recovery — retrying `C2` or rolling forward to `C3` — structural/IAM/
   policy checks must pass while the in-flight mixed-digest state is admitted per S4);
6. all 7 platform operator jobs match the **last successful baseline** digest (`C1`, which
   stays the bootstrap-declared initial Stage 4 digest until the first `SUCCESS` approved
   promotion completes, S4), and:
   - while Stage 6 (`purge_image = null`) has not yet been installed (before `STY-267` S5),
     all 4 scheduled purge/clean-up jobs are absent (a partial subset of missing scheduled
     jobs is refused);
   - once Stage 6 is installed (any scheduled job exists), all 4 scheduled jobs must exist
     and match the last successful baseline digest `C1` (`STY-267` D11 requires an aligned
     service + migration + job baseline if Stage 6 runs before `STY-265`, or running Stage
     6 after `STY-265`'s first promotion); during an authorised partial-deploy recovery
     (`C1`/`C2` → `C2` or `C3`), platform and installed purge jobs are explicitly admitted
     at `C1` (D14);

**And** on pass, `promote-check` copies the verified digest into `pre-prod`'s immutable
Artifact Registry, stores the signed DSSE provenance envelope in `pre-prod`, writes the
verified digest to `$BUILDER_OUTPUT/output`, logs a clear approval summary — printing all
verified fields first (target digest, provenance-verified commit, current `pre-prod`
commit(s)/digest(s), explicit DB migration file diff, Trivy DB timestamp,
`.trivyignore.yaml` diff + active entries, and any change to
`infra/cloudbuild/provenance-key.json`) followed by sanitised `git log <current>..<target>`
commit subjects — and publishes `{check_build_id, commit, digest, prev_commits}` (pinning
the exact observed live commit(s) — single `C1` normally, or `C1,C2` in an authorised
partial-deploy state) to `promote-deploy-wake` (firing an alert on both
waiting-for-approval and failed checks).

### S3: Approval-gated `promote-deploy` enforces 96h freshness, full offline provenance, ADR-018 refusals and digest-only rollout (D9, D13, D14)

**Given** `infra/bootstrap-env/` declaring `pre-prod-app-deployer` — holding Cloud Run
update rights on `api-migrate`, `roadmaps` and `roadmaps-public`, `run.jobs.run` on
`api-migrate` alone, `roles/iam.serviceAccountUser` on `editor-runtime`, `public-runtime`
and `migrate` alone, narrow read-only `run.jobs.get` (for authoritative live lag checks on
platform and scheduled jobs), and `cloudbuild.builds.get`/`list` (for verifying its own
build, `_CHECK_BUILD_ID` and latest `policy-check`), with **zero** update, run,
`runWithOverrides`, delete or `actAs` rights on platform jobs, scheduled purge jobs or
their service accounts and **zero** access to `dev` — the inline bootstrap-owned
`promote-deploy` Pub/Sub trigger (`pubsub_config` on `promote-deploy-wake`,
`approval_config { approval_required = true }`, loading script and `provenance-key.json`
under bootstrap `filesha256`), and a scoped `_Default` `cloud-build-logs` view
(`resource.type="build"`, matching `STY-309`'s pattern)
**When** the owner reviews `_CHECK_BUILD_ID` (holding `roles/cloudbuild.builds.approver`
and `roles/logging.viewAccessor` on `cloud-build-logs` alone) and approves in Cloud Console
(or regional Cloud Build v1 REST `:approve` / `gcloud alpha builds approve --location=europe-west2`)
**Then** `promote-deploy` treats Pub/Sub substitutions as display hints only and fails
closed unless:

1. its own Cloud Build record confirms `approval.state == APPROVED` by the expected owner
   account (catching misconfiguration or an unexpected approver, paired with `STY-312`'s
   trigger-change alerts);
2. `_CHECK_BUILD_ID` read directly from the Cloud Build API ran on the `promote-check`
   trigger under `pre-prod-checker`, exited `SUCCESS`, finished within **96 hours**
   (measured from `finishTime`; enforced in code because `queueTtl` does not expire
   `PENDING` builds), and its `$BUILDER_OUTPUT` digest matches `_DIGEST` and the stored
   DSSE payload;
3. the stored DSSE envelope verifies **offline** against the bootstrap-pinned
   `provenance-key.json` (zero `dev` reads) under the **full** SLSA v1.0 expectation
   (builder, repository, `refs/heads/main`, repo-tracked `build-prod.yaml`, pinned
   `triggerUri`, empty user-substitution allow-list, digest and `gitCommit`), asserting
   `_COMMIT_SHA` equals the verified commit and taking the commit strictly from that
   verified payload;
4. the latest `policy-check` exited `SUCCESS` within **12 hours** (admitting an
   authorised in-flight partial-deploy digest state per S4), live `pre-prod` services'
   observed commits match `_PREV_COMMITS` (neutralising duplicate Pub/Sub deliveries — both
   normal single-baseline `C1` and authorised partial-deploy `C1,C2` states when retrying
   `C2` or rolling forward to `C3`), the target commit is a descendant on `main` of every
   observed live commit, live platform/purge jobs pass S2.6's lag rule against the last
   successful baseline `C1` (including the Stage 5 initial exception and partial-deploy
   recovery), and ADR-018 refusals hold (`ROADMAPS_ENV` unset or `production`, no
   `ROADMAPS_LOCAL_MOCK_OIDC_URL`, single container);

**And** `promote-deploy` updates `api-migrate`'s image to the verified `pre-prod` digest,
runs `api-migrate --wait`, then patches **only** the container image digest and
`roadmaps-commit` label on `roadmaps` and `roadmaps-public` via Cloud Run v2 API with
`etag`, preserving live `invoker_iam_disabled` (`D8`) and confirming Cloud Run `Ready` and
`/ready` startup probe success.

### S4: Terraform `ignore_changes` and `policy-check` baseline/recovery rules keep promotion and `terraform apply` aligned (D14)

**Given** `infra/modules/cloud-run-service/main.tf`, `infra/envs/pre-prod/application.tf`
and `STY-312`'s `policy-check`
**When** `pnpm infra:verify` runs
**Then** `infra/modules/cloud-run-service/main.tf` ignores changes to
`template[0].containers[0].image` and `labels["roadmaps-commit"]` alone (not all labels, so
`prod` inherits clean tag/label drift detection), and `google_cloud_run_v2_job.migrate`
ignores `template[0].template[0].containers[0].image` alone — so a follow-up reviewed
`terraform apply` updating `platform_image` and `purge_image` never rolls `api-migrate`,
`roadmaps` or `roadmaps-public` back
**And** `policy-check`'s expected inventory adds `promote-check` and `promote-deploy` (with
`approvalRequired = true`) and exact `roles/pubsub.publisher` bindings on
`promote-check-start` and `promote-deploy-wake` in the same change
**And** `policy-check` compares live `api-migrate`, `roadmaps` and `roadmaps-public`
digests against an explicit **last successful baseline**:

- until the first `SUCCESS` approved `promote-deploy` build completes (including if the
  very first approved promotion fails mid-rollout), the last successful baseline remains
  the bootstrap-declared initial Stage 4 digest and initial commit SHA
  (`pre-prod.tfvars.json`);
- once promotions succeed, the last successful baseline is the digest and commit of the
  latest `SUCCESS` approved `promote-deploy` build — and when a newer approved
  `promote-deploy` build failed mid-rollout (so every workload holds either the last
  successful baseline `C1` or that failed approved build's verified digest `C2`),
  `policy-check` records that authorised partial-deploy state distinctly rather than
  deadlocking same-commit retry (`C2`) or roll-forward fix (`C3`), while still failing
  closed on any unexpected digest or any IAM/policy violation.

### S5: Unit and mocked Terraform tests prove every promotion gate, recovery state and refusal

**Given** `infra/tests/` and `infra/bootstrap-env/tests/`
**When** `pnpm infra:verify` and `pnpm repo:test` run
**Then** direct-data Python unit tests prove full offline DSSE verification (builder, repo,
ref, config path, `triggerUri`, substitutions, digest, `_COMMIT_SHA` match), KMS key
cross-check failure, manual/inline/tools provenance refusals, 96-hour expiry refusal,
stale `policy-check` (>12h) refusal, approver/approval-state refusal, `_PREV_COMMITS`
duplicate refusal, forward-only ancestry refusal, unlabelled Stage 4 initial-commit
baseline resolution, Stage 5 initial exception vs partial missing scheduled jobs refusal
vs Stage 6 all-11-jobs lag check, first-ever partial-deploy failure (after `api-migrate` or
`roadmaps` updates) across an intervening `policy-check` run + same-commit retry (`C2`)
and roll-forward fix (`C1`/`C2` → `C3`) with platform/purge jobs held at `C1`, ADR-018
refusals and `invoker_iam_disabled` preservation
**And** mocked Terraform tests prove zero `actAs` on `pre-prod-app-deployer` for
`pre-prod-checker`, zero update/run/`runWithOverrides`/delete/`actAs` rights on
platform/purge jobs or SAs for `pre-prod-app-deployer` (read-only `run.jobs.get` alone),
`approval_required = true` on `promote-deploy`, exact topic publishers, scoped
`cloud-build-logs` view filter, and `ignore_changes` configuration.

### S6: Live isolated-host promotion proof on `pre-prod`, runbook and `ADR-021` update

**Given** `pre-prod` clean after `STY-312` and `STY-266`
**When** the owner runs a live promotion from their isolated `STY-121` D2 host
**Then** live proof confirms:

- actual cross-project read from `pre-prod-checker` on `dev` succeeds (proving zero VPC-SC
  or deny-policy block);
- an unapproved `promote-deploy` build stays `PENDING` with zero steps executed and an
  attempt to deploy without approval is refused;
- approving in Cloud Console runs `api-migrate`, rolls out `roadmaps` and `roadmaps-public`
  preserving live `invoker_iam_disabled`, passes isolated-browser checks on both hosts past
  IAP, and archives the SBOM in `pre-prod`;
- a follow-up reviewed `terraform apply` advancing `platform_image` (and `purge_image` if
  `STY-267` S5 is already live; otherwise `STY-267` S5 proves `purge_image` follow-up)
  leaves `api-migrate`, `roadmaps` and `roadmaps-public` untouched;
- the hosting runbook documents the step-by-step start, Console approval, regional REST
  rejection (noting `gcloud` 595's global-only `reject` bug), duplicate rejection, partial
  retry, roll-forward recovery and follow-up `platform`/`purge` apply.

## Tests

- Direct-data Python unit tests under `infra/tests/` for `promote-check`, `promote-deploy`
  and `policy-check` digest-baseline/recovery decision logic (no multi-endpoint cloud URL
  fakes per `infra/AGENTS.md`).
- Mocked `terraform test` suites in `infra/bootstrap-env/tests/`,
  `infra/modules/cloud-run-service/tests/` and `infra/envs/pre-prod/tests/`.
- Live isolated-host promotion proof on `pre-prod` (S6).

## Decisions

- **D1** (owner, 2026-12-23): deliver `pre-prod`'s part of `STY-121` here, ahead of `prod`,
  and keep every gate. `STY-121` D1, D2, D5–D10 and D15 bind this story. The owner confirmed the
  split needs no new Phase 1 sign-off.
- **D2** (owner, 2026-12-23): publishing a GitHub release picks the commit and a webhook
  starts the promotion; the checks run first; then Cloud Deploy waits for the owner's
  approval before the database migrates or anything deploys. A release alone deploys nothing.
  The webhook is used instead of a GitHub-connected release trigger, which would publish
  `pre-prod`'s project ID on public checks for good and put a GitHub token in that project.
- **D3** (owner, 2026-12-23, `STY-260` D4 & D6): `pre-prod`'s bounded `terraform apply`
  identity will need version add, get and destroy (and access if drift detection is chosen
  at grilling) on `platform-config` alone — `secretVersionAdder` alone cannot refresh or
  destroy rotated versions — plus `roles/iam.roleAdmin` (for `roadmapsPlatformOutputReader`)
  and `roles/iam.serviceAccountUser` on the `platform` account; adding Cloud NAT for editor
  egress will add a custom `0.0.0.0/0` route since `google_compute_network.this` sets
  `delete_default_routes_on_create = true`.
- **D4** (owner, 2026-12-24, `STY-121` D15 / `STY-264` D11; deadline added 2026-12-24 via
  `CHO-147` D1): extends this story's pre-real-data access review to include `STY-121` D15
  (operator re-qualification under D2, confirmation that `STY-264`'s staged private
  evidence was moved off the host and deleted, post-`STY-264` lingering-grant check, and
  independent operator audit-log review across `pre-prod`, `dev`, `prod` and inherited
  scopes for the `STY-264` session window). An operator on a clean host captures the
  `STY-264` (2026-12-24) audit-log window by `2027-01-22` (with `CHO-147` if ready, or by
  hand if not), before 30-day Data Access and Policy Denied retention in `pre-prod`'s
  `audit-logs` and `_Default` (including `dev`, `prod` and ancestor `_Default` buckets)
  begins expiring on `2027-01-23`. `CHO-147` has since delivered its script (2026-12-24):
  follow [_Review an operator session's audit logs_](../../operations/google-cloud-hosting.md#review-an-operator-sessions-audit-logs).
- **D5** (owner, 2026-12-24, `STY-267` D8 & `STY-268` D5, D7, with Opus): amends D3 —
  `STY-265` applies `prod`'s initial `infra/bootstrap-env/` with minimal IAM/DNS alerts
  (replaced by `STY-268`'s module); `envs/pre-prod` drops `logging.admin` in `STY-267` and
  `projectIamAdmin`/`roleAdmin` in `STY-268` once those controls move; accepts `TM-63`
  residual risk of owner standing `projectIamAdmin` through `STY-269` (retired into PAM).
- **D6** (agent, 2026-12-29; updated 2026-12-30 & 2026-12-31, from `STY-121` D17,
  `STY-258` D11, D14, D15 & `STY-261` D5, D15): extend D4's pre-real-data gate to `STY-258`
  and `STY-261`'s empty-project host exception in strict order — confirm host
  re-qualification under `STY-121` D2 (private evidence of both `gcloud` and ADC
  revocation — noting `STY-261` D15's owner-deferred post-close revocation must complete
  before `STY-312`'s isolated-host entry gate, as removing temporary IAM alone does not
  requalify an authenticated account — host browser sign-out, private temporary
  directories and saved plans deleted, and staged evidence moved off the host and
  deleted), take a fresh post-revocation `pre-prod` inventory diff, rotate `pre-prod`'s
  `google-client-secret` once from an isolated host after `STY-261` revocation (Stage 4
  and Stage 5 temporarily held `roles/secretmanager.admin`, so v1 is treated as exposed),
  and complete rolling non-overlapping `CHO-147` cross-scope audit-log captures (`STY-264`
  by `2027-01-22`; `STY-258` initial capture from `2026-12-25` by `2027-01-23`; each next
  capture starting where the last ended no later than 29 days after the oldest uncaptured
  entry through verified post-`STY-261` revocation; hard stop returning to the owner if
  any retention gap opens), **plus** an explicit all-principal `audit-logs` query across
  the continuous window (because `review_operator_audit_logs.py` excludes successful Data
  Access calls by unrelated principals, including service accounts) reconciling every
  `AccessSecretVersion` on `google-client-secret` and `platform-operator-output` by any
  principal, every Cloud Run job execution's service account and command, and `STY-261`'s
  `bootstrap-env` custom-role, log-view and bootstrap-state bucket entries.
- **D7** (owner, 2026-12-30, from `STY-258` D15 & `STY-261` D6): before any real data
  enters `pre-prod`, confirm with the platform team that: (a) no unexpected inherited
  ancestor folder/organisation principals can read or add to `google-client-secret`,
  `platform-config` or `platform-operator-output`, hold IAP accessor or Cloud Run invoker
  rights, hold `run.jobs.run`/`run.jobs.runWithOverrides`/`run.jobs.update`, hold
  `cloudsql.instances.restoreBackup`, hold `logging.views.access`, or (where `STY-261` S4
  confirms `--email` capture there) hold inherited `run.executions.get`/`list` or
  `_Required` log-read roles on `pre-prod`; (b) no ancestor folder/organisation IAP
  setting enables `allowHttpOptions` while temporary IAP is active; and (c) no ancestor
  folder/organisation aggregated log sink copies `pre-prod` request logs out of
  `europe-west2` or to a broader reader set.
- **D8** (owner, 2026-12-30, `STY-261` grilling R1 #1a & R2 #1a, with Opus): all `pre-prod`
  editor work proceeds behind `STY-291` temporary IAP without waiting on `STY-310`, so
  `STY-265` `policy-check` expects IAP enabled on both backends, invoker check on with the
  exact IAP service-agent invoker, listed IAP accessors and `iap.googleapis.com` audit
  config while IAP is active, the promotion pipeline preserves the live invoker mode
  rather than hard-coding `invoker_iam_disabled = true`, and post-deploy verification does
  not rely on an unauthenticated HTTP probe (automated IAP settings checks remain gated on
  `STY-121` D7 at `STY-265` grilling).
- **D9** (owner, 2026-12-30, grilling R1 #3, with Opus): supersedes D2's Cloud Deploy
  engine with two-trigger Cloud Build inside `pre-prod` (`promote-check` →
  `promote-deploy-wake` Pub/Sub topic → `promote-deploy` with `approval_config {
approval_required = true }`, inline bootstrap-owned script and `provenance-key.json`
  verified by `filesha256`, zero Eventarc/Workflows relay, zero pre-approval `actAs`).
  `promote-check` stores the signed DSSE provenance envelope in `pre-prod` so
  `promote-deploy` verifies the full SLSA expectation offline without reading `dev`.
- **D10** (owner, 2026-12-30, grilling R1 #4, with Opus): supersedes D2's GitHub release
  webhook with manual owner-started promotion by publishing `{"commit":"<sha>"}` to
  `promote-check-start` (owner holds `roles/pubsub.publisher` on that topic,
  `roles/cloudbuild.builds.approver` and `roles/logging.viewAccessor` on `_Default`'s
  `cloud-build-logs` view — zero API key, zero webhook secret, zero `builds.create` or
  `actAs`).
- **D11** (owner, 2026-12-30, grilling R1 #5, with Opus): grant `pre-prod-checker` alone
  narrow read-only cross-project roles on `dev` (`artifactregistry.reader` on `roadmaps`
  repo, `containeranalysis.occurrences.viewer`, `run.viewer` on `roadmaps` &
  `roadmaps-public`, pinned `triggerUri`, zero `builds.viewer`), amending `ADR-021` and
  `infra/modules/artifact-registry/main.tf`.
- **D12** (owner, 2026-12-30, grilling R1 #6, with Opus): have `promote-check` run pinned
  Trivy to generate and archive an SPDX/CycloneDX SBOM in `pre-prod` with no separate
  signed SBOM attestation; owner confirmed this is **not material** to the 2026-12-15 Phase
  1 cyber sign-off (`identity-threat-model.md` §7 untouched).
- **D13** (owner, 2026-12-30, grilling R1 #7 & R2 #1, with Opus): enforce a **96-hour**
  approval freshness window in `promote-deploy` (measured from `promote-check`'s
  `finishTime`, covering Friday→Tuesday and standard UK bank holidays; no Trivy inside the
  privileged deployer), require fresh (`<= 12h`) `policy-check` `SUCCESS`, verify own
  `APPROVED` state + `$BUILDER_OUTPUT` digest + `_COMMIT_SHA` + live `_PREV_COMMIT`, keep
  promotions strictly forward-only (allowing same-commit partial retries), and document
  Cloud Console as the primary approval route.
- **D14** (owner, 2026-12-30, grilling R1 #8, with Opus): keep `platform_image` and
  `purge_image` Terraform-owned (zero update/run/`actAs` rights for `pre-prod-app-deployer`,
  read-only `run.jobs.get` alone for authoritative lag checks), require a follow-up
  reviewed `terraform apply` after each promotion, refuse a new promotion if deployed
  platform/purge jobs lag behind `pre-prod`'s running services (admitting Stage 5 before
  `STY-267` S5 installs Stage 6 and same-commit partial retries), and add scoped
  `ignore_changes` on `cloud-run-service` and `api-migrate` so follow-up applies never roll
  the app back.
- **D15** (owner, 2026-12-30, grilling R1 #12, with Opus): splits D3/D5/D8's `policy-check`,
  bounded `infra-apply`, alerts and `prod` initial `infra/bootstrap-env/` into `STY-312`,
  D4/D6/D7's pre-real-data access review, secret rotation and audit captures into `STY-313`,
  and D3's editor egress into `STY-314`, keeping the promotion pipeline here.

## Starting point

Audited at `8083a6fed` and verified live in a clean `dev`-only trial on `2026-12-30`
(logged in `docs/operations/google-cloud-hosting.md` _Changes made by hand_; `dev` IAM
confirmed identical before and after):

- `dev` accepted a throwaway cross-project IAM binding (`roles/containeranalysis.occurrences.viewer`)
  for an existing `pre-prod` service account under DHCW's live org policies
  (`iam.disableCrossProjectServiceAccountUsage` governs cross-project SA attachment, not
  cross-project IAM grants; actual cross-project read is still proven live in S6 against
  any VPC-SC or deny policy).
- A regional (`europe-west2`) Cloud Build Pub/Sub trigger with `--require-approval`
  created a build in `status = PENDING` (`approval.state = PENDING`), bound `_COMMIT_SHA`
  from JSON `$(body.message.data.commit)` and executed zero steps.
- `queueTtl: 20s` did **not** expire the `PENDING` build past 25s — confirming `queueTtl`
  starts only after approval and that S3's in-code 96-hour freshness check is essential.
- In `gcloud` SDK 595, `gcloud builds approve` does not exist in GA; `gcloud alpha builds
approve --location=europe-west2` supports regional builds, whereas `gcloud alpha/beta
builds reject` only parses global builds (`projects/{p}/builds/{id}`), so rejecting a
  regional pending build uses Cloud Console or the Cloud Build v1 REST `:approve` endpoint
  (`decision: REJECTED`, confirmed HTTP 200 without invoking `CancelBuild`).

## Out of scope

- `pre-prod` `policy-check`, `security-alerts`, bounded `infra-apply`, budget alerts and
  `prod`'s initial `infra/bootstrap-env/` (`STY-312`).
- Pre-real-data access review, `google-client-secret` rotation and rolling `CHO-147`
  audit-log reconciliation (`STY-313`).
- Editor outbound egress via Private Google Access (`STY-314`).
- `prod`'s application stack and promotion into it (`STY-121`).
- Alert recipients and PAM start rights (`STY-268`).
