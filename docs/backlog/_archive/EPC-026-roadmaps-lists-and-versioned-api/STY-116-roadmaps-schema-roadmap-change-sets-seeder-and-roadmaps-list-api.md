# STY-116: Roadmaps schema, roadmap change sets, seeded roadmaps and roadmaps list API

- **Status**: Done — migration `0005_roadmaps`, the `Roadmap` model,
  `RoadmapChangeSetRepository`, seeded roadmaps for both tenants and
  `GET /api/v1/tenants/{tenantSlug}/roadmaps` with its generated contract
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: STY-115 (hard, must be on the default branch), STY-105 (hard, Done), STY-106 (hard, Done)
- **Binding ADRs**: ADR-009, ADR-013, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §Tenancy, §History, §STY-103 amendments, §STY-115 and STY-116 amendments; ADR-017 §Layering, §Schema conventions, §The contract with the editor, §STY-092 amendments, §STY-116 amendments; ADR-019 §What members and assigned leads may do, §Enforcement
- **Suggested model**: Opus — migration with composite tenant FKs and `roadmap` change-set routines/triggers, new tenant-scoped route under `PolicyAPIRoute`, OpenAPI + `@roadmaps/api-types` contract and 100% branch-covered tests
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/372

## Summary

Adds the tenant-scoped `roadmaps` table referencing `families` and `categories`, `roadmap`-scope change-set routines and triggers owned by `roadmaps_history_definer`, deterministic bilingual seeded roadmaps for `dhcw` and `cwm-aur`, and the `GET /api/v1/tenants/{tenantSlug}/roadmaps` endpoint (`tenant_member()`) with regenerated OpenAPI and `@roadmaps/api-types` schemas. Uses a shared nested `LocalisedTextResponse { en, cy }` wire model (recorded in `ADR-017`). Items, assignments, scratches, drafts, `snapshots`, `publications` and roadmap mutation routes remain for later `EPC-026` stories.

## Scope

API database schema, ORM model, `roadmap`-scope change-set and roadmaps read repository/service/route layers, shared `LocalisedTextResponse` wire model, regenerated OpenAPI and `@roadmaps/api-types`, dev-only deterministic seeder factories and unit + real-PostgreSQL + authorisation matrix tests at 100% branch coverage. No editor wiring (`STY-117`), no roadmap items, and no write endpoints.

## Acceptance criteria

### S1: `roadmaps` table enforces composite tenant FKs, slug reservation, bilingual constraints and families-only colour

**Given** a PostgreSQL 18 database migrated past `STY-115`
**When** rows are written to `roadmaps`
**Then** `roadmaps` exists with:

- UUIDv7 primary key `id`, `NOT NULL tenant_id` referencing `tenants(id)` (`ON DELETE RESTRICT`), and `UNIQUE (tenant_id, id)`
- `short_name` (`NOT NULL`, `btrim(short_name) <> ''`, `char_length(short_name) <= 100`) and `slug` (`NOT NULL`, `CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')`, `UNIQUE (tenant_id, slug)` across active and retired rows alike)
- `title_en` (`NOT NULL`, `btrim(title_en) <> ''`) and `title_cy` (nullable, `title_cy IS NULL OR btrim(title_cy) <> ''`)
- `published` (`boolean`, `NOT NULL`, server default `false` — interim column per D2)
- `family_id` (nullable) with composite FK `(tenant_id, family_id) REFERENCES families(tenant_id, id) ON DELETE RESTRICT`
- `category_id` (nullable) with composite FK `(tenant_id, category_id) REFERENCES categories(tenant_id, id) ON DELETE RESTRICT`
- optional bilingual fields `status_label_en`/`status_label_cy`, `vision_en`/`vision_cy`, `service_description_en`/`service_description_cy` — each `*_en` non-blank when non-null, and each `*_cy` requiring its `*_en IS NOT NULL` and non-blank (making Welsh-without-English impossible in the database)
- `product_lead` (nullable, non-blank when non-null) and `last_updated` (`date`, nullable)
- `revision` (`bigint`, `NOT NULL`, `CHECK (revision >= 1)`), `retired_at` (`timestamptz`, nullable), `created_at` and `updated_at` (`timestamptz`)
- no `colour` column on `roadmaps` (colour lives on `families` only, D3)

**And** forced RLS (`TENANT_POLICY`) is enabled, `roadmaps_app` holds only `SELECT`, `INSERT` and column-scoped `UPDATE` (D6 — never `DELETE`, `TRUNCATE` or `REFERENCES`), and `models.py` matches the migration with zero drift

### S2: `roadmap`-scope change-set routines and triggers enforce signed-off, single-roadmap writes and summaries

**Given** the `roadmap`-scope `SECURITY DEFINER` routines owned by `roadmaps_history_definer` (`open_roadmap_change_set[_internal]`, `sign_off_roadmap_change_set[_internal]`, `guard_roadmap_working_write`, `record_roadmap_change_summary`)
**When** a writer creates or updates a `roadmaps` row
**Then** writes succeed only inside an open, unsigned-off `'roadmap'` change set in the same transaction whose `tenant_id` and `scope_id` match the written roadmap's `(tenant_id, id)` (`base_revision = 0 -> revision = 1` for a new roadmap; existing roadmap row locked `FOR UPDATE` and `revision` incremented by 1 by the definer routine for updates), with `guard_roadmap_working_write` verifying `NEW.revision` equals the open change set's `revision` (D6)
**And** writes outside an open `'roadmap'` change set, under another scope (`'access'` or `'lists'`), against a different roadmap's `id`, with a mismatched `revision`, after sign-off, or for another tenant are refused immediately
**And** leaving an open `'roadmap'` change set unsigned-off at `COMMIT` is refused by `trg_change_sets_require_sign_off`
**And** `record_roadmap_change_summary` writes `change_summaries` rows (`entity_type = 'roadmap'`) automatically from an explicit column allow-list (`short_name`, `slug`, `title_en`, `title_cy`, `published`, `family_id`, `category_id`, `status_label_en`, `status_label_cy`, `product_lead`, `last_updated`, `vision_en`, `vision_cy`, `service_description_en`, `service_description_cy`, `retired_at`), and idempotency replay follows `ADR-015` rules

### S3: Deterministic seeder populates realistic bilingual roadmaps in both tenants

**Given** a local PostgreSQL 18 database
**When** a developer runs `pnpm api:seed` twice (with a fixed reference clock)
**Then** both tenants are populated deterministically through real `roadmap` change-set routines (all triggers active under `session_replication_role = 'origin'`, D5):

- `dhcw`: 5–6 active roadmaps covering published and at least one unpublished roadmap, roadmaps across the seeded families plus at least one roadmap with no family (`family_id IS NULL`), Welsh translations alongside at least one English-only fallback (`*_cy IS NULL`), and optional fields (`category`, `status_label`, `product_lead`, `last_updated`, `vision`, `service_description`) both populated and absent, plus 1 retired roadmap (`retired_at IS NOT NULL`)
- `cwm-aur`: 2–3 active roadmaps (distinct names/slugs from `dhcw`) plus 1 retired roadmap

**And** initial roadmap creation uses `actor_kind = 'system'` (`actor_ref = 'seed'`, `kind = 'import'`), and at least one follow-on roadmap update (`kind = 'save'`) and retirement (`kind = 'retire'`) use `actor_kind = 'person'` attributed to a seeded DHCW member through the person-scoped `open_roadmap_change_set` / `sign_off_roadmap_change_set` routines
**And** repeated runs produce identical deterministic UUIDv7 IDs, rows and change-set/summary domain columns

### S4: `GET /api/v1/tenants/{tenantSlug}/roadmaps` serves active tenant roadmaps in the settled wire contract

**Given** a signed-in member of a tenant (`Admin`, `Product Lead` or `Viewer`)
**When** they request `GET /api/v1/tenants/{tenantSlug}/roadmaps`
**Then** the API returns `200 OK` with `Cache-Control: no-store`, standard `ADR-020` security headers and no CORS headers, and JSON body `{ "roadmaps": [...] }` in deterministic order (`ORDER BY slug ASC`), containing only active (`retired_at IS NULL`) roadmaps of `{tenantSlug}`
**And** each entry matches the `ApiResponseModel` schema (D4, sharing `LocalisedTextResponse` in `apps/api/src/roadmaps_api/wire.py` — creating it if `CHO-063` has not yet landed):

- `id` (UUID), `slug`, `shortName`, `title` (`LocalisedTextResponse { en, cy }`), `published` (`boolean`)
- `family` (`{ id, name: LocalisedTextResponse, colour: string } | null`) — `colour` non-null `#rrggbb` from `families`
- `category` (`{ id, name: LocalisedTextResponse } | null`)
- `statusLabel` (`LocalisedTextResponse | null`), `productLead` (`string | null`), `lastUpdated` (`date` `YYYY-MM-DD | null`), `vision` (`LocalisedTextResponse | null`), `serviceDescription` (`LocalisedTextResponse | null`), `revision` (`int`)
- every key required (nullable via `X | None` with no default, never omitted) and no `colour` field on the roadmap object itself

**And** retired roadmaps are never returned, and roadmaps of another tenant never leak

### S5: Route authorisation, read-only GET proof and generated contract stay in step

**Given** the new `GET /api/v1/tenants/{tenantSlug}/roadmaps` route declared with `tenant_member()` on `PolicyAPIRoute`
**When** `apps/api/tests/integration/test_authorisation.py` and the contract checks run
**Then** `CALL_SPECS` includes the route and proves:

- `Admin`, `Product Lead` and `Viewer` receive `200`
- an ended member, a non-member (including a member of `cwm-aur` calling `dhcw`), and an unknown tenant slug receive `404`
- an anonymous caller receives `401`
- the `GET` handler runs read-only SQL with zero writes

**And** `pnpm api:contract` updates `apps/api/openapi.json` and `packages/api-types/src/generated/` (emitting one shared `LocalisedTextResponse` / `zLocalisedTextResponse` component, `z.iso.date()` for `lastUpdated`, and `z.uuid()` for IDs), and both `pnpm api:openapi:check` and `pnpm api-types:check` pass

## Decisions

- **D1** (owner, 2026-11-30, grilling R1 #3b): Defer the `snapshots` table to a later `EPC-026` story; `roadmap`-scope change sets record `change_sets` and `change_summaries` without JSONB snapshots yet (recorded in `ADR-015` _STY-115 and STY-116 amendments_).
- **D2** (owner, 2026-11-30, grilling R1 #4b): Store a temporary `published boolean` column on `roadmaps` until the `publications` table lands in a later `EPC-026` story, over creating `publications` now. Recorded in `ADR-015` (_STY-115 and STY-116 amendments_); removing `published` later takes a two-release migration under `ADR-017`.
- **D3** (owner, 2026-11-30, grilling R1 #5a): Accent colour lives on `families` only; `roadmaps` carries no `colour` column and ungrouped roadmaps have `family: null` (neutral swatch in the editor).
- **D4** (owner, 2026-11-30, grilling R3 #1a, after `consult-opus`): Return wrapped `{ roadmaps: [...] }` using a shared `LocalisedTextResponse(ApiResponseModel)` (`en: str`, `cy: str | None`) across roadmap, family and category models, with every field required (`X | None` with no default), `family.colour` non-null `str`, `date` for `lastUpdated`, and `UUID` for IDs. Recorded as an `ADR-017` amendment (`STY-116 amendments`); aligning `/api/v1/me`'s flat `nameEn`/`nameCy` is tracked in [CHO-063](../../chores/CHO-063-align-me-membership-name-to-localised-text-object.md).
- **D5** (owner, 2026-11-30, grilling R2 #11a): Seed realistic bilingual roadmaps in both `dhcw` and `cwm-aur` (covering published/unpublished, grouped/ungrouped, Welsh/English-only fallback, optional fields present/absent, and 1 retired roadmap per tenant) via `system` (`seed`) plus at least one `person`-attributed roadmap edit and retirement.
- **D6** (agent, 2026-11-30, Round 1 security review — Fable 5.2): Scope `roadmaps_app`'s `UPDATE` grant on `roadmaps` by column (excluding immutable `id`, `tenant_id`, `created_at` and definer-managed `revision`), scope `roadmaps_history_definer`'s `UPDATE` grant on `roadmaps` to `(revision)` (matching `0002`'s `tenant_scopes` precedent), and have `guard_roadmap_working_write` enforce `NEW.revision = open_change_set.revision`, proven by database tests as `roadmaps_app` failing to forge `revision` on both `INSERT` and `UPDATE` inside an open change set.
- **D7** (agent, 2026-11-30, Round 1 security review — Fable 5.2; owner confirmed 2026-11-30): Keep pre-snapshot roadmap writes bounded to the local seeder. The owner confirmed: "no HTTP write route, spreadsheet import, or non-seeder job may write `families`, `categories`, or `roadmaps` until `snapshots` lands in `EPC-026`" (recorded in `ADR-015` _STY-115 and STY-116 amendments_).
- **D8** (agent, 2026-12-01, delivery): Until `snapshots` lands, a `'roadmap'` change set
  takes only the kinds S2–S3 use: a person's `open_roadmap_change_set` takes `save` or
  `retire`, and `open_roadmap_change_set_internal` also takes `import`. The internal
  routines grant `EXECUTE` to no role, as `STY-115` D7 set for lists; the local seeder
  calls them as the superuser. A later story widens the kinds or grants from its own
  scenarios.
- **D9** (agent, 2026-12-01, delivery): `roadmaps_history_definer` reads and moves a
  roadmap's revision through role-scoped `SELECT` and `UPDATE` policies that admit every
  row, as `tenant_scopes`' do, because the internal routines run without a tenant
  setting; each routine names the tenant and roadmap it locks. The definer's grants are
  `SELECT (id, tenant_id, revision)` and `UPDATE (revision)` only.
- **D10** (agent, 2026-12-01, round 1 security review): `roadmaps_app`'s `UPDATE` on
  `roadmaps` also leaves out `slug` and `short_name`, narrowing D6, since a short name is
  not editable and a past address never shows another product (`ADR-015` _Names stay
  reserved_). A story that makes them editable reserves the old ones first.
- **D11** (agent, 2026-12-01, round 1 correctness and security reviews): opens on one
  roadmap queue on a transaction-scoped advisory lock keyed by its tenant and id, which a
  new roadmap has before its row exists. Signing off refuses a change set whose roadmap
  is not at its revision, and a unique index on `change_sets (tenant_id, scope_id,
revision)` for `'roadmap'` change sets keeps one change set per revision of a roadmap.
  A create's change set must therefore insert its roadmap, and a retry of its key on the
  same roadmap replays it. A plain delete cannot be signed off either, as a roadmap is
  retired, never deleted.

## Starting point

- Audited at `44467dcb`: no tenant-scoped routes exist yet in `apps/api/src/roadmaps_api/routes/`; this is the first route using `tenant_member()` and `CurrentTenant` (`apps/api/src/roadmaps_api/authz/policies.py`).
- `apps/api/src/roadmaps_api/models.py` already defines `change_sets` with `scope = 'roadmap'` (`scope_id IS NOT NULL`) and kinds `'save'`, `'retire'`, `'reinstate'`, `'import'`, `'migration'`.
- Remember `ADR-017`'s `lazy="raise"` rule: load `Roadmap.family` and `Roadmap.category` explicitly (e.g. `selectinload` or `joinedload`) in the repository query.
- Follow [EPC-024's delivery notes](../../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) for `PolicyAPIRoute`, `CALL_SPECS` and `SECURITY DEFINER` ownership transfer.

## Out of scope

- `roadmap_items`, `tags`, `organisations`, join tables, `assignments`, `scratches`, `snapshots`, `publications` and retired-roadmaps read/write routes (later `EPC-026` stories; per `ADR-015` _STY-115 and STY-116 amendments_, `snapshots` must land before any write route or import, and `publications` will replace `roadmaps.published` across two releases per `ADR-017`).
- Editor repository wiring and full-stack E2E ([STY-117](../../EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md)).
- Aligning `/api/v1/me` `MeMembershipResponse` `nameEn`/`nameCy` to `LocalisedTextResponse` ([CHO-063](../../chores/CHO-063-align-me-membership-name-to-localised-text-object.md)).

## Delivery

### Departures

- **Test order** (agent): the database, route and seeder tests were written before the
  code they test and observed failing first, as were the round 1 review fixes' tests. The
  `Roadmap` model, the seed factories and `RoadmapChangeSetRepository`, which those tests
  import, were drafted first.
- **The path parameter in the contract** (agent): a tenant route's policy reads
  `{tenantSlug}` from the request, so FastAPI did not declare it and the generated
  request type took no path. `apps/api/src/roadmaps_api/openapi.py` now declares each
  path template parameter an operation lacks, leaving authorisation as it was.
- **`wire.py` existed** (agent, routine path drift): `LocalisedTextResponse` was added to
  the existing `apps/api/src/roadmaps_api/wire.py`, beside `ApiRequestModel` and
  `ApiResponseModel`.
- **A change-set repository bound to one roadmap** (agent): `ChangeSetRepository` gained
  a `_scope_params` hook, so `RoadmapChangeSetRepository(session, tenant_id, roadmap_id=…,
kind=…)` shares the open, sign-off and summary reads with the access and lists scopes.
  The seed factories share one person helper and one internal-routines bundle across
  scopes.
- **Seed determinism ordering** (agent): every roadmap's first change set has revision 1,
  so the seeder's two-run comparison orders change sets and summaries by `scope_id` as
  well as revision.

### Contract for dependents

- `GET /api/v1/tenants/{tenantSlug}/roadmaps` (`tenant_member()`) answers
  `{ roadmaps: RoadmapResponse[] }`: the tenant's roadmaps with `retired_at IS NULL`,
  ordered by `slug`. In `@roadmaps/api-types` the schemas are `zRoadmapsResponse`,
  `zRoadmapResponse`, `zRoadmapFamilyResponse`, `zRoadmapCategoryResponse` and
  `zLocalisedTextResponse`. A roadmap has no colour; `family.colour` is `#rrggbb`.
- `RoadmapChangeSetRepository(session, tenant_id, roadmap_id=…, kind="save" | "retire")`
  (`apps/api/src/roadmaps_api/repositories/change_set.py`) opens and signs off a person's
  change set on one roadmap. A new roadmap's id is chosen before its change set opens,
  and the roadmap is inserted at the change set's revision, 1; sign-off refuses the
  change set otherwise (D11). Opening on an existing roadmap locks its row and moves
  `revision` on in the database, so a `Roadmap` loaded before it holds the old value; the
  ORM's update leaves the column alone. `slug` and `short_name` never change (D10).
- `tools.seed.system_roadmap_change_set`, `person_roadmap_change_set`, `create_roadmap`
  and `tests/seeding.py`'s `roadmap` and `roadmap_change_set` write roadmaps through the real routines. The seeded
  roadmaps are in `apps/api/tools/seed/roadmaps.py` (`TENANT_ROADMAPS`): `dhcw` has 6
  active and `welsh-patient-administration` retired, and `cwm-aur` has 3 active and
  `paper-referrals` retired.
- D7 holds until `snapshots` lands: no route, import, job or data fix writes roadmaps;
  D8 narrows the routines to match.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_roadmap_change_sets.py` (`test_roadmaps_table_holds_the_story_s_columns_and_no_colour`, `test_slugs_stay_reserved_and_lists_belong_to_the_roadmap_s_tenant`, `test_rls_isolates_tenants_and_the_app_cannot_delete_rekey_or_forge`); `test_schema_and_privileges.py` (`test_check_constraints_reject_invalid_values`'s roadmap cases, `test_expected_tables_keys_timestamps_composite_fks_and_no_native_enums`, `test_every_table_except_alembic_version_has_forced_rls_and_a_policy`, `test_exact_privileges_and_definer_bounds_after_migration`); `test_migrations.py` (the models match the migrations)                                                                                                                             |
| S2       | `test_roadmap_change_sets.py` (`test_open_write_sign_off_moves_the_roadmap_s_revision_and_records_summaries`, `test_guard_refuses_writes_outside_an_open_change_set_on_the_roadmap`, observed failing when the guard's revision check was removed; `test_idempotency_replays_the_first_result_and_refuses_any_mismatch`, `test_routines_refuse_bad_input_with_static_messages`, `test_a_delete_in_a_roadmap_change_set_is_summarised_but_never_signed_off`, `test_opens_on_one_roadmap_queue_and_its_revision_is_never_reused`, `test_a_change_set_signs_off_only_with_its_roadmap_at_its_revision`, `test_no_two_change_sets_on_one_roadmap_share_a_revision`); `test_schema_and_privileges.py` (`_assert_public_routines`, the definer's column grants and policies) |
| S3       | `apps/api/tests/integration/test_seed.py` (`test_seed_writes_each_tenant_s_bilingual_roadmaps_through_roadmap_change_sets`, `test_repeated_runs_are_deterministic_and_alternate_seed_varies_generated_data`, `test_seeded_rows_satisfy_app_rls_isolation`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| S4       | `apps/api/tests/integration/test_roadmaps_list.py` (`test_a_member_lists_the_tenant_s_active_roadmaps_in_the_wire_contract`, observed failing when the repository's `retired_at IS NULL` filter was removed; `test_an_unknown_tenant_answers_not_found`, the unknown slug on this route)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S5       | `apps/api/tests/integration/test_authorisation.py` (`CALL_SPECS` entry driving the role-by-route matrix, cross-tenant sweep and read-only `GET` suite); `test_roadmaps_list.py` (`test_an_unknown_tenant_answers_not_found`); `apps/api/tests/test_openapi.py` (`test_every_path_template_parameter_is_declared_on_each_operation`); `pnpm api:openapi:check` and `pnpm api-types:check`                                                                                                                                                                                                                                                                                                                                                                               |
