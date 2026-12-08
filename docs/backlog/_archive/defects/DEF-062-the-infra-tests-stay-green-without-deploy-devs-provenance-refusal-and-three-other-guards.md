# DEF-062: The infra tests stay green without deploy-dev's provenance refusal and three other guards

- **Status**: Done — 2026-12-08; found by the CHO-095 delivery's security and quality
  reviews; each of the four guards and the commit guard's Git isolation is now held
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

## Decisions

- **D1** (owner, 2026-12-08T15:10Z, orchestration run instruction): fix, in full, before
  STY-162 and STY-159 — "schedule DEF-062 to be fixed in this run before STY-162 and
  STY-159 are picked up". Settles both open questions: it is delivered as a defect, and S4
  is fixed here rather than with the next record to touch `test_commit_guard.py`.
- **D2** (agent, 2026-12-08): S2's watched permissions are spelled out in the test over a
  check that `WATCHED` equals a copied set, because the property is that each named
  permission is caught through any role, and a dropped one must fail that case; a
  permission added to `WATCHED` needs no test change.

## Delivery

### Departures

- S1–S3 guard code that already worked, so their tests could not go red before it: each
  test was shown to discriminate by breaking the finished guard (Scenario evidence), which
  proves the test, not that it came first. S4's red was observed before its fix.
- S4 strips every `GIT_*` variable through one shared helper, `support.outside_git()`,
  used by the commit guard's fixture repository, by the guard script it runs and by
  `test_deploy_dev.py`'s `GitAncestryTest`, which had stripped them inline.

### Contract for dependents

- An infra test that runs git takes its environment from `support.outside_git()`
  (`infra/tests/support.py`), so an inherited `GIT_DIR`, `GIT_WORK_TREE` or
  `GIT_INDEX_FILE` never reaches the caller's repository.
- `HttpFetchTest.fetch` asserts on every line it logs, a retry's or the last, that it
  names the method and the URL without its query and never the token: a new
  `http_fetch` test inherits the check.
- `MainTest.test_deploy_is_handed_the_real_seams` fails on a seam `main()` adds to
  `deploy()` that it does not follow, so a new seam gets its wiring assertion there.

### Scenario evidence

Each break was applied to a copy of the file saved first, the infra suite
(`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover` in `infra/tests`) run, and the
saved copy put back; the suite passed after every restore.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/tests/test_deploy_dev.py` (`DeployTest.test_an_image_with_no_provenance_that_verifies_is_refused`: no `provenance_summary`, an empty list, and only provenances that fail); deleting `verify_images`' `else: raise Refused(...)` fails all three cases                                                                                                                                                                                                                                                                                                                                                                         |
| S2       | `infra/tests/test_deploy_dev.py` (`MainTest.test_a_trigger_that_is_not_its_own_is_refused_before_deploying`, red with `check_triggers(context)` deleted from `main()`; `MainTest.test_deploy_is_handed_the_real_seams`, red with each of `read_builds`, `read_service`, `verify_images`, `update`, `is_ancestor` and `check` replaced by a no-op in turn); `infra/tests/test_policy_check.py` (`EvaluateTest.test_each_watched_permission_fails_through_any_role`), red with each of the nine permissions deleted from `WATCHED` in turn, `signJwt`, `signBlob`, `getAccessToken`, `getOpenIdToken` and `implicitDelegation` included |
| S3       | `infra/tests/test_policy_check.py` (`HttpFetchTest.fetch`, through all three `HttpFetchTest` tests); logging `url` for `clean_url` fails two tests on the last line and two on the retry line                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| S4       | observed run: with `git init -q /tmp/other`, `GIT_DIR=/tmp/other/.git python3 -m unittest test_commit_guard` errored in `setUpClass` and left commits `first`, `second` and `side` in `/tmp/other` before the fix; after it, the same run with `GIT_WORK_TREE` and `GIT_INDEX_FILE` set too passed (with `GitAncestryTest`), and every file under `/tmp/other` hashed as before                                                                                                                                                                                                                                                       |
