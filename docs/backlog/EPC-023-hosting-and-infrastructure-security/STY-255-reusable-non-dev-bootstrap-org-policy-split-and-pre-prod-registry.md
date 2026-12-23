# STY-255: Reusable non-`dev` project bootstrap, per-environment org policies and `pre-prod` Artifact Registry

- **Status**: Proposed — split from `STY-120` (D3, D5, D10, D16) after Round 1–2 grilling with Opus
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-125](../_archive/EPC-023-hosting-and-infrastructure-security/STY-125-terraform-foundation-cloud-build-dev-pipeline-and-ci.md) (hard),
  [STY-240](../_archive/EPC-023-hosting-and-infrastructure-security/STY-240-delegated-cloud-dns-zones-for-prod-and-pre-prod.md) (hard)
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

## Out of scope

- `pre-prod` VPC, Cloud SQL, Cloud Run services, migration job and OAuth secret shell
  (`STY-256`).
- Load balancer, Certificate Manager, Cloud Armor, Cloud CDN and edge request logging
  (`STY-257`).
- Live `pre-prod` apply (`STY-264`); `pre-prod` Cloud Deploy promotion and `policy-check`
  automation (`STY-265`); `prod` environment (`STY-121`); strict IAM allow-list (`CHO-115`).
