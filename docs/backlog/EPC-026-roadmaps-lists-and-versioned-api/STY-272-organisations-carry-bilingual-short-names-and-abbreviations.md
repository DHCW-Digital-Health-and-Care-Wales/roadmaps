# STY-272: Organisations carry bilingual short names and optional bilingual abbreviations

- **Status**: Proposed — split from `DEF-065` S3–S5 (owner, 2026-12-24); `DEF-065` is
  done, so it can start; lands ahead of `CHO-134`
- **Type**: Feature + Refactor + Copy + Docs
- **Area**: API + Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E + Docs
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [DEF-065](../_archive/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)
  (hard, Done — immutable `organisations.key` carries the public site's identity before
  `code` goes)
- **Binding ADRs**: ADR-002, ADR-008, ADR-014, ADR-015, ADR-017
- **Delivered**: _(PR link in merge history)_

## Summary

Replaces an organisation's single `code` with an optional abbreviation in English and
Welsh, and gives its short name a Welsh version, so the editor and the public site show
Welsh readers the Welsh forms. All Wales has no abbreviation, and the 14 built-in NHS Wales
organisations read the same in the API, the editor and the public site. Google Sheets mode
keeps working with no spreadsheet changes. No one can add or change an organisation yet:
that is `STY-243` and the editor stories after it.

## Scope

One upgrade-only migration on `organisations` (columns, indexes, grants and the `'lists'`
snapshot and summary routines), the seeder and `sheets_import`, both OpenAPI contracts, and
the organisation models, labels and sorting of `apps/editor` and `apps/public-site`.
`DEF-065`'s _Cause_ lists the seam across all three apps.

## Acceptance criteria

### S2: Google Sheets mode keeps its cell spellings once `code` goes (DEF-065 S2's last bullet)

**Given** `code` replaced by `abbreviation` and `shortName` made bilingual
**When** organisations are read from or written to Google Sheets
**Then**:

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

### S5: Contracts, snapshots, ADRs, glossary and delivery stay in step (DEF-065 S5, for these columns)

**Given** `DEF-065`'s `organisations.key` in place, `CHO-134` not yet landed, and zero
production data
**When** this story is delivered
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
  - `ADR-014` (replace `code` and English-only `shortName` with optional bilingual
    `abbreviation`, bilingual `shortName` and interface-language sorting);
  - `ADR-015` (optional bilingual `abbreviation` with `en` and `coalesce(cy, en)`
    uniqueness across active and retired rows, bilingual `short_name`, updated `'lists'`
    organisation snapshot/summary columns, and the pre-launch v3 exception matching
    `CHO-134`'s v4-only rule);
  - `ADR-017` (the single-revision pre-launch destructive-migration waiver, noting
    rollback past this revision is unavailable);
  - `docs/GLOSSARY.md` (**Organisation**: full name, short name and optional abbreviation;
    _Avoid_: `code`, since ODS codes are distinct);
  - `docs/operations/replacing-google-sheets.md` (`listOrganisations` fields and
    `unknownOrganisationCodes` → `unknownOrganisations`);
  - `apps/public-site/README.md` (document `<slug>/roadmap.json`'s `abbreviation` contract
    and remove the Welsh short-name limitation note).
- The PR states all shared data-source contract changes (`PublicOrganisationResponse`,
  `RoadmapOrganisationResponse`, `<slug>/roadmap.json`, `'lists'` snapshot organisation
  entries; `README.md`, _What the editor writes_) and publishes before/after UI screenshots
  for the updated editor/public-site organisation labels

## Decisions

- **D1** (owner, 2026-12-24, refine-sizing 1a): move `DEF-065` S3 and S4 verbatim into this
  story, so organisation identity is reviewed and shipped before every label changes.
  Scenarios keep their `DEF-065` numbers: S2 is the Google Sheets bullet that only finishes
  once `code` goes, and S5 holds the parts of `DEF-065` S5 that apply to these columns.
- **D2** (owner, 2026-12-24, refine-sizing 1a): these `DEF-065` decisions are built here:
  D2, D3, D7 (2) (create the `en` abbreviation index before `cy`) and D4's pre-launch
  `ADR-017` waiver. D5 (settled in `shared-lists-ux-analysis`, with `CHO-141` filed) needs no
  work.
- **D3** (agent, 2026-12-24): the snapshot routine and the OpenAPI contracts change in
  `DEF-065` and again here. That is accepted because both stay at `schema_version = 3`
  ahead of `CHO-134`, which freezes the final shape once in v4.

## Out of scope

- Immutable `organisations.key` and the public site's identity on it
  ([DEF-065](../_archive/defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md)).
- Adding or changing an organisation
  ([STY-243](STY-243-tenant-organisation-create-and-update-api.md)).
- Welsh full-name uniqueness across the four lists
  ([CHO-141](../chores/CHO-141-enforce-welsh-displayed-name-uniqueness-across-tenant-lists.md)).
