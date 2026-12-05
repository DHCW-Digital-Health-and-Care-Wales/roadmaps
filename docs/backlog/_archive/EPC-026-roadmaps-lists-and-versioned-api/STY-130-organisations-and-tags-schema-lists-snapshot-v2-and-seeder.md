# STY-130: Tenant organisations and tags schema, lists snapshot v2 and deterministic seeder

- **Status**: Done — `organisations` and `tags` under forced RLS, list name bounds, the
  standing unbounded-`text` guard, `'lists'` snapshot v2 and the seeded NHS Wales lists
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-127](STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md) (hard, Done)
- **Binding ADRs**: ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §Tenancy, §History, §STY-127 and STY-128 amendments; ADR-017 §Schema conventions, §Migrations, §Tests, §Operation
- **Suggested model**: Opus — Alembic migration adding two tenant list tables under forced RLS, DB text bounds across all four list tables, `'lists'` snapshot v2 builder, standing unbounded-`text` guard and deterministic seed factories
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/443

## Summary

Completes the tenant-owned list tables in PostgreSQL by adding `organisations` and `tags` beside `families` and `categories`, and aligns all four list tables on explicit database character-length bounds with a standing schema test that flags any new unbounded `text` column. Both new tables enforce forced row-level security, reserve folded English names (and organisation codes) across active and retired rows, and require an open `'lists'` change set. Updates lists sign-off to emit `schema_version = 2` snapshots covering all four lists, and seeds all 14 NHS Wales organisations and 5 bilingual tags deterministically per tenant. HTTP routes follow separately.

## Scope

API database migration, ORM models (`Organisation`, `Tag`, plus `char_length` bounds on `Family` and `Category`), `roadmaps_history_definer` routines/grants/policies for `'lists'` snapshot v2 and `record_lists_change_summary`, deterministic seeder factories and seeded fixtures, and real-PostgreSQL integration tests (including the standing unbounded-`text` schema guard). No HTTP endpoints, no OpenAPI or editor changes, and no bounds on pre-existing non-list tables (handled by [CHO-076](../../chores/CHO-076-bound-remaining-text-columns-in-postgresql.md)).

## Acceptance criteria

### S1: `organisations` and `tags` schema and consistent DB length bounds across all four list tables (Q1a)

**Given** a PostgreSQL 18 database migrated to this revision
**When** rows are written to `families`, `categories`, `organisations` and `tags`
**Then**:

- `organisations` exists with UUIDv7 primary key (`id`), `NOT NULL tenant_id` referencing `tenants(id)` (`ON DELETE RESTRICT`), `UNIQUE (tenant_id, id)`, `code` (`text NOT NULL`, `btrim(code) <> ''`, `char_length(code) <= 32`), `short_name` (`text NOT NULL`, `btrim(short_name) <> ''`, `char_length(short_name) <= 100`), `name_en` (`text NOT NULL`, `btrim(name_en) <> ''`, `char_length(name_en) <= 300`), `name_cy` (`text` nullable, `name_cy IS NULL OR (btrim(name_cy) <> '' AND char_length(name_cy) <= 300)`), `national` (`boolean NOT NULL DEFAULT false`, plain boolean with no uniqueness constraint), `retired_at` (`timestamptz` nullable), and `created_at`/`updated_at` (`timestamptz`), with unique expression indexes `uq_organisations_tenant_id_name_en_key` on `(tenant_id, lower(btrim(name_en)))` and `uq_organisations_tenant_id_code_key` on `(tenant_id, lower(btrim(code)))` reserving both across active and retired rows
- `tags` exists mirroring `_TenantListEntry` (`id` UUIDv7 PK, `tenant_id` FK `RESTRICT`, `UNIQUE (tenant_id, id)`, `name_en`, `name_cy`, `retired_at`, `created_at`, `updated_at`) with `uq_tags_tenant_id_name_en_key` on `(tenant_id, lower(btrim(name_en)))`, length `CHECK`s `char_length(name_en) <= 100` and `name_cy IS NULL OR char_length(name_cy) <= 100`, and format `CHECK`s forbidding commas and line breaks (`name_en !~ '[,\r\n]'`, `name_cy IS NULL OR name_cy !~ '[,\r\n]'`)
- `families` and `categories` gain matching length `CHECK`s (`char_length(name_en) <= 300`, `name_cy IS NULL OR char_length(name_cy) <= 300`) in the same migration
- Every new `CHECK` constraint uses its bare name in the Alembic revision so it never doubles its `ck_<table>_` prefix (`DEF-045`), and `models.py` matches the applied migration with zero Alembic metadata drift

### S2: Forced RLS, minimal `roadmaps_app` privileges and standing unbounded-`text` schema guard (Q2a, Q9a)

**Given** the database roles bootstrapped by `bootstrap.sql` and migrated to this revision
**When** `roadmaps_app` connects under PostgreSQL 18 and the schema privilege suite runs
**Then**:

- Both `organisations` and `tags` have `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with `TENANT_POLICY`, isolating tenants and failing closed when `app.tenant_id` is unset or empty
- `roadmaps_app` holds `SELECT`, `INSERT` and column-scoped `UPDATE` on mutable domain columns only (`organisations`: `code`, `short_name`, `name_en`, `name_cy`, `national`, `retired_at`, `updated_at`; `tags`: `name_en`, `name_cy`, `retired_at`, `updated_at`) — never `id`, `tenant_id`, `created_at`, `DELETE`, `TRUNCATE` or `REFERENCES` — allowing `SELECT … FOR SHARE` row locking (`STY-147`) without a follow-up grant migration, pinned in `EXPECTED_APP_PRIVILEGES` and `EXPECTED_APP_COLUMN_WRITE_PRIVILEGES`
- `roadmaps_history_definer` holds `history_definer_select` RLS policies and column-scoped `SELECT` grants on the snapshot columns of `organisations` (`id`, `tenant_id`, `code`, `short_name`, `name_en`, `name_cy`, `national`, `retired_at`) and `tags` (`id`, `tenant_id`, `name_en`, `name_cy`, `retired_at`), never `created_at` or `updated_at`
- A standing test in the schema suite inspects PostgreSQL's catalog (`information_schema.columns` and `pg_constraint`) and fails if any `public` `text` column lacks a bounding `CHECK` constraint — recognized explicitly when a top-level `AND` conjunct of the `CHECK` (optionally wrapped in `col IS NULL OR (…)` — never an `OR` with any other predicate) bounds that column via `char_length(col) <= N` or `length(col) <= N`, a finite value list (`= ANY (ARRAY[…])` / `IN (…)`), or an anchored regex with no unbounded quantifiers (`*`, `+`, `{m,}`; explicitly **not** counting unbounded patterns such as `slug_format`) — and is not listed in an explicit reviewed legacy allow-list naming only the 35 pre-existing non-list columns tracked by [CHO-076](../../chores/CHO-076-bound-remaining-text-columns-in-postgresql.md)

### S3: `'lists'` change-set triggers, summaries and `schema_version = 2` snapshots cover all four lists

**Given** the `roadmaps_history_definer` `'lists'` routines and triggers updated by this migration (replaced as `roadmaps_history_definer` via `ddl.as_definer`)
**When** rows in `organisations` or `tags` (or `families`/`categories`) are inserted or updated
**Then**:

- Both `organisations` and `tags` attach `AFTER INSERT OR UPDATE OR DELETE` triggers `trg_<table>_01_lists_guard` (`guard_lists_working_write`) and `trg_<table>_02_lists_summary` (`record_lists_change_summary`), refusing writes outside an open `'lists'` change set, under another scope, after sign-off, or for another tenant
- `record_lists_change_summary` writes `change_summaries` rows using explicit allow-lists (`organisations` → `entity_type = 'organisation'`, columns `code`, `short_name`, `name_en`, `name_cy`, `national`, `retired_at`; `tags` → `entity_type = 'tag'`, columns `name_en`, `name_cy`, `retired_at`)
- `sign_off_lists_change_set_internal` (called by `sign_off_lists_change_set`) inserts a `'lists'` snapshot with `schema_version = 2` whose `content` holds `families`, `categories`, `organisations` (`id`, `code`, `short_name`, `name_en`, `name_cy`, `national`, `retired_at`) and `tags` (`id`, `name_en`, `name_cy`, `retired_at`), each ordered by `id` with `retired_at` formatted in UTC ISO-8601 (`null` when active) and scoped strictly to `p_tenant_id`
- Pre-existing `schema_version = 1` `'lists'` snapshots remain valid and untouched alongside new `schema_version = 2` snapshots (`ADR-015` _History_)

### S4: Deterministic seeder populates NHS Wales organisations and bilingual tags for both tenants (Q3a)

**Given** a local PostgreSQL 18 database
**When** a developer runs `pnpm api:seed` twice (with a fixed reference clock)
**Then**:

- Both `dhcw` and `cwm-aur` are populated deterministically inside each tenant's existing revision-1 `'system'` (`'seed'`) `'lists'` change set (keeping both tenants at `'lists'` revision 1 and zero retired list rows in the default seed):
  - All 14 bilingual NHS Wales organisations (matching the editor's built-in list: `All Wales` with `national = true`, plus the 7 health boards, 2 trusts, `PHW`, `HEIW`, `DHCW` and `P&I` with `national = false`) using deterministic UUIDv7 IDs
  - 5 realistic bilingual tags per tenant using deterministic UUIDv7 IDs
- Repeated runs produce identical deterministic UUIDv7 IDs, rows, `change_sets`, `change_summaries` and `schema_version = 2` `'lists'` `snapshots`
- Reusable ORM seed factories (`OrganisationInput`, `TagInput`, `create_organisation`, `create_tag`) and test seeding helpers exist for creating active or retired organisations and tags inside `'lists'` change sets in database integration tests

## Decisions

- **D1** (owner, 2026-12-05, parity planning): keep `organisations` and `tags` in one lists-schema story so the `'lists'` snapshot builder only bumps once (to `schema_version = 2`) across all four tenant lists.
- **D2** (owner, 2026-12-05, grilling Q1a): enforce DB `char_length` `CHECK`s consistently across all four list tables (`families`/`categories` `name_* <= 300`; `organisations` `code <= 32`, `short_name <= 100`, `name_* <= 300`; `tags` `name_* <= 100`), folded-code uniqueness `lower(btrim(code))` on `organisations`, plain boolean `national` (no partial unique index), non-unique `short_name`, and comma/line-break `CHECK` (`!~ '[,\r\n]'`) on `tags`.
- **D3** (owner, 2026-12-05, grilling Q2a, with Opus consultation): mirror `families`/`categories` (`STY-115` D5) for `roadmaps_app` grants — `SELECT`, `INSERT` and column-scoped `UPDATE` on mutable domain columns of `organisations` and `tags`, covering `STY-144` (`POST /tags`) and `STY-147` (`SELECT … FOR SHARE`) without a later grant migration.
- **D4** (owner, 2026-12-05, grilling Q3a, adopting Opus's recommendation): seed all 14 bilingual NHS Wales organisations (verbatim from the built-in list, with deterministic UUIDv7 IDs) and 5 bilingual tags as active-only rows in both `dhcw` and `cwm-aur` (no retired list rows in the default seed; API integration tests create retired entries via factories).
- **D5** (owner, 2026-12-05, grilling Q9a): add a standing PostgreSQL catalog test in the schema suite flagging any unbounded `public` `text` column outside an explicit legacy allow-list tracked by [CHO-076](../../chores/CHO-076-bound-remaining-text-columns-in-postgresql.md).

## Starting point

- Audited at `36f66795`:
  - `apps/api/src/roadmaps_api/migrations/versions/0004_families_and_categories.sql` defines `record_lists_change_summary()`, which raises `P0001` (`unsupported table for lists summary`) for any table not in its `CASE TG_TABLE_NAME` block; update it alongside `sign_off_lists_change_set_internal` in a paired `.sql` file (`CHO-064`) executed via `ddl.as_definer("roadmaps_history_definer")`.
  - Attaching `guard_lists_working_write()` and `record_lists_change_summary()` triggers to `organisations` and `tags` requires temporarily lending `EXECUTE` to `roadmaps_owner` via `ddl.as_role("roadmaps_history_definer")` and revoking it before commit (same pattern as `0006_snapshots_and_assignments.py:_attach_access_triggers`).
  - Remember `EPC-026` delivery notes: update the delivery note bullet about list tables lacking DB length bounds once this story lands, and flag the new all-`text`-columns-bounded schema convention for an `ADR-017` _Schema conventions_ amendment note with the owner during delivery.
  - `apps/editor/src/infrastructure/google-sheets/built-in-organisations.ts` holds the canonical 14 bilingual NHS Wales organisations (codes, short names, English/Welsh full names and `national` flags) to mirror in `apps/api/tools/seed/lists.py`.

## Out of scope

- HTTP list routes: `GET /organisations` ([STY-131](../../EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md)), `POST`/`PATCH /families` ([STY-132](../../EPC-026-roadmaps-lists-and-versioned-api/STY-132-tenant-family-create-and-update-api.md)) and `POST /tags` ([STY-144](../../EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md)).
- Bounding pre-existing non-list `text` columns in PostgreSQL ([CHO-076](../../chores/CHO-076-bound-remaining-text-columns-in-postgresql.md)).
- Any public-site `?org=` URL slug column on `organisations` (left to `EPC-028` when the public read API lands).

## Delivery

### Departures

- **Test order** (agent): revision `0008_organisations_and_tags` was drafted before its
  integration tests, so their red is not TDD evidence. Each new test was shown to
  discriminate by withholding the revision (the changed suites then failed: 17 failed, 13
  errors), and the guard's recogniser by its table of bounded and unbounded definitions.
- **A Welsh name's checks split in two** (agent, S1): `organisations.name_cy` carries
  `ck_organisations_name_cy_non_blank` and `ck_organisations_name_cy_max_length`, as every
  list's Welsh name now does, rather than the one combined expression S1 writes; each
  refuses the same values. The bounds' bare names are `<column>_max_length`, a tag's
  separator checks `name_en_format` and `name_cy_format`.
- **The guard's recogniser is a test helper** (agent, S2): `apps/api/tests/text_bounds.py`
  reads `pg_get_constraintdef`'s text, tested alone in `tests/test_text_bounds.py`; the
  catalog test runs it over every `public` `text` column and `varchar` of no length, and
  fails on any text array column. It also refuses a `NOT VALID` constraint, a pattern
  alternating outside a group and an escaped end anchor, and, after review, fails closed
  on pattern syntax it would lex differently from PostgreSQL (an escape inside a bracket,
  a collating or equivalence element, a `(?` other than `(?:`). The allow-list must match
  the unbounded columns both ways, so a column `CHO-076` bounds leaves the list in the
  same change.
- **Review** (agent): round 1 moved the owner's temporary `EXECUTE` lend for trigger
  attachment into `ddl.lent_execute`, used by `0008`. Declined: the seed test's
  snapshot-shape asserts beside `test_snapshots.py`'s (each holds its own scenario), and
  moving `_upgrade_to` from `test_snapshots.py` to the harness (one user). Round 2's nits, applied
  without further review: `_closing_quote` names what it returns, `lent_execute` states its
  failure path, and a case taking no new branch left `tests/test_text_bounds.py`. The
  guard's reach (`text`, `varchar`, text arrays; not `jsonb` or `bytea`) is noted in the
  epic's `delivery-notes.md` for the story adding a `jsonb` column.
- **One tag list for both tenants** (agent, S4, D4): `dhcw` and `cwm-aur` hold the same
  five tags (`Accessibility`, `Patient safety`, `Welsh language`, `Cyber security`,
  `Data sharing`, with Welsh names), as they hold the same six categories. Each tenant's
  seed change set's note reads `Seed <slug> lists`.
- **Built-in organisations held twice** (agent, S4): `tools/seed/lists.py` copies the
  editor's `built-in-organisations.ts`, and the seed test reads the editor file and fails
  when the two differ.
- **Threat model** (agent): TM-56, the definer's read grants and the trigger list name
  `organisations` and `tags`; TM-55 and TM-56 cite `0007` and `0008` among their proofs.
- **ADR-017 note** (agent): the all-`text`-columns-bounded convention is raised with the
  owner as an `ADR-017` _Schema conventions_ amendment; this story's schema, guard and
  seeder do not depend on the answer.

### Contract for dependents

- Models `Organisation` (`code`, `short_name`, `national` beside the shared list columns)
  and `Tag` in `roadmaps_api.models`, with their bounds as constants
  (`LIST_NAME_MAX_LENGTH` 300, `TAG_NAME_MAX_LENGTH` 100, `ORGANISATION_CODE_MAX_LENGTH`
  32, `ORGANISATION_SHORT_NAME_MAX_LENGTH` 100) for wire models to reuse.
- Conflict names a write route maps: `uq_organisations_tenant_id_name_en_key`,
  `uq_organisations_tenant_id_code_key`, `uq_tags_tenant_id_name_en_key`; CHECKs
  `ck_<table>_name_en_max_length`, `ck_<table>_name_cy_max_length`,
  `ck_tags_name_en_format`, `ck_tags_name_cy_format`.
- `roadmaps_app` holds `SELECT` and `INSERT` on both tables and `UPDATE` on their mutable
  columns, so `SELECT … FOR SHARE` (`STY-147`) and `POST /tags` (`STY-144`) need no grant.
- A `'lists'` snapshot signed off from now on is `schema_version = 2`, `content` holding
  `families`, `categories`, `organisations` and `tags`; earlier ones stay version 1
  (`families` and `categories` only), so a reader of past snapshots handles both.
  Summaries name `entity_type` `organisation` and `tag`.
- Factories `OrganisationInput`/`create_organisation` and `TagInput`/`create_tag`
  (`tools/seed`), and test helpers `seeding.organisation` and `seeding.tag`, write active
  or retired entries inside a lists change set. The seed holds `NHS_WALES_ORGANISATIONS`
  (`All Wales`, code `National`, alone `national`) in both tenants.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_lists_change_sets.py` (`test_list_tables_hold_only_the_story_s_columns`, `test_names_stay_reserved_within_a_tenant_across_retired_rows`, `test_list_text_is_bounded_and_non_blank_and_a_tag_holds_no_separator`); `test_migrations.py` (`test_the_models_match_the_migrations`, `test_alembic_s_command_line_drafts_from_the_pyproject_configuration`)                                                                    |
| S2       | `test_schema_and_privileges.py` (`test_every_table_except_alembic_version_has_forced_rls_and_a_policy`, `test_exact_privileges_and_definer_bounds_after_migration`, `test_every_text_column_is_bounded_but_the_legacy_ones`); `apps/api/tests/test_text_bounds.py`; `test_lists_change_sets.py` (`test_rls_isolates_tenants_and_the_app_cannot_delete_or_rekey_entries`)                                                                                   |
| S3       | `test_lists_change_sets.py` (`test_open_write_sign_off_records_revision_change_set_and_allow_listed_summaries`, `test_guard_refuses_writes_outside_an_open_lists_change_set_of_the_tenant`, `test_a_delete_in_a_lists_change_set_records_a_removed_summary`); `test_snapshots.py` (`test_a_lists_sign_off_snapshots_its_own_tenant_s_lists_active_and_retired`, `test_version_1_lists_snapshots_stay_as_stored_beside_version_2`); `test_plpgsql_check.py` |
| S4       | `test_seed.py` (`test_seed_writes_each_tenant_s_bilingual_lists_in_one_signed_off_lists_change_set`, `test_repeated_runs_are_deterministic_and_alternate_seed_varies_generated_data`, `test_factories_make_custom_roles_ended_memberships_extra_identities_and_invitation_states`, `test_seeded_rows_satisfy_app_rls_isolation`)                                                                                                                           |
