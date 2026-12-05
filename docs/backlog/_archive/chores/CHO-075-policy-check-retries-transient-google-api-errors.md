# CHO-075: policy-check retries transient Google API errors before failing closed

- **Status**: Done — 2026-12-05
- **Type**: Chore
- **Area**: Infrastructure
- **Epic**: standalone (hardens EPC-023's `policy-check` evaluator)
- **Depends on**: none
- **Binding ADRs**: ADR-021
- **Suggested model**: Sonnet — bounded retry loop in `http_fetch()` and unit tests beside `infra/tests/test_policy_check.py`
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/441

## Summary

`policy-check` scans IAM, IAP, organisation policies, service-account keys, Cloud Run
services and Cloud Build triggers across every Google Cloud region in `dev`, failing
closed and firing its guard alert on any unreadable answer. On 2026-12-05, four rapid
docs-only PR merges triggered four `policy-check` runs, three of which overlapped; one
regional trigger list returned a transient HTTP `503 Service Unavailable`, immediately
failing the build and paging the owner even though the other three `policy-check` runs
passed. This chore adds bounded retries with short backoff for transient HTTP and
transport errors inside `http_fetch()`, while still failing closed immediately on
non-retryable client or payload errors and after retries are exhausted.

## Measurement

At commit `90f9056b`:

| Area                                                               | Measurement                                                                                                                    | Verdict |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------- |
| `infra/bootstrap/policy-check/policy_check.py` (`http_fetch`)      | Single `urllib.request.urlopen` call, 0 retries on `429`/`5xx`/transport errors across 14 fetch call sites (incl. region scan) | Fix     |
| `infra/tests/test_policy_check.py`                                 | 0 unit tests exercising `http_fetch()` retry or error-handling behaviour                                                       | Add     |
| Live `dev` false-positive alert (2026-12-05, four rapid PR merges) | 1 of 4 `policy-check` runs failed on a single transient `503` from a regional trigger list; the other 3 runs passed            | Fix     |

## Acceptance criteria

### S1: Transient Google API failures are retried with bounded backoff before failing closed

**Given** `http_fetch()` in `infra/bootstrap/policy-check/policy_check.py` calls a Google
REST API endpoint
**When** an attempt fails with a transient HTTP status (`429`, `500`, `502`, `503` or
`504`) or a transient transport or HTTP protocol error (`urllib.error.URLError`,
`http.client.HTTPException` or `OSError`)
**Then** `http_fetch()` retries up to the bounded attempt limit with backoff delays,
preserving the HTTP method, URL, headers and JSON body on each attempt, and returns the
decoded JSON when a retry answers `200`
**And** when every attempt fails transiently, `http_fetch()` logs the failure to `stderr`
and returns `None` (failing closed) without sleeping after the final attempt.

### S2: Non-retryable client and payload errors fail closed immediately without retrying

**Given** `http_fetch()` calls a Google REST API endpoint
**When** an attempt answers with a non-retryable HTTP status (such as `400`, `401`, `403`
or `404`) or a `200` response whose body is not valid UTF-8 JSON
**Then** `http_fetch()` logs the failure to `stderr` and returns `None` on the first
attempt with no retry and no sleep.

### S3: Bootstrap packaging and infrastructure verification stay green

**Given** the updated `policy_check.py`
**Then** `infra/ci/verify.sh` passes, including `bootstrap.tftest.hcl`'s inline Cloud
Build argument size check (`<= 10,000` characters after `base64gzip`) and the unit tests
in `infra/tests/test_policy_check.py`.

## Decisions

- **D1** (owner, 2026-12-05, chat): create a chore in the backlog and implement the
  minimal fix needed to prevent transient Google API false-positive alerts from
  `policy-check`.

## Out of scope

- Applying `infra/bootstrap/` to `dev` (an operator runs bootstrap manually after merge,
  per `docs/operations/google-cloud-hosting.md`).
- Adding retries to `deploy_dev.py` or changing `policy-check`'s regional trigger scan or
  Cloud Monitoring alert policy.

## Delivery

### Departures

- None.

### Contract for dependents

- `http_fetch()` in `infra/bootstrap/policy-check/policy_check.py` makes up to four
  attempts (`FETCH_RETRY_DELAYS = (1.0, 2.0, 4.0)`) on transient HTTP statuses (`429`,
  `500`, `502`, `503`, `504`) and transport/HTTP protocol errors (`URLError`,
  `HTTPException`, `OSError`), collapsing stderr error detail onto one `policy-check:`
  line so no transient retry log can match `alerts.tf`'s `^(ERROR|...)` log filter, and
  closing `HTTPError` response streams on every failed attempt. All callers in
  `policy_check.py` are read-only.
- Non-retryable HTTP statuses and invalid UTF-8/JSON payloads still fail closed on the
  first attempt with no retry or sleep, and exhausted transient retries still fail closed
  (`None`).
- Residual: each hanging fetch can take up to 4 × 30 s + 7 s = 127 s, so a sustained hang
  across multiple fetches can reach Cloud Build's 900 s `TIMEOUT` before printing named
  `FAIL` lines; `TIMEOUT` still fails closed (`deploy-dev` refuses non-`SUCCESS` runs and
  `alerts.tf` matches `TIMEOUT`).
- `policy_check.py` now encodes to ~9,784 characters under `base64gzip` against Cloud
  Build's 10,000-character argument limit (`bootstrap.tftest.hcl`); the next substantial
  change to the evaluator will need to trim comments/docstrings or split the encoded
  payload across arguments (also recorded in EPC-023's `delivery-notes.md`).
- `infra/tests/support.py` now exports the shared urllib test fakes (`FakeResponse` and
  `make_http_error`) used by both `test_deploy_dev.py` and `test_policy_check.py`.
- Because `policy-check`'s evaluator is loaded inline by
  `infra/bootstrap/policy-check.tf`, this change takes effect in `dev` once an operator
  next applies `infra/bootstrap/` (per `docs/operations/google-cloud-hosting.md`, _Guard
  alerts and `policy-check`_).

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `HttpFetchTest.test_retries_transient_http_and_transport_errors_then_succeeds` and `HttpFetchTest.test_exhausted_transient_retries_fail_closed_without_extra_sleep` in `infra/tests/test_policy_check.py` |
| S2       | `HttpFetchTest.test_non_retryable_errors_fail_closed_immediately` in `infra/tests/test_policy_check.py`                                                                                                   |
| S3       | `infra/ci/verify.sh` (including `bootstrap.tftest.hcl`'s inline argument size assertion and `infra/tests/test_policy_check.py`)                                                                           |
