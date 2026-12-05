# STY-136: Deterministic roadmap item seed factories and seeded items

- **Status**: Proposed — grilled with owner (2026-12-05, rounds 1–2, with Opus); awaits
  `STY-135`
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-135](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) (hard, Done)
- **Binding ADRs**: ADR-011, ADR-014, ADR-015 §History, §STY-135 to STY-138 amendments; ADR-017 §Tests
- **Suggested model**: Sonnet — seed factories, compact bilingual fixture data and determinism tests over `STY-135`'s schema

## Summary

Extends the deterministic local seeder with reusable factories for roadmap items, item-tag links and item-organisation links, and seeds a compact, realistic set of ~15 bilingual items across `dhcw` and `cwm-aur` roadmaps. Every seeded item carries a deterministic UUIDv7, placement, contiguous `1..n` position, nested bilingual details (including an item whose Welsh outline has a different line count), bilingual tags and NHS Wales organisations, recorded inside each roadmap's `'import'` and `'save'` change sets and v2 snapshots so repeated seed runs produce byte-identical data for local development and full-stack E2E tests.

## Scope

Deterministic seed factories (`tools/seed/factories.py`) and test helpers (`tests/seeding.py`) for `RoadmapItem`, `ItemTag` and `ItemOrganisation`, seeded item definitions (`tools/seed/roadmaps.py` and `tools/seed/seeder.py`), and determinism/RLS proofs in `tests/integration/test_seed.py`. No schema changes (`STY-135`), no HTTP routes (`STY-137`) and no editor changes (`STY-138`).

## Acceptance criteria

### S1: Reusable ORM seed factories and database test helpers for items and links

**Given** a PostgreSQL 18 database migrated through `STY-135`
**When** tests or the seeder create items and links inside an open `'roadmap'` change set
**Then**:

- `tools/seed/factories.py` provides `RoadmapItemInput`, `create_roadmap_item`, `ItemTagInput`, `create_item_tag`, `ItemOrganisationInput` and `create_item_organisation` accepting deterministic UUIDv7 IDs and timestamps
- `tests/seeding.py` provides matching concise test helpers (`roadmap_item`, `item_tag`, `item_organisation`) so API integration tests in `STY-137` and later stories never construct raw item rows by hand (`CHO-055`)
- `_TenantListIds` in `tools/seed/seeder.py` returns the tenant's seeded `organisations` (keyed by `code`) and `tags` (keyed by `name_en`) beside `families` and `categories` so seeded items link directly to the tenant's deterministic list IDs

### S2: Compact deterministic bilingual seeded items across `dhcw` and `cwm-aur` (R1 Q4a, R2 Q1a, Q2a)

**Given** a local PostgreSQL 18 database
**When** a developer runs `pnpm api:seed`
**Then** the seeder populates ~15 realistic bilingual items inside the existing `'import'` and `'save'` roadmap change sets (keeping all list entries active-only per `STY-130` D4):

- `dhcw / nhs-wales-app` (published, assigned to Lowri & Nia): 7–8 items spanning **all six placements** (`recently-delivered`, `now`, `next`, `later`, `delivered-this-year`, `not-doing`), with at least 2 items in `now` (positions `1, 2…`), covering:
  - nested bilingual details across levels `0`, `1` and `2`, including: (i) matching English and Welsh outlines, (ii) an item whose Welsh outline has a **different line count** from its English outline (proving independent per-language outlines), and (iii) an English-only details item (`details_cy IS NULL`)
  - multiple bilingual tags inserted out of alphabetical order (proving `STY-137`'s alphabetical sort and `hasWelshTags: false`)
  - both `All Wales` (`national = true`) and local NHS Wales organisations (e.g. `CAVUHB`, `SBUHB`, `BCUHB`)
  - both minimal (title + placement only) and rich items, including a description longer than three lines for card truncation
- `dhcw / welsh-nursing-care-record` (published, unassigned to Lowri): 2 items so an unassigned Product Lead can view a populated read-only roadmap in `STY-139`
- `dhcw / choose-pharmacy` (unpublished, assigned to Lowri, existing revision-2 `'save'` change set): 2 items, with one added or updated inside the revision-2 `'save'` change set so the seed exercises v2 snapshot item diffs across revisions 1 and 2
- `dhcw / national-data-resource` (unpublished, unassigned): **0 items** (explicit empty roadmap); the remaining two seeded `dhcw` roadmaps (`welsh-clinical-portal`, `laboratory-information-network`) also stay at **0 items** so the seed stays compact (~15 items total)
- `dhcw / welsh-patient-administration` (retired): 1 item (so retired-roadmap visibility tests in `STY-137` have real item data)
- `cwm-aur / district-nursing` (published, assigned to `cwm_aur_product_lead`): 2–3 bilingual items linked to `cwm-aur`'s own tags and organisations (cross-tenant isolation); `cwm-aur / theatre-scheduling`, `cwm-aur / community-mental-health` and retired `cwm-aur / paper-referrals`: **0 items**

### S3: Determinism, v2 snapshot integrity and RLS isolation proofs (R1 Q4a)

**Given** `apps/api/tests/integration/test_seed.py`
**When** `seed_database` runs twice with the same seed and fixed clock, and once with an alternate seed
**Then**:

- `ALL_SEEDED_MODELS` and `_snapshot_database` include `RoadmapItem`, `ItemTag` and `ItemOrganisation`
- Repeated runs with the same seed produce byte-identical UUIDv7 IDs, placements, positions, details, tag links, organisation links, `change_sets`, `change_summaries` and `schema_version = 2` `'roadmap'` `snapshots` (including `choose-pharmacy`'s revision-1 and revision-2 v2 snapshots)
- Every seeded row satisfies `roadmaps_app` forced-RLS isolation across `dhcw` and `cwm-aur`

## Tests

- Real-PostgreSQL tests in `apps/api/tests/integration/test_seed.py` proving seeded item counts/coverage, determinism across repeated runs, revision-1 vs revision-2 v2 snapshot item contents on `choose-pharmacy`, and cross-tenant RLS isolation.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): keep item seeding in its own story after `STY-135` to keep each PR small and reviewable.
- **D2** (owner, 2026-12-05, grilling R1 Q4a & R2 Q1a, with Opus): seed ~15 compact bilingual items across `dhcw` (`nhs-wales-app`, `welsh-nursing-care-record`, `choose-pharmacy`, retired `welsh-patient-administration`, keeping `national-data-resource` empty) and `cwm-aur` (`district-nursing`, keeping `theatre-scheduling` empty), including a different-line-count Welsh details item and bilingual tags inserted out of alphabetical order, with deterministic UUIDv7 IDs only (no `public_id`).

## Starting point

- Audited at `37bbd72e`:
  - `apps/api/tools/seed/seeder.py:_seed_tenant_lists` currently stores only `families` and `categories` in `_TenantListIds`; extend `_TenantListIds` to capture `organisations` (by `code`) and `tags` (by `name_en`) returned by `create_organisation` and `create_tag`.
  - `_seed_tenant_roadmaps` imports each roadmap in its own `system_roadmap_change_set`, assigns leads, runs `spec.saves` (`choose-pharmacy` rev-2 `save`), then retires `spec.retired_slug`. Insert initial items inside each roadmap's `'import'` change set and `choose-pharmacy`'s follow-on item edit/add inside its `'save'` change set so every change set's v2 snapshot captures exact item state.

## Out of scope

- Seeding retired tags or retired organisations in the default seed (`STY-130` D4 keeps the default seed's lists active-only; API integration tests create retired list links via factories).
- HTTP routes (`STY-137`) and editor E2E specs (`STY-138`, `STY-139`).
