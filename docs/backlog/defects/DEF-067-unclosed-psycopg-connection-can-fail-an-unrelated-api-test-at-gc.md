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
`psycopg` connection during an unrelated test. Because the API suite configures
`filterwarnings = ["error"]` in `apps/api/pyproject.toml`, that unrelated test fails with
`PytestUnraisableExceptionWarning` on `BaseConnection.__del__`, even when the PR touched no API
code. Observed once on PR #546 (`CI/CD` run `48206834720`, job `147972785683`, failing 1 of 1624
tests); rerunning the failed job passed without code changes.

## Reproduce

Observed on PR #546 head `ddc5c6f6` (tree identical to `7b96d944` on `main`; PR #546 touched no
files under `apps/api/`):

1. Run the full API test suite in CI (`pnpm api:test`, pytest under `filterwarnings = ["error"]`).
2. Observe non-deterministic failure during garbage collection of a `psycopg` `BaseConnection`
   object in an unrelated test:

   `FAILED tests/test_tracing.py::test_the_sdk_s_span_limit_variables_change_nothing[no span attributes] - pytest.PytestUnraisableExceptionWarning: Exception ignored while calling deallocator <function BaseConnection.__del__ at ...>: None`

**Expected**: every API test closes or disposes every `psycopg` connection and SQLAlchemy engine
it creates before teardown, so no connection reaches `BaseConnection.__del__` while open.
**Actual**: an unclosed `psycopg` connection occasionally reaches `BaseConnection.__del__` during
a later test and turns that test red under `filterwarnings = ["error"]`.

## Cause

Suspected (not yet reproduced locally due to GC-timing non-determinism; observed in CI run
`48206834720` job `147972785683`):

- `rg -n 'create_app\(' apps/api/tests/` — 43 calls. `create_app` creates its SQLAlchemy engine via
  `create_database_engine` (`apps/api/src/roadmaps_api/app.py:108`) and disposes it only inside
  the ASGI lifespan (`app.py:111–114`), so any test that serves a database request against a
  `create_app(...)` instance without entering the ASGI lifespan (e.g. `TestClient(app)` without
  `with`, or `ASGITransport` without lifespan) leaves checked-out `psycopg` connections open until
  GC.
- `rg -n 'create_database_engine\(' apps/api/tests/` — 9 call sites in
  `apps/api/tests/integration/test_logs.py` (`42,52,73,136`) and
  `apps/api/tests/integration/test_database_waits.py` (`121,164,183,206,341`); verify each
  disposes its engine on every path.
- Direct `create_engine(` and `open_admin(` sites (`test_auth.py:930`, `test_save_and_publish.py:71`,
  `test_roadmap_save.py:95`, `test_roadmaps_repository.py:183`, `test_migrations.py:126,165,195`,
  `integration/conftest.py:24`, `tests/conftest.py:69`) were checked and already close/dispose on
  every path.

## Acceptance criteria

### S1: No API test leaves an open psycopg connection to garbage collection

**Given** the full `apps/api` test suite running with `gc.collect()` forced at test teardown under
the API suite's `filterwarnings = ["error"]`
**When** `pnpm api:test` runs
**Then** every test closes or disposes every `psycopg` connection and SQLAlchemy engine it opens,
and zero `BaseConnection.__del__` unraisable-exception warnings occur

## Open questions _(while Needs grilling)_

- Whether to add an explicit `gc.collect()` check in `apps/api/tests/conftest.py` alongside fixing
  the leaking test fixture(s).

## Decisions
