# STY-143: Roadmap scratches schema, bounds and owner-only forced RLS

- **Status**: Done — `roadmap_scratches` with its JSONB bounds, owner-only forced row-level security for `roadmaps_app` alone and column-scoped grants, its model, and a repository upsert rotating a fresh `uuidv7()` `version`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-135](STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §EPC-026 amendments
- **Suggested model**: Opus — Alembic migration with JSONB bounds, owner-only forced RLS, repository upsert and real-PostgreSQL isolation proofs
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/474

## Summary

Adds `roadmap_scratches` — one private JSONB scratch row per person per roadmap — enforced by owner-only forced row-level security (so not even a Tenant Admin can read, modify or delete another person's scratch via `roadmaps_app`) and exempt from change-set guards, together with its ORM model and repository upsert returning a fresh `UUIDv7` `version`. The `PUT /scratch` HTTP route, bounded wire model and OpenAPI contract follow in `STY-153`; `GET`/`DELETE /scratch` and `expectedVersion` wait for post-parity live server-scratch UX.

## Scope

Database migration (`0012_roadmap_scratches.py`), ORM model in `apps/api/src/roadmaps_api/models.py`, repository (`repositories/roadmap_scratches.py`), and real-PostgreSQL RLS/schema/privilege tests. No HTTP route, wire model or OpenAPI regeneration (`STY-153`), no `POST /save` (`STY-147`/`STY-154`), no `GET`/`DELETE /scratch`, and no cross-person cleanup triggers or definer routines yet.

## Acceptance criteria

### S1: `roadmap_scratches` schema, bounds and owner-only forced RLS (D2, D3, R1 Q2a)

**Given** migration `0012_roadmap_scratches` applied to PostgreSQL 18
**When** inspected against `models.py`, `test_schema_and_privileges.py` and `test_migrations.py`
**Then**:

- Creates `roadmap_scratches` with columns: `tenant_id` (UUID NOT NULL), `roadmap_id` (UUID NOT NULL), `person_id` (UUID NOT NULL), `schema_version` (Integer NOT NULL, `CHECK (schema_version >= 1)`), `base_revision` (BigInteger NOT NULL, `CHECK (base_revision >= 1)`), `version` (UUID NOT NULL DEFAULT `uuidv7()`), `payload` (JSONB NOT NULL), `warned_at` (timestamptz nullable), `created_at` (timestamptz NOT NULL DEFAULT `now()`), `updated_at` (timestamptz NOT NULL DEFAULT `now()`)
- Composite primary key `(tenant_id, roadmap_id, person_id)`; foreign keys to `tenants(id)`, `people(id)` and composite `(tenant_id, roadmap_id)` to `roadmaps(tenant_id, id)` all use `ondelete="RESTRICT"` (matching every other tenant table in `models.py`)
- Enforces `CHECK (jsonb_typeof(payload) = 'object')` and `CHECK (octet_length(payload::text) <= 2097152)` (2 MiB DB ceiling beside Starlette's 1 MiB `MAX_BODY_BYTES` body limit and explicit wire collection caps, so PostgreSQL `jsonb::text` spacing never turns a valid <= 1 MiB body into a `23514` `500`, bounding the JSONB column per `EPC-026` delivery notes)
- Forced row-level security is enabled with an owner-only policy for `roadmaps_app`: `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND person_id = NULLIF(current_setting('app.person_id', true), '')::uuid` on both `USING` and `WITH CHECK` (failing closed when either setting is unset or empty)
- `roadmaps_app` holds `SELECT, INSERT, DELETE` and `UPDATE (schema_version, base_revision, version, payload, warned_at, updated_at)` — never updating `tenant_id`, `roadmap_id`, `person_id`, `created_at`; `roadmaps_history_definer` receives zero grants on `roadmap_scratches`, and no change-set guard or summary trigger is attached (scratches are never history, `ADR-015` _Editing_)
- Real-PostgreSQL tests prove another member — including a **Tenant Admin** — cannot `SELECT`, `UPDATE` or `DELETE` another person's scratch row, and an unset `app.tenant_id` or `app.person_id` reads and writes zero rows

## Tests

- Real-PostgreSQL schema & RLS tests (`test_schema_and_privileges.py`, `test_migrations.py`, `test_roadmap_scratches.py`): table grants (`EXPECTED_APP_COLUMN_WRITE_PRIVILEGES`), JSONB `object` and 2 MiB CHECK enforcement, owner-only RLS isolation (including Tenant Admin refused `SELECT`/`UPDATE`/`DELETE` on another member's scratch, and unset `app.tenant_id`/`app.person_id` failing closed), repository upsert generating distinct `UUIDv7` `version`s on insert/update/re-insert and clearing `warned_at`, zero change sets created.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): combine `roadmap_scratches` schema and `PUT /scratch` upsert into one small story, deferring `GET`/`DELETE /scratch` and live multi-tab scratch refresh UI until live server-scratch UX while keeping `version` returned for `POST /save` (`ADR-015`).
- **D2** (owner, 2026-12-05, parity planning, amending `ADR-015`): carry per-field, placement-order and removal bases inside `roadmap_scratches.payload` with `base_revision` kept as metadata.
- **D3** (owner, 2026-12-06, grilling R1 Q1a & Q2a, R3 Q2a, with Opus; amended in `ADR-015` _STY-143 to STY-150 amendments_): omit `expectedVersion` from `PUT /scratch` until `GET /scratch` / live multi-tab UX lands; keep `roadmap_scratches` strictly owner-only forced RLS for `roadmaps_app` with `ondelete="RESTRICT"` and zero cross-person policies or cleanup triggers now; carry tag IDs (`list[UUID]`) rather than tag names in the scratch payload and full bilingual baselines on `removals`. Post-parity `EPC-026` scratch-lifecycle work owns all four deferred cross-person deletion events (membership end — matching `STY-111`'s `EPC-026` handoff — assignment end, roadmap retirement and 30-day expiry) via a dedicated `SECURITY DEFINER` role with a `DELETE`-only RLS policy on `roadmap_scratches` and its `ADR-015` closed-list amendment (keeping `roadmaps_history_definer` append-only); until then, stale scratches after access end or retirement remain unreachable because `GET /scratch` does not exist and `POST /save` enforces `is_active`, `can_edit_roadmap` and unguessable `UUIDv7` `version`.
- **D4** (agent, 2026-12-06, Round 1 review): generate a fresh `uuidv7()` `version` on every `roadmap_scratches` insert and update (rather than an integer resetting to `1` after deletion) so a recreated scratch can never match a stale tab's `scratchVersion`, and set the DB JSONB CHECK to 2 MiB (`2097152` bytes) beside Starlette's 1 MiB body limit so `jsonb::text` formatting never triggers `23514` (`500`).
- **D5** (owner, 2026-12-06, sizing refinement; supersedes D1's single-story bundling): move original S2 and S3 (`PUT /scratch` bounded wire model, route, OpenAPI and authz sweep) verbatim to [STY-153](../../EPC-026-roadmaps-lists-and-versioned-api/STY-153-put-roadmap-scratch-upsert-api.md) so schema/RLS (`STY-143`) and route/contract (`STY-153`) each fit cleanly inside one zero-compaction delivery.

## Starting point

- Audited at `1af5178b`:
  - Latest migration is `0011_publications`; `test_every_text_column_is_bounded` skips `jsonb` columns (`EPC-026` delivery notes), so `roadmap_scratches.payload` carries its own `jsonb_typeof(payload) = 'object'` and `octet_length(payload::text) <= 2097152` CHECKs.

## Out of scope

- `PUT /scratch` bounded wire model, HTTP route, OpenAPI regeneration and authz matrix ([STY-153](../../EPC-026-roadmaps-lists-and-versioned-api/STY-153-put-roadmap-scratch-upsert-api.md)).
- `GET /scratch`, `DELETE /scratch` and `expectedVersion` optimistic concurrency on `PUT /scratch` (deferred to post-parity live server-scratch UX).
- Cross-person scratch deletion on membership end (handed to `EPC-026` by `STY-111` Out of scope), assignment end, roadmap retirement (`STY-048`) and the 30-day / 23-day scratch expiry job (owned by post-parity `EPC-026` scratch-lifecycle work, adding a dedicated `SECURITY DEFINER` role with a `DELETE`-only policy and `ADR-015` amendment).
- `POST /save` (`STY-147`, `STY-154`) and atomic `save-and-publish` (`STY-148`).

## Delivery

### Departures

- **The policy is one `FOR ALL` policy, `app_own_scratch`, granted to `roadmaps_app`
  alone** (agent, S1): it names no `roadmaps_owner` policy, unlike the tenant tables'
  `owner_all`, so by default the schema owner reads no scratch either and the table holds
  no cross-person policy (D3). Its tenant half is `TENANT_POLICY`, its person half the same
  `NULLIF(current_setting('app.person_id', true), '')::uuid` form, the setting's name
  written out so the revision stays frozen once hosted.
- **`test_migrations.py` needed no change** (agent): its drift check compares every model
  with the migrations, so `RoadmapScratch` is held by it as written, and the 2 MiB bound is
  not a `char_length` bound for `test_the_models_bound_text_lengths_as_the_migrations_do`
  to read; `test_roadmap_scratches.py` holds it at its edge through
  `ROADMAP_SCRATCH_PAYLOAD_MAX_BYTES`, which the migration spells as `2097152`.
- **Test order** (agent): the repository and RLS tests ran red on the missing table
  before the migration, then each condition was shown red by breaking it (Scenario
  evidence); the schema suite's expectations and CHECK cases followed the migration.

### Contract for dependents

- `RoadmapScratchesRepository(session, tenant_id, person_id).upsert(roadmap_id, *,
schema_version, base_revision, payload)` returns `ScratchVersion(version, updated_at)`.
  It never ends the transaction and opens no change set. Its session must carry the same
  tenant and person (`session_info`): row-level security refuses any other with
  `InsufficientPrivilege` (`42501`), and a session without both reads no scratch.
- `payload` is stored as given: `STY-153` stores its normalised wire model's dump. A
  payload over 2 MiB as `jsonb::text` spells it raises `CheckViolation` (`23514`) on
  `ck_roadmap_scratches_payload_max_bytes`. The 2 MiB margin covers only the spacing
  `jsonb::text` adds to a 1 MiB value; the dump's own growth (defaulted keys written out,
  numbers `jsonb` prints in full) is `STY-153`'s to bound, or to refuse as a `422`.
- `roadmaps_app` may delete only the session person's own scratch, as `POST /save`
  (`STY-147`) does; cross-person deletion waits for post-parity scratch-lifecycle work
  and its own definer role (D3).

### Scenario evidence

| Scenario                                                    | Held by                                                                                                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1 columns, key, foreign keys                               | `test_roadmap_scratches.py` (`test_the_table_holds_the_story_s_columns_and_keys`), `test_migrations.py` (`test_the_models_match_the_migrations`)                                                                         |
| S1 CHECKs                                                   | `test_schema_and_privileges.py` (`test_check_constraints_reject_invalid_values`, scratch cases); `test_roadmap_scratches.py` (`test_a_payload_is_bounded_at_two_mebibytes_as_jsonb_text_spells_it`)                      |
| S1 owner-only policy, no other grantee, no trigger          | `test_roadmap_scratches.py` (`test_only_the_app_is_granted_and_policed_and_no_trigger_guards_the_table`); red with the person or the tenant half of the policy made always true, or `SELECT (payload)` granted to PUBLIC |
| S1 grants, zero definer grants                              | `test_schema_and_privileges.py` (`test_exact_privileges_and_definer_bounds_after_migration`); red with `UPDATE (created_at)` granted                                                                                     |
| S1 Tenant Admin refused                                     | `test_roadmap_scratches.py` (`test_no_other_person_not_even_a_tenant_admin_reads_changes_or_deletes_a_scratch`); red with either half of the policy made always true                                                     |
| S1 unset or empty tenant or person                          | `test_roadmap_scratches.py` (`test_an_unset_or_empty_tenant_or_person_reads_and_writes_no_scratch`, five cases); each half's cases red with that half made always true                                                   |
| Upsert: fresh `version`, `warned_at` cleared, no change set | `test_roadmap_scratches.py` (`test_an_upsert_rotates_the_version_clears_the_warning_and_opens_no_change_set`); red with the conflict update keeping `version` and `warned_at`                                            |
