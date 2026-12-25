# DEF-064: policy-check would log a malformed access token in its crash

- **Status**: Done — 2026-12-25; found by the DEF-062 delivery's security review
- **Severity**: Low — a token printed with a line break inside it would reach the build
  log in policy-check's traceback; gcloud has never been seen to print one
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-021
- **Delivered**: [#842](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/842)

## Summary

The policy check reads its access token from gcloud and trims only the ends. If the token
ever carried a line break inside it (a notice printed before it, say), the first request
would crash with an error whose text is the whole `Authorization` header, token included, and Cloud Build would keep that
traceback in the build's log. The deploy to `dev` already refuses such a token on one
line without printing it; the policy check does not. Nothing has printed such a token.

## Reproduce

At commit `3f1ba6df` on the default branch, in `infra/bootstrap/policy-check`:

1. Run `PYTHONDONTWRITEBYTECODE=1 python3 -c "import policy_check; policy_check.http_fetch('tok-part1\ntok-part2')('GET', 'https://cloudresourcemanager.googleapis.com/v1/projects/p', None)"`.

**Expected**: the check fails closed on one line that names no token, as
`deploy_dev.main()` does (`deploy-dev: FAILED: getting access token: command returned an
empty or malformed token`).
**Actual**: an uncaught `ValueError: Invalid header value b'Bearer tok-part1\ntok-part2'`,
raised by `http.client` before any connection, with the token in its text.

## Cause

Verified at `3f1ba6df`:

- `policy_check.main()` (`infra/bootstrap/policy-check/policy_check.py`) takes
  `gcloud auth print-access-token`'s stdout with `.strip()` alone, where
  `deploy_dev.main()` refuses an empty token or one with inner whitespace.
- `http_fetch`'s `fetch` catches `HTTPError`, `URLError`, `HTTPException`, `OSError` and
  JSON errors, not the `ValueError` `http.client`'s header check raises for a CR or LF in
  a header value, so it escapes `main()` as a traceback. A space or tab passes that check:
  such a token is sent and fails as an ordinary 401 line that does not contain it.
- `rg -n "print-access-token" infra scripts`: three sites. The two Python ones above, and
  `access_token` in `infra/scripts/google.sh`, whose callers `commit-guard.sh`,
  `effective-org-policy.sh` and `fetch-config.sh` take the token through
  `require_access_token`, which already refuses an empty token or one with whitespace
  inside without printing it. Only policy-check is exposed.

## Acceptance criteria

### S1: A malformed token fails the check without being logged

**Given** gcloud prints an empty access token, or one with whitespace inside it
**When** policy-check starts
**Then** it fails on one line that does not contain the token, before any request

## Decisions

- **D1** (owner, 2026-12-25, chat): close it, since `DEF-080`'s change to how `policy-check`
  reads its token does what S1 asks.

## Delivery

Delivered with [DEF-080](DEF-080-gcloud-in-dev-s-pipeline-asks-for-an-id-token-it-is-refused.md),
and applied to `dev` on 2026-12-25. `policy-check` no longer calls `gcloud`: its build
step reads the token from the metadata server and refuses an empty one, or one with
whitespace inside, on one line that does not hold it, before using it for any request.

### Departures

- The check is in the build step, not in `policy_check.py`. Run by hand with a token that
  has a line break inside, the evaluator would still print it in a traceback, to that
  person's own terminal; no build reaches that.

### Scenario evidence

| Scenario | Held by                                                                                                      |
| -------- | ------------------------------------------------------------------------------------------------------------ |
| S1       | `infra/tests/test_policy_check.py` (`BuildStepTest.test_nothing_is_requested_or_run_without_a_usable_token`) |
