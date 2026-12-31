# DEF-092: Hosted platform operator Cloud Run Jobs refuse to run because Gen 2 injects `PWD`

- **Status**: Done — 2026-12-31; found during `STY-261` S2 live `pre-prod` platform job proof
  and triaged by owner (D1) to fix immediately
- **Severity**: High — every hosted platform operator Cloud Run Job refuses to start with
  `settings.invalid` (`invalid_settings=PWD`) on Cloud Run Gen 2
- **Area**: API + Infrastructure
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**: none
- **Binding ADRs**: ADR-019 §Platform operators, §STY-104 / STY-259 & §DEF-092 amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Every hosted platform operator Cloud Run Job refuses to run on Cloud Run's Gen 2 execution
environment, exiting `1` with `settings.invalid` naming `PWD` before loading its
configuration or reaching PostgreSQL. Cloud Run Gen 2 injects `PWD` alongside `HOME`, and
the hosted environment allow-list admits `HOME` (which it pins to `/nonexistent`) without
admitting `PWD`. All seven platform operator jobs are affected, with no workaround other
than updating the hosted allow-list.

## Reproduce

At commit `af3b4112f` on the default branch:

1. Run any of the seven platform operator Cloud Run Jobs on Cloud Run Gen 2 (observed live
   on `pre-prod` with `roadmaps-disable-person` in `STY-261` S2), or invoke `launch()` in
   hosted isolated mode with `JOB_ENVIRON` containing `PWD=/srv/roadmaps`.

**Expected**: `launch()` admits `PWD`, clears it from `environ` before third-party imports
(beside pinning `HOME=/nonexistent`), and proceeds to command execution.

**Actual**: `launch()` exits `1` and logs `{"message": "settings.invalid",
"invalid_settings": ["PWD"]}`.

## Cause

Verified: `_ALLOWED` in `apps/api/src/roadmaps_api/platform/launch.py` listed Cloud Run's
documented job variables plus `HOME`, omitting `PWD`, which Cloud Run Gen 2 also sets at
runtime.

Search across `apps/api/src/roadmaps_api/` for hosted environment allow-lists:

- `rg -n '_hosted_refusals|CLOUD_RUN_TASK_COUNT|HOME' apps/api/src/roadmaps_api/` — 1
  allow-list site: `apps/api/src/roadmaps_api/platform/launch.py:48-56` (shared by all
  seven platform operator entrypoints: `create_tenant.py`, `invite_admin.py`,
  `revoke_invitation.py` and `person_commands.py`; the four scheduled purge jobs under
  `purge/` refuse `ROADMAPS_*` variables rather than holding a full environment
  allow-list).

## Acceptance criteria

### S1: Hosted platform operator jobs admit and clear Cloud Run Gen 2's `PWD` while refusing every other undocumented environment variable

**Given** a hosted platform operator job started in isolated mode (`python -I`) on Cloud
Run Gen 2 with `PWD` present in its environment
**When** `launch()` validates the hosted environment
**Then** `launch()` admits `PWD`, removes `PWD` from `environ` alongside pinning
`HOME=/nonexistent` before any third-party import, and still refuses every other
undocumented environment variable (such as `HOSTNAME`, `ROADMAPS_*`, `PG*`, `LD_*`,
`PYTHONPATH`, proxy or CA overrides) with `settings.invalid`
**And** local developer runs keep both `HOME` and `PWD` untouched.

## Decisions

- **D1** (owner, 2026-12-31, triage during `STY-261` S2 live `pre-prod` proof): fix
  immediately by allow-listing `PWD` in `launch.py` and clearing it with
  `environ.pop("PWD", None)` right beside `environ["HOME"] = _NO_HOME` before third-party
  imports (rather than pinning a hardcoded `PWD` path string that could break if Cloud Run
  Gen 2 changes its `PWD` default, while ensuring neither application code nor any
  dependency ever observes a runtime-supplied or overridden `PWD`).

## Delivery

Added `"PWD"` to `_ALLOWED` and `environ.pop("PWD", None)` beside `environ["HOME"] =
_NO_HOME` in `apps/api/src/roadmaps_api/platform/launch.py`, added `PWD` coverage to
`apps/api/tests/platform/support.py`, `apps/api/tests/platform/test_launch.py` and
`scripts/container/verify-image.sh`, amended `ADR-019` (_DEF-092 amendments_) and updated
`TM-57` in `docs/analysis/identity-threat-model.md`. Reproduced the failure red at
`af3b4112f` before applying the fix (`settings.invalid`, `invalid_settings: ["PWD"]`), then
verified all platform tests, `verify-image.sh` and the repository gate pass green.

### Departures

None.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 ✅ | `apps/api/tests/platform/test_launch.py` (`test_a_job_runs_as_its_execution_with_no_home_or_pwd`, `test_a_job_refuses_any_environment_but_the_image_s_and_cloud_run_s`, `test_a_developer_s_command_keeps_its_environment_and_makes_an_execution`), `scripts/container/verify-image.sh` (`run_job` with `--env PWD=/srv/roadmaps`) |
