# STY-135: Roadmap items, item tags and item organisations schema, triggers and roadmap snapshot v2

- **Status**: Done — `roadmap_items`, `item_tags` and `item_organisations` under forced RLS,
  item guard and summary triggers, and `'roadmap'` snapshot v2
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-130](STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done)
- **Binding ADRs**: ADR-011, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §Tenancy, §History, §EPC-026 amendments, §STY-135 to STY-138 amendments; ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Opus — Alembic migration for three tenant-owned tables under forced RLS, details format CHECK, dedicated item guard/summary triggers, roadmap snapshot v2 and PostgreSQL proofs
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/454

## Summary

Adds the relational item tables behind every roadmap in PostgreSQL: `roadmap_items` (UUIDv7 primary key unique across tenants, six-placement checks, deferrable per-placement integer positions, length-bounded bilingual fields and format-checked canonical hyphen-per-level details) plus `item_tags` and `item_organisations` (unordered sets with UUIDv7 keys, `roadmap_id` and cascade deletes from `roadmap_items`). Enforces forced row-level security, adds dedicated `roadmaps_history_definer` item guard and summary triggers, and upgrades roadmap sign-off snapshots to `schema_version = 2` (covering items, tag IDs and organisation IDs while omitting interim `published`). Deterministic item seeding follows in `STY-136`.

## Scope

API database migration, ORM models (`RoadmapItem`, `ItemTag`, `ItemOrganisation`) and field-length constants in `models.py`, dedicated `roadmaps_history_definer` item guard/summary trigger functions and `sign_off_roadmap_change_set_internal` v2 snapshot builder in a paired `.sql` file (`CHO-064`), threat-model updates (`docs/analysis/identity-threat-model.md`: closed definer list, `roadmaps_history_definer` role row, `TM-56`, trigger entry and redaction reach), and real-PostgreSQL integration tests at 100% branch coverage. No deterministic seeder fixtures (`STY-136`), no HTTP routes (`STY-137`) and no editor changes (`STY-138`).

## Acceptance criteria

### S1: `roadmap_items`, `item_tags` and `item_organisations` schema, bounds and constraints (R1 Q1a, Q2a, Q3a; R2 Q1a)

**Given** a PostgreSQL 18 database migrated to this revision
**When** rows are written to `roadmap_items`, `item_tags` and `item_organisations`
**Then**:

- `roadmap_items` exists with:
  - surrogate UUIDv7 primary key (`id` `uuid PRIMARY KEY DEFAULT uuidv7()`, global across tenants like `pk_roadmaps` so each item has one identity across the database; `STY-147` enforces `0007`-style upfront collision handling across same- and other-tenant IDs before other domain checks), `NOT NULL tenant_id` referencing `tenants(id)` (`ON DELETE RESTRICT`), `NOT NULL roadmap_id`, `UNIQUE (tenant_id, id)`, `UNIQUE (tenant_id, roadmap_id, id)`, and composite FK `(tenant_id, roadmap_id)` → `roadmaps(tenant_id, id)` (`ON DELETE RESTRICT`)
  - **no `public_id` column** (`ADR-015` _STY-135 to STY-138 amendments_)
  - `placement` (`text NOT NULL`, `placement IN ('recently-delivered', 'now', 'next', 'later', 'delivered-this-year', 'not-doing')`)
  - `position` (`integer NOT NULL`, `position >= 1`) with `UNIQUE (tenant_id, roadmap_id, placement, position) DEFERRABLE INITIALLY IMMEDIATE` (so single-statement `UPDATE … FROM (VALUES …)` position rewrites in `STY-147` succeed natively without offset hacks while real collisions still fail at the statement rather than `COMMIT`)
  - required bilingual title (`title_en` `text NOT NULL`, `btrim(title_en) <> ''`, `char_length(title_en) <= 300`; `title_cy` `text` nullable, `title_cy IS NULL OR btrim(title_cy) <> ''`, `title_cy IS NULL OR char_length(title_cy) <= 300`)
  - optional bilingual text fields following `_optional_bilingual_checks` (Welsh requires English and non-blank) with explicit `char_length` `CHECK`s: `phase_en`/`phase_cy` (`<= 100`, mirroring `CHO-076`'s `status_label` bound), `expected_outcome_en`/`expected_outcome_cy` (`<= 2000`, mirroring `vision`), `description_en`/`description_cy` (`<= 4000`, mirroring `service_description`), and `details_en`/`details_cy` (`<= 8000` in their own `char_length` `CHECK` constraints so `tests/text_bounds.py` recognises every `text` column as bounded)
  - canonical hyphen-per-level details format `CHECK` constraints on `details_en` and `details_cy` (when non-null): expressed as a single regular pattern anchored at both ends with **no back-references or lookaround** (ensuring linear-time evaluation regardless of PostgreSQL's alphabetical `CHECK` order) using explicit ASCII whitespace/control boundaries (ASCII space `U+0020` and `\n` `U+000A`, rejecting `\r`, `\t`, and all ASCII control characters `U+0000`–`U+001F` except `\n` plus `U+007F`, independent of locale): lines separated by `\n` with no blank lines, no leading or trailing spaces on any line, each line's text never starting with `-` or whitespace, the first line at level 0 (no leading hyphen), level 1 prefixed `- `, level 2 prefixed `-- `, and a `-- ` line appearing only after a `- ` or `-- ` line (never skipping straight from level 0 to level 2); internal whitespace-run collapsing stays in API canonicalisation, not the DB regex
  - `created_at` and `updated_at` (`timestamptz NOT NULL DEFAULT now()`)
- `item_tags` exists with UUIDv7 primary key (`id` `DEFAULT uuidv7()`), `NOT NULL tenant_id` referencing `tenants(id)` (`ON DELETE RESTRICT`), `NOT NULL roadmap_id`, `NOT NULL item_id`, `NOT NULL tag_id`, `created_at` (`timestamptz NOT NULL DEFAULT now()`), `UNIQUE (tenant_id, id)`, `UNIQUE (tenant_id, item_id, tag_id)` (unordered set, no `position`), composite FK `(tenant_id, roadmap_id, item_id)` → `roadmap_items(tenant_id, roadmap_id, id)` (`ON DELETE CASCADE`), and composite FK `(tenant_id, tag_id)` → `tags(tenant_id, id)` (`ON DELETE RESTRICT`)
- `item_organisations` exists with the same structure (`organisation_id`, `UNIQUE (tenant_id, item_id, organisation_id)`, composite FK `(tenant_id, roadmap_id, item_id)` → `roadmap_items(tenant_id, roadmap_id, id)` `ON DELETE CASCADE`, composite FK `(tenant_id, organisation_id)` → `organisations(tenant_id, id)` `ON DELETE RESTRICT`)
- Every new `CHECK` constraint uses its bare name in the Alembic revision (`DEF-045`), `models.py` matches the applied migration with zero Alembic metadata drift, and `test_every_text_column_is_bounded_but_the_legacy_ones` passes without adding any column to `LEGACY_UNBOUNDED_TEXT_COLUMNS`

### S2: Forced RLS, minimal `roadmaps_app` and `roadmaps_history_definer` privileges (R1 Q3a)

**Given** the database roles bootstrapped by `bootstrap.sql` and migrated to this revision
**When** `roadmaps_app` and `roadmaps_history_definer` access the three tables and the schema privilege suite runs
**Then**:

- `roadmap_items`, `item_tags` and `item_organisations` each have `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with `TENANT_POLICY`, isolating tenants and failing closed when `app.tenant_id` is unset or empty
- `roadmaps_app` holds:
  - on `roadmap_items`: `SELECT`, `INSERT`, `DELETE` and column-scoped `UPDATE` on mutable domain columns only (`placement`, `position`, `title_en`, `title_cy`, `description_en`, `description_cy`, `expected_outcome_en`, `expected_outcome_cy`, `phase_en`, `phase_cy`, `details_en`, `details_cy`, `updated_at`) — never `id`, `tenant_id`, `roadmap_id`, `created_at`, `TRUNCATE`, `REFERENCES` or `TRIGGER`
  - on `item_tags` and `item_organisations`: `SELECT`, `INSERT`, `DELETE` — never `UPDATE`, `TRUNCATE`, `REFERENCES` or `TRIGGER`
- `roadmaps_history_definer` holds `history_definer_select` RLS policies (`FOR SELECT TO roadmaps_history_definer USING (true)`) and column-scoped `SELECT` grants on the snapshot columns only (`roadmap_items`: every column except `created_at` and `updated_at`; `item_tags`: `tenant_id`, `roadmap_id`, `item_id`, `tag_id`; `item_organisations`: `tenant_id`, `roadmap_id`, `item_id`, `organisation_id`) — never `created_at` or `updated_at`
- `test_schema_and_privileges.py` pins all three tables in `EXPECTED_TABLES`, `TABLES_WITH_UUIDV7_PK`, `EXPECTED_APP_PRIVILEGES`, `EXPECTED_APP_COLUMN_WRITE_PRIVILEGES`, `EXPECTED_HISTORY_DEFINER_COLUMN_PRIVILEGES`, `EXPECTED_COMPOSITE_TENANT_FKS`, `DEFINER_TRIGGER_ROUTINES` and `definer_policies`

### S3: Dedicated `'roadmap'` item guard and summary triggers cover direct and cascaded writes (R1 Q3a)

**Given** dedicated `SECURITY DEFINER` trigger functions `guard_roadmap_item_write()` and `record_roadmap_item_change_summary()` owned by `roadmaps_history_definer` (`SET search_path = pg_catalog, public, pg_temp`, `EXECUTE` revoked from `PUBLIC`, no other grantee, attached via `ddl.lent_execute`, and documented in `docs/analysis/identity-threat-model.md` alongside updates to the `roadmaps_history_definer` role row, `TM-56` for `DELETE` on the three item tables bounded by the change-set guard, summaries and snapshots, the trigger entry, and redaction reach covering `roadmap_item` summaries and v2 snapshot items)
**When** rows in `roadmap_items`, `item_tags` or `item_organisations` are inserted, updated or deleted (including `ON DELETE CASCADE` deletes of join rows when an item is deleted)
**Then**:

- `guard_roadmap_item_write()` refuses any write outside an open `'roadmap'` change set in the current transaction, after sign-off, under a non-`'roadmap'` scope, or where `tenant_id <> v_open.tenant_id` or `roadmap_id <> v_open.scope_id` — refuses any `UPDATE` on `item_tags` or `item_organisations`, and refuses any `UPDATE` on `roadmap_items` changing `id`, `tenant_id` or `roadmap_id` (without touching `NEW.revision`, which item tables lack)
- `record_roadmap_item_change_summary()` refuses any `UPDATE` on `item_tags` or `item_organisations`, raises on any unsupported `TG_TABLE_NAME` (matching `0008`'s `record_lists_change_summary`), and writes `change_summaries` rows:
  - for `roadmap_items`: `entity_type = 'roadmap_item'`, `entity_id = NEW.id` / `OLD.id`, using an explicit allow-list of domain columns (`placement`, `position`, `title_en`, `title_cy`, `description_en`, `description_cy`, `expected_outcome_en`, `expected_outcome_cy`, `phase_en`, `phase_cy`, `details_en`, `details_cy`)
  - for `item_tags`: `entity_type = 'item_tag'`, `entity_id = NEW.item_id` / `OLD.item_id`, `'added'` with `new_value = {"tag_id": …}` and `'removed'` with `old_value = {"tag_id": …}`
  - for `item_organisations`: `entity_type = 'item_organisation'`, `entity_id = NEW.item_id` / `OLD.item_id`, `'added'` with `new_value = {"organisation_id": …}` and `'removed'` with `old_value = {"organisation_id": …}`
- Deleting a `roadmap_items` row inside an open `'roadmap'` change set cascades deletes to its `item_tags` and `item_organisations` rows, firing both triggers so the change set records `'removed'` summaries for the item and its links; `plpgsql_check` passes cleanly on all new and replaced functions

### S4: Roadmap sign-off snapshots upgrade to `schema_version = 2` (D1, R1 Q3a, R2 Q1a)

**Given** `sign_off_roadmap_change_set_internal` updated as `roadmaps_history_definer` (`ddl.as_definer`)
**When** a `'roadmap'` change set is signed off
**Then**:

- It inserts a `'roadmap'` snapshot with `schema_version = 2` scoped strictly to `p_tenant_id` and `cs.scope_id` whose `content` holds:
  - the v1 roadmap fields **omitting `published`** (and never `created_at` or `updated_at`): `short_name`, `slug`, `title_en`, `title_cy`, `family_id`, `category_id`, `status_label_en`, `status_label_cy`, `product_lead`, `last_updated`, `vision_en`, `vision_cy`, `service_description_en`, `service_description_cy`, `retired_at` (UTC ISO-8601 or `null`)
  - `"items"`: a JSONB array (`[]` when empty) ordered by `(array_position(ARRAY['recently-delivered', 'now', 'next', 'later', 'delivered-this-year', 'not-doing'], placement), position)`, where each object holds `id`, `placement`, `position`, `title_en`, `title_cy`, `description_en`, `description_cy`, `expected_outcome_en`, `expected_outcome_cy`, `phase_en`, `phase_cy`, `details_en`, `details_cy`, `"tag_ids"` (JSONB array of tag UUIDs ordered by `tag_id`) and `"organisation_ids"` (JSONB array of organisation UUIDs ordered by `organisation_id`)
- Pre-existing `schema_version = 1` `'roadmap'` snapshots remain valid and untouched beside new `schema_version = 2` snapshots (`ADR-015` _History_)

## Tests

- Real-PostgreSQL schema/privilege/catalog tests (`test_schema_and_privileges.py`, `test_migrations.py`, `test_plpgsql_check.py`): exact tables, UUIDv7 PKs, composite FKs, forced RLS, column grants, definer closed list, zero metadata drift and standing unbounded-`text` guard.
- Real-PostgreSQL item change-set & constraint tests: every `CHECK` constraint (including canonical details outline edge cases: valid levels 0/1/2, skipped level `0 -> 2`, leading `- ` on line 1, blank line, `\r`, `\t`, leading/trailing spaces, a worst-case 8000-character value evaluated promptly — accepted when well-formed — and an over-length `8001` value rejected promptly), single-statement `UPDATE … FROM (VALUES …)` position swap under `DEFERRABLE INITIALLY IMMEDIATE` plus immediate statement-level duplicate refusal, cross-tenant RLS isolation and `pk_roadmap_items` uniqueness, guard refusals (no open change set, wrong roadmap, wrong scope, after sign-off, key update, `UPDATE` on join tables), `ON DELETE CASCADE` trigger firing and change summaries, and v2 snapshot content (items ordered by placement page order + position, sorted `tag_ids`/`organisation_ids`, `published` omitted, v1 snapshots preserved, and a negative isolation proof confirming items, tag links and organisation links on a second roadmap in the same tenant and on a roadmap in another tenant never appear in the signed-off snapshot).

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): split schema, triggers and snapshot v2 (`STY-135`) from item seeding (`STY-136`) rather than splitting by table, so the roadmap snapshot schema bumps only once (v2) and drops the interim `published` flag in the same bump.
- **D2** (owner, 2026-12-05, parity planning): keep `item_tags` as an unordered set (matching `ADR-015`, no `position` column) and omit a separate placement-order-version table (`ADR-015` _EPC-026 amendments_).
- **D3** (owner, 2026-12-05, grilling R1 Q1a, with Opus): standardise `details_en`/`details_cy` on the editor's canonical `detailsValue` hyphen format (max depth 2, first line level 0, no level skip `0 -> 2`, `\n`-only, trimmed lines, no control chars) with a separate `char_length <= 8000` `CHECK` and `ADR-015` amendment; leave whitespace-run collapsing to API canonicalisation.
- **D4** (owner, 2026-12-05, grilling R1 Q2a & R2 Q1a, with Opus): bound item text columns consistently with `CHO-076`'s roadmap bounds (`title_* <= 300`, `phase_* <= 100`, `expected_outcome_* <= 2000`, `description_* <= 4000`, plus `details_* <= 8000`), drop `public_id` completely (`ADR-015` _STY-135 to STY-138 amendments_), and make `UNIQUE (tenant_id, roadmap_id, placement, position)` `DEFERRABLE INITIALLY IMMEDIATE` with `position >= 1` (leaving items-per-roadmap without a tight DB upper bound here; each save stays within `ADR-020`'s 1 MiB body limit, and any per-roadmap item cap waits for `STY-147` or future scale needs).
- **D5** (owner, 2026-12-05, grilling R1 Q3a, with Opus): give `item_tags` and `item_organisations` UUIDv7 PKs (`id`), `roadmap_id`, `ON DELETE CASCADE` from `roadmap_items` and `ON DELETE RESTRICT` to `tags`/`organisations`; add dedicated `guard_roadmap_item_write()` and `record_roadmap_item_change_summary()` triggers (cannot reuse `guard_roadmap_working_write()` which reads `NEW.revision`), and include `id` + sorted `tag_ids`/`organisation_ids` in snapshot v2 ordered by placement page order then `position`.
- **D6** (agent, 2026-12-05, `CHO-076` delivery): S1's schema guard is now `test_every_text_column_is_bounded`, with no `LEGACY_UNBOUNDED_TEXT_COLUMNS` and no column exempt; declare each item bound with `_max_length` in `models.py`, which `test_the_models_bound_text_lengths_as_the_migrations_do` holds to the revision's.

## Starting point

- Audited at `37bbd72e`:
  - `apps/api/src/roadmaps_api/migrations/versions/0005_roadmaps.sql` defines `guard_roadmap_working_write()`, which reads `NEW.revision` and compares `NEW.id = v_open.scope_id` — PL/pgSQL fails at runtime if attached to tables without `revision`, so `roadmap_items`, `item_tags` and `item_organisations` need dedicated item trigger functions.
  - `0006_snapshots_and_assignments.sql` defines `sign_off_roadmap_change_set_internal` (`schema_version = 1`, including `published`); replace it in a paired `.sql` file via `ddl.as_definer("roadmaps_history_definer")` and attach triggers via `ddl.lent_execute`.
  - Existing `test_snapshots.py` and `apps/api/tests/integration/test_create_roadmap.py:272-276` assert `schema_version = 1` (and `"published"` in `test_snapshots.py`) on newly signed-off roadmap snapshots; update those assertions to `schema_version = 2` (with `"items": []` and without `"published"`) while adding a pre-migration v1 snapshot preservation test mirroring `STY-130`'s `test_version_1_lists_snapshots_stay_as_stored_beside_version_2`.
  - Keep `'published'` in `record_roadmap_change_summary()`'s allow-list on `roadmaps` until `STY-140` freezes `roadmaps.published`.

## Out of scope

- Deterministic item seed factories and seeded items ([STY-136](../../EPC-026-roadmaps-lists-and-versioned-api/STY-136-deterministic-roadmap-item-seed-factories-and-seeded-items.md)).
- `GET /roadmaps/{roadmapId}/items` endpoint and `canEdit`/`canPublish` capability hints ([STY-137](../../EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md)).
- Dropping the interim `roadmaps.published` column ([STY-140](../../EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md) freezes it; [CHO-074](../../chores/CHO-074-drop-interim-roadmaps-published-column.md) drops it in a later release).

## Delivery

### Departures

- **Test order** (agent): revision `0010_roadmap_items` was drafted before its
  integration tests, so their red is not TDD evidence. Each condition was shown to
  discriminate by breaking it in the revision and running its test (Scenario evidence).
  The summary trigger refuses a link `UPDATE` with the guard's message, so the guard test
  also asserts that the guard's own routine raised each refusal.
- **Guard messages** (agent, S3): `guard_roadmap_item_write()` answers as
  `guard_roadmap_working_write()` does for a missing, signed-off, other-scope or
  other-roadmap change set (`roadmap write requires an open change set`, `write after
change set sign-off is forbidden`, `write outside open change set scope`), and names its
  own two refusals: `roadmap item keys never change` and `roadmap item links are never
updated`. The summary trigger repeats the link refusal and the open-change-set check, as
  `record_lists_change_summary()` repeats its own.
- **Link columns read by name** (agent, S3): `record_roadmap_item_change_summary()` reads
  a link's `item_id`, `tag_id` and `organisation_id` through `to_jsonb(NEW)`/`OLD`, since
  `plpgsql_check` checks a trigger routine against each table it fires on and
  `roadmap_items` has none of them.
- **Details pattern** (agent, S1, D3): one line's text is
  `[^\u0000-\u0020\u007f-](?:[^\u0000-\u001f\u007f]*[^\u0000-\u0020\u007f])?` and the
  outline `^T(?:\n(?:T|- T(?:\n-- T)*))*$`, with non-capturing groups only
  (`ROADMAP_ITEM_DETAILS_PATTERN` in `models.py`). PostgreSQL runs CHECKs in name order,
  so `details_*_format` meets a value before `details_*_max_length` and
  `details_*_non_blank`: a blank details value is refused by its format, and an
  8001-character outline by its bound. Five 8000-character worst cases run in about 20 ms.
- **Link foreign keys named by their item** (agent, S1): each link's composite key to
  `roadmap_items` is `fk_<table>_tenant_id_item_id_roadmap_items`, leaving `roadmap_id`
  out of the name, since `fk_item_organisations_tenant_id_roadmap_id_item_id_roadmap_items`
  passes PostgreSQL's 63-byte identifier limit.
- **Optional bilingual checks** (agent, S1): `models._optional_bilingual_checks` takes its
  fields' bounds, so roadmaps and items share it; an item's Welsh field carries
  `<field>_cy_needs_en` (Welsh only beside non-blank English) as a roadmap's does.
- **Seeding helper** (agent): `tests/seeding.py`'s `item` writes an item and its links as
  ORM rows inside `roadmap_change_set`, until `STY-136`'s factories replace it.
- **ADR-015 note** (agent): `'roadmap'` snapshots at `schema_version = 2` (D1, D5, S4) are
  recorded here and in the threat model; an `ADR-015` _History_ amendment like `STY-130`'s
  for `'lists'` is left for the owner's approval. Its _STY-135 to STY-138 amendments_ say
  details hold no control characters; the CHECK refuses ASCII ones (S1), so a reader
  splits details on `\n` alone.

### Contract for dependents

- Models `RoadmapItem`, `ItemTag` and `ItemOrganisation` in `roadmaps_api.models`, with
  `ROADMAP_ITEM_PLACEMENTS` (in page order), `ROADMAP_ITEM_TITLE_MAX_LENGTH` (300) and
  `ROADMAP_ITEM_DETAILS_PATTERN`; optional bounds are `phase_*` 100,
  `expected_outcome_*` 2000, `description_*` 4000 and `details_*` 8000 code points.
- Constraint names a write route maps: `pk_roadmap_items` (an id any tenant holds),
  `uq_roadmap_items_tenant_id_roadmap_id_placement_position` (checked at the end of each
  statement), `uq_item_tags_tenant_id_item_id_tag_id`,
  `uq_item_organisations_tenant_id_item_id_organisation_id`,
  `fk_item_tags_tenant_id_tag_id_tags`,
  `fk_item_organisations_tenant_id_organisation_id_organisations`, and CHECKs
  `ck_roadmap_items_<column>_{non_blank,needs_en,max_length,format}`, `_placement` and
  `_position_positive`.
- `roadmaps_app` holds `SELECT`, `INSERT` and `DELETE` on the three tables and `UPDATE`
  on an item's domain columns and `updated_at`; a link is deleted and inserted, never
  updated, and an item's deletion cascades to its links.
- Each write needs the open `'roadmap'` change set on the row's roadmap; summaries name
  `entity_type` `roadmap_item` (by item id, allow-listed domain columns),
  `item_tag` and `item_organisation` (by item id, `{"tag_id"}` or `{"organisation_id"}`).
- A `'roadmap'` snapshot signed off from now on is `schema_version = 2`: the version 1
  roadmap fields without `published`, plus `items` in page order (placement, then
  position), each with `id`, its domain columns, and sorted `tag_ids` and
  `organisation_ids`. Earlier ones stay version 1 (with `published`, no `items`).
  `record_roadmap_change_summary()` still records `published` until `STY-140`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_roadmap_items.py` (`test_item_tables_hold_the_story_s_columns_keys_and_deferrable_positions`, `test_item_checks_refuse_rows_out_of_shape_and_admit_canonical_details`, `test_details_at_their_bound_are_judged_promptly`, `test_one_statement_reorders_a_placement_and_a_duplicate_fails_at_its_statement`, `test_the_models_hold_the_placements_and_details_pattern_the_migration_checks`); `test_migrations.py` (`test_the_models_match_the_migrations`, `test_the_models_bound_text_lengths_as_the_migrations_do`, `test_alembic_s_command_line_drafts_from_the_pyproject_configuration`); `test_schema_and_privileges.py` (`test_every_text_column_is_bounded`) |
| S2       | `test_schema_and_privileges.py` (`test_expected_tables_keys_timestamps_composite_fks_and_no_native_enums`, `test_every_table_except_alembic_version_has_forced_rls_and_a_policy`, `test_exact_privileges_and_definer_bounds_after_migration`); `test_roadmap_items.py` (`test_rls_isolates_item_tables_and_ids_and_links_stay_in_their_tenant`)                                                                                                                                                                                                                                                                                                                                                      |
| S3       | `test_roadmap_items.py` (`test_guard_refuses_item_writes_outside_the_open_change_set_on_their_roadmap`, `test_item_writes_record_allow_listed_summaries_and_a_delete_cascades_to_links`, `test_the_item_summary_refuses_a_table_it_does_not_know`); `test_plpgsql_check.py`                                                                                                                                                                                                                                                                                                                                                                                                                          |
| S4       | `test_snapshots.py` (`test_a_roadmap_snapshot_holds_its_own_items_in_page_order_naming_links_by_key`, `test_version_1_roadmap_snapshots_stay_as_stored_beside_version_2`, `test_a_roadmap_sign_off_snapshots_the_roadmap_naming_its_lists_by_key`); `test_create_roadmap.py`                                                                                                                                                                                                                                                                                                                                                                                                                         |

Red shown by breaking the finished revision, one condition at a time (each restored
after): allowing a `0 -> 2` skip or a trailing space in details, raising the details
bound to 9000, making positions non-deferrable, dropping the guard's roadmap or key
check, letting the guard admit a link `UPDATE`, dropping `details_en` from the summary
allow-list, summarising a link by its own
id, leaving a link subquery unfiltered by item, reading items of every roadmap or tenant,
ordering by position alone, and keeping `published` in version 2 each turned its test red.
