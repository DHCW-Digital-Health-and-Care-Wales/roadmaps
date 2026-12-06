# STY-140: Publications schema, publish and unpublish routines, seeder and read switch

- **Status**: Done — soft-ended `publications` pinning each roadmap's own snapshot, the `'publish'` and `'unpublish'` kinds and their invariants in PostgreSQL, a frozen `roadmaps.published`, seeded publications and reads from active publications
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-135](STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) (hard, Done)
- **Binding ADRs**: ADR-015 §History, §Publication, §STY-115 and STY-116 amendments; ADR-017 §Schema conventions, §Migrations
- **Suggested model**: Opus — Alembic migration for soft-ended `publications`, kind-separated change-set triggers and sign-off invariants, deferred `roadmaps.published` freeze and PostgreSQL proofs
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/464

## Summary

Replaces the interim `roadmaps.published` boolean with `ADR-015`'s soft-ended `publications` table pinning a roadmap's published snapshot via a native snapshot-ownership foreign key, with zero `DELETE` for `roadmaps_app`. Widens `'roadmap'` change sets for `'publish'` and `'unpublish'` (skipping duplicate snapshot insertion while enforcing non-empty publish/unpublish/retire publication invariants in PostgreSQL), freezes `roadmaps.published` safely across rolling deploys using a `deferred(..., raiseload=True)` column mapping until `CHO-074` drops it, seeds person-attributed publications (ending active publications on every retired seeded roadmap), and switches roadmap reads to derive `published` from active `publications`.

## Scope

API database migration and paired `.sql` file (`CHO-064`), ORM models (`Publication`, `Snapshot` composite uniqueness, `Roadmap.published` deferred with `raiseload=True`), `roadmaps_history_definer` guard/summary/sign-off routines, threat-model updates (`docs/analysis/identity-threat-model.md`: closed definer list, `roadmaps_history_definer` role row, app-callable roadmap routine summary, `TM-55` migration evidence, `TM-56`, trigger entry), `ADR-015` §Publication amendment (`snapshot_id` + actor via `published_by_change_set_id`), `RoadmapsRepository` and `RoadmapsService` read/create switch, deterministic seeder (`tools/seed/`) and test seeding helper (`tests/seeding.py`), and real-PostgreSQL integration tests. No HTTP publish/unpublish routes (`STY-141`) and no column drop (`CHO-074`).

## Acceptance criteria

### S1: Soft-ended `publications` schema, native snapshot-ownership FK, forced RLS and grants (R1 Q1a)

**Given** a PostgreSQL 18 database migrated to this revision (after `STY-135`'s v2 roadmap snapshots)
**When** rows are written to `publications` and the schema privilege suite runs
**Then**:

- `snapshots` gains `UNIQUE (tenant_id, scope_id, id)` (`uq_snapshots_tenant_id_scope_id_id`)
- `publications` exists with:
  - `id` (`uuid PRIMARY KEY DEFAULT uuidv7()`), `tenant_id` (`uuid NOT NULL` → `tenants(id)` `ON DELETE RESTRICT`), `roadmap_id` (`uuid NOT NULL`), `snapshot_id` (`uuid NOT NULL`), `published_by_change_set_id` (`uuid NOT NULL`), `published_at` (`timestamptz NOT NULL DEFAULT now()`), `ended_at` (`timestamptz NULL`), `ended_by_change_set_id` (`uuid NULL`) — no redundant `published_by_person_id` column (actor attribution lives on `published_by_change_set_id` → `change_sets`)
  - `UNIQUE (tenant_id, id)`, composite FKs `(tenant_id, roadmap_id)` → `roadmaps(tenant_id, id)` (`ON DELETE RESTRICT`), `(tenant_id, roadmap_id, snapshot_id)` → `snapshots(tenant_id, scope_id, id)` (`ON DELETE RESTRICT`, natively preventing a publication from pinning another roadmap's or a `'lists'` snapshot), `(tenant_id, published_by_change_set_id)` → `change_sets(tenant_id, id)` (`ON DELETE RESTRICT`), and `(tenant_id, ended_by_change_set_id)` → `change_sets(tenant_id, id)` (`ON DELETE RESTRICT`)
  - partial unique index `uq_publications_tenant_id_roadmap_id_active` on `(tenant_id, roadmap_id) WHERE ended_at IS NULL`
  - bare-named `CHECK` constraints (`DEF-045`): `(ended_at IS NULL) = (ended_by_change_set_id IS NULL)`, `ended_at IS NULL OR ended_at >= published_at`, and `ended_by_change_set_id IS NULL OR ended_by_change_set_id <> published_by_change_set_id`
- `publications` has `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with:
  - `tenant_select` (`FOR SELECT USING (TENANT_POLICY)`), `app_insert` (`FOR INSERT TO roadmaps_app WITH CHECK (TENANT_POLICY AND ended_at IS NULL)`), `app_update` (`FOR UPDATE TO roadmaps_app USING (TENANT_POLICY AND ended_at IS NULL) WITH CHECK (TENANT_POLICY)`), `owner_all` (`FOR ALL TO roadmaps_owner USING (TENANT_POLICY) WITH CHECK (TENANT_POLICY)`), and `history_definer_select` (`FOR SELECT TO roadmaps_history_definer USING (true)`)
- Privileges:
  - `roadmaps_app` holds `SELECT`, column-scoped `INSERT (tenant_id, roadmap_id, snapshot_id, published_by_change_set_id)` (omitting `published_at` so app inserts always take `DEFAULT now()`, and omitting `ended_at`/`ended_by_change_set_id`), column-scoped `UPDATE (ended_at, ended_by_change_set_id)` and **no `DELETE`**, `TRUNCATE`, `REFERENCES` or `TRIGGER`
  - `roadmaps_history_definer` holds `SELECT (id, tenant_id, roadmap_id, snapshot_id, published_by_change_set_id, ended_at, ended_by_change_set_id)` on `publications`
- `models.py` matches the applied migration with zero Alembic drift (`compare_metadata` and `alembic check`), and `test_schema_and_privileges.py` pins `publications` across tables, UUIDv7 PKs, composite FKs, app/definer privileges, RLS policies and definer routines

### S2: Kind-separated `'publish'`/`'unpublish'` routines, guards, summaries and sign-off invariants (R1 Q2a)

**Given** updated `open_roadmap_change_set[_internal]`, `sign_off_roadmap_change_set_internal`, `guard_roadmap_working_write()`, `guard_roadmap_item_write()` (`STY-135`), and new `guard_publication_write()` and `record_publication_change_summary()` owned by `roadmaps_history_definer` (`ddl.as_definer` / `ddl.lent_execute`, `SET search_path = pg_catalog, public, pg_temp`, `EXECUTE` revoked from `PUBLIC`, documented in `docs/analysis/identity-threat-model.md`)
**When** `'roadmap'` change sets run against `roadmaps`, item tables and `publications`
**Then**:

- `open_roadmap_change_set[_internal]` admits `'publish'` and `'unpublish'` (requiring an existing `roadmaps` row — raising `P0001` if absent — and advancing `roadmaps.revision` by 1)
- `guard_publication_write()` refuses `DELETE`, refuses writes outside an open `'roadmap'` change set matching `(tenant_id, roadmap_id)`, refuses `INSERT` unless `v_open.kind = 'publish'`, `NEW.published_by_change_set_id = v_open.id`, `NEW.ended_at IS NULL`, `NEW.ended_by_change_set_id IS NULL` and the roadmap has `retired_at IS NULL`, and refuses `UPDATE` unless `v_open.kind IN ('publish', 'unpublish', 'retire')`, immutable columns (`id`, `tenant_id`, `roadmap_id`, `snapshot_id`, `published_by_change_set_id`, `published_at`) are unchanged, `OLD.ended_at IS NULL`, `NEW.ended_at IS NOT NULL`, and `NEW.ended_by_change_set_id = v_open.id` (refusing writes under `'create'`, `'save'` or `'import'`)
- `record_publication_change_summary()` records `change_summaries` rows (`entity_type = 'publication'`, `entity_id = NEW.id`) with an explicit allow-list (`roadmap_id`, `snapshot_id`, `published_by_change_set_id`, `published_at`, `ended_at`, `ended_by_change_set_id`) on `INSERT` (`'added'`) and `UPDATE` (`'changed'`)
- `guard_roadmap_working_write()` refuses `INSERT`, `DELETE`, and any `UPDATE` where `(to_jsonb(OLD) - 'revision') IS DISTINCT FROM (to_jsonb(NEW) - 'revision')` when `v_open.kind IN ('publish', 'unpublish')`; `guard_roadmap_item_write()` refuses any write to `roadmap_items`, `item_tags` or `item_organisations` when `v_open.kind IN ('publish', 'unpublish')`
- `sign_off_roadmap_change_set_internal`:
  - skips inserting into `snapshots` when `cs.kind IN ('publish', 'unpublish')` (`ADR-015` §History)
  - requires for `'publish'` that an active `publications` row exists with `published_by_change_set_id = p_change_set_id` and `ended_at IS NULL` (raising `P0001` otherwise)
  - requires for `'unpublish'` that an ended `publications` row exists with `ended_by_change_set_id = p_change_set_id` and no active publication remains for the roadmap (raising `P0001` otherwise)
  - requires on **every** `'roadmap'` change-set sign-off (state-based, not only `'retire'`) that if the roadmap has `retired_at IS NOT NULL`, no active publication (`ended_at IS NULL`) remains for the roadmap (raising `P0001` otherwise, enforcing `ADR-015`'s retired-roadmap invariant in PostgreSQL even if another kind sets `retired_at`)
- `plpgsql_check` passes cleanly on all new and replaced routines

### S3: Freeze `roadmaps.published` safely for rolling deploys and switch roadmap reads to `publications` (R1 Q3a)

**Given** the migration revoking `UPDATE (published)` from `roadmaps_app` (leaving table-level `INSERT` untouched so the previous release's explicit `published=False` insert keeps working during rolling deploys) and revoking `SELECT (published)` from `roadmaps_history_definer` (safe because `STY-135`'s v2 snapshot sign-off omits `published`; noted in the migration docstring), and removing `'published'` from `record_roadmap_change_summary()`'s allow-list
**When** the API lists or creates roadmaps
**Then**:

- `Roadmap.published` stays mapped in `models.py` with `deferred(mapped_column(Boolean, nullable=False, server_default=text("false")), raiseload=True)` until `CHO-074` drops the column
- `RoadmapsRepository.create()` omits `published` from `insert(Roadmap).values(...)` (PostgreSQL `DEFAULT false` fills it)
- `RoadmapsRepository.list_active()` and `get()` (plus `get_or_none()` if `STY-137` has already landed) derive `published: bool` from active `publications` (`EXISTS (... WHERE tenant_id = r.tenant_id AND roadmap_id = r.id AND ended_at IS NULL)`) without touching `Roadmap.published` and with zero N+1 queries; `GET /roadmaps` and `POST /roadmaps` (including replay) return the derived boolean
- A SQL-statement test proves `list_active()`, `get()` (and `get_or_none()` if present) and `create()` emit no reference to `roadmaps.published` in `SELECT`, `INSERT` or any `RETURNING` clause, and accessing `roadmap.published` on a loaded `Roadmap` raises `InvalidRequestError`

### S4: Seed person-attributed publications and end active publications on retirement (D2, R1 Q4a)

**Given** the deterministic seeder (`tools/seed/`) and integration test helpers (`tests/seeding.py`)
**When** the database is seeded
**Then**:

- No migration backfill runs on `roadmaps.published` (`D2`), and seed factories (`create_roadmap`) omit `published` so `roadmaps.published` stays at its default `false`
- For every seeded roadmap marked `published=True`, the seeder opens a person-scoped `'publish'` change set (attributed to the tenant's `assigned_by` admin, after roadmap import, items and saves) and inserts a deterministic active `publications` row pinning that roadmap's latest snapshot, with an explicit deterministic `ANCHOR_TIME`-derived `published_at` set at or before any subsequent retire timestamp (`published_at <= ended_at`)
- For every retired seeded roadmap across all tenants (including `welsh-patient-administration` in DHCW), if an active publication exists, the seeder ends it inside that roadmap's `'retire'` change set (setting `ended_at` and `ended_by_change_set_id`), satisfying S2's retire sign-off check and `ADR-015`
- `tests/seeding.py`'s `roadmap(..., published=True)` helper opens a `'publish'` change set and inserts an active `publications` row pinning the roadmap's latest snapshot so existing test suites stay green without writing `roadmaps.published`
- Seeding remains 100% deterministic across repeated runs

## Tests

- Real-PostgreSQL schema/privilege/catalog tests (`test_schema_and_privileges.py`, `test_migrations.py`, `test_plpgsql_check.py`): `publications` table, UUIDv7 PK, `uq_snapshots_tenant_id_scope_id_id` + composite FKs, partial unique index, forced RLS, exact column grants (no `published_at` on app `INSERT`, no `UPDATE (published)` on `roadmaps`, no `SELECT (published)` on history definer, no `DELETE` on `publications`), definer closed list, zero Alembic drift (`compare_metadata` + `alembic check`).
- Real-PostgreSQL publication & change-set proofs (`apps/api/tests/integration/test_publications.py`): pinning own roadmap's snapshot succeeds; pinning another roadmap's or a `'lists'` snapshot fails FK; active uniqueness prevents two active rows while ending-then-inserting succeeds in one `'publish'` change set; `'save'`/`'create'`/`'import'` cannot write `publications`; `'publish'`/`'unpublish'` cannot modify `roadmaps` content or item tables; empty `'publish'`/`'unpublish'` sign-off fails; signing off `'retire'` or `'save'` while `retired_at IS NOT NULL` and an active publication remains fails (`P0001`), and succeeds once ended in the same `'retire'` change set; inserting a publication for a retired roadmap fails; `'publish'`/`'unpublish'` create zero new `snapshots` rows and record `'publication'` `change_summaries`; cross-tenant RLS isolation.
- SQL-statement & read-switch proofs: `RoadmapsRepository` `list_active()`, `get()` (and `get_or_none()` if present) and `create()` emit no `roadmaps.published` in `SELECT`, `INSERT` or `RETURNING`, run bounded queries (no N+1), and `GET /roadmaps` reflects active `publications`.
- Seeder determinism & invariant proof (`test_seed.py`): published seeded roadmaps have active `publications` rows and `'publish'` change sets, `welsh-patient-administration` has an ended publication and no active publication, and two seed runs produce identical rows.

## Decisions

- **D1** (owner, 2026-12-05, parity planning): keep `publications` schema/routines (`STY-140`) separate from `POST /publish` and `POST /unpublish` routes (`STY-141`).
- **D2** (owner, 2026-12-05, parity planning): skip a migration backfill of `roadmaps.published` into `publications` because no pre-production or production data exists yet; let the deterministic seeder populate `publications` cleanly.
- **D3** (owner, 2026-12-05, grilling R1 Q1a, with Opus): model `publications` as a soft-ended history table (`ended_at`, `ended_by_change_set_id`, partial unique index `WHERE ended_at IS NULL`, no `DELETE` for `roadmaps_app`), omit redundant `published_by_person_id` (actor lives on `published_by_change_set_id` → `change_sets`), omit `published_at` from `roadmaps_app`'s `INSERT` column grant, and add `UNIQUE (tenant_id, scope_id, id)` on `snapshots` with composite FK `(tenant_id, roadmap_id, snapshot_id)`.
- **D4** (owner, 2026-12-05, grilling R1 Q2a, with Opus; state-based retirement check tightened in R1 security review): enforce kind-level separation and publication/retirement invariants in PostgreSQL — `'publish'`/`'unpublish'` skip snapshot creation, cannot write draft content on `roadmaps` or item tables, and must insert/end a publication row before sign-off; `'save'`/`'create'`/`'import'` cannot write `publications`; any `'roadmap'` sign-off refuses `retired_at IS NOT NULL` while an active publication remains, and `guard_publication_write()` refuses inserting a publication for a retired roadmap.
- **D5** (owner, 2026-12-05, grilling R1 Q3a, with Opus): freeze `roadmaps.published` using SQLAlchemy 2.1's native `deferred(..., raiseload=True)` (keeping zero Alembic drift without custom ignore filters), revoke only `UPDATE (published)` from `roadmaps_app` (never `INSERT`, preserving rolling-deploy compatibility) and `SELECT (published)` from `roadmaps_history_definer`, remove `'published'` from `record_roadmap_change_summary()`, and prove via SQL-statement test that no `SELECT`/`INSERT`/`RETURNING` emits `roadmaps.published`.
- **D6** (owner, 2026-12-05, grilling R1 Q4a, with Opus): seed publications via person-scoped `'publish'` change sets (by tenant admin `assigned_by`, after import/items/saves) and end active publications inside every retired seeded roadmap's `'retire'` change set; update `tests/seeding.py`'s `published=True` helper to write an active `publications` row.

## Starting point

- Audited at `717eff37`:
  - `apps/api/src/roadmaps_api/migrations/versions/0010_roadmap_items.sql` (`STY-135`, Done) already defines `guard_roadmap_item_write()` and v2 `sign_off_roadmap_change_set_internal()` (omitting `published` from v2 snapshots), so `STY-140` builds directly on `0010_roadmap_items`.
  - `apps/api/src/roadmaps_api/models.py` maps `Roadmap.published` directly and `snapshots` has `uq_snapshots_tenant_id_id` and `uq_snapshots_tenant_id_change_set_id` (no `(tenant_id, scope_id, id)` unique constraint yet). Verified on SQLAlchemy 2.1 that `deferred(mapped_column(..., server_default=text("false")), raiseload=True)` omits `published` from `select(Roadmap)` and plain `insert(Roadmap).values(...)` while keeping `compare_metadata` and `alembic check` clean (whereas `insert(Roadmap).returning(Roadmap)` would still emit `published`, so never use `.returning(Roadmap)`).
  - `apps/api/src/roadmaps_api/migrations/versions/0005_roadmaps.sql` defines `guard_roadmap_working_write()` and `record_roadmap_change_summary()` (whose `v_allowed` still lists `'published'`); `roadmaps` has no auto-`updated_at` trigger, so comparing `(to_jsonb(OLD) - 'revision') IS DISTINCT FROM (to_jsonb(NEW) - 'revision')` cleanly restricts `'publish'`/`'unpublish'` updates on `roadmaps` to the open routine's revision bump alone.
  - `apps/api/tools/seed/roadmaps.py:133-143` marks `welsh-patient-administration` as both `published=True` and `retired_slug`; `tools/seed/seeder.py` uses deterministic `ANCHOR_TIME`-derived timestamps (so `guard_publication_write()` must NOT require `NEW.ended_at = now()`, only `ended_at >= published_at`). Published seeded roadmaps advance from revision 1 to revision 2 (import + publish), so update any test expecting `revision == 1` on a published seeded roadmap.
  - `apps/api/src/roadmaps_api/repositories/roadmaps.py:66` currently passes `published=False` in `create()`; remove it and derive `published` via correlated `EXISTS` against `publications` so there is no attribute name clash with deferred `Roadmap.published`.

## Out of scope

- `POST /roadmaps/{roadmapId}/publish` and `POST /roadmaps/{roadmapId}/unpublish` HTTP routes ([STY-141](../../EPC-026-roadmaps-lists-and-versioned-api/STY-141-publish-and-unpublish-roadmap-api.md)).
- Dropping the frozen `roadmaps.published` column in a later release ([CHO-074](../../chores/CHO-074-drop-interim-roadmaps-published-column.md)).
- Public unauthenticated read API over `publications` ([EPC-028](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md)).

## Delivery

### Departures

- **Reads return a `ReadRoadmap`** (agent, S3): `RoadmapsRepository.list_active()`,
  `get()` and `get_or_none()` return `ReadRoadmap(roadmap, published)`, `published` read
  by a correlated `EXISTS` in the roadmaps' own statement, so no caller can reach the
  frozen attribute by habit.
- **Seeded publications take the tenant's change time** (agent, S4): each published seeded
  roadmap is published at the time the tenant's saves and retirement take, so a retired
  one's publication starts and ends at that one time and `published_at <= ended_at` holds
  with deterministic timestamps. A publication's id is deterministic; its change sets and
  pinned snapshot are the database's, so `test_seed.py` compares them by revision, and
  their `change_summaries` with database ids left out.
- **`TRUNCATE snapshots` now needs `CASCADE`** (agent): `publications` references
  `snapshots`, so `test_snapshots.py`'s immutability loop truncates with `CASCADE`, which
  the immutability trigger still refuses.
- **Test order** (agent): the read switch was test-first (`test_roadmaps_repository.py`
  ran red before `ReadRoadmap`); the migration's routines came before
  `test_publications.py`, whose guard, sign-off and snapshot-skip conditions were then
  each shown red by breaking them (Scenario evidence).

### Contract for dependents

- `'publish'` and `'unpublish'` are person kinds of `RoadmapChangeSetRepository`
  (`PersonRoadmapChangeKind`). A publish inserts a `Publication` naming `tenant_id`,
  `roadmap_id`, the latest roadmap snapshot's `snapshot_id` and its own change set as
  `published_by_change_set_id`, after ending any active one with `ended_at` and
  `ended_by_change_set_id`; an unpublish ends the active one. Sign-off refuses either when
  it changed nothing (`P0001`), and refuses any roadmap change set that leaves a retired
  roadmap published, so a retire route ends the active publication in its own change set.
  A publication is never ended in the change set that added it (S1's
  `ended_by_another_change_set` CHECK), so a republish ends the active row and inserts the
  new one, in that order, in one `'publish'` change set.
- Publishing and unpublishing open on an existing roadmap, move its revision by one and
  store no snapshot; `STY-141` checks `retired_at` itself before opening (its D3), as the
  database refuses only a publication's insert for a retired roadmap.
- `Roadmap.published` raises on access until `CHO-074` drops the column; in app code insert
  a roadmap with `insert(Roadmap).values(...)`, never `.returning(Roadmap)` nor
  `session.add(Roadmap(...))`, whose flush returns its server defaults, `published`
  among them. Only the seeder's `create_roadmap` adds one that way, as the superuser.
- `tests/seeding.py`: `roadmap(..., published=True)` publishes the new roadmap, and
  `publish(session, tenant_id, roadmap_id, key)` publishes (again) through a `'system'`
  `'publish'` change set. `tools/seed/factories.py` adds `latest_roadmap_snapshot_id`,
  `create_publication` and `end_publication`.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `test_schema_and_privileges.py` (`test_expected_tables_keys_timestamps_composite_fks_and_no_native_enums`, `test_every_table_except_alembic_version_has_forced_rls_and_a_policy`, `test_exact_privileges_and_definer_bounds_after_migration`, `test_check_constraints_reject_invalid_values`); `test_migrations.py` (`test_the_models_match_the_migrations`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| S1       | `test_publications.py` (`test_a_publication_pins_only_its_own_roadmap_s_snapshot`, `test_publishing_again_ends_the_active_publication_in_the_same_change_set`, `test_row_level_security_keeps_each_tenant_s_publications_its_own`: no read, insert or end across tenants)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| S2       | `test_publications.py` (`test_publishing_pins_its_roadmap_s_latest_snapshot_and_stores_none`, `test_unpublishing_ends_the_active_publication_and_stores_no_snapshot`, `test_only_publishing_adds_a_publication`, `test_a_publication_names_the_change_set_that_adds_it_on_its_own_roadmap`, `test_a_publication_is_written_only_inside_a_change_set`, `test_a_publication_is_never_deleted`, `test_only_publishing_unpublishing_or_retiring_ends_a_publication`, `test_a_publication_changes_only_by_ending_once_naming_its_change_set`, `test_publishing_writes_no_roadmap_content_nor_items`, `test_an_empty_publish_or_unpublish_is_refused_at_sign_off`, `test_a_retired_roadmap_is_neither_published_nor_left_published`, `test_publish_and_unpublish_open_only_on_an_existing_roadmap`); `test_roadmap_change_sets.py` (kinds and the roadmap summary's fields); `test_plpgsql_check.py` |
| S2       | breaks shown red, each restored: inserting under any kind, ending under any kind, no retired-roadmap check at sign-off, no content refusal in a `'publish'` or `'unpublish'` change set, no empty publish or unpublish check, a snapshot stored for either                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| S3       | `test_roadmaps_repository.py` (`test_each_read_says_published_from_active_publications_in_one_statement`, `test_creating_names_no_published_column_and_a_loaded_roadmap_refuses_reading_it`); `test_roadmaps_list.py`, `test_create_roadmap.py`; `test_schema_and_privileges.py` (no `UPDATE (published)` for the app, no `SELECT (published)` for the definer)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| S4       | `test_seed.py` (`test_seed_publishes_each_published_roadmap_and_ends_the_retired_one_s_publication`, `test_repeated_runs_are_deterministic_and_alternate_seed_varies_generated_data`, `test_seed_snapshots_every_lists_and_roadmap_change_set_and_assigns_leads_before_saves`); `test_publications.py` (`test_the_seeding_helper_publishes_again_after_the_app`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
