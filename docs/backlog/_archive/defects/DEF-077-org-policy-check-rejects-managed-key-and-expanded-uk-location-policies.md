# DEF-077: `infra/org-policies.json` rejects managed key-creation and expanded UK location effective policies

- **Status**: Done — 2026-12-23; triaged by owner (D1) to fix ahead of `STY-264`
- **Severity**: High — blocks `STY-264`'s live `infra/envs/pre-prod/` apply (and later `STY-121`'s `prod` apply) even when every required organisation policy is enforced
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-021 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Terraform's organisation-policy precondition refuses to apply against Google Cloud's
Organization Policy v2 `:getEffectivePolicy` responses for two required controls. Our
manifest checks the legacy service-account-key constraint ID rather than Google's managed
constraint ID, and its UK location allow-list omits the individual London region, zone and
group entries that `:getEffectivePolicy` expands from `in:europe-west2-locations`. Because
neither `pre-prod` nor `prod` allows waivers, live foundation applies cannot proceed until
the manifest, its tests and the hosting runbook match those effective-policy shapes.

## Reproduce

At commit `ddd0f1c86` on `main`:

1. Supply `infra/modules/org-policies/` (via `infra/modules/org-policies/tests/org_policies.tftest.hcl`)
   with synthetic `:getEffectivePolicy` payloads representing an environment where:
   - `iam.managed.disableServiceAccountKeyCreation` is enforced (`{"spec":{"rules":[{"enforce":true}]}}`)
     rather than legacy `iam.disableServiceAccountKeyCreation`;
   - `gcp.resourceLocations` returns Google's expanded effective values for
     `in:europe-west2-locations`:
     `{"spec":{"rules":[{"values":{"allowedValues":["europe-west2","europe-west2-a","europe-west2-b","europe-west2-c","europe-west2-locations"]}}]}}`;
   - `run.allowedIngress` (on `pre-prod` and `prod`) returns
     `{"spec":{"rules":[{"values":{"allowedValues":["internal-and-cloud-load-balancing"]}}]}}`; and
   - `run.managed.requireInvokerIam` (on `dev`) returns
     `{"spec":{"rules":[{"enforce":true}]}}`.
2. Evaluate `output.enforced` and `output.restricted` against `infra/org-policies.json`.

**Expected**: Every entry in `output.enforced` and `output.restricted` evaluates to `true`,
because service account key creation is blocked via Google's managed constraint, regional
resources are restricted strictly to `europe-west2`, and environment-specific Cloud Run
guardrails hold.

**Actual**: Both the key-creation and location checks fail closed:

1. `infra/org-policies.json` lists legacy `iam.disableServiceAccountKeyCreation` instead of
   `iam.managed.disableServiceAccountKeyCreation`.
2. `infra/org-policies.json` allows only `["in:europe-west2-locations", "europe-west2"]`,
   so `setsubtract(allowedValues, policy.allowed)` leaves four expanded `europe-west2`
   entries (`europe-west2-a`, `europe-west2-b`, `europe-west2-c`,
   `europe-west2-locations`) and evaluates `output.restricted["gcp.resourceLocations"]` to
   `false`.
   (`run.allowedIngress` already matches `["internal-and-cloud-load-balancing"]`.)

## Cause

Verified: `infra/org-policies.json` names legacy `iam.disableServiceAccountKeyCreation`
across `dev`, `pre-prod` and `prod`, and lists only `["in:europe-west2-locations", "europe-west2"]`
under `locations.allowed`, while `infra/modules/org-policies/outputs.tf` checks
`length(setsubtract(rule.values.allowedValues, policy.allowed)) == 0`.

Search across `infra/` and the hosting runbook:

- `rg -n 'iam\.disableServiceAccountKeyCreation|in:europe-west2-locations' infra/ docs/operations/google-cloud-hosting.md` — 9 files:
  `infra/org-policies.json:5,9,13,16,24,27`,
  `infra/scripts/effective-org-policy.sh:9`,
  `infra/modules/org-policies/tests/org_policies.tftest.hcl:9,10,19,45,75`,
  `infra/envs/pre-prod/tests/pre_prod.tftest.hcl:19,24,262`,
  `infra/envs/dev/tests/dev.tftest.hcl:20,25,286,297,309,330,344`,
  `infra/bootstrap/tests/bootstrap.tftest.hcl:366,374`,
  `infra/tests/test_policy_check.py:55,58,179,181,612,620,623,626,627,637,646`,
  `infra/tests/test_effective_org_policy.py:22`,
  `docs/operations/google-cloud-hosting.md:362,632,651`.

Rollout note for `dev`: before merging, confirm privately that `dev` meets the new manifest
(enforced or waived). Reconcile both private `waived_org_policies` files
(`bootstrap.tfvars.json` and `dev.tfvars.json`, validated by `infra/bootstrap/variables.tf`
and `infra/envs/dev/variables.tf`) in lockstep with the merge, then re-apply
`infra/bootstrap/` from `main` at once (`docs/operations/google-cloud-hosting.md`,
_Re-apply the bootstrap_) so `policy-check`'s triggers carry the updated expectations, and
confirm `policy-check` passes.

## Acceptance criteria

### S1: Org-policy evaluation accepts the managed key-creation constraint and expanded `europe-west2` effective values while failing closed on drift

**Given** `infra/org-policies.json`, `infra/modules/org-policies/`, `infra/envs/pre-prod/`,
`infra/envs/dev/`, `infra/bootstrap/`, `infra/tests/test_policy_check.py` and
`docs/operations/google-cloud-hosting.md`
**When** each environment slice (`dev`, `pre-prod`, `prod`) is evaluated against
`:getEffectivePolicy` payloads supplying every constraint that slice requires —
`iam.managed.disableServiceAccountKeyCreation` (`enforce: true`),
`gcp.resourceLocations` returning either
`["europe-west2", "europe-west2-a", "europe-west2-b", "europe-west2-c", "europe-west2-locations"]`
or `["in:europe-west2-locations"]`, `run.managed.requireInvokerIam` (`enforce: true`) on
`dev`, and `run.allowedIngress` (`["internal-and-cloud-load-balancing"]`) on `pre-prod`
and `prod`
**Then** every entry in the `output.enforced` and `output.restricted` boolean maps
evaluates to `true` across `dev`, `pre-prod` and `prod`
**And** evaluation still fails closed when `iam.managed.disableServiceAccountKeyCreation` is
unenforced or conditional, or when `gcp.resourceLocations` includes any non-`europe-west2`
region/zone, `allowAll: true` or a condition
**And** `pnpm infra:verify`, `pnpm repo:test` and `pnpm test:docs` pass, with
`docs/operations/google-cloud-hosting.md` naming `iam.managed.disableServiceAccountKeyCreation`
and the expanded `europe-west2` effective values.

## Decisions

- **D1** (owner, 2026-12-23, triage of `pre-prod` org-policy preflight): fix now ahead of
  `STY-264` — align `infra/org-policies.json`, its tests and the hosting runbook with
  `iam.managed.disableServiceAccountKeyCreation` and Google's expanded `europe-west2`
  `:getEffectivePolicy` responses before `STY-264` applies `infra/envs/pre-prod/`.

## Delivery

- `infra/org-policies.json` alone changes what is judged: every environment requires
  `iam.managed.disableServiceAccountKeyCreation`, and its locations now list all five
  values Google expands `in:europe-west2-locations` to. The evaluators
  (`infra/modules/org-policies/` and `policy_check.py`) are unchanged, so any other value,
  a condition or `allowAll` still fails.
- The legacy `iam.disableServiceAccountKeyCreation` no longer counts: a project that
  enforces only that one fails closed.
- `infra/tests/test_policy_check.py` now judges `dev`'s real entry in the manifest, not a
  copy. `prod`'s entry is tested equal to `pre-prod`'s, and so are `dev`'s locations.
- The `dev` rollout in _Cause_ is an operator's step around the merge, not done here; the
  runbook's _Re-apply the bootstrap_ now gives it for any change to `dev`'s entry.
