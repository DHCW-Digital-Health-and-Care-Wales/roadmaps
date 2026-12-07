# DEF-045: Most CHECK constraints carry their prefix twice

- **Status**: Done
- **Severity**: Low — names differ from the models and ADR-017's convention; no row is
  wrongly accepted or refused
- **Area**: Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Sonnet — one rename revision and a catalogue test, once triage
  settles whether to rename
- **Delivered**: _(PR link in merge history)_

## Summary

ADR-017 names every CHECK constraint `ck_<table>_<name>`, as the models declare. Most of
the database's CHECK constraints are named `ck_<table>_ck_<table>_<name>` instead, so an
error or log line naming one does not match the name in the models or the records, and a
name past PostgreSQL's 63 bytes is cut short with a hash. The models-to-migrations drift
check compares no CHECK constraints, so nothing has caught it. No one outside the API's
developers sees these names.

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

- `rg -n 'name=f?"ck_' apps/api/src/roadmaps_api/migrations/versions` — 54 sites: 42 in
  `0002`, 3 in `0004` and 9 in `0005`. `0006` passes `ck_change_sets_kind` positionally
  to drop and re-create it under its existing doubled name.

## Acceptance criteria

_Written on delivery from D1 and D2, which settled the open questions._

### S1: Each migrated CHECK constraint carries its model's name

**Given** a database migrated to the latest revision
**When** its `public` CHECK constraints are read from the catalog
**Then** each is named `ck_<table>_<name>`, as `NAMING_CONVENTION` names its model's
constraint, and no model's CHECK constraint is missing from it

### S2: No CHECK constraint carries its prefix twice

**Given** a database migrated to the latest revision
**When** its `public` CHECK constraints are read from the catalog
**Then** none is named `ck_<table>_ck_<table>_…`, with no list of names let off

## Decisions

- **D1** (owner, 2026-12-07, triage and grilling Q1): Fix. Rename all doubled `CHECK`
  constraints in a new forward-only, zero-downtime Alembic migration
  (`ALTER TABLE … RENAME CONSTRAINT`, compatible with the running API version while a
  deploy migrates), rather than amending ADR-017.
- **D2** (owner, 2026-12-07, grilling Q2): The catalogue test
  (`apps/api/tests/integration/test_check_constraint_names.py`) already shipped in PR
  #486; once the migration renames all doubled constraints, remove `LEGACY_DOUBLED` so
  zero doubled `CHECK` constraint names are permitted going forward.

## Delivery

### Departures

- None beyond S1, which Q2 asked about and D2 left to the delivery: the catalogue test
  also holds each migrated CHECK constraint's name to its model's, since the models
  already name every CHECK constraint the migrations make, 167 in all (agent, 2026-12-07).

### Contract for dependents

- Revision `0014_check_constraint_names` renames the 60 doubled constraints of `0002`,
  `0004`, `0005` and `0006`; every `public` CHECK constraint is now named as its model
  names it, the longest 58 bytes. A later revision that drops or alters one passes
  Alembic its bare name (`op.drop_constraint("kind", "change_sets", type_="check")`).
- `test_check_constraint_names.py` fails a CHECK constraint whose name differs from its
  model's, or one a model lacks, where the drift check compares none.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_check_constraint_names.py` (`test_each_check_constraint_takes_the_name_its_model_gives_it`); red with `people`'s rename taken out of `0014`, naming `ck_people_ck_people_display_name_non_blank` against the model's `ck_people_display_name_non_blank`                |
| S2       | `apps/api/tests/integration/test_check_constraint_names.py` (`test_no_check_constraint_doubles_its_prefix`); red with the same break, naming `ck_people_ck_people_display_name_non_blank`; observed run: `pnpm api:migrate` on the slot's database, 0 of its 167 CHECK constraints doubled after `0014` |
