# CHO-073: No Cloud Build config puts a substitution into shell text

- **Status**: Proposed — from STY-125's retrospective; select after STY-125 and before
  STY-121 adds the `pre-prod` and `prod` promotion configs
- **Type**: Chore
- **Area**: Infrastructure + CI/CD
- **Epic**: standalone (guards EPC-023's Cloud Build configs)
- **Depends on**: STY-125 (hard; its configs and `build/infra-step-images.test.ts` are in
  PR 413)
- **Binding ADRs**: ADR-021
- **Suggested model**: Sonnet — one Vitest case beside `build/infra-step-images.test.ts`,
  reading the same configs
- **Delivered**: _(add on delivery)_

## Summary

Cloud Build replaces a substitution in a step's arguments as text before the step runs,
and anyone who can start a build chooses user substitutions, the wake-up values of a
Pub/Sub-triggered build included. In a step whose entrypoint is a shell and whose
arguments are its script, a substitution there runs as code under that build's service
account. STY-125's security review found exactly this in `policy-check`'s inline build
(PR 413, round 1, P2): a merged commit could have run shell as `dev-policy-checker`. The
fix passes such values through the step's `env` and validates them, and a
`terraform test` assertion holds `policy-check` alone. Done makes it a standing check over
every Cloud Build config under `infra/`, so `STY-121`'s promotion configs, which run
under identities that touch real data, cannot repeat it.

## Measurement

At STY-125's PR 413 head `c209c187`: four repo-tracked configs under `infra/cloudbuild/`
and `policy-check`'s inline config under `infra/bootstrap/policy-check/`. One shell step
took substitutions into its script before review; none does now. The check would have
caught that finding before review, and STY-121 adds the next configs.

## Acceptance criteria

### S1: A user substitution in a shell step's script fails the repository's tests

**Given** a Cloud Build config under `infra/` with a step whose entrypoint is `bash` or `sh`
**When** an argument of that step holds `$_NAME` or `${_NAME}`
**Then** the repository's tests fail, naming the config and the step
**And** a substitution in the step's `env`, or in a step whose entrypoint is not a shell,
passes.

## Decisions
