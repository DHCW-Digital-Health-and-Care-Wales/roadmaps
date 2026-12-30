# CHO-156: Shared IAM policy version 3 helper and `audit-logs`/`request-logs` view grants in the hosting runbook

- **Status**: Done — shared stdlib helper (`infra/scripts/iam_policy_v3.py`), direct-data unit tests (`infra/tests/test_iam_policy_v3.py`), and v2 REST policy-v3 updates across `docs/operations/google-cloud-hosting.md` delivered
- **Type**: Chore + Docs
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
policy-v3 calls for `platform-job-stdout`, leaving two duplicated inline Python policy
editors in `docs/operations/google-cloud-hosting.md` (one for Cloud Run jobs and one for
`platform-job-stdout`), while four pre-existing commands for `audit-logs`
and `request-logs` still use `gcloud logging views` (which risks omitting conditional
expiries on read-back, failing removal of conditional bindings, or misclassifying standing
bindings during `STY-267`'s import check).
Done means the policy-v3 add/remove decision logic lives once in a stdlib-only,
direct-data-tested helper under `infra/scripts/` and replaces both inline runbook Python
blocks as well as every `audit-logs` and `request-logs` view IAM command in
`docs/operations/google-cloud-hosting.md`.

## Measurement

At commit `b60baad66` (`gcloud` 595.0.0, `api_lib/logging/util.py:466-491`):

<!-- prettier-ignore -->
| Area | Measurement | Verdict |
| --- | --- | --- |
| `docs/operations/google-cloud-hosting.md` (_Move `audit-logs` and `request-logs` into `infra/bootstrap-env/`_) | 1 `gcloud logging views get-iam-policy _AllLogs` import-presence check | Replace with `POST logging.googleapis.com/v2/...:getIamPolicy` at `requestedPolicyVersion: 3` |
| `docs/operations/google-cloud-hosting.md` (_Read the audit logs_) | 1 `gcloud logging views get-iam-policy _AllLogs --bucket=audit-logs` check | Replace with v2 REST `requestedPolicyVersion: 3` |
| `docs/operations/google-cloud-hosting.md` (_Read the request logs_) | 1 `gcloud logging views add-iam-policy-binding _AllLogs --condition=...` and 1 `get-iam-policy` check | Replace with v2 REST `requestedPolicyVersion: 3` + `etag` via shared helper |
| `docs/operations/google-cloud-hosting.md` (_Apply the platform operator jobs_ & _Run a platform operator job_) | 2 duplicated inline Python IAM policy-v3 heredocs (52 lines and 47 lines) | Extract shared pure decision logic into one unit-tested `infra/scripts/` helper |

## Acceptance criteria

### S1: One unit-tested `infra/scripts/` policy-v3 helper replaces both inline editors and all `audit-logs`/`request-logs` `gcloud logging views` IAM commands

**Given** `infra/scripts/`, `infra/tests/` and `docs/operations/google-cloud-hosting.md`
**When** an operator imports, grants, revokes or audits conditional (or guarded
unconditional fallback) IAM bindings on a Cloud Run job, `platform-job-stdout`,
`audit-logs/_AllLogs` or `request-logs/_AllLogs`
**Then** the policy-v3 add/remove, RFC 3339 `<= 2h` expiry validation, guarded
unconditional mode and non-zero unmatched-removal logic lives once in a stdlib-only
`infra/scripts/` helper covered by direct-data unit tests under `infra/tests/` (per
`infra/AGENTS.md`)
**And** every documented Cloud Run job and Cloud Logging view IAM command in
`docs/operations/google-cloud-hosting.md` uses v2 REST at IAM policy version 3 with `etag`
and `-H @"$d/header"`, calling that shared helper instead of duplicated inline Python
heredocs, with zero `gcloud logging views *-iam-policy*` commands remaining for
conditional or audited view policies
**And** `pnpm infra:verify`, `pnpm repo:python:lint`, `pnpm test:docs` and
`pnpm format:check` pass with zero private identifiers.

## Decisions

- **D1** (agent, 2026-12-30, `STY-309` Round 1 review): filed as a standalone `Proposed`
  chore rather than widening `STY-309`'s diff into pre-existing `audit-logs`/`request-logs`
  runbook sections; `STY-309` fixed `platform-job-stdout` directly.

## Delivery

### Departures

- None. In addition to `update` (conditional/guarded unconditional add/remove with RFC 3339
  UTC `<= 2h` expiry validation and non-zero unmatched-removal), `infra/scripts/iam_policy_v3.py`
  also exposes `has-unconditional` so the `STY-267` `audit-logs`/`request-logs` import check
  shares the same fail-closed policy parser instead of an inline `python3 -c` snippet.

### Contract for dependents

- `docs/operations/google-cloud-hosting.md`: Cloud Run job and Cloud Logging view IAM commands
  invoke `python3 -I infra/scripts/iam_policy_v3.py` (`update` and `has-unconditional`) against
  v2 REST `:getIamPolicy` / `:setIamPolicy` endpoints at IAM policy version 3 with `etag` and
  a `0600` temp bearer header file (`-H @"$d/header"` or `-H @"$work/header"`).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅    | `infra/scripts/iam_policy_v3.py`, `infra/tests/test_iam_policy_v3.py` (`ValidateExpiryTest`, `UpdatePolicyTest`, `HasUnconditionalBindingTest`, `CliContractTest`), `docs/operations/google-cloud-hosting.md` (zero remaining `gcloud logging views *-iam-policy*` commands), `pnpm infra:verify`, `pnpm repo:python:lint`, `pnpm test:docs`, `pnpm format:check` |
