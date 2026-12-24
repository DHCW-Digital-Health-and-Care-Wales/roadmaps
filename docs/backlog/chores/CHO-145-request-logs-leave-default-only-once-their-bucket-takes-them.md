# CHO-145: Request logs leave `_Default` only once their own bucket takes them

- **Status**: Proposed — best delivered before `STY-258` first applies the edge live
- **Type**: Chore
- **Area**: Infrastructure
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-018, ADR-020 §STY-120 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

The edge sends the load balancer's and Cloud Run's request logs to a restricted bucket and
keeps them out of `_Default`. Terraform may make the second rule before the first. If that
apply then fails, request logs go nowhere until one succeeds, and Google cannot route them
again afterwards. `STY-260`'s reviews found this in its own audit logs and fixed it there; its
S2 leaves the edge's file alone. Done is one line in the edge module, so a failed apply keeps
a log twice rather than losing it.

## Measurement

At commit `8683cfc0d`: in `infra/modules/edge/request-logs.tf`,
`google_logging_project_exclusion.requests` depends on nothing, while
`google_logging_project_sink.requests` waits for its bucket. Nothing has been applied live.

## Acceptance criteria

### S1: The exclusion waits for the sink

**Given** `infra/modules/edge/request-logs.tf`
**When** Terraform plans the edge
**Then** `google_logging_project_exclusion.requests` depends on
`google_logging_project_sink.requests`, as `infra/envs/pre-prod/audit-logs.tf` has it
**And** `infra/ci/verify.sh` passes.
