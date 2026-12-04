# DEF-045: Most CHECK constraints carry their prefix twice

- **Status**: Needs triage — found by STY-127 delivery; renaming the hosted constraints
  is a migration choice
- **Severity**: Low — names differ from the models and ADR-017's convention; no row is
  wrongly accepted or refused
- **Area**: Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Sonnet — one rename revision and a catalogue test, once triage
  settles whether to rename
- **Delivered**: _(add on delivery)_

## Summary

ADR-017 names every CHECK constraint `ck_<table>_<name>`, as the models declare. Most of
the database's CHECK constraints are named `ck_<table>_ck_<table>_<name>` instead, so an
error or log line naming one does not match the name in the models or the records, and a
name past PostgreSQL's 63 bytes is cut short with a hash, as one of STY-127's first
draft was. The models-to-migrations drift check compares no
CHECK constraints, so nothing has caught it. No one outside the API's developers sees
these names.

## Reproduce

At commit `b3c95631` on the default branch:

1. `pnpm api:migrate`, then in the slot's database:
   `SELECT conrelid::regclass, conname FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace;`

**Expected**: each name is `ck_<table>_<name>`, as `NAMING_CONVENTION` in
`apps/api/src/roadmaps_api/models.py` gives it (`ck_roadmaps_slug_format`).
**Actual**: every CHECK on the tables of `0002_tenancy_and_access_schema`,
`0004_families_and_categories` and `0005_roadmaps` is doubled
(`ck_roadmaps_ck_roadmaps_slug_format`); those of `0003_sign_in_and_sessions` are right
(`ck_sessions_provider`).

## Cause

_Verified._ Alembic's `op.create_table`, `op.create_check_constraint` and
`op.drop_constraint` apply the target metadata's naming convention to the name they are
given, so a revision that passes the full name (`name="ck_roadmaps_slug_format"`) gets the
prefix again. `0003` passes the bare name (`name="provider"`), as do `0006`'s new CHECKs.
Alembic's `compare_metadata` (`apps/api/tests/integration/test_migrations.py`, `drift`)
leaves CHECK constraints out, so the drift check passes.

- `rg -n 'name=f?"ck_' apps/api/src/roadmaps_api/migrations/versions` — 54 sites, in
  `0002`, `0004`, `0005` and `0006` (`ck_change_sets_kind`, which `0006` re-creates under
  its existing doubled name).

## Open questions _(while Needs grilling)_

- **Q1**: Rename the doubled constraints in a new revision (`ALTER TABLE … RENAME
CONSTRAINT`, compatible with the version serving while a deploy migrates), or accept
  the names and record them as an amendment to ADR-017's convention?
- **Q2**: Should a catalogue test hold every CHECK name to `ck_<table>_<name>`, since the
  drift check cannot?

## Decisions
