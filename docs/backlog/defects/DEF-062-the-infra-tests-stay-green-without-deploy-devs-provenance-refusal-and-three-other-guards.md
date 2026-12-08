# DEF-062: The infra tests stay green without deploy-dev's provenance refusal and three other guards

- **Status**: Needs triage — found by the CHO-095 delivery's security and quality reviews
- **Severity**: Medium — an edit dropping the provenance check would let an image that
  fails verification deploy to `dev` with CI green, and running one infra suite under an
  inherited `GIT_DIR` commits into the caller's repository; nothing does either today
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-021
- **Suggested model**: Sonnet — a test case or table row per guard
- **Delivered**: _(PR link in merge history)_

## Summary

Four guards in the deploy and policy-check scripts are correct today, but no test fails
if one is removed. The most serious: `dev`'s deploy refuses an image whose provenance does
not verify, and nothing tests that refusal or that the deploy's entry point wires the real
check in. The others: the entry point checking its triggers before it starts, five of the
permissions the policy check watches, and the policy check's last log line keeping a URL's
query out. Separately, one infra test suite commits its fixtures into whatever repository
an inherited `GIT_DIR` names. All five predate CHO-095.

## Reproduce

At commit `5ddb5f98` on the default branch, run
`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover` in `infra/tests` after each of
edits 1–4, undoing each before the next:

1. In `infra/cloudbuild/scripts/deploy_dev.py`, delete the `else: raise Refused(...)`
   block that ends `verify_images`' loop over provenances.
2. In `deploy_dev.main()`, delete the `check_triggers(context)` call, or hand `deploy()`
   `verify_images=lambda target: None`.
3. Delete `iam.serviceAccounts.signJwt` from `WATCHED` in
   `infra/bootstrap/policy-check/policy_check.py` (or `signBlob`, `getAccessToken`,
   `getOpenIdToken` or `implicitDelegation`).
4. Log `url` in place of `clean_url` on `http_fetch`'s final failure line in the same file.

**Expected**: each edit fails a test.
**Actual**: every test passes.

5. Run `git init -q /tmp/other`, then
   `GIT_DIR=/tmp/other/.git python3 -m unittest test_commit_guard` in `infra/tests`.

**Expected**: the suite passes, and `/tmp/other` stays empty.
**Actual**: the suite fails, and `git -C /tmp/other log` shows the commits it made there.

## Cause

Verified by the CHO-095 delivery, which ran all five steps at `5ddb5f98` and edits 1–4
again at its own head:

- `rg -n "verify_images" infra/tests`: the only refusal comes from `FakeCloud` raising
  `Refused` itself. No test drives the real `verify_images` to a refusal, with or without
  provenances.
- `rg -n "deploy_dev.main\(" infra/tests`: one site, `FailureReasonTest`. It stops at a
  malformed token, so nothing runs `main()`'s wiring after it: the trigger reads,
  `check_triggers` (itself tested directly) and the seams it hands `deploy()`, the pinned-key
  verification among them.
- `rg -n "sorted\(WATCHED\)" infra/tests/test_policy_check.py`: the per-permission test
  loops over the production set, so a deleted permission drops its own case. Other tests
  hold `accessViaIAP`, `run.routes.invoke`, `actAs` and `serviceAccountKeys.create`; none
  holds the five in step 3.
- `HttpFetchTest` checks the retry line for the query, not the final one.
- `infra/tests/test_commit_guard.py` builds `GIT_ENV` from `**os.environ`, so `GIT_DIR` and
  `GIT_WORK_TREE` from a caller (a git hook, say) send its fixture commits to the caller's
  repository. No hook runs the infra suite today.

## Acceptance criteria

### S1: Removing the provenance refusal fails a test

**Given** `verify_images` describes an image whose provenances all fail to verify, or that
has none
**When** the refusal at the end of its loop is removed
**Then** an infra unit test fails

### S2: The deploy's wiring and the watched permissions are each held

**Given** `deploy_dev.main()` and `policy_check.WATCHED`
**When** the `check_triggers` call is removed, a seam `main()` hands `deploy()` is replaced
by a no-op, or any one watched permission is removed
**Then** an infra unit test fails

### S3: No policy-check log line keeps a query

**Given** `http_fetch` fails a request whose URL has a query, on a retry or the last attempt
**When** it logs the failure
**Then** the test asserts the line has no query

### S4: The commit guard's tests ignore an inherited Git environment

**Given** `GIT_DIR` names another repository
**When** `test_commit_guard.py` runs
**Then** it passes, and that repository is unchanged

## Open questions _(while Needs grilling)_

- Whether this is a defect or a hardening chore is the owner's call: no written scenario
  is broken, though S1 guards a security control.
- `test_commit_guard.py` was out of CHO-095's scope; S4 may belong with whichever record
  next touches it.

## Decisions
