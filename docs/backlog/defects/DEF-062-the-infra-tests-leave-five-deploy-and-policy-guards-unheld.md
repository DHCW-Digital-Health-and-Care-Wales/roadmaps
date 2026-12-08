# DEF-062: The infra tests leave five deploy and policy guards unheld

- **Status**: Needs triage — found by the CHO-095 delivery's security review
- **Severity**: Low — each guard is correct today, but an edit removing it would leave
  the infra suites green
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-021
- **Suggested model**: Sonnet — a test case or table row per guard
- **Delivered**: _(PR link in merge history)_

## Summary

CHO-095 slimmed the infra unit tests to the invariants they hold. Its security review
found five guards that no test held before the change either, so a regression in any of
them goes unseen:

1. `deploy_dev.verify_images` refuses an image with no provenance at all (`none found`),
   but every refusal test supplies a provenance that fails to verify.
2. `deploy_dev.main()` calls `check_triggers` before deploying; `check_triggers` is tested
   directly, but nothing fails if `main()` stops calling it.
3. `policy_check`'s test of each watched permission loops over the production `WATCHED`
   set, so dropping a permission from that set drops its test too. Other tests hold four
   of the nine; `signJwt`, `signBlob`, `getAccessToken`, `getOpenIdToken` and
   `implicitDelegation` are held by nothing else.
4. `policy_check`'s `http_fetch` strips the query from the URL it logs; the retry line is
   checked, the final failure line is not.
5. `infra/tests/test_commit_guard.py` runs git with `**os.environ`, so a `GIT_DIR` or
   `GIT_WORK_TREE` set by the caller (a git hook, say) points its git at another
   repository.

## Reproduce

At commit `5ddb5f98` on the default branch, run
`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover` in `infra/tests` after each of:

1. In `verify_images`, return instead of raising when `provenances` is empty.
2. Delete the `check_triggers(context)` call in `deploy_dev.main()`.
3. Delete `iam.serviceAccounts.signJwt` from `WATCHED` in `policy_check.py` (or any of
   the other four named in the summary).
4. Log `url` in place of `clean_url` on `http_fetch`'s final failure line.

**Expected**: each edit fails a test.
**Actual**: every test passes.

## Cause

Verified by the CHO-095 delivery, which ran edits 1–4 on its branch with the same
result; the `test_commit_guard.py` item is from reading, not a run.

- `rg -n "none found" infra/tests` — no hit.
- `rg -n "deploy_dev.main\(" infra/tests` — one site, `FailureReasonTest`, which stops at a
  malformed token before triggers are read.
- `rg -n "sorted\(WATCHED\)" infra/tests/test_policy_check.py` — the per-permission test
  and the `roles/owner` fixture.
- `infra/tests/test_commit_guard.py` builds `GIT_ENV` and its stub environment from
  `os.environ`.
