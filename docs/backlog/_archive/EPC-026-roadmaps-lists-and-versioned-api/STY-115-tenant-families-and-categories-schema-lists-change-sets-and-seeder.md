# STY-115: Tenant families and categories schema, lists change sets and deterministic seeder

- **Status**: Done — migration `0004_families_and_categories`, `Family`/`Category` models,
  `ListsChangeSetRepository`, lists seed factories and seeded lists for both tenants
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-103 (hard, Done), STY-093 (hard, Done)
- **Binding ADRs**: ADR-013, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §Tenancy, §History, §STY-103 amendments, §STY-115 and STY-116 amendments; ADR-017 §Schema conventions, §Migrations, §Tests, §Operation
- **Suggested model**: Opus — Alembic migration with forced RLS, `roadmaps_history_definer` `SECURITY DEFINER` routines and triggers, and strict database enforcement tests
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/370

## Summary

Adds the first tenant-scoped list tables (`families` and `categories`) to PostgreSQL with forced row-level security, retired-row name reservation, `lists`-scope change-set open/sign-off routines and guard/summary triggers owned by `roadmaps_history_definer`, and deterministic bilingual seeder factories for `dhcw` and `cwm-aur`. Creating these parent tables first lets `STY-116` add `roadmaps` with composite tenant foreign keys (`family_id`, `category_id`) in a single pass with no retrofit migration. Tags, organisations, HTTP list endpoints and commit-built `snapshots` are deliberately deferred to later `EPC-026` stories.

## Scope

API database schema, ORM models, `lists`-scope change-set repository helpers, dev-only deterministic seeder factories and real-PostgreSQL integration tests at 100% branch coverage. No HTTP routes, no `tags` or `organisations` tables, no `snapshots` table, and no editor changes.

## Acceptance criteria

### S1: `families` and `categories` tables enforce tenant scoping, bilingual non-blank rules and reserved names

**Given** a PostgreSQL 18 database migrated to this revision
**When** rows are written to `families` and `categories`
**Then** both tables exist with UUIDv7 surrogate primary keys (`id`), `NOT NULL tenant_id` referencing `tenants(id)` (`ON DELETE RESTRICT`), `UNIQUE (tenant_id, id)`, `name_en` (`NOT NULL`, `btrim(name_en) <> ''`), `name_cy` (nullable, `name_cy IS NULL OR btrim(name_cy) <> ''`), `retired_at` (`timestamptz`, nullable), `created_at` and `updated_at` (`timestamptz`), and no ordering/position column (D4)
**And** `families` additionally carries `colour` (`NOT NULL`, `CHECK (colour ~ '^#[0-9a-f]{6}$')`)
**And** both tables enforce tenant-scoped English name uniqueness across active and retired rows alike via a unique expression index on `(tenant_id, lower(btrim(name_en)))` (D3), so retiring an entry reserves its name
**And** `models.py` matches the applied migration with zero Alembic metadata drift

### S2: Forced row-level security and minimal privileges isolate tenants and prevent deletion

**Given** the database roles bootstrapped by `bootstrap.sql` and migrated to this revision
**When** `roadmaps_app` connects under PostgreSQL 18
**Then** both `families` and `categories` have `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with `TENANT_POLICY` (`USING` and `WITH CHECK` failing closed when `app.tenant_id` is unset or empty)
**And** `roadmaps_app` holds only `SELECT`, `INSERT` and column-scoped `UPDATE` (D5) on `families` and `categories` — never `DELETE`, `TRUNCATE` or `REFERENCES` (ADR-015: list entries are retired, never deleted)
**And** one tenant cannot read, insert or update another tenant's families or categories, and an unset tenant sees zero rows

### S3: `lists`-scope change-set routines and triggers enforce signed-off writes and summaries

**Given** the `lists`-scope `SECURITY DEFINER` routines owned by `roadmaps_history_definer` (`open_lists_change_set[_internal]`, `sign_off_lists_change_set[_internal]`, `guard_lists_working_write`, `record_lists_change_summary`)
**When** a writer inserts or updates `families` or `categories`
**Then** writes succeed only inside an open, unsigned-off `'lists'` change set for the same `tenant_id` in the same transaction (`tenant_scopes` row `(tenant_id, 'lists')` locked `FOR UPDATE` and its `revision` incremented), and signing off marks the change set in `change_set_signoffs`
**And** every write outside an open `'lists'` change set, under another scope (`'access'`), after sign-off, or for another tenant is refused immediately by `guard_lists_working_write`
**And** opening a `'lists'` change set without signing it off before `COMMIT` is refused by the existing deferred `trg_change_sets_require_sign_off` constraint trigger
**And** `record_lists_change_summary` writes `change_summaries` rows automatically from an explicit column allow-list (`families`: `name_en`, `name_cy`, `colour`, `retired_at` as `entity_type = 'family'`; `categories`: `name_en`, `name_cy`, `retired_at` as `entity_type = 'category'`), and idempotency replay matches `(tenant_id, idempotency_key, scope, kind, actor, request_hash)` while refusing mismatches
**And** `roadmaps_app` holds `EXECUTE` only on the person-scoped `open_lists_change_set` and `sign_off_lists_change_set` routines (never the `_internal` routines), and all routines follow `ADR-015` definer-role and `search_path` rules

### S4: Deterministic seeder populates bilingual families and categories for both tenants through real commit routines

**Given** a local PostgreSQL 18 database
**When** a developer runs `pnpm api:seed` twice (with a fixed reference clock)
**Then** both tenants (`dhcw` and `cwm-aur`) are populated deterministically with realistic bilingual lists through `open_lists_change_set_internal` / `sign_off_lists_change_set_internal` (`actor_kind = 'system'`, `actor_ref = 'seed'`, `kind = 'list_change'`, all triggers active under `session_replication_role = 'origin'`):

- `dhcw`: 3 bilingual product families with distinct `#rrggbb` colours and the 6 bilingual public-site categories
- `cwm-aur`: 2 bilingual product families with distinct `#rrggbb` colours and 6 bilingual categories

**And** repeated runs produce identical deterministic UUIDv7 IDs, rows, `tenant_scopes` (`'lists'`) revisions and `change_sets` / `change_summaries` domain columns
**And** reusable `tools/seed/factories.py` and `tests/seeding.py` helpers exist for creating families and categories inside `lists` change sets in database tests

## Decisions

- **D1** (owner, 2026-11-30, grilling R1 #2c): Create only `families` and `categories` (the FK parents of `roadmaps`) with no HTTP list routes yet, over creating all four list tables (`tags`, `organisations`) or adding `GET` routes now. `tags`, `organisations` and list endpoints remain for later `EPC-026` stories.
- **D2** (owner, 2026-11-30, grilling R1 #3b): Defer the `snapshots` table to a later `EPC-026` story; this story lands `change_sets`, `change_summaries` and guard/sign-off triggers without writing JSONB snapshots yet (recorded in `ADR-015` _STY-115 and STY-116 amendments_).
- **D3** (owner, 2026-11-30, grilling R2 #8a): Enforce tenant-scoped English name uniqueness across active and retired rows with a native PostgreSQL unique expression index on `(tenant_id, lower(btrim(name_en)))`, over a stored derived `name_key` column. This is narrower than `ADR-013`'s punctuation/accent-stripping `nameKey` used by `groupRoadmaps`; seeded names are distinct under both, and aligning punctuation/accent folding (or keying `groupRoadmaps` by `familyId`) stays for the `EPC-026`/`EPC-027` family-editing stories.
- **D4** (owner, 2026-11-30, grilling R2 #9b): Omit any `position` / ordering column on `families` and `categories`; ordering can be added in a later migration if desired.
- **D5** (agent, 2026-11-30, Round 1 security review — Fable 5.2): Scope `roadmaps_app`'s `UPDATE` grants on `families` (`name_en`, `name_cy`, `colour`, `retired_at`, `updated_at`) and `categories` (`name_en`, `name_cy`, `retired_at`, `updated_at`) by column rather than whole-row, excluding immutable `id`, `tenant_id` and `created_at` (matching migration `0002`'s least-privilege pattern).
- **D6** (agent, 2026-11-30, Round 1 security review — Fable 5.2; owner confirmed 2026-11-30): Keep pre-snapshot list writes bounded to the local seeder. The owner confirmed: "no HTTP write route, spreadsheet import, or non-seeder job may write `families`, `categories`, or `roadmaps` until `snapshots` lands in `EPC-026`" (recorded in `ADR-015` _STY-115 and STY-116 amendments_).
- **D7** (agent, 2026-12-01, delivery): Narrow the internal (non-person) path to what D6 allows: `open_lists_change_set_internal` accepts only `kind = 'list_change'` (refusing `import` and `migration`), and neither internal `'lists'` routine grants `EXECUTE` to any role beyond its owner, `roadmaps_history_definer`. This does not enforce D6 by itself: `roadmaps_app` writes lists through the person-scoped routines S2 and S3 require, and a migration can assume `roadmaps_history_definer` through `roadmaps_owner`, so D6 stays the rule for routes, imports, jobs and data fixes, held by review against `ADR-015`. The story that lands `snapshots` widens the kinds and grants when it needs them.

## Starting point

- Audited at `44467dcb`: `tenant_scopes` already seeds both `'access'` and `'lists'` rows at `revision = 0` (`tools/seed/factories.py:create_tenant`), and `change_sets` already permits `scope = 'lists'` and `kind = 'list_change'`.
- `apps/api/tests/integration/test_seed.py` currently asserts `tenant_scopes` `'lists'` `updated_at` stays untouched by seeding; update that expectation once `lists` seeding advances the `'lists'` scope.
- `apps/api/tests/integration/test_schema_and_privileges.py` maintains exact allow-lists for `EXPECTED_TABLES`, `TABLES_WITH_UUIDV7_PK`, `EXPECTED_APP_PRIVILEGES`, `EXPECTED_HISTORY_DEFINER_PRIVILEGES`, `EXPECTED_COMPOSITE_TENANT_FKS` and public routines; extend them in step.
- Follow the `SECURITY DEFINER` ownership-transfer pattern in [EPC-024's delivery notes](../../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) (create and attach triggers as `roadmaps_owner`, temporarily grant `CREATE ON SCHEMA public` to `roadmaps_history_definer`, `ALTER FUNCTION ... OWNER TO roadmaps_history_definer`, then revoke `CREATE` before commit).

## Out of scope

- `tags` and `organisations` tables, and `GET`/`POST`/`PATCH` HTTP endpoints for tenant lists (later `EPC-026` stories).
- `snapshots` table and commit-built JSONB list snapshots (deferred by D2 and `ADR-015` _STY-115 and STY-116 amendments_; required before any write route lands in `EPC-026`).
- `roadmaps` table and `GET /api/v1/tenants/{tenantSlug}/roadmaps` ([STY-116](../../EPC-026-roadmaps-lists-and-versioned-api/STY-116-roadmaps-schema-roadmap-change-sets-seeder-and-roadmaps-list-api.md)).

## Delivery

### Departures

- **Test order** (agent): the migration was drafted before its tests. The schema, routine
  and seeder tests were then written and observed failing against the base schema, with
  the revision withheld (12 failed, 6 errors), before it was applied; that red shows they
  discriminate, not that they came first.
- **Repository module** (agent, routine path drift): `repositories/access_change_set.py`
  became `repositories/change_set.py`, a `ChangeSetRepository` base naming its scope's
  routines, with `AccessChangeSetRepository` and the new `ListsChangeSetRepository`, so
  the lists scope shares the open, sign-off and summary reads rather than copying them.
- **Seeded categories** (agent): `cwm-aur` holds the same six public-site categories as
  `dhcw`, since list names are unique within a tenant only (D3); its two families are its
  own.

### Contract for dependents

- `families` and `categories` are parents with `UNIQUE (tenant_id, id)`
  (`uq_families_tenant_id_id`, `uq_categories_tenant_id_id`), so `STY-116`'s composite
  foreign keys reference them directly.
- `ListsChangeSetRepository(session, tenant_id)` (`apps/api/src/roadmaps_api/repositories/change_set.py`)
  opens and signs off a person's `'lists'` change set; `tools.seed.system_lists_change_set`
  and `tests/seeding.py`'s `lists_change_set`, `family` and `category` write lists rows in
  a signed-off `'system'` (`seed`) one. A new scope subclasses `ChangeSetRepository` with
  its two routine statements.
- Seeding now advances each tenant's `'lists'` scope to revision 1 and sets its
  `updated_at`, so the seeder's determinism test compares `tenant_scopes` on `tenant_id`,
  `scope` and `revision` only.
- Until `snapshots` lands, the internal lists routines accept only `list_change` and have
  no grantee (D7); D6 is the rule a route, import, job or data fix follows.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_lists_change_sets.py` (`test_list_tables_hold_only_the_story_s_columns`, `test_names_stay_reserved_within_a_tenant_across_retired_rows`, observed failing when the categories index was made partial on `retired_at IS NULL`); `test_schema_and_privileges.py` (`test_check_constraints_reject_invalid_values`, `test_expected_tables_keys_timestamps_composite_fks_and_no_native_enums`); `test_migrations.py` (`test_the_models_match_the_migrations`, observed failing on the expression index when the model's was changed) |
| S2       | `test_lists_change_sets.py` (`test_rls_isolates_tenants_and_the_app_cannot_delete_or_rekey_entries`); `test_schema_and_privileges.py` (`test_every_table_except_alembic_version_has_forced_rls_and_a_policy`, `test_exact_privileges_and_definer_bounds_after_migration`)                                                                                                                                                                                                                                                                                        |
| S3       | `test_lists_change_sets.py` (`test_open_write_sign_off_records_revision_change_set_and_allow_listed_summaries`, `test_guard_refuses_writes_outside_an_open_lists_change_set_of_the_tenant`, `test_idempotency_replays_the_first_result_and_refuses_any_mismatch`, `test_routines_refuse_bad_input_with_static_messages`, `test_a_delete_in_a_lists_change_set_records_a_removed_summary`); `test_schema_and_privileges.py` (`_assert_public_routines`)                                                                                                           |
| S4       | `apps/api/tests/integration/test_seed.py` (`test_seed_writes_each_tenant_s_bilingual_lists_in_one_signed_off_lists_change_set`, `test_repeated_runs_are_deterministic_and_alternate_seed_varies_generated_data`, `test_seeded_rows_satisfy_app_rls_isolation`, `test_factories_make_custom_roles_ended_memberships_extra_identities_and_invitation_states`)                                                                                                                                                                                                      |
