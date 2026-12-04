# STY-127: Immutable snapshots, roadmap creation kind, roadmap assignments schema and seeded data

- **Status**: Proposed — grilled with the owner on 2026-12-04 (`R1 #2a–#4a`, `R2 #1a–#2a`)
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-115](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-115-tenant-families-and-categories-schema-lists-change-sets-and-seeder.md) (hard, Done), [STY-116](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-116-roadmaps-schema-roadmap-change-sets-seeder-and-roadmaps-list-api.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §Tenancy, §People, access and permissions, §History, §STY-103 amendments, §STY-115 and STY-116 amendments, §STY-127 and STY-128 amendments; ADR-017 §Schema conventions, §Migrations, §Tests, §Operation; ADR-019 §The catalogue and the shipped roles, §What members and assigned leads may do
- **Suggested model**: Opus — Alembic migration with append-only `snapshots`, `SECURITY DEFINER` JSONB snapshot builders, `roadmap_assignments` soft-end RLS and lock-order helper, and 100% branch-covered PostgreSQL proofs

## Summary

Completes the database history and access foundation needed before any list or roadmap write endpoint can ship. Adds the append-only tenant `snapshots` table and commit-built JSONB snapshots inside the lists and roadmap sign-off routines, introduces the `'create'` roadmap change-set kind so creation and scratch-backed saves are separated at the database boundary, and adds soft-ended `roadmap_assignments` under access-scope change sets alongside a tenant-scope lock helper. Extends the deterministic seeder with snapshots, a named Cwm Aur Product Lead persona and realistic roadmap assignments. HTTP endpoints, items, scratches and publications stay for later stories.

## Scope

API Alembic migration and paired SQL routines, SQLAlchemy models, change-set and assignment repository helpers, deterministic seeder factories and seeded assignments/personas, and real-PostgreSQL enforcement tests at 100% branch coverage. No HTTP routes, no OpenAPI changes, and no editor changes.

## Acceptance criteria

### S1: Append-only `snapshots` table and sign-off routines build immutable `'lists'` and `'roadmap'` snapshots (R1 #2a, #3a)

**Given** a PostgreSQL 18 database migrated to this revision
**When** a `'lists'` change set or a snapshot-producing `'roadmap'` change set (`'create'`, `'save'`, `'retire'`, `'import'`) is signed off through `roadmaps_history_definer`'s routines
**Then** `snapshots` exists under forced RLS (`TENANT_POLICY` failing closed when `app.tenant_id` is unset or empty) with UUIDv7 primary key `id`, `NOT NULL tenant_id` referencing `tenants(id)` (`ON DELETE RESTRICT`), `UNIQUE (tenant_id, id)`, `NOT NULL change_set_id` with composite FK `(tenant_id, change_set_id) REFERENCES change_sets(tenant_id, id) ON DELETE RESTRICT` and `UNIQUE (tenant_id, change_set_id)`, `scope` (`CHECK (scope IN ('lists', 'roadmap'))`), `scope_id` (`NULL` for `'lists'`, `NOT NULL` matching the roadmap's `id` for `'roadmap'`), `schema_version` (`integer`, `NOT NULL`, `CHECK (schema_version >= 1)`), `lists_revision` (`bigint`, `NULL` for `'lists'` and `NOT NULL >= 0` for `'roadmap'`, read from `tenant_scopes` `(tenant_id, 'lists')` at sign-off), `content` (`jsonb`, `NOT NULL`, `CHECK (jsonb_typeof(content) = 'object')`), and `created_at` (`timestamptz`, `NOT NULL`)
**And** `sign_off_lists_change_set[_internal]` builds and inserts one `schema_version = 1` `'lists'` snapshot from that tenant's working `families` and `categories` rows only (active and retired alike, ordered deterministically by `id`, never reading another tenant's rows even though `roadmaps_history_definer` bypasses `app.tenant_id`), and `sign_off_roadmap_change_set[_internal]` builds and inserts one `schema_version = 1` `'roadmap'` snapshot from that tenant's working `roadmaps` row referencing `family_id` and `category_id` by UUID key alone (never copying list names or colours and never reading another tenant's rows), proven across multi-tenant person-scoped and `_internal` sign-offs and clearing `ADR-015`'s pre-snapshot write bound
**And** `roadmaps_app` holds `SELECT` only on `snapshots` (never `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` or `REFERENCES`), `roadmaps_history_definer` holds `SELECT, INSERT` only on `snapshots` (with role-scoped RLS policies matching its internal routine pattern so seeded/internal sign-offs work without `app.tenant_id` set while person-scoped reads stay isolated to `app.tenant_id`), and `forbid_immutable_history_mutation` forbids `UPDATE`, `DELETE` and `TRUNCATE` on `snapshots`

### S2: `'create'` roadmap change-set kind enforces new-vs-existing roadmap separation in SQL (R1 #3a)

**Given** `change_sets` (`ck_change_sets_kind`) and `open_roadmap_change_set[_internal]`
**When** a caller opens a `'roadmap'` change set
**Then** `ck_change_sets_kind` permits `'create'` alongside the existing kinds, `open_roadmap_change_set` accepts `'create'`, `'save'` and `'retire'` (`open_roadmap_change_set_internal` additionally accepts `'import'`), and `RoadmapChangeSetRepository` accepts `kind: Literal["create", "save", "retire"]`
**And** opening with `p_kind IN ('create', 'import')` succeeds only when no `roadmaps` row exists for `(tenant_id, p_roadmap_id)` (`base_revision = 0 -> revision = 1`), refusing an existing roadmap immediately with SQLSTATE `23505` and no constraint name (matching the idempotency-mismatch guard in `0005_roadmaps.sql` so `STY-128` maps same-tenant `id` reuse to `409 request.idempotency_conflict`); opening with `p_kind IN ('save', 'retire')` succeeds only when the `roadmaps` row already exists (`base_revision >= 1`), refusing a non-existent roadmap immediately with SQLSTATE `P0001`
**And** an idempotent replay on `'create'` (after the roadmap row has been inserted in the earlier committed transaction) checks the existing `(tenant_id, p_idempotency_key)` row before refusing on `v_roadmap_exists`, returning `(change_set_id, revision, true)` when `scope = 'roadmap'`, `scope_id = p_roadmap_id`, `kind = p_kind`, actor and `request_hash` match, and raising SQLSTATE `23505` on any mismatch

### S3: Soft-ended `roadmap_assignments` enforces access-scope change sets, column-scoped grants and lock ordering (R1 #4a, R2 #1a)

**Given** the new `roadmap_assignments` table and `roadmaps_history_definer` routines
**When** assignments are created or ended as `roadmaps_app`
**Then** `roadmap_assignments` exists with UUIDv7 primary key `id`, `NOT NULL tenant_id` referencing `tenants(id)` (`ON DELETE RESTRICT`), `UNIQUE (tenant_id, id)`, `NOT NULL roadmap_id` with composite FK `(tenant_id, roadmap_id) REFERENCES roadmaps(tenant_id, id) ON DELETE RESTRICT`, `NOT NULL person_id` referencing `people(id)` (`ON DELETE RESTRICT`), `created_at` and `updated_at` (`timestamptz`, `NOT NULL`), `ended_at` (`timestamptz`, nullable via `SoftEndMixin`), and partial unique index `uq_roadmap_assignments_tenant_id_roadmap_id_person_id_active` on `(tenant_id, roadmap_id, person_id) WHERE ended_at IS NULL`
**And** forced RLS is enabled on `roadmap_assignments`: `SELECT` uses `TENANT_POLICY`, `INSERT` checks `TENANT_POLICY AND ended_at IS NULL`, and `UPDATE` uses `TENANT_POLICY AND ended_at IS NULL` (`WITH CHECK` `TENANT_POLICY`); `roadmaps_app` holds `SELECT`, column-scoped `INSERT (tenant_id, roadmap_id, person_id)` and column-scoped `UPDATE (ended_at, updated_at)` — never `DELETE`, `TRUNCATE` or `REFERENCES` — so an ended assignment can never be un-ended and re-assigning inserts a fresh row
**And** `guard_access_working_write` and `record_access_change_summary` (`entity_type = 'roadmap_assignment'`, allow-listing `roadmap_id`, `person_id`, `ended_at`) run on `roadmap_assignments`, refusing writes outside an open unsigned-off `'access'` change set
**And** a `SECURITY DEFINER` routine `lock_tenant_scope(p_scope text)` owned by `roadmaps_history_definer` (granted to `roadmaps_app`, reading `app.tenant_id` and `app.person_id`) locks `(tenant_id, p_scope)` in `tenant_scopes` `FOR UPDATE`, allowing multi-scope transactions (`STY-128`) to acquire the tenant `'access'` lock before any roadmap advisory lock (`ADR-015` lock ordering) and commit both `'roadmap'` and `'access'` change sets in one transaction

### S4: Deterministic seeder populates snapshots, `cwm_aur_product_lead` and realistic `roadmap_assignments` (R2 #2a)

**Given** a local PostgreSQL 18 database
**When** `pnpm api:seed` runs twice with a fixed reference clock
**Then** `NAMED_PERSONAS` includes `cwm_aur_product_lead` (an active `Product Lead` in `cwm-aur` on `LOCAL_MOCK_ISSUER`, also exposed by the local mock OIDC provider), and seeding populates `snapshots` for every seeded `'lists'` and `'roadmap'` change set across both tenants
**And** before `spec.saves` runs on seeded roadmaps, person-scoped `'access'` change sets (`dhcw_admin_primary` in `dhcw`, `cwm_aur_admin` in `cwm-aur`) seed deterministic `roadmap_assignments`: `dhcw_product_lead` (`Lowri Williams`) assigned to `"choose-pharmacy"` (aligning her seeded `'save'` with `ADR-019`) and `"nhs-wales-app"`, `multi_tenant_member` (`Nia Jones`) co-assigned on `"nhs-wales-app"`, one ended assignment (`ended_at IS NOT NULL`) in `dhcw`, other `dhcw` roadmaps left unassigned to `Lowri`, and `cwm_aur_product_lead` assigned to an active roadmap in `cwm-aur`
**And** repeated runs produce identical deterministic UUIDv7 IDs, `roadmap_assignments` rows, `snapshots` domain columns (`tenant_id`, `change_set_id`, `scope`, `scope_id`, `schema_version`, `lists_revision`, `content`) and `change_sets` / `change_summaries`, and `models.py` has zero Alembic drift

## Decisions

- **D1** (owner, 2026-12-04, grilling R1 #2a, with Opus consultation): Put all SQL schema and `roadmaps_history_definer` changes (`snapshots`, `'create'` kind, `roadmap_assignments`, `lock_tenant_scope` and seeded fixtures) into this story so `STY-128` stays pure FastAPI/service/OpenAPI.
- **D2** (owner, 2026-12-04, grilling R1 #3a, with Opus consultation): Add `'create'` to `ADR-015` _History_ (storing a `'roadmap'` snapshot), `ck_change_sets_kind` and `open_roadmap_change_set[_internal]`, enforcing `NOT v_roadmap_exists` on `'create'`/`'import'` (raising SQLSTATE `23505` with no constraint name when the row already exists) and `v_roadmap_exists` on `'save'`/`'retire'` (raising SQLSTATE `P0001` when missing), evaluating replay before the existence guard so `'create'` replays still return `is_replay = true`.
- **D3** (owner, 2026-12-04, grilling R1 #4a & R2 #1a, with Opus consultation): Land `roadmap_assignments` with `SoftEndMixin` (`ended_at`), partial unique active index, column-scoped `INSERT (tenant_id, roadmap_id, person_id)` and `UPDATE (ended_at, updated_at)` (`ended_at IS NULL` in RLS `INSERT WITH CHECK` and `UPDATE USING`), zero `DELETE` grant, `'roadmap_assignment'` access summaries, and `lock_tenant_scope` so `STY-128` locks `'access'` before any roadmap advisory lock. No database cascade trigger ends assignments when a membership ends (`ADR-019` joins active membership and active assignment; `STY-111` Q4 tracks soft-ending active assignments inside the membership-removal `'access'` change set).
- **D4** (owner, 2026-12-04, grilling R2 #2a & #5a, with Opus consultation): Add `cwm_aur_product_lead` in `personas.py` and seed deterministic `roadmap_assignments` (including one ended row) via `person_access_change_set` after roadmap imports and before `spec.saves`, keeping `Lowri`'s seeded `'save'` on `"choose-pharmacy"` consistent with `ADR-019` and giving `STY-129` a parallel-safe Cwm Aur Product Lead persona.

## Starting point

- Audited at `74f0d773`: `0005_roadmaps.sql` currently evaluates `v_roadmap_exists` (lines 82–89) before checking `change_sets` for an idempotency replay (lines 91–119). When enforcing `NOT v_roadmap_exists` for `'create'`/`'import'`, check `change_sets` for `(p_tenant_id, p_idempotency_key)` **after** acquiring the advisory/row lock and **before** rejecting on `v_roadmap_exists`, or a valid replay of `'create'` after the row exists would fail instead of returning `is_replay = true`.
- `roadmaps_history_definer` reads `families`, `categories`, `roadmaps` and `tenant_scopes` inside `sign_off_*` (including `_internal` seeder calls where `app.tenant_id` is unset): grant `roadmaps_history_definer` minimal `SELECT` on `families` and `categories` and all snapshot-needed columns of `roadmaps` (extending `0005`'s `(id, tenant_id, revision)` grant) plus role-scoped `SELECT` RLS policies on `families`, `categories` and `snapshots` (`INSERT` policy for `roadmaps_history_definer` on `snapshots`), updating `apps/api/tests/integration/test_schema_and_privileges.py` allow-lists in step.
- Update `ALL_SEEDED_MODELS` and `_snapshot_database` in `apps/api/tests/integration/test_seed.py` to include `Snapshot` and `RoadmapAssignment` (comparing `Snapshot` domain columns deterministic across runs, and asserting ended `RoadmapAssignment` count beside `Membership.ended_at`).

## Out of scope

- HTTP list and roadmap creation endpoints, `ErrorCode`s and OpenAPI regeneration ([STY-128](STY-128-families-categories-and-create-roadmap-api.md)).
- `tags`, `organisations`, `roadmap_items`, `scratches`, `publications` (replacing `roadmaps.published` across two releases per `ADR-017`), `roadmaps_redaction_definer`, history/restore read endpoints and co-lead assignment management endpoints (later `EPC-026` stories).
