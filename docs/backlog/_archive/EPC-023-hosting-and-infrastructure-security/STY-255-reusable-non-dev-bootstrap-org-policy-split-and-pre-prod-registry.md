# STY-255: Reusable non-`dev` project bootstrap, per-environment org policies and `pre-prod` Artifact Registry

- **Status**: Done — delivered in code; first applied live by `STY-264`
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-240](STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard)
- **Binding ADRs**: ADR-021 §STY-120 amendments, ADR-018 §EPC-023 amendments, ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the reusable operator-applied bootstrap stack for non-`dev` projects (`pre-prod`, and
later `prod` in `STY-121`) without `dev`'s IAP, GitHub-push or auto-apply pipeline
baggage, splits organisation-policy expectations per environment so `pre-prod` and `prod`
enforce `constraints/run.allowedIngress` while `dev` keeps
`constraints/run.managed.requireInvokerIam`, and provisions the project's own immutable
Artifact Registry repository for provenance-verified image digests. Runs zero live GCP
changes; live apply happens in `STY-264`.

## Scope

Reusable Terraform bootstrap root (`infra/bootstrap-env/`), per-environment organisation
policy manifest (`infra/org-policies.json`) and its `dev` callers/tests, infrastructure CI
wiring (`infra/ci/verify.sh`), mocked `terraform test` suites, and the hosting runbook's
non-`dev` bootstrap section.

## Acceptance criteria

### S1: Per-environment organisation policy manifest replaces `requireInvokerIam` with `run.allowedIngress` for `pre-prod` and `prod` (STY-120 D5)

**Given** `infra/org-policies.json` and the `dev` bootstrap/`dev` environment stacks that
read it
**When** `infra/ci/verify.sh` and `pnpm repo:test` run
**Then** `dev` retains `run.managed.requireInvokerIam`,
`iam.disableServiceAccountKeyCreation` and UK-only `gcp.resourceLocations` unchanged (with
`dev`'s existing `waived_org_policies` behaviour and `policy_check.py` unit tests green)
**And** `pre-prod` and `prod` declare `iam.disableServiceAccountKeyCreation`, UK-only
`gcp.resourceLocations`, and `run.allowedIngress` restricted to
`internal-and-cloud-load-balancing` (no `run.managed.requireInvokerIam` and no
`waived_org_policies` variable, preserving `STY-121` D6).

### S2: Reusable `infra/bootstrap-env/` stack adopts `$PROJECT_ID-bootstrap-state` and creates non-`dev` identities and buckets (STY-120 D10, D16)

**Given** `infra/bootstrap-env/` configured for `pre-prod` (and parameterised by
environment name so `STY-121` can reuse it for `prod`)
**When** `infra/ci/verify.sh` runs (`terraform fmt`, `validate`, `test`, TFLint and Trivy)
**Then** the stack enables the required GCP APIs (`disable_on_destroy = false`), uses
`europe-west2` exclusively, manages `$PROJECT_ID-bootstrap-state` (ready for `terraform
import` over `STY-240`'s existing bucket without touching prefix `dns`), creates
`$PROJECT_ID-<env>-state` and `$PROJECT_ID-config` (versioned, uniform bucket-level
access, public access prevention, `prevent_destroy = true`, Google-managed encryption),
provisions an `--immutable-tags` Artifact Registry repository for promoted production
image digests (with zero standing writer IAM until `STY-121` adds its promotion identity,
avoiding cross-project pulls from `dev`), and creates least-privilege user-managed service
accounts for editor runtime, public-read runtime and migrations (with zero service-account
keys and zero IAP/GitHub-push/auto-apply resources).

### S3: Operator org-policy preflight, public-repository hygiene and non-`dev` bootstrap runbook (STY-120 D5)

**Given** `docs/operations/google-cloud-hosting.md`, `infra/bootstrap-env/` and a
read-only operator preflight on `pre-prod` completed before authoring `STY-255`–`STY-257`
Terraform
**When** the operator confirms `pre-prod`'s effective organisation policies (checking
`constraints/run.managed.requireInvokerIam`, legacy `constraints/run.requireInvokerIam`,
`constraints/iam.allowedPolicyMemberDomains`, `constraints/run.allowedIngress`, and
confirming UK-only `constraints/gcp.resourceLocations` admits global External Application
Load Balancer, Certificate Manager and Cloud Armor resources — surfacing any org-admin
request before Terraform authoring proceeds, with public-safe outcome recorded in
Delivery and full policy JSON retained privately), and `pnpm infra:verify`,
`pnpm repo:test` and `pnpm test:docs` run
**Then** zero private identifiers appear in committed files or fixtures, and the runbook
documents that read-only preflight, importing `$PROJECT_ID-bootstrap-state` (skipping
bucket creation where `STY-240` already created it), applying `infra/bootstrap-env/` from
a clean checkout of `main` with a reviewed saved plan under `STY-121` D2 host isolation,
and copying a SLSA v1.0 provenance-verified, Trivy-scanned digest into `<env>`'s Artifact
Registry repository under a time-bound operator grant.

## Tests

- Mocked `terraform test` suites covering `infra/bootstrap-env/` validations/invariants and
  the per-environment `infra/org-policies.json` contract (`dev` vs `pre-prod`/`prod`,
  including `run.allowedIngress` evaluation).
- Existing `infra/tests/test_policy_check.py` and `infra/tests/test_effective_org_policy.py`
  stay green with `dev`'s manifest slice.
- `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs`.

## Decisions

- **D1** (owner, 2026-12-21, `STY-120` D5, Opus consulted): split `infra/org-policies.json`
  per environment rather than waiving `run.managed.requireInvokerIam` on `pre-prod`/`prod`,
  and enforce `constraints/run.allowedIngress = internal-and-cloud-load-balancing` as the
  GCP control-plane guardrail for LB-fronted services.
- **D2** (agent, 2026-12-21, `STY-120` D10, Opus consulted): name the stack
  `infra/bootstrap-env/` (not `bootstrap-hosted`, since `dev` is already hosted in code)
  and give each non-`dev` project its own `--immutable-tags` Artifact Registry repository
  for provenance-verified digest copies rather than granting cross-project pulls on `dev`.
- **D3** (owner, 2026-12-23): the promotion identity S2 leaves out comes from `STY-265` for
  `pre-prod`, split from `STY-121`, which keeps `prod`'s.
- **D4** (owner, 2026-12-23): S3's organisation-policy check on `pre-prod` before authoring
  is cleared without being run, while the owner alone deploys and tests there. The runbook
  keeps the read-only check: `STY-264` runs it before the first apply, and it runs again
  before the service opens to more staff.
- **D5** (agent, 2026-12-23): the judging of policies moves out of `infra/envs/dev/` into
  `infra/modules/org-policies/`, which `dev` now calls, over a second copy for `pre-prod`.
  `infra/bootstrap-env/` does not judge them itself: as in `dev`, the environment's stack
  fails closed (`STY-256` S4), after the operator's check.
- **D6** (agent, 2026-12-23): `infra/bootstrap-env/` grants no IAM at all. The environment's
  stack grants each account what its own resources need, so the bootstrap names no member
  and no variable can admit one.
- **D7** (agent, 2026-12-23): the operator's provenance check is a small tested command on
  `deploy-dev`'s own verifier, over shell typed into the runbook, because its exit code is
  what stops an unverified copy.

## Out of scope

- `pre-prod` VPC, Cloud SQL, Cloud Run services, migration job and OAuth secret shell
  (`STY-256`).
- Load balancer, Certificate Manager, Cloud Armor, Cloud CDN and edge request logging
  (`STY-257`).
- Live `pre-prod` apply (`STY-264`); `pre-prod` Cloud Deploy promotion and `policy-check`
  automation (`STY-265`); `prod` environment (`STY-121`); strict IAM allow-list (`CHO-115`).

## Delivery

### Departures

- **S3's check before authoring was not run** (owner, D4). The policies it asks about are
  still to be read, in `STY-264`, before the first apply.
- **Data Access audit logs are on for Cloud Storage and Artifact Registry** (agent): S2 does
  not list them, but the runbook promises them for every project's config and state buckets,
  and without them nothing records an image pushed. Setting them needs the operator to hold
  `roles/resourcemanager.projectIamAdmin` for the apply.
- **`deploy-dev` reads an image's provenance through a function it now shares** (agent) with
  the operator's command (`provenance.py`'s `verify_described`). It accepts and refuses the
  same images as before.
- **The config bucket has no standing writer** (agent): `dev`'s bootstrap names some; here
  operators write it under their time-bound roles.

### Contract for dependents

- `STY-256`:
  - Call `infra/modules/org-policies/` with `infra/org-policies.json`'s `pre-prod` object as
    `required` and each effective policy's JSON as `effective`, as
    `infra/envs/dev/org-policies.tf` does. Read every one of its `constraints`, and refuse to
    go on unless every value of `enforced` **and** `restricted` is true. A new kind of
    policy needs its key in the module's `required` too: a test fails until it has one.
  - The accounts are `<env>-editor-runtime`, `<env>-public-runtime` and `<env>-migrate`, with
    no role yet: that stack grants `roles/cloudsql.instanceUser` and the secrets' access.
  - Its state goes in `$PROJECT_ID-<env>-state` and its variables in `$PROJECT_ID-config`.
    The APIs it and `STY-257` need are already on; `infra/dns/` declares Cloud DNS's.
  - Images live at `<region>-docker.pkg.dev/<project>/roadmaps/roadmaps`, tagged by commit.
    Refer to one only by the digest the runbook's copy printed, never by its tag.
  - `dev`'s reading of each policy (`infra/envs/dev/scripts/effective-org-policy.sh` and
    `google.sh`) is still its own: move it somewhere both stacks can use, over copying it.
- `STY-264`: the runbook's _Bootstrap `pre-prod` or `prod`_ has not been run. Its first plan
  should create everything but the imported bucket.
- `STY-258`: the runbook's image copy has not been run against Google. Only
  `docker buildx imagetools create --prefer-index=false` was seen to keep a digest, between
  two local registries. Nor has a grant with an expiry been tried on a repository, which
  Google's documentation does not plainly say it accepts.
- `STY-265`, `STY-121`: the image repository has no writer. Pass the promotion identity as
  `writers` in `infra/bootstrap-env/registry.tf`. `policy_check.py` judges `enforced` and
  `locations` alone: teach it `ingress` before it checks `pre-prod` or `prod`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `infra/modules/org-policies/tests/org_policies.tftest.hcl`; `infra/envs/dev/tests/dev.tftest.hcl` and `infra/bootstrap/tests/bootstrap.tftest.hcl` (`dev`'s refusals and waivers, unchanged); `infra/tests/test_policy_check.py` |
| S2 ✅    | `infra/bootstrap-env/tests/bootstrap_env.tftest.hcl`, with `infra/ci/verify.sh`'s validation, TFLint and Trivy                                                                                                                   |
| S3 ✅    | The runbook's _Bootstrap `pre-prod` or `prod`_; `infra/tests/test_provenance.py` (`VerifyDescribedTest`, `VerifyProductionImageTest`); `build/public-identifiers.test.ts`; the check before authoring cleared by D4              |
