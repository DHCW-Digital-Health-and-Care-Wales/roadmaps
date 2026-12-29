# DEF-085: Cloud Armor rejects the capture group in the hidden-probes rule

- **Status**: Done — 2026-12-29; found during `STY-258` Stage 4 live apply and triaged by
  owner (D1) to fix immediately
- **Severity**: High — blocks applying the `pre-prod` edge (`STY-258` Stage 4) because
  Google Cloud refuses to create the `editor` and `public-read` Cloud Armor security
  policies
- **Area**: Infrastructure
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-020 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Operators applying the `pre-prod` edge infrastructure hit a Google Cloud HTTP 400 error
when Terraform attempts to create the `editor` and `public-read` Cloud Armor security
policies. Cloud Armor's custom rules parser rejects RE2 capture groups in `.matches()`
expressions, so the priority-100 rule that hides `/health` and `/ready` fails on every
first apply since `STY-257` introduced the edge module. There is no workaround without
rewriting the rule expression.

## Reproduce

At commit `c418b879b` on the default branch:

1. Apply the `pre-prod` Terraform stack with Stage 4 edge inputs enabled (`STY-258` Stage 4)
   so Terraform creates the `editor` and `public-read` Cloud Armor security policies.

**Expected**: Google Cloud creates both `editor` and `public-read` Cloud Armor security
policies with the priority-100 `deny(404)` rule hiding `/health` and `/ready` ahead of all
virtual patches and throttles.

**Actual**: Google Cloud refuses the policy creation with:
`Error 400: Invalid value for field 'resource.rules[...].match.expr': 'request.path.urlDecode().matches('^/(health|ready)')'. Failed with error: generic::invalid_argument: invalid regular expression: ^/(health|ready), generic::invalid_argument: capture groups are not allowed while parsing Cloud Armor rule matcher expression`.

## Cause

Verified: `local.hidden_probes` in `infra/modules/edge/security-policies.tf:14` used
`request.path.urlDecode().matches('^/(health|ready)')`, which contains an RE2 capture
group `(health|ready)`. Cloud Armor's CEL/RE2 parser forbids capturing groups in
`.matches()` expressions (requiring either non-capturing `(?:…)` or string methods such as
`startsWith`). Mocked `terraform test` did not catch the error because
`mock_provider "google"` does not invoke Cloud Armor's expression parser.

Search across `infra/` for `.matches(` and Cloud Armor rule expressions:

- `rg -n 'matches\(' infra/` — 5 lines across 4 files:
  - `infra/modules/edge/security-policies.tf:14` — the sole Cloud Armor rule expression
    using `.matches(` (affects both `editor` and `public-read` policies).
  - `infra/modules/edge/tests/edge.tftest.hcl:48,56` — the mocked test assertions
    matching the broken expression on `editor` and `public-read`.
  - `infra/envs/dev/triggers.tf:47` and `infra/bootstrap/policy-check.tf:103` — Cloud Build
    Pub/Sub trigger CEL `filter` expressions, not Cloud Armor rules (unaffected; already
    applied and running live in `dev`).
- `rg -n 'expression\s*=' infra/` confirms every other Cloud Armor rule expression in
  `infra/modules/edge/security-policies.tf` uses `request.path.urlDecode().startsWith(...)`
  (lines 33–35), `null` (`SRC_IPS_V1`, lines 36, 39), or caller-supplied `var.virtual_patches`
  (line 24).

## Acceptance criteria

### S1: Both serving Cloud Armor policies hide `/health` and `/ready` without an RE2 capture group

**Given** the edge module's Cloud Armor security policies (`editor`, `public-read` and
`deny`)
**When** `infra/ci/verify.sh` runs `terraform test` against `infra/modules/edge`
**Then** both `editor` and `public-read` enforce priority `100` `deny(404)` with
`request.path.urlDecode().startsWith('/health') || request.path.urlDecode().startsWith('/ready')`
ahead of every virtual patch and throttle (preserving decoded-path prefix matching so
percent-encoded paths and trailing encoded newlines such as `/health%0A` and `/ready%0A`
remain refused with `404`)
**And** a standing assertion checks every Cloud Armor rule expression in the edge module
and fails if any `.matches(...)` expression contains an RE2 capture group.

## Decisions

- **D1** (owner, 2026-12-29, triage during `STY-258` Stage 4 live apply): fix immediately —
  replace `request.path.urlDecode().matches('^/(health|ready)')` with
  `request.path.urlDecode().startsWith('/health') || request.path.urlDecode().startsWith('/ready')`,
  matching the decoded-path `startsWith` idiom already used by the throttle rules in the
  same file, and add a standing assertion in `infra/modules/edge/tests/edge.tftest.hcl`
  so future Cloud Armor rule changes cannot reintroduce an RE2 capture group.

## Delivery

- Replaced `request.path.urlDecode().matches('^/(health|ready)')` in `local.hidden_probes`
  (`infra/modules/edge/security-policies.tf`) with
  `request.path.urlDecode().startsWith('/health') || request.path.urlDecode().startsWith('/ready')`.
  This keeps exact decoded-path prefix semantics (`^/(health|ready)` and the two `startsWith`
  checks match the same set of strings, including `/health%0A` and `/ready%0A`) without using
  a regular expression or capture group.
- Departure from D1's test-file location: added a `lifecycle { precondition }` directly on
  `google_compute_security_policy.this` in `infra/modules/edge/security-policies.tf` instead
  of a test-only assertion in `edge.tftest.hcl`, so every rule expression in `each.value`
  (`local.hidden_probes`, operator-supplied `local.virtual_patches` and `local.throttles`)
  is checked during both `terraform plan` and `terraform test` without duplication. The
  precondition extracts single- and double-quoted raw and non-raw `.matches(...)` string
  literals and evaluates `can(tostring(regex("|${pattern}", "")))` through Terraform's own
  RE2 engine, refusing RE2 capture groups (`(...)`, `(?P<name>...)` and `(?<name>...)`)
  while natively accepting non-capturing groups, `\Q…\E` quoted literals, POSIX character
  classes and escaped literal parentheses (exotic forms such as triple-quoted literals or
  hex-escaped parentheses remain guarded by Google Cloud's apply-time validation).
- Updated `each_policy_refuses_the_probes_then_limits_then_denies` in
  `infra/modules/edge/tests/edge.tftest.hcl` to assert the exact `startsWith` expression on
  both `editor` and `public-read`, and added `virtual_patches` test runs proving the
  precondition refuses capture groups across all four literal forms (including `([0-9]?)`,
  `(?<route>foo|bar)` with space before `(` and `\Q[\E(foo|bar)\Q]\E`) while accepting
  non-capturing groups, `\Qfoo(bar)\E`, POSIX classes with `(` and escaped-parenthesis
  forms. Verified the precondition and the updated rule-order assertion both fail red
  against the unpatched `c418b879b` expression and pass green after the fix.
- Added a one-sentence reminder against RE2 capture groups in `.matches()` to the
  emergency-rule procedure in `docs/operations/google-cloud-hosting.md` and recorded
  `DEF-085` as a hard dependency of `STY-258` (and in `EPC-023`'s sequencing).
- Verified with `infra/ci/verify.sh`, `pnpm test:docs`, `pnpm repo:test`,
  `pnpm format:check` and `pnpm verify:gate --skip-e2e`. Live Google Cloud acceptance of the
  updated policies is verified when `STY-258` Stage 4 re-runs `terraform apply` on `pre-prod`
  after merge.
