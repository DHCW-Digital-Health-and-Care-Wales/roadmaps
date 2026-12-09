# DEF-068: A database URL the driver refuses stops the API with a traceback, not the setting's name

- **Status**: Done — found by STY-165 delivery (Round 1 correctness review)
- **Severity**: Low — start-up still fails closed, but with an uncaught exception and part
  of the URL's text instead of the setting's name
- **Area**: Infrastructure
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-017
- **Suggested model**: Sonnet — one validator and its table of cases
- **Delivered**: _(PR link in merge history)_

## Summary

An operator who sets the API's database URL with a port in its query string that is not a
number (`?port=abc`), or with one port per host that does not match its hosts, passes the
settings check, and the API then stops at start-up with an uncaught SQLAlchemy exception.
The exception's text quotes the bad port value, though not the password. The API's settings
rule is that an invalid value fails closed naming the setting, never its value. The
workaround is to fix the URL; nothing is served meanwhile.

## Reproduce

At commit `6333eb8a` on the default branch, from `apps/api`:

1. `uv run --locked python -c` with `is_database_url(url)` and
   `create_app(make_public_settings(url))` (`tests/support.py`), where `url` is
   `postgresql+psycopg://roadmaps_site_reader_login:x@127.0.0.1:21065/roadmaps?port=not-a-port`.

**Expected**: `is_database_url` returns `False`, so `load_settings` logs `settings.invalid`
naming `ROADMAPS_DATABASE_URL` and raises `SettingsError`.
**Actual**: `is_database_url` returns `True`, and `create_app` raises
`sqlalchemy.exc.ArgumentError: Received non-integer port arguments: ('not-a-port',)`; with
`?port=1&port=2` it raises `number of hosts and ports don't match`.

## Cause

Verified: `is_database_url` (`apps/api/src/roadmaps_api/settings.py`) checks the scheme and
that `make_url` parses the URL, against the settings rule in `apps/api/AGENTS.md`
(_Settings_); the psycopg dialect's `create_connect_args`, run by `create_engine`, refuses
the query's ports later.

- `rg -n 'is_database_url' apps/api/src` — the settings of `ROADMAPS_DATABASE_URL`,
  `ROADMAPS_MIGRATION_DATABASE_URL` (`migration_url`) and `ROADMAPS_PURGE_DATABASE_URL`, and
  `roadmaps_api.sheets_import.cli`, which since STY-165 also builds the engine before any
  tab is read (`_engine_accepts`), so the importer already refuses such a URL by name.

## Acceptance criteria

### S1: a database URL the driver refuses is refused by name

**Given** `ROADMAPS_DATABASE_URL`, `ROADMAPS_MIGRATION_DATABASE_URL` or
`ROADMAPS_PURGE_DATABASE_URL` set to a psycopg URL whose query holds a port that is not a
number, or ports that do not match its hosts
**When** the API, `python -m roadmaps_api.migrate` or a purge CLI loads its settings
**Then** it logs `settings.invalid` naming that setting and stops, with no exception text
and no part of the URL in any output.

## Decisions

- **D1** (owner, 2026-12-09, relayed in the delivery brief): fix `DEF-068` directly,
  moving it out of `Needs triage`.

## Delivery

### Departures

None.

### Contract for dependents

`is_database_url` (`apps/api/src/roadmaps_api/settings.py`) is true only for a psycopg
URL an engine can be built from, so a caller needs no second check before building one;
the importer's own `_engine_accepts` is gone. A value the database or libpq refuses only
at connection (a `sslmode` that does not exist, say) still passes it.

### Scenario evidence

- **S1**, test-first: the two query-port cases of
  `test_start_up_stops_naming_each_bad_setting_never_its_value`
  (`apps/api/tests/test_settings.py`) failed with `DID NOT RAISE SettingsError` before
  the fix and pass after it.
- **S1**, observed on this branch: with each of `?port=PLANTED-PORT` and
  `?port=1&port=2`, `python -m roadmaps_api.server`, `python -m roadmaps_api.migrate`
  and `roadmaps-purge-sessions` each exited `1` having written one line,
  `settings.invalid` naming `ROADMAPS_DATABASE_URL`,
  `ROADMAPS_MIGRATION_DATABASE_URL` and `ROADMAPS_PURGE_DATABASE_URL` respectively.
