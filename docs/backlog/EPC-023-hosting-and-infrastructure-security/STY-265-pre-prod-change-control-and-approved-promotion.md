# STY-265: `pre-prod` change control and owner-approved promotion

- **Status**: Placeholder — split from `STY-121` (2026-12-23); promotes to `Needs grilling`
  once `STY-258` is delivered and the questions below can be answered
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard),
  [STY-255](../_archive/EPC-023-hosting-and-infrastructure-security/STY-255-reusable-non-dev-bootstrap-org-policy-split-and-pre-prod-registry.md) (hard),
  `STY-258` (hard),
  `STY-261` (hard for the
  live half)
- **Binding ADRs**: ADR-021, ADR-018 §EPC-023 amendments, ADR-019 §Platform operators,
  ADR-020

## Summary

Replaces `STY-258`'s hand-run `pre-prod` deploy with a controlled one: publishing a GitHub
release starts a promotion inside Google Cloud that checks and scans the image `dev` already
ran, then waits for the owner's approval before it migrates the database or deploys. It
also puts `terraform apply` under control, watches for access and DNS changes, and settles
the editor's outbound access, all before `pre-prod` holds real data. `prod`'s promotion
stays in `STY-121`.

## Why this is a placeholder

Promotes to `Needs grilling` once `STY-258` is delivered, to settle:

1. **Whether DHCW's organisation policy allows the webhook's API key** in `pre-prod`. If it
   does not, the owner starts the promotion by hand and the rest of D2 stands.
2. **How the promotion reads `dev`**: it needs `dev`'s image, provenance and record of what
   ran there. ADR-021 copies images rather than granting standing cross-project pull access
   on `dev`, so a promotion identity reading one repository needs the owner's agreement.
3. **How `terraform apply` is bounded**: a just-in-time grant, a two-person grant, or a run
   behind the same approval; or the owner records the residual risk in `TM-63`.
4. **What the owner compares when approving**. An agent session can publish a release in the
   owner's name, for a commit that passes every check, so the approval is the only point
   where a person decides.
5. **Which rights the pre-approval steps need**. Google asks whoever creates a Cloud Deploy
   release or rollout to hold `actAs` on the accounts that run it, a right the epic's Design 2
   keeps from anything an agent session can cause. Settle whether the rollout can be created
   only after approval, or how that right is bounded.
6. **Who produces the SBOM attestation**. `STY-121` asked for the check, but no build makes
   one today: have `build-prod` generate and sign it, and settle which key the check trusts,
   before the check can refuse anything.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once prerequisites settle:_

- **Start**: a GitHub webhook for `published` release events calls a Cloud Build webhook
  trigger in `pre-prod` that holds its configuration inline and connects no repository. The
  payload is untrusted input: validate the tag, resolve it once to a full commit on the
  public repository, and pass values through `env`, never into a shell script (`CHO-073`).
  The webhook is an owner step. Its URL holds an API key and a secret that a GitHub admin
  credential may be able to read, so assume an agent session has them: restrict the key to
  the Cloud Build API, create both out of band, keep them out of Terraform state, and
  document their rotation.
- **Separate identities**: one for the checks, one that renders the Cloud Deploy release and
  one that migrates and deploys. The first two run before approval and hold no
  right to change or invoke Cloud Run services or jobs, and no migration, build-submission
  or token-creation rights. Nothing from the
  payload, from `dev` or from the released commit runs under the deploy identity before
  approval. `policy-check` asserts the bindings, and a live attempt to deploy without
  approval is refused.
- **Check, before asking for approval**: find that commit's existing production image and
  never rebuild it (the commit tag alone proves nothing, since a manual run can take it);
  verify SLSA v1.0 provenance in a step of our own; check its SBOM attestation; scan it
  (`STY-121` D5); and refuse a commit that is not on `main`, that `dev` never ran, or that
  is older than what `pre-prod` runs, judged by ancestry on `main` and never by date. A
  missing or invalid attestation stops the promotion. Everything read from `dev` is
  untrusted.
- **Provenance rules**: verify the DSSE signature against the public key pinned in this
  repository, never one resolved from the envelope's `keyid` and never with the archived
  `slsa-verifier` (`STY-119` D18). From that same payload assert the builder,
  `buildConfigSource.repository`, `ref` (`refs/heads/main`), `path` (the repo-tracked config),
  `triggerUri`, an allow-list of substitutions and the production image's repository and
  name. Prove it refuses a manual `--sha` run, an inline-config build and the `dev` tools
  image.
- **Approve**: Cloud Deploy holds the rollout (`requireApproval`) for the owner, who reviews
  it in the Google Cloud console or runs `gcloud deploy rollouts approve` from Cloud Shell,
  under `STY-121` D2's account rules. The approval shows the digest, the commit from its
  verified provenance and the commits added since the one `pre-prod` runs. Every started
  promotion raises an alert.
- **Deploy**: after approval, take the commit from the digest's verified provenance, not
  from release labels, and check again that it is not older than what `pre-prod` runs, so an
  old waiting release cannot roll it back. Scan again, or expire the release, if it waited
  too long. Test whether Cloud Deploy's own rollback needs approval. Then run `api:migrate`,
  and deploy both services by digest. The deploy identity has no rights on platform jobs or
  their service accounts.
- **Refusals**: the promotion and stack refuse `ROADMAPS_ENV` other than `production` or
  unset, `ROADMAPS_LOCAL_MOCK_OIDC_URL`, and more than one container (ADR-018 _EPC-023
  amendments_).
- **Bounded `terraform apply`** of `infra/bootstrap-env/` and `infra/envs/pre-prod/`: a
  reviewed saved plan from a commit on `main`, never a local working tree under a standing
  personal credential, with each state bucket's readers and writers named and no secret value
  in state; `infra/envs/pre-prod/`'s bounded apply identity holds version add, get and
  destroy (and access if drift detection is chosen at grilling; exact role settled here) on
  `platform-config` alone (`STY-260` D6) and `roles/iam.serviceAccountUser` on the
  workload accounts it attaches (`editor-runtime`, `public-runtime`, `migrate`, `platform`;
  extended in `STY-267` for `purge`, `output-cleanup` and `scheduler` and in `STY-268` with
  `roles/resourcemanager.tagUser` on job tag values). It keeps the logging/IAM/role-admin
  rights its current resources need until `STY-267` (logging) and `STY-268` (IAM and custom
  roles) move those resources into `infra/bootstrap-env/` (D5).
- **`pre-prod` guard rails**: `policy-check` with no waived policy (`STY-121` D6, D7), a
  budget alert, and alerts on any change to project IAM, an approval setting or Cloud DNS.
- **The same three controls in `prod`'s project**, because its DNS zone delegates
  `pre-prod`'s name: bring `prod`'s initial `infra/bootstrap-env/` apply forward here with
  minimal IAM and DNS change alerts (replaced by `STY-268`'s shared alert module, keeping
  alerts out of `infra/dns/`, D5), bounded re-applies of `infra/dns/`, and the access review
  in `STY-121` D8, D9 and D15 (covering `pre-prod`, `dev`, `prod` and inherited scopes), all
  before `pre-prod` holds real data.
- **Editor egress**: revisit pinned destinations (Cloud NGFW Standard FQDN rules and Cloud
  NAT, `STY-120` D13; adding a custom `0.0.0.0/0` route if Cloud NAT is introduced, since
  `STY-260` D4 sets `delete_default_routes_on_create = true`) before `pre-prod` holds real
  data.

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
- **D6** (agent, 2026-12-29; updated 2026-12-30, from `STY-121` D17, `STY-258` D11, D14,
  D15 & `STY-261` D5): extend D4's pre-real-data gate to `STY-258` and `STY-261`'s
  empty-project host exception in strict order — confirm host re-qualification under
  `STY-121` D2 (verified `gcloud`/ADC revocation on pause and at `STY-261` close, host
  browser sign-out, private temporary directories and saved plans deleted, and staged
  evidence moved off the host and deleted), take a fresh post-revocation `pre-prod`
  inventory diff, rotate `pre-prod`'s `google-client-secret` once from an isolated host
  after `STY-261` revocation (Stage 4 and Stage 5 temporarily held
  `roles/secretmanager.admin`, so v1 is treated as exposed), and complete rolling
  non-overlapping `CHO-147` cross-scope audit-log captures (`STY-264` by `2027-01-22`;
  `STY-258` initial capture from `2026-12-25` by `2027-01-23`; each next capture starting
  where the last ended no later than 29 days after the oldest uncaptured entry through
  verified post-`STY-261` revocation; hard stop returning to the owner if any retention
  gap opens), **plus** an explicit all-principal `audit-logs` query across the continuous
  window (because `review_operator_audit_logs.py` excludes successful Data Access calls by
  unrelated principals, including service accounts) reconciling every `AccessSecretVersion`
  on `google-client-secret` and `platform-operator-output` by any principal, every Cloud
  Run job execution's service account and command, and `STY-261`'s `bootstrap-env`
  custom-role, log-view and bootstrap-state bucket entries.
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

## Out of scope

- `prod`'s application stack and promotion into it (`STY-121`).
- Allow-listing every human access grant (`CHO-115`).
- Who receives the alerts (`STY-268`).
