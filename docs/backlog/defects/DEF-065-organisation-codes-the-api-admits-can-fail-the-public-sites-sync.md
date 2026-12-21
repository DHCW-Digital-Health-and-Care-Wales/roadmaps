# DEF-065: Organisation codes the API admits can fail the public site's sync

- **Status**: Proposed — add immutable `organisations.key`, rename `code` to optional
  bilingual `abbreviation` (with per-language displayed `en`/`cy` uniqueness), promote
  `short_name` to bilingual and refactor `apps/public-site` to `org.key` ahead of
  `CHO-134` (D1–D5)
- **Severity**: Low today, higher once organisations can be written — two organisations
  the API holds as different, such as `P&I` and `PI`, fail every API sync of the tenant,
  take-downs included; no route writes an organisation yet, so only a seed or the database
  can make them. Hard prerequisite of `STY-243`, sequenced ahead of `CHO-134` so v4
  `'lists'` snapshots freeze the final organisation shape once
- **Area**: API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-008, ADR-014, ADR-015, ADR-017
- **Delivered**: _(PR link in merge history)_

## Summary

The API holds an organisation's code unique within its tenant by `lower(btrim(code))`.
The public site's filter folds a code to lower-case letters and digits alone, and its
snapshot refuses two codes that fold to the same filter id, so it can tell every
organisation apart in a filter URL. `P&I` and `PI`, or `Cav-UHB` and `CAVUHB`, are two
organisations to the API and one to the site. Once both are named by published roadmaps,
every API sync fails closed and the deployed site stops updating, withdrawn content
included, until one code changes.

Because there is no production data yet, done refactors organisation identity cleanly
rather than adding cross-runtime Unicode folding indexes: every organisation gains an
immutable ASCII `key` (matching categories and roadmap slugs) that drives public-site
filter URLs, built-in grouping and snapshot references; `code` is replaced everywhere by
an optional bilingual `abbreviation` (free to hold Welsh characters, with equal English
and Welsh displayed uniqueness, and `null` for All Wales); and `shortName` is promoted to
bilingual English and Welsh in the same pass, aligning the 14 built-in NHS Wales
organisations and keeping Google Sheets mode working with zero spreadsheet changes.

## Reproduce

At commit `60940b9f` on the default branch:

1. In `apps/public-site`, run `scripts/roadmap-schema.test.ts`: its case "two roadmaps
   whose organisation codes make the same filter id" refuses `CAVUHB` beside `cav uhb`.
2. `apps/api/src/roadmaps_api/models.py`, `Organisation.__table_args__`: the index
   `uq_organisations_tenant_id_code_key` is on `lower(btrim(code))`, so `CAVUHB` and
   `Cav-UHB` are both admitted.

**Expected**: a code the API admits is one the public site can publish.
**Actual**: the two rules differ, and the site's is the stricter.

## Cause

Verified at `60940b9f`: the API's index (above) and `organisationId()` in
`apps/public-site/src/lib/organisations.ts`, held by `sameFilterId()` in
`apps/public-site/scripts/roadmap-schema.ts`. `apps/api/src/roadmaps_api/routes/lists.py`
has only `GET` routes for organisations, so nothing writes one outside the seed.

Re-verified at `263eb5cc2` across the full refactor seam:

- **API**: `apps/api/src/roadmaps_api/models.py` (`Organisation`),
  `migrations/versions/0008_organisations_and_tags.py`, `0015_site_reader_categories.sql`
  (`sign_off_lists_change_set_internal`, `record_lists_change_summary`),
  `repositories/snapshot_lists.py`, `services/public_read.py`, `routes/lists.py`,
  `routes/public_read.py`, `sheets_import/` (`lists.py`, `validate.py`, `writer.py`,
  `items.py`) and `apps/api/tools/seed/lists.py`.
- **Public site**: `apps/public-site/src/lib/` (`types.ts`, `organisations.ts`,
  `router.ts`, `roadmaps.ts`, `roadmap-data.ts`),
  `src/components/org-filter-disclosure.tsx`, `scripts/` (`roadmap-schema.ts`,
  `api-roadmaps.ts`, `sheet-lists.ts`, `parse-roadmap.ts`) and
  `e2e/fixtures/roadmaps.json`.
- **Editor**: `apps/editor/src/domain/roadmap/organisation.ts`,
  `infrastructure/google-sheets/` (`built-in-organisations.ts`, `roadmap-tab-parser.ts`,
  `google-sheets-roadmap-repository.ts`), `infrastructure/roadmaps-api/to-organisation.ts`,
  `features/roadmaps/` (`sort-organisations.ts`, `components/item-fields.tsx`,
  `dialogs/item-form.tsx`, `families/organisations-section.tsx`,
  `editing/unlisted-names.ts`, `editing/conflicts.ts`,
  `editing/conflict-review-dialog.tsx`) and `i18n/locales/` (`en.ts`, `cy.ts`).

## Acceptance criteria

### S1: The API refuses a code the public site could not tell apart

_(Superseded by D1 and S2 below — immutable `organisations.key` lets both `PI` and `P&I`
sync cleanly instead of refusing the pair.)_

**Given** a tenant with an organisation coded `PI`
**When** another organisation coded `P&I` is written for that tenant
**Then** the write is refused, and the public site's sync never meets the pair

### S2: Organisations carry an immutable ASCII `key`, and `apps/public-site` keys filter URLs, groups and snapshots on `key` (Sheets mode intact)

**Given** an upgraded PostgreSQL 18 database with the next upgrade-only Alembic migration
(`<= 32` chars for `alembic_version.version_num`; `downgrade()` raises `UpgradeOnlyError`
per `test_migrations.py`), `apps/api`, `packages/api-types` and `apps/public-site`
**When** organisations are seeded, imported, read through the public read API or synced
into `apps/public-site` (in API or Google Sheets mode)
**Then**:

- `public.organisations` gains `key text NOT NULL` with
  `UNIQUE (tenant_id, key)` (`uq_organisations_tenant_id_key`, reserved across active and
  retired rows per `ADR-015` Option 31), `key ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`
  (`key_format`, sharing `categories.key`'s pattern) and `char_length(key) <= 64`
  (`key_max_length`)
- The migration backfills any existing local/dev rows before setting `NOT NULL` via
  `regexp_replace(lower(code COLLATE "C"), '[^a-z0-9]', '', 'g')` (fallback
  `'organisation'`, appending `-2`, `-3`, … on tenant collision, handling lists triggers
  and forced RLS cleanly as in `0015`), so seeded built-in rows receive exact keys
  `national`, `abuhb`, `bcuhb`, `cavuhb`, `ctmuhb`, `hduhb`, `pthb`, `sbuhb`, `vunhst`,
  `wast`, `phw`, `heiw`, `dhcw`, `pi` (`pi`, never `p-i`)
- Privileges: `roadmaps_app` keeps table-level `SELECT, INSERT` (covering `key`) and
  column-scoped `UPDATE` **excluding `key`** (enforcing immutability);
  `roadmaps_site_reader` keeps its existing table-level `SELECT` on `organisations`;
  `roadmaps_history_definer` receives `GRANT SELECT (key)` on `public.organisations`;
  `test_schema_and_privileges.py` reflects the updated privilege tables
- `apps/api/tools/seed/lists.py`, `apps/api/src/roadmaps_api/sheets_import/lists.py` and
  `apps/public-site/scripts/sheet-lists.ts` set those 14 explicit keys, and
  `SnapshotListsRepository.organisations` orders deterministically by
  `(national DESC, key COLLATE "C", id)`
- `PublicOrganisationResponse` (`openapi-public.json`, `@roadmaps/api-types/public`)
  exposes `key: str` (tenant `RoadmapOrganisationResponse` leaves `key` out until
  `STY-242` Q4 settles whether tenant category and organisation reads expose `key`)
- In `apps/public-site`: `OrganisationRef` gains `key` (validated against `SLUG`, max 64
  chars); `item.organisations` stores organisation keys rather than codes; `?org=`,
  `BUILT_IN_GROUPS` and `organisationDirectory()` key off `org.key` so every live `?org=`
  bookmark stays valid; `organisationId()`, `sameFilterId()` and the empty-folded-code
  refine in `roadmap-schema.ts` are deleted and replaced by one shared cross-roadmap
  key-consistency check covering both `categories` and `organisations` (plus unique keys
  within each roadmap and every `item.organisations` key present in the roadmap's
  organisations); a unit test pins all 14 built-in keys to `BUILT_IN_GROUPS`; a regression
  test proves two organisations whose abbreviations fold alike (e.g. `PI` and `P&I`, with
  distinct keys) both named by published roadmaps sync cleanly through
  `ROADMAPS_SOURCE=api`, `?org=` tells them apart, and an unpublish still propagates
  (unique keys eliminate filter-ID collisions by construction; on future `STY-243` writes,
  `wire.REQUEST_TEXT` / `COLLAPSED_TEXT` (`text.trim`, matching JavaScript `trim()`) plus
  hard prerequisite `CHO-080`'s `wire.VISIBLE_TEXT` close PostgreSQL `btrim()`'s
  ASCII-space-only gap against `roadmap-schema.ts`'s `nonEmpty` check)
- Google Sheets mode stays working with zero changes to live Google Sheets:
  `sheet-lists.ts`, `sheets_import/lists.py` and
  `apps/editor/src/infrastructure/google-sheets/built-in-organisations.ts` retain an
  infrastructure-only sheet cell spelling (`sheetValue` / `sheet_code`, e.g. `"National"`,
  `"P&I"`, `"CAVUHB"`, per `ADR-002`) for matching sheet cells, quoting cell spellings in
  `parse-roadmap.ts` warnings, and writing cells back from the editor (`national` first,
  then by `sheetValue`); `apps/public-site/e2e/fixtures/roadmaps.json` and tests are
  updated so `scripts/ci/deploy-install-check.sh` passes

### S3: `organisations.code` becomes optional bilingual `abbreviation` with equal English and Welsh displayed uniqueness

**Given** the same upgrade-only migration, API responses, `apps/public-site` and
`apps/editor`
**When** organisations are stored, read and displayed in English and Welsh
**Then**:

- `public.organisations` drops `code` (`uq_organisations_tenant_id_code_key`,
  `code_non_blank`, `code_max_length`) and adds nullable `abbreviation_en` and
  `abbreviation_cy` (`text NULL`), reusing `_optional_bilingual_checks({"abbreviation": 32})`
  in `models.py` (`abbreviation_en IS NULL OR btrim(abbreviation_en) <> ''`,
  `abbreviation_cy IS NULL OR (abbreviation_en IS NOT NULL AND btrim(abbreviation_cy) <> '')`,
  each `<= 32` code points, full Unicode including Welsh diacritics)
- Existing local/dev rows backfill `abbreviation_en = NULL` where
  `lower(btrim(code)) = 'national'`, else `btrim(code)`, and `abbreviation_cy = NULL`
  before `code` is dropped
- Two partial unique indexes reserve displayed abbreviations across active and retired
  rows (`ADR-015` Option 31), treating Welsh equally with English (a single organisation
  may hold identical English and Welsh abbreviations or omit Welsh, while no two
  organisations in a tenant can display the same abbreviation on English or Welsh screens):
  - `uq_organisations_tenant_id_abbreviation_en_key`:
    `UNIQUE (tenant_id, lower(btrim(abbreviation_en))) WHERE abbreviation_en IS NOT NULL`
  - `uq_organisations_tenant_id_abbreviation_cy_key`:
    `UNIQUE (tenant_id, lower(btrim(coalesce(abbreviation_cy, abbreviation_en)))) WHERE abbreviation_en IS NOT NULL`
- `roadmaps_app` holds column-scoped `UPDATE` on `abbreviation_en` and `abbreviation_cy`
  (replacing `code`), and `roadmaps_history_definer` holds `SELECT (abbreviation_en, abbreviation_cy)`
- Wire and domain models: `RoadmapOrganisationResponse` and `PublicOrganisationResponse`
  expose `abbreviation: LocalisedTextResponse | None` (`{ en, cy } | null`, replacing
  `code`); `apps/public-site`'s `OrganisationRef` uses `abbreviation: nonEmpty.optional()`
  (`cy: ""` when absent, matching `outcome` and `phase` in `roadmap-schema.ts`);
  `apps/editor`'s `Organisation` uses `abbreviation: LocalisedText | null`
- All Wales (`key: "national"`) carries `abbreviation: null` everywhere (removing the
  Sheets-only `"National"` token from the domain); `org-filter-disclosure.tsx`,
  `OrganisationsSection` and `ItemForm` branch on whether an abbreviation is present
  (never on `o.national`) using `copywriter`-reviewed English and Welsh labels with and
  without parentheses
- Built-in Welsh abbreviations (`abbreviation_cy`) are populated in `tools/seed/lists.py`,
  `sheets_import/lists.py`, `sheet-lists.ts` and `built-in-organisations.ts` **only**
  where the PR cites an official Welsh-language NHS Wales source (e.g. `AaGIC` for HEIW
  and `IGDC` for DHCW once cited; `null` for All Wales and any body without an official
  citation), with every populated Welsh value flagged for `ADR-008`'s pre-launch fluent
  Welsh speaker review
- Sheets-only `RoadmapItem.unknownOrganisationCodes` and its `{{codes}}` i18n placeholder
  are renamed to `unknownOrganisations` / `{{entries}}`
- `ADR-008` `<option>` exception is honoured and recorded: HTML `<option>` elements
  (`org-filter-disclosure.tsx`) and editor option labels carry one `lang` attribute
  following the name/short name, while everywhere else in the editor uses `<ContentText>` /
  `content()` so English fallbacks on Welsh screens carry `lang="en"`

### S4: `organisations.short_name` becomes bilingual (`short_name_en`, `short_name_cy`) and unifies built-in NHS Wales names

**Given** the same upgrade-only migration, `sheets_import`, `apps/public-site` and
`apps/editor`
**When** organisation short names are stored, imported, read and rendered in English and
Welsh
**Then**:

- `public.organisations` replaces `short_name` with `short_name_en text NOT NULL`
  (`btrim(short_name_en) <> ''`, `char_length(short_name_en) <= 100`) and
  `short_name_cy text NULL` (`short_name_cy IS NULL OR btrim(short_name_cy) <> ''`,
  `char_length(short_name_cy) <= 100`), updating `roadmaps_app` `UPDATE` and
  `roadmaps_history_definer` `SELECT` column grants
- `RoadmapOrganisationResponse` and `PublicOrganisationResponse` expose
  `shortName: LocalisedTextResponse` (`{ en, cy }`), `sheets_import/writer.py` writes
  `short_name_cy` from `sheets_import/lists.py`, and
  `apps/public-site/scripts/api-roadmaps.ts` maps `localised(organisation.shortName)`
  instead of dropping Welsh to `""` (closing `EPC-028` / `STY-158` D5)
- `apps/editor` moves `Organisation.shortName` to `LocalisedText` and updates
  `to-organisation.ts`, `built-in-organisations.ts`, `sort-organisations.ts`
  (`shortNamesOf` returning language-aware entries sorted in the active interface
  language), `item-fields.tsx` (`content(shortName)`), `item-form.tsx` (per-name
  language-marked summary and bilingual labels), `conflicts.ts` /
  `conflict-review-dialog.tsx` (language-marked organisation descriptions),
  `unlisted-names.ts` (removing its `{ en: shortName, cy: "" }` shim) and tests
- The three built-in discrepancies across `tools/seed/lists.py`, `sheets_import/lists.py`,
  `sheet-lists.ts` and `built-in-organisations.ts` are unified:
  1. All Wales full name: `"All Wales (national)"` / `"Cymru gyfan (cenedlaethol)"`
     (removing `built-in-organisations.ts`'s obsolete comment and fixing Welsh editor
     screens showing English `"(National)"`).
  2. WAST short name: `"Welsh Ambulance Services"` / `"Gwasanaethau Ambiwlans Cymru"`.
  3. HEIW short name: `"HEIW"` / `"AaGIC"`, with `ItemForm` checkboxes omitting the
     parenthesised abbreviation whenever the displayed abbreviation matches the displayed
     short name (so English renders `"HEIW"` rather than `"HEIW (HEIW)"`, and Welsh
     renders `"AaGIC"` when `"AaGIC"` is cited as `abbreviation_cy`, or `"AaGIC (HEIW)"`
     if `abbreviation_cy` remains `NULL` and falls back to `"HEIW"`).

### S5: Pre-launch `'lists'` snapshot routine update ahead of `CHO-134`, contracts, ADRs, glossary and PR delivery stay in step

**Given** `DEF-065` landing ahead of `CHO-134` with zero production data
**When** `DEF-065` is delivered
**Then**:

- The migration replaces `sign_off_lists_change_set_internal` (keeping
  `schema_version = 3` for new pre-launch snapshots without rewriting any stored immutable
  `public.snapshots` rows, before `CHO-134` defines `schema_version = 4` once without
  `tags`) and `record_lists_change_summary`'s `organisations` allow-list (`key`,
  `abbreviation_en`, `abbreviation_cy`, `short_name_en`, `short_name_cy`, `name_en`,
  `name_cy`, `national`, `retired_at`), verified by real-PostgreSQL integration tests
  (`test_snapshots.py`, `test_lists_change_sets.py`, `test_public_read.py`,
  `test_sheets_import.py`, `test_schema_and_privileges.py`, `test_migrations.py`,
  `test_plpgsql_check.py`)
- The migration's module docstring and PR _Operations_ section record the owner-accepted
  pre-launch waiver of `ADR-017`'s N-1 migration-compatibility rule (dropping `code` and
  replacing `short_name` in one revision rather than expand/contract, because no
  production service or data exists yet and hosted `dev` is fake-data-only) together with
  the required deploy order (migrate and deploy the API before building or syncing
  `apps/public-site` with `ROADMAPS_SOURCE=api`)
- `pnpm api:contract` regenerates `openapi.json`, `openapi-public.json` and
  `@roadmaps/api-types` with zero drift
- Delivery updates:
  - `ADR-008` (record the single-`lang` `<option>` exception for `org-filter-disclosure.tsx`
    and editor option labels);
  - `ADR-014` (replace `code` and English-only `shortName` with immutable `key`, optional
    bilingual `abbreviation`, bilingual `shortName` and interface-language sorting);
  - `ADR-015` (immutable `organisations.key` beside `categories.key`, optional bilingual
    `abbreviation` with `en` and `coalesce(cy, en)` uniqueness across active and retired
    rows, bilingual `short_name`, updated `'lists'` organisation snapshot/summary columns,
    and the pre-launch two-shape v3 exception matching `CHO-134`'s v4-only rule);
  - `ADR-017` (`_STY-157 amendments_`: `organisation.code` → `organisation.key`, plus the
    single-revision pre-launch destructive-migration waiver noting rollback past this
    revision is unavailable);
  - `docs/GLOSSARY.md` (**Organisation**: full name, short name, optional abbreviation,
    immutable `key`; _Avoid_: `code`, since ODS codes are distinct);
  - `docs/operations/replacing-google-sheets.md` (`listOrganisations` fields and
    `unknownOrganisationCodes` → `unknownOrganisations`);
  - `apps/public-site/README.md` (document `<slug>/roadmap.json`'s `key` and
    `abbreviation` contract and remove the Welsh short-name limitation note).
- The PR states all shared data-source contract changes (`PublicOrganisationResponse`,
  `RoadmapOrganisationResponse`, `<slug>/roadmap.json`, `'lists'` snapshot organisation
  entries; `README.md`, _What the editor writes_), publishes before/after UI screenshots
  for the updated editor/public-site organisation labels, and structures the single PR as
  three logical commits: (1) `organisations.key` + `apps/public-site` identity, (2) `code`
  → optional bilingual `abbreviation`, (3) bilingual `short_name` + built-in alignment

## Open questions _(answered: see Decisions)_

None.

## Decisions

- **D1** (owner, 2026-12-20, grilling R1 #1a, with Opus): Add an immutable ASCII
  `organisations.key` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, `<= 64`, `UNIQUE (tenant_id, key)`
  across active and retired rows, mirroring `categories.key` and `roadmaps.slug`) and
  refactor `apps/public-site` to key `?org=` URLs, `BUILT_IN_GROUPS` and
  `item.organisations` on `org.key` rather than folding `code`. Chosen after confirming
  there is no production data (so clean refactoring is preferred over status quo) and
  probing PostgreSQL 18.7 (Unicode 16.0) vs Python 3.15 / Node 22 (Unicode 17.0), which
  confirmed a cross-runtime NFKD divergence (`U+A7F1`) plus permanent major-upgrade
  `REINDEX` risk on `normalize(…, NFKD)` indexes. This **supersedes S1's original
  mechanism** (refusing `P&I` beside `PI` by code folding): every distinct API
  organisation now holds a unique `key` and syncs cleanly by construction, closing
  `STY-243` Q4 (empty folded code) and `STY-246` Q4 (bookmark/regrouping warning) as moot.
  Explicit built-in keys (`national`, `abuhb`, …, `pi`) preserve live `?org=` bookmarks
  and `BUILT_IN_GROUPS`; Google Sheets adapters hold sheet cell spellings (`sheetValue` /
  `sheet_code`) inside infrastructure (`ADR-002`) so live spreadsheets need zero changes.
  Future `POST /organisations` (`STY-243`) derives `key` once per `STY-243` Q2 (paired
  with `STY-242` Q1 to settle source-field order, separator folding, empty-derivation
  fallback, 64-char suffix truncation and built-in key collisions together), and tenant
  `GET /organisations` exposes `key` only if `STY-242` Q4 exposes category `key`.
- **D2** (owner, 2026-12-20 & 2026-12-21, grilling R1 #2a, R2 #1a & #2b, R3 #1a & #3a,
  with Opus): Rename `organisations.code` everywhere to optional bilingual `abbreviation`
  (`abbreviation_en`, `abbreviation_cy` via `_optional_bilingual_checks({"abbreviation": 32})`,
  full Unicode including Welsh diacritics, wire `{ en, cy } | null` in API and
  `nonEmpty.optional()` in `apps/public-site`), treating Welsh equally with English.
  Enforce per-language displayed uniqueness across active and retired rows via
  `uq_organisations_tenant_id_abbreviation_en_key` (`lower(btrim(abbreviation_en))`) and
  `uq_organisations_tenant_id_abbreviation_cy_key`
  (`lower(btrim(coalesce(abbreviation_cy, abbreviation_en)))`), both partial on
  `WHERE abbreviation_en IS NOT NULL`: a single organisation may freely share the same
  English and Welsh abbreviation or omit Welsh, while no two organisations can display
  the same abbreviation on English or Welsh screens (mapping both indexes in `STY-243` to
  one `409 organisation.abbreviation_taken`, with optional
  `params: { language: "en" | "cy" }` if `STY-246` targets the specific input). Set All
  Wales `abbreviation: null` (branching UI labels on abbreviation presence rather than
  `national`), rename `unknownOrganisationCodes` → `unknownOrganisations`, populate
  built-in `abbreviation_cy` **only** from cited official Welsh-language NHS Wales sources
  (flagged for `ADR-008` pre-launch fluent speaker review), record the single-`lang`
  `<option>` `ADR-008` exception, apply `CHO-080` `wire.VISIBLE_TEXT` to
  `abbreviation.{en,cy}` and `shortName.{en,cy}` on `STY-243` writes, and flip `STY-243`
  Q1's recommendation to editable `abbreviation` since immutable `key` protects bookmarks
  and grouping.
- **D3** (owner, 2026-12-21, grilling R3 #2a, with Opus): Promote `organisations.short_name`
  to bilingual (`short_name_en text NOT NULL`, `short_name_cy text NULL`, wire
  `shortName: { en, cy }`) in the same migration and PR so `0015`-era snapshot/summary
  routines and OpenAPI change once and every display field on `Organisation` is uniformly
  bilingual — wiring `sheets_import/writer.py`, `apps/public-site/scripts/api-roadmaps.ts`
  (closing `EPC-028` / `STY-158` D5) and `apps/editor`, unifying the three built-in
  discrepancies (All Wales full name `"All Wales (national)"` /
  `"Cymru gyfan (cenedlaethol)"`, WAST short name `"Welsh Ambulance Services"` /
  `"Gwasanaethau Ambiwlans Cymru"`, HEIW short name `"HEIW"` / `"AaGIC"`), and suppressing
  duplicate parenthesised abbreviations in `ItemForm` checkboxes when displayed
  abbreviation equals displayed short name.
- **D4** (owner, 2026-12-20 & 2026-12-21, grilling R1 #3a, R2 #3a, R3 #2a, with Opus):
  Deliver D1–D3 as **one three-commit `DEF-065` PR** sequenced **ahead of `CHO-134`**,
  accepting a pre-launch single-revision destructive migration waiver of `ADR-017`'s N-1
  compatibility rule (dropping `code` and replacing `short_name` directly since no
  production service or data exists, migrating/deploying the API before syncing the public
  site) and updating `sign_off_lists_change_set_internal` at `schema_version = 3` without
  rewriting stored `public.snapshots` rows so `CHO-134` freezes `schema_version = 4` once
  with zero throwaway v5 bump; update `ADR-008`, `ADR-014`, `ADR-015`, `ADR-017`,
  `docs/GLOSSARY.md`, `docs/operations/replacing-google-sheets.md` and
  `apps/public-site/README.md` on delivery.
- **D5** (owner, 2026-12-21, grilling R3, with Opus): Expand the shared-lists UX prototype
  (`shared-lists-ux-analysis`) to design an intuitive bilingual English/Welsh editing
  pattern for Organisations' three bilingual pairs (`Full name`, `Short name`, optional
  `Abbreviation`) alongside Families and Categories, and file
  [CHO-141](../chores/CHO-141-enforce-welsh-displayed-name-uniqueness-across-tenant-lists.md)
  (`Needs grilling`, `EPC-026`) for the parallel `coalesce(name_cy, name_en)` Welsh
  displayed-name uniqueness gap across all four tenant lists. NFC/NFD composed-vs-decomposed
  accent normalisation and collation-sensitive `lower()` on non-ASCII text remain
  pre-existing repo-wide concerns outside `DEF-065`.
- **D6** (owner, 2026-12-21, settled by `STY-242` D6–D7 & `STY-243` D8): Resolves the two
  open conditionals noted in S2 and D1 — tenant `GET /organisations`
  (`RoadmapOrganisationResponse`) keeps `key` hidden (`STY-242` D6), and future
  `POST /organisations` (`STY-243`) derives `key` using the shared accent-folding slug
  helper (`abbreviation.en` → `shortName.en` → `name.en`, fallback `'organisation'`,
  54-char base truncation, `-2`/`-3` suffixes, no built-in key reservation in `apps/api`;
  `STY-243` D8). Changes: S2.
- **D7** (owner, 2026-12-21, `STY-243` grilling R1 #2a & D10, with Opus): Aligns two
  `STY-243` contract details — (1) refines S2's forward reference so `STY-243` applies
  `COLLAPSED_TEXT` (plus `wire.VISIBLE_TEXT`) uniformly across `name`, `shortName` and
  `abbreviation` (`PATCH` `.base` stays trimmed-only via `REQUEST_TEXT`); (2) in S3's
  migration, create `uq_organisations_tenant_id_abbreviation_en_key` **before**
  `uq_organisations_tenant_id_abbreviation_cy_key` so PostgreSQL's OID index-walk order
  reports `en` first on dual-index collisions such as `{ en: "HEIW", cy: null }` against
  `{ en: "HEIW", cy: null }` (`STY-246` D8 keeps UI focus resilient to any future
  `REINDEX CONCURRENTLY` OID swap). Changes: S2, S3.
