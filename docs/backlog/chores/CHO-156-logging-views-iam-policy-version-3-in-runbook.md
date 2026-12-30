# CHO-156: Use IAM policy version 3 REST calls for `audit-logs` and `request-logs` view grants in the hosting runbook

- **Status**: Proposed — filed from `STY-309` Round 1 independent reviews (2026-12-30)
- **Type**: Docs
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-019, ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

In `gcloud` 595.0.0, `gcloud logging views get-iam-policy`, `add-iam-policy-binding` and
`remove-iam-policy-binding` read and write view IAM policies through
`googlecloudsdk.api_lib.logging.util.GetIamPolicy` / `SetIamPolicy` without requesting or
setting IAM policy version 3. `STY-309` replaced those commands with Cloud Logging v2 REST
policy-v3 calls for `platform-job-stdout`, but four pre-existing commands for `audit-logs`
and `request-logs` in `docs/operations/google-cloud-hosting.md` still use `gcloud logging
views`, which risks omitting conditional expiries on read-back, failing removal of
conditional bindings, or misclassifying standing bindings during `STY-267`'s import check.
Done means every `audit-logs` and `request-logs` view IAM command in
`docs/operations/google-cloud-hosting.md` uses Cloud Logging v2 REST at IAM policy
version 3 with `etag` and `-H @"$d/header"`.

## Measurement

At commit `b60baad66` (`gcloud` 595.0.0, `api_lib/logging/util.py:466-491`):

<!-- prettier-ignore -->
| Area | Measurement | Verdict |
| --- | --- | --- |
| `docs/operations/google-cloud-hosting.md` (_Move `audit-logs` and `request-logs` into `infra/bootstrap-env/`_) | 1 `gcloud logging views get-iam-policy _AllLogs` import-presence check | Replace with `POST logging.googleapis.com/v2/...:getIamPolicy` at `requestedPolicyVersion: 3` |
| `docs/operations/google-cloud-hosting.md` (_Read the audit logs_) | 1 `gcloud logging views get-iam-policy _AllLogs --bucket=audit-logs` check | Replace with v2 REST `requestedPolicyVersion: 3` |
| `docs/operations/google-cloud-hosting.md` (_Read the request logs_) | 1 `gcloud logging views add-iam-policy-binding _AllLogs --condition=...` and 1 `get-iam-policy` check | Replace with v2 REST `requestedPolicyVersion: 3` + `etag` grant, removal and read-back |

## Acceptance criteria

### S1: `audit-logs` and `request-logs` view IAM commands use Cloud Logging v2 REST at IAM policy version 3

**Given** `docs/operations/google-cloud-hosting.md`
**When** an operator imports, grants, revokes or audits `roles/logging.viewAccessor` on
`audit-logs/_AllLogs` or `request-logs/_AllLogs`
**Then** every documented command uses Cloud Logging's v2 REST API
(`POST https://logging.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/buckets/<bucket>/views/_AllLogs:getIamPolicy`
with `{"options":{"requestedPolicyVersion":3}}` and `:setIamPolicy` with `version: 3` and
`etag`, bearer token via a `0600` temp header file `-H @"$d/header"`) and no `gcloud
logging views *-iam-policy*` command remains for conditional or audited view policies
**And** `pnpm test:docs` and `pnpm format:check` pass with zero private identifiers.

## Decisions

- **D1** (agent, 2026-12-30, `STY-309` Round 1 review): filed as a standalone `Proposed`
  chore rather than widening `STY-309`'s diff into pre-existing `audit-logs`/`request-logs`
  runbook sections; `STY-309` fixed `platform-job-stdout` directly.
