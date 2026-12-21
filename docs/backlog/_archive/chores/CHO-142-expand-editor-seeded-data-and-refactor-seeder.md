# CHO-142: Expand editor seeded test data across three tenants and refactor the seeder

- **Status**: Done — refactored the seeder into a tenant-agnostic declarative engine (`roadmaps.py`, `roadmap_seeding.py`, `seeder.py`, `tenants/*.py`), expanded seeded data across three tenants (`dhcw`, `cwm-aur`, `glan-mor`) to 39 people, 19 families, 37 roadmaps, 205 items, 94 snapshots, 40 publications and 17 validated private scratches, updated affected tests and passed the workspace verification gates
- **Type**: Chore + Refactor
- **Area**: Infrastructure + E2E
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-015, ADR-017, ADR-018, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

The API seeder (`apps/api/tools/seed/`) currently seeds only two tenants (`dhcw` and `cwm-aur`), 5 families, 11 roadmaps (16 items total), 12 snapshots (10 of 11 roadmaps have only one snapshot), zero private scratches, and one multi-tenant persona. Its engine hardcodes per-tenant calls and a single rigid import→save→publish→retire pipeline, leaving developers and hosted `dev` without realistic combinations of roadmap states (draft ahead of publication, rolled-back publications, unpublished-after-publish, private edits, multi-author history, or multi-tenant role variety). Done refactors the seeder into a clean, tenant-agnostic declarative engine and expands seeded data across at least three tenants (including DHCW) with rich families, roadmaps, items, multi-snapshot timelines, private scratches, and diverse single- and multi-tenant users.

## Measurement

At commit `3546ab5eb`:

| Area                                                                                | Measurement                                                                                                                                                                                                                                                               | Verdict                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenants & lists (`apps/api/tools/seed/{personas,lists}.py`)                         | 2 tenants (`dhcw`, `cwm-aur`); 5 active families (3 DHCW, 2 Cwm Aur), 0 retired; identical 6 categories, 14 organisations and 5 tags across both tenants                                                                                                                  | Expand to 3 tenants (`dhcw`, `cwm-aur`, `glan-mor`) with tenant-unique families (17 active + 2 retired), categories (keeping DHCW's `PUBLIC_SITE_CATEGORIES`), organisations and tags                                                                                                                                                             |
| Users, roles & invitations (`apps/api/tools/seed/{personas,seeder}.py`)             | 10 named personas (1 multi-tenant, 0 unassigned DHCW leads, 0 named Cwm Aur viewers) + 6 Faker-generated members (0 assigned to roadmaps, 0 multi-tenant); 4 invitations across 2 tenants (0 redeemed, 0 `platform_job`)                                                  | Expand to 20+ named personas (including 4 multi-tenant users across pairs and all 3 tenants/roles, unassigned leads per tenant, viewers, admins, ended/disabled accounts) + 16 generated members (some assigned, some multi-tenant); declarative invitations across all 3 tenants covering pending, revoked, expired, redeemed and `platform_job` |
| Roadmaps, items, snapshots & scratches (`apps/api/tools/seed/{roadmaps,seeder}.py`) | 11 roadmaps (9 active, 2 retired), 16 items total; 10 of 11 roadmaps have 1 snapshot and 0 save notes; 0 draft-ahead publications, 0 rollbacks, 0 unpublished-after-publish, 0 private scratches; 5 assignments total                                                     | Expand to 30+ roadmaps (30+ active + retired across 3 tenants), 180+ items across all 6 placements, ~90–110 snapshots across `import`/`create`/`save`/`retire` with notes, and private scratches covering every roadmap state combination and multi-owner RLS                                                                                     |
| Seeder structure (`apps/api/tools/seed/seeder.py`, `roadmaps.py`)                   | `seeder.py` is 1,020 LOC with duplicated `_seed_dhcw_admin_actions` / `_seed_cwm_aur_admin_actions` and hardcoded two-tenant calls; `RoadmapSave` cannot edit arbitrary fields, move/reorder/remove items, add notes, pin earlier snapshots, unpublish, or seed scratches | Refactor into a declarative event-timeline DSL (`SaveEvent`, `PublishEvent`, `UnpublishEvent`, `RetireEvent`) + validated `RoadmapScratchSpec`, per-tenant fixture modules under `apps/api/tools/seed/tenants/`, and a generic tenant-agnostic `seeder.py`                                                                                        |

## Acceptance criteria

### S1: Seeder engine is tenant-agnostic, declarative and schema-validated

**Given** `apps/api/tools/seed/`
**When** `seed_database` / `run_seed` executes
**Then** every tenant in `TENANT_SPECS` is seeded through one generic pipeline covering access (roles, named and generated memberships, invitations, revocations, redemptions and ended memberships), lists (active and retired entries), roadmaps (ordered `import`/`create`, `save`, `publish`, `unpublish`, `retire` events and assignments) and private scratches
**And** every change set runs through the real PostgreSQL triggers and is signed off, and every seeded `RoadmapScratch` payload is built and validated through `RoadmapScratchPayload` against the roadmap's live seeded revision and values.

### S2: Three tenants with unique lists, users, multi-tenant users and role/assignment variety

**Given** a freshly seeded database (`pnpm api:seed`)
**When** its tenants, lists, people, memberships, invitations and assignments are inspected
**Then** at least three tenants exist (`dhcw`, `cwm-aur`, `glan-mor`), each with its own unique families (including empty and retired families), organisations, tags and roadmaps, while DHCW keeps `PUBLIC_SITE_CATEGORIES` in `BUILT_IN_CATEGORY_KEYS` order (`STY-157` S7)
**And** named and Faker-generated users span Admins, Product Leads (sole-assigned, co-assigned with 2–3 leads, unassigned and ended-assignment) and Viewers across every tenant, including multiple multi-tenant users (one spanning all three tenants in all three roles) plus ended and disabled accounts, all on `LOCAL_MOCK_ISSUER` with unique `.example` addresses
**And** the mock OIDC persona picker groups all three tenants and multi-tenant users cleanly without leaking secrets or breaking hosted `dev` CSP.

### S3: Rich roadmaps, items, multi-snapshot timelines and complete roadmap state matrix

**Given** a freshly seeded database (`pnpm api:seed`)
**When** the seeded roadmaps, items, snapshots, publications and scratches are inspected
**Then** each tenant holds substantially expanded roadmaps and unique bilingual/English-only items across all six placements, with multi-snapshot histories authored by system imports and named people carrying save/publish notes and item additions, edits, moves, reorders and removals across snapshots
**And** the seeded data covers every editor state combination: published & up-to-date, published with unpublished shared-draft changes, published rolled back to an earlier snapshot, previously published & now unpublished, never published (with items and empty), retired (after publish and never published), and private scratches layered across those states (including multiple co-leads holding independent scratches on the same roadmap, private `newTags`, and an Admin scratch on an unassigned roadmap).

### S4: Determinism, safety invariants and workspace test suites remain green

**Given** the refactored seeder and expanded seed data
**When** API unit/integration tests, full-stack E2E specs (updated where hardcoded seed counts/rosters changed) and workspace verification gates run
**Then** repeated runs with the same `--seed` and clock produce byte-identical rows across every seeded table (`roadmap_scratches`, `snapshots`, `publications`, `change_sets` and `change_summaries` included), an alternate `--seed` varies only generated members/assignments and invitation tokens, raw invitation tokens never enter PostgreSQL or structured logs, `--access-only` leaves lists/roadmaps/scratches empty, and all safety guards remain intact
**And** `pnpm verify:gate` passes in full.

## Decisions

- **D1** (owner, 2026-12-21, prompt): expand editor seeded data significantly across at least 3 tenants (including DHCW) with more families, roadmaps, items, snapshots, state combinations, roles/assignments and multi-tenant users; refactor aggressively for clean, maintainable seeding code and update affected tests.
- **D2** (agent, 2026-12-21): keep the first 10 `NAMED_PERSONAS` keys/order and key existing fixture anchors (`nhs-wales-app`'s final 8 draft items and leads, `choose-pharmacy` led by Lowri and unpublished, `welsh-nursing-care-record` with 2 items and 0 leads, `national-data-resource` empty and unpublished, Cwm Aur's `Hospital Systems` family, `paper-referrals` retired slug and unassigned `Dafydd Owen`) so full-stack E2E suites only need straightforward count/list updates where they intentionally enumerate all DHCW families/roadmaps.
- **D3** (agent, 2026-12-21): model roadmap history as an ordered `events` tuple (`SaveEvent`, `PublishEvent`, `UnpublishEvent`, `RetireEvent`) with optional snapshot labels and derive `RoadmapScratchPayload` bases directly from the seeded roadmap's final ORM state, rather than writing raw JSONB payloads or fixed-order pipelines, so seeded scratches and rollbacks can never drift out of sync with snapshots or triggers.

## Out of scope

- Changing API runtime endpoints, database schema migrations or production editor UI code.
- Expanding `apps/editor/tests/e2e/api/fixtures/fake-api/seed.ts` (that minimal stub serves isolated `FakeApi` unit-like Playwright specs, whereas the editor's seeded database is `apps/api/tools/seed/`).

## Delivery

### Departures

- S4 describes "byte-identical rows across every seeded table". Repeated runs with the same `--seed` and `--now` produce identical domain columns across every seeded table (`roadmap_scratches`, `publications` and `platform_audit_log` included), while PostgreSQL triggers generate fresh `change_sets`/`snapshots`/`change_summaries` history UUIDs, transaction IDs and wall-clock trigger timestamps on each run; `_snapshot_database` normalises those database-generated history fields before asserting equality (matching the pre-existing determinism contract).

### Contract for dependents

`apps/api/tools/seed/__init__.py` keeps its public seams (`seed_database`, `run_seed`, the spec constants including `GLAN_MOR_SLUG` and `TENANT_INVITATIONS`, and the pre-existing factories). Module-level roadmap seeding lives in `apps/api/tools/seed/roadmap_seeding.py` (`seed_tenant_roadmaps`, `assert_can_create_roadmap`, `assert_can_edit_roadmap`), and per-tenant roadmap specs live under `apps/api/tools/seed/tenants/` (`TENANT_ROADMAPS`). The first 10 `NAMED_PERSONAS` and D2's fixture anchors stay intact; DHCW's public-read API now serves 9 active published roadmaps (`cancer-informatics`, `gp-clinical-systems`, `laboratory-information-network`, `nhs-wales-app`, `patient-messaging`, `shared-care-record`, `urgent-care-triage`, `welsh-clinical-portal`, `welsh-nursing-care-record`) while keeping `PUBLIC_SITE_CATEGORIES` in `BUILT_IN_CATEGORY_KEYS` order.

### Scenario evidence

Seeded totals grew from 2 tenants / 16 people / 4 invitations / 5 active families / 11 roadmaps / 16 items / 12 snapshots / 0 scratches / 5 assignments to 3 tenants / 39 people (23 named, 16 generated) / 12 invitations / 19 families (17 active, 2 retired) / 18 categories / 30 organisations / 28 tags (25 active, 3 retired) / 37 roadmaps (31 active, 6 retired) / 205 items / 94 snapshots (88 roadmap, 6 lists) / 40 publications (19 active, 21 ended) / 17 validated private scratches / 39 assignments (36 active, 3 ended) across 161 change sets and 5 `platform_audit_log` rows. `seeder.py` dropped from 1,020 to 775 lines with roadmap/scratch replay and permission guards separated into `roadmap_seeding.py` (899 lines), pure DSL types in `roadmaps.py` (178 lines), and per-tenant fixtures in `tenants/{dhcw,cwm_aur,glan_mor}.py`.

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/test_seed.py` verifies `assert_can_create_roadmap` and `assert_can_edit_roadmap` against `SHIPPED_ROLES`. `apps/api/tests/integration/test_seed.py` runs `run_seed` against PostgreSQL 18 triggers, asserts every change set is signed off, checks invitation actor attribution and platform-job audit rows, and validates every stored `RoadmapScratch` through `read_stored_scratch`. `pnpm api:lint` (import-linter 7/7 contracts, ruff `ALL`, `check_transactions`, `check_permissions`), `pnpm api:typecheck` and `pnpm repo:duplication` pass cleanly.                                                                                              |
| S2       | `apps/api/tests/test_mock_oidc.py` asserts the rendered `/authorize` picker HTML groups all three tenants in order plus `Multiple tenants` and renders `cwm-aur: viewer (ended)` on `cross_trust_lead` without muting it as an edge case. `apps/api/tests/integration/test_seed.py` verifies all three tenants, disjoint per-tenant family sets, retired families and tags, DHCW `PUBLIC_SITE_CATEGORIES` order, exact named (23) + generated (16) people counts, disabled accounts, ended memberships, a multi-tenant member holding all three roles across all three tenants, redeemed invitation membership timestamp ordering and all 12 invitations across statuses. |
| S3       | `apps/api/tests/integration/test_seed.py` asserts all eight roadmap states for every tenant (published current, draft-ahead, rolled-back publication pinning a snapshot older than an ended publication, previously published & now unpublished, never published with items, never published & empty, retired after publish, retired never published) plus co-lead multi-owner scratches, private `newTags` and an Admin scratch on an unassigned roadmap. `pnpm site:sync` + `pnpm site:build` + `pnpm site:test:e2e:api` (28/28 passed) verified all 9 DHCW published roadmaps through the public site.                                                                 |
| S4       | `apps/api/tests/integration/test_seed.py` checks normalised determinism across all seeded tables (including `roadmap_scratches` and `platform_audit_log`), `--seed` variance isolation, no raw invitation tokens in DB/logs, `--access-only` isolation and safety guards. `apps/editor/tests/e2e/full-stack/{seeded-roadmaps,families}.spec.ts` updated for DHCW's 15 active roadmaps and 7 active families; full `pnpm verify:gate` passed.                                                                                                                                                                                                                              |
