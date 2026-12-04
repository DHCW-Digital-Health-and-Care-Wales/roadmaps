# DEF-051: `deploy-dev` fails with a traceback, not a reason, when a read fails early

- **Status**: Done
- **Severity**: Low — `deploy-dev` still exits non-zero, but its log is a traceback, not a reason
- **Area**: Infrastructure
- **Epic**: [EPC-023-hosting-and-infrastructure-security](../../EPC-023-hosting-and-infrastructure-security/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-021
- **Suggested model**: Sonnet — one error path in one script, and its tests
- **Delivered**: _(add on delivery)_

## Summary

Found by `STY-126` Stage 3, which deleted `policy-check`'s trigger to prove that
`deploy-dev` fails closed. It did, and `dev` kept its revision, but its log ended in a
Python traceback. A refusal ends in one `deploy-dev: REFUSED` line, and a Google API error
after its first reads in one bare `deploy-dev: FAILED` line naming no read; the same error
on a first read escapes. So does a slow or malformed answer from Google, a failed `git` or
`gcloud` command, or an unreadable local file. An operator reading why `dev` stopped
updating then reads a stack trace for the reason. The workaround is to read it.

## Reproduce

At commit `d7cc1d4d` on the default branch, in `infra/cloudbuild/scripts/`, run
`deploy_dev.main(["--project=p", "--project-number=1", "--region=europe-west2"])` with
`subprocess.run` stubbed to return a token and `urllib.request.urlopen` raising
`HTTPError` 404, as the Cloud Build API answers when a trigger is missing.

**Expected**: `main` prints one `deploy-dev: FAILED` line naming the trigger it was reading
and the 404, and returns 1.
**Actual**: the `HTTPError` escapes `main`. In `dev`, `deploy-dev` woken with
`policy-check`'s trigger deleted logged the same traceback, and its build failed.

## Cause

`main` makes its first reads before its `try` (`deploy_dev.py:519-525`), and the `try`
catches only `Refused` and `URLError` (`:539-545`), so anything else escapes. A
response that times out or is cut off raises `TimeoutError` or `ConnectionResetError`,
which are not `URLError`s. The token command and `verify_images`' `gcloud` command
capture their output, so even the traceback leaves out `gcloud`'s own error. Verified by
stubbed runs where marked; the rest found by reading the code.

- On import, before `main` runs: `:59`, `pipeline.json` (`OSError`, `JSONDecodeError`).
- Before the `try`, so before any update:
  - `:519`: the token (`CalledProcessError`).
  - `:522`: the trigger reads (`HTTPError`, `TimeoutError` and `JSONDecodeError`, each
    verified).
  - `:524`: `containers.json`.
  - `:525`: `PinnedKey.load` (`OSError`, `JSONDecodeError`, `KeyError`).
- Inside the `try`:
  - `:417-418`: `Google.call`'s read and parse, under every Google read and the update
    (`TimeoutError`, `ConnectionResetError`, `JSONDecodeError`).
  - `:398-399`: `http_request`'s read, in the post-deploy check.
  - `:458-462`: `git_is_ancestor`'s `git init` and `git fetch` (`CalledProcessError`,
    `FileNotFoundError`).
  - `:473-479`: `verify_images`' `gcloud` command and its parse.
  - `:509`: `sign_jwt`'s answer (`KeyError`).
- After an update, so with `dev` already changed: the rollout wait (`:445`), the
  post-deploy check (`:398-399`, `:509`), and a later round's image check (`:318`, when
  `main` moved during the deploy; verified).

Search: `rg -n 'google.call|urlopen|opener.open|subprocess.run|json.loads|PinnedKey.load|\["signedJwt"\]' infra/cloudbuild/scripts/deploy_dev.py`.

## Acceptance criteria

### S1: `deploy-dev` gives its reason when it fails before updating `dev`

**Given** `deploy-dev` runs
**When** a Google API call, a command it runs or a file it reads fails before it updates
`dev`
**Then** its log ends in one `deploy-dev: FAILED` line naming what it was reading or
running, and the error, with a command's own error text
**And** it exits non-zero, with `dev` unchanged.

### S2: `deploy-dev` gives its reason when it fails after updating `dev`

**Given** `deploy-dev` has updated `dev`
**When** its rollout wait, its post-deploy check or a later round's read or command fails
**Then** its log ends in one `deploy-dev: FAILED` line naming what failed and the commit
it deployed
**And** it exits non-zero.

## Decisions

- **D1** (owner, 2026-12-04, `STY-126` delivery chat): fix `DEF-051` (triage outcome).
- **D2** (owner, 2026-12-04, delivery chat after Opus consultation): include tail-capped
  single-line `stderr` (~500 chars, decoded with `encoding="utf-8", errors="replace"`) on
  the `deploy-dev: FAILED` line for `gcloud` and `git` commands through one helper that
  never reads `stdout`/`output` (so `gcloud auth print-access-token`'s bearer token can
  never be logged), and append Google `HTTPError` JSON `error.message` when present,
  safely guarded and capped the same way.
- **D3** (owner, 2026-12-04, delivery chat after Opus consultation): S2's post-update
  `deploy-dev: FAILED` line names both the commit and whether its post-deploy check
  completed:
  - Pre-update failure (S1): `deploy-dev: FAILED: <what failed>: <error>` (naming
    `updating dev to <commit>` when the `PATCH` itself fails, and naming `<commit>` in
    the check step when checking an already-deployed `dev`).
  - After `PATCH` succeeded, before the post-deploy check passes (S2):
    `deploy-dev: FAILED (dev updated to <commit>, not yet checked): <what failed>: <error>`.
  - Later round after the check passed (S2):
    `deploy-dev: FAILED (dev runs <commit>, checked): <what failed>: <error>`.
  - Only a `4xx` response to `PATCH` counts as "not applied"; a `5xx` response (such as
    `503`/`504`, where Cloud Run may still have applied the update) or a transport/parse
    failure during `PATCH` leaves the outcome unknown and uses the step name
    (`updating dev to <commit>`, or `updating dev from <prior> to <commit>` in a later
    round) without claiming `dev`'s state, leaving the next wake-up to resolve it. If
    another run supersedes our update (`after.commit` is a newer descendant), clear the
    tracked state so a later failure never claims `dev` still runs the superseded commit.
  - Existing post-update `Refused` lines stay unchanged (`REFUSED`, not `FAILED`).

## Delivery

### Departures

- **Post-deploy check problems keep their per-problem lines**: S2 covers exceptions during
  the post-deploy check (`sign_jwt`, `http_request`), matching `DEF-051`'s Cause; a check
  that completes and reports problems (such as `/ready answered 503`) keeps its existing
  per-problem `deploy-dev: post-deploy check FAILED: <problem>` lines and non-zero exit.
- Alongside `DEF-051`'s sites, D2 added Google `HTTPError` JSON `error.message` extraction
  where present (guarded and tail-capped like command `stderr`), and `main` now rejects
  empty or whitespace-bearing access tokens without logging them and cleans up
  `git_is_ancestor`'s temporary directory on exit.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `infra/tests/test_deploy_dev.py` (`GoogleCallTest`, `CommandTest`, `HttpRequestTest`, `LocalConfigTest`, `UpdateServiceTest.test_a_4xx_patch_is_rejected_while_5xx_or_transport_errors_leave_outcome_unknown`, `DeployTest.test_a_failure_before_an_update_claims_no_deployed_commit`, `DeployTest.test_a_failed_check_on_an_already_deployed_commit_names_it_without_claiming_an_update`, `MainTest.test_importing_deploy_dev_reads_no_pipeline_json`, `MainTest.test_missing_or_idless_trigger_prints_one_failed_line`, `MainTest.test_an_unreadable_local_config_prints_one_failed_line`, `MainTest.test_an_empty_or_whitespace_token_fails_without_logging_it`; TDD red observed before the fix) |
| S2       | `infra/tests/test_deploy_dev.py` (`UpdateServiceTest.test_a_rollout_read_error_raises_rollout_failed`, `UpdateServiceTest.test_a_4xx_patch_is_rejected_while_5xx_or_transport_errors_leave_outcome_unknown`, `DeployTest.test_a_failure_after_an_update_names_the_unchecked_commit`, `DeployTest.test_a_later_round_failure_names_the_checked_commit_or_the_new_update`, `DeployTest.test_a_superseded_update_clears_state_before_a_later_round_failure`, `MainTest.test_main_wires_deploy_formats_failed_and_refused_and_cleans_up_temp_dir`; TDD red observed before the fix)                                                                                                                      |
