# DEF-067: An unclosed psycopg connection can fail an unrelated API test at garbage collection

- **Status**: Needs triage — found during `STY-159` PR #546 CI verification (`CI/CD` run
  `48206834720`, job `147972785683`)
- **Severity**: Low — intermittent CI flake in the API test suite; a rerun passes, so it wastes a
  few minutes of CI time without affecting production code
- **Area**: API + CI/CD
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Sonnet — locate the undisposed engine or unclosed `psycopg` connection in
  the API test suite and close it deterministically
- **Delivered**: _(PR link in merge history)_

## Summary

During an API test run in CI, Python's garbage collector can finalise a previously opened
`psycopg` connection during an unrelated test. Because pytest treats unraisable finaliser
warnings as errors, that unrelated test fails with `PytestUnraisableExceptionWarning` on
`BaseConnection.__del__`, even when the PR touched no API code. Observed once on PR #546
(`CI/CD` run `48206834720`, job `147972785683`, failing 1 of 1624 tests); rerunning the failed
job passed without code changes.

## Reproduce

Observed at commit `7b96d944` (base `b84334e7` on `main`; PR #546 touched no files under
`apps/api/`):

1. Run the full API test suite in CI (`pnpm api:test`, pytest under strict warnings).
2. Observe non-deterministic failure during garbage collection of a `psycopg` `BaseConnection`
   object in an unrelated test:

   `FAILED tests/test_tracing.py::test_the_sdk_s_span_limit_variables_change_nothing[no span attributes] - pytest.PytestUnraisableExceptionWarning: Exception ignored while calling deallocator <function BaseConnection.__del__ at ...>: None`

**Expected**: every API test closes or disposes every `psycopg` connection and SQLAlchemy engine
it creates before teardown, so no connection reaches `BaseConnection.__del__` while open.
**Actual**: an unclosed `psycopg` connection occasionally reaches `BaseConnection.__del__` during
a later test and turns that test red under pytest's unraisable-exception warning-as-error policy.

## Cause

Suspected (not yet reproduced locally due to GC-timing non-determinism; observed in CI run
`48206834720` job `147972785683`):

- `rg -n 'open_admin|psycopg\.connect|create_engine' apps/api/src/ apps/api/tests/` — check every
  `create_engine(...)` and `psycopg.connect(...)` site in `apps/api/tests/` (such as
  `apps/api/tests/integration/test_auth.py:930`, `test_save_and_publish.py:71`,
  `test_roadmaps_repository.py:183`, `test_roadmap_save.py:95`, `test_migrations.py:126,165,195`,
  `apps/api/tests/integration/conftest.py:24`, and `apps/api/tests/harness.py:218`) and any
  app-lifespan engine created by `create_app` without entering the ASGI lifespan or calling
  `engine.dispose()`, so a `psycopg` `BaseConnection` is left open until GC runs in a later test.

## Acceptance criteria

### S1: No API test leaves an open psycopg connection to garbage collection

**Given** the full `apps/api` test suite running with `gc.collect()` forced at test teardown
(or under pytest's default strict `PytestUnraisableExceptionWarning`)
**When** `pnpm api:test` runs
**Then** every test closes or disposes every `psycopg` connection and SQLAlchemy engine it opens,
and zero `BaseConnection.__del__` unraisable-exception warnings occur

## Open questions _(while Needs grilling)_

- Whether to add an explicit `gc.collect()` check in `apps/api/tests/conftest.py` (or a targeted
  audit of `create_engine` / `create_app` fixtures without lifespan) when fixing this flake.

## Decisions
