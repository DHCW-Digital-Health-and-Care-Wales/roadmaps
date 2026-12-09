# STY-165: PostgreSQL migration, atomic Sheets import writer, `--access-only` seed and container readiness

- **Status**: Proposed — split from `STY-164` with the owner (2026-12-09); waits on `STY-164`
- **Type**: Feature + Docs
- **Area**: API + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-164](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-164-google-sheets-quarantine-validator-and-dry-run-cli.md) (hard)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §Tenancy, §History,
  §Publication, §STY-115 and STY-116 amendments, §STY-135 to STY-138 amendments & §STY-157
  amendments, ADR-017 §Migrations, §Operation & §CHO-049 amendments, ADR-018 §Records and
  retention
- **Suggested model**: Opus — `SECURITY DEFINER` migration & privilege grants, `tenants`
  RLS policy, forced-RLS migration-role transactions and production container verification
- **Delivered**: _(PR link in merge history)_

## Summary

Completes the temporary Google Sheets migration CLI (`STY-164`) by adding the PostgreSQL
write path and local end-to-end workflow. Updates the database in an incremental migration
(lifting the pre-snapshot `'lists'` import guard, granting `roadmaps_owner` execute on the
four lists and roadmap internal change-set routines, and adding exact-slug tenant lookup
for `roadmaps_owner`, with matching ADR-015 and threat-model updates), writes validated
lists, roadmaps, items and publications atomically under forced RLS into an empty target
tenant, adds an `--access-only` seed mode for local inspection, and proves the entrypoint
in the production container image.

## Scope

- Incremental Alembic migration in the API migrations layer, plus the matching `ADR-015`
  amendment and `docs/analysis/identity-threat-model.md` closed-list/role-table updates
  (leaving owner-only §7 untouched).
- Forced-RLS PostgreSQL writer and CLI write wiring inside the temporary `sheets_import`
  package (explicit source requirement on writes, fail-closed default,
  `--skip-quarantined`, `ROADMAPS_MIGRATION_DATABASE_URL`, `JOB_DEADLINES`, single
  transaction with `import` and `publish` change sets).
- Local developer tooling, container verification and operator docs: `--access-only` mode
  on the local seeder, `pnpm api:import-sheets` wiring, production-image `--help` check,
  and the API README runbook.
- No changes to hosted `dev` and no new `roadmaps_platform` grants.

## Acceptance criteria

### S1: Incremental migration, internal-routine grants, owner slug lookup and ADR/threat-model alignment

**Given** the database schema at revision `0016`
**When** the new Alembic migration upgrades the database
**Then**:

- `open_lists_change_set_internal` accepts `p_kind IN ('list_change', 'import', 'migration')`
  (lifting `0004`'s interim `STY-115 D7` guard now that `snapshots` exist), while
  `open_lists_change_set` (callable by `roadmaps_app`) continues to open only
  `'list_change'` under `'person'`;
- as `roadmaps_history_definer`, `GRANT EXECUTE` on `open_lists_change_set_internal`,
  `sign_off_lists_change_set_internal`, `open_roadmap_change_set_internal` and
  `sign_off_roadmap_change_set_internal` is granted to `roadmaps_owner` alone, while
  `roadmaps_app`, `roadmaps_platform`, `roadmaps_purge` and `roadmaps_site_reader` remain
  refused;
- `tenants` admits exact-slug `SELECT` for `roadmaps_owner` when
  `slug = NULLIF(current_setting('app.public_tenant_slug', true), '')` (matching
  `roadmaps_site_reader`'s policy without broadening `roadmaps_app` or weakening tenant
  isolation);
- `ADR-015` records an amendment (accepted on the owner's word per `docs/AGENTS.md`) for
  all five changes (the lifted `'lists'` import guard, the temporary `roadmaps_owner`
  internal-routine grants, the temporary `roadmaps_owner` exact-slug `tenants` policy, the
  temporary exception that the Sheets import job runs as `roadmaps_migrator` →
  `roadmaps_owner`, and importing lists/roadmaps/publications into an existing tenant whose
  access already exists), `docs/analysis/identity-threat-model.md` updates its role table,
  `tenants` policy description and definer routine closed list in step (never editing
  owner-only §7), and the standing RLS, immutability, change-set, role-exclusivity and
  updated privilege-catalogue assertions pass.

### S2: Migration-role execution under forced RLS requires an explicit source and an empty target tenant

**Given** a migrated PostgreSQL database and `ROADMAPS_MIGRATION_DATABASE_URL` connecting as
a login of `roadmaps_migrator` (switching to `roadmaps_owner`, using `JOB_DEADLINES`)
**When** `roadmaps-import-sheets` runs a write (without `--dry-run`) targeting
`--tenant-slug <slug>`
**Then**:

- omitting both `--sheet-id` and `--input-dir` fails closed non-zero (the default DHCW sheet
  ID applies only to `--dry-run`, preventing an accidental write of DHCW's sheet into
  another tenant);
- missing or invalid `ROADMAPS_MIGRATION_DATABASE_URL` fails closed non-zero without
  logging credentials or opening a write transaction;
- it resolves the tenant by exact slug using `app.public_tenant_slug`, sets
  `app.tenant_id` locally on the transaction (`set_config(..., true)`), and fails closed
  non-zero if the tenant does not exist;
- it refuses before writing if the tenant already has any `'lists'` history
  (`tenant_scopes.revision > 0` for `'lists'`), any existing list entry (`families`,
  `categories`, `organisations`, `tags`), or any existing `roadmaps` row, ensuring an import
  can never corrupt or duplicate into a populated tenant;
- forced RLS remains active throughout (`session_replication_role = 'origin'`, no superuser
  and no `BYPASSRLS`).

### S3: Fail-closed default and opt-in `--skip-quarantined` on write runs

**Given** a validated spreadsheet with one or more quarantined rows and an optional
`--report-path <path>`
**When** `roadmaps-import-sheets` runs without `--dry-run`, either with default settings or
with `--skip-quarantined`
**Then**:

- without `--skip-quarantined` (the default): if **any** row is quarantined, it commits
  nothing to PostgreSQL, emits the safe stdout summary (escaped, length-capped tab names
  and no raw cell text, per `STY-164` S3) plus optional JSON `--report-path` file, and
  exits non-zero;
- with `--skip-quarantined`: it excludes quarantined rows (quarantining an invalid roadmap
  excludes its items too; quarantining an invalid item skips only that item and compacts
  remaining positions `1..n` in its placement), commits all valid data atomically, emits
  the safe stdout summary and optional JSON report, and exits `0` with counts of imported
  and quarantined records.

### S4: Atomic `import` and `publish` change sets, snapshots and built-in lists

**Given** an empty target tenant and valid data to write
**When** the importer commits in a single database transaction with a shared `batch_ref`
UUIDv7 and `actor_kind = 'system'` (`actor_ref = 'sheets-import:<run-id>'`, using
`CLOUD_RUN_EXECUTION` as `<run-id>` when set and a generated run UUID otherwise)
**Then**:

- it opens and signs off one `'lists'` change set of `kind = 'import'` inserting:
  - the 6 built-in categories in display order with their `key`, `position`, `name_en` and
    `name_cy` (from `sheets_import`'s own constants matching `SHEET_CATEGORIES`);
  - the 14 built-in NHS Wales organisations using `sheets_import`'s constants matching
    `apps/public-site/scripts/sheet-lists.ts`'s English/Welsh names (`name_en`, `name_cy`)
    and English short name (`short_name`; Welsh short names wait on `STY-158` D5);
  - the tenant's families (from the `Families` tab when present, else derived from index
    rows, lower-case `#rrggbb` colours) and deduplicated item tags (case-insensitively
    unique by `name_en`, preserving first non-blank `name_cy`),
    producing a `schema_version = 3` `'lists'` snapshot and `change_summaries`;
- for each valid roadmap, it opens and signs off one `'roadmap'` change set of
  `kind = 'import'` inserting the `roadmaps` row, its `roadmap_items` (with contiguous
  positions `1..n` per placement in sheet row order), `item_tags` and `item_organisations`,
  producing a `schema_version = 2` `'roadmap'` snapshot linked to the lists revision and
  `change_summaries`;
- for each roadmap whose `Enabled` cell is `Yes`, it immediately opens and signs off a
  second `'roadmap'` change set of `kind = 'publish'` (sharing the same `batch_ref`)
  inserting an active `publications` row pinning that roadmap's rev-1 snapshot; roadmaps
  with `Enabled` blank or `No` remain unpublished drafts with zero `publications` rows;
- any unexpected database failure rolls back the entire transaction so the tenant stays
  untouched.

### S5: Local end-to-end workflow and production container image readiness

**Given** a local developer environment and the built production container image
**When** a developer runs the local workflow (`pnpm api:db:up`, `pnpm api:migrate`,
`pnpm api:seed -- --access-only`, `pnpm api:import-sheets -- --tenant-slug dhcw ...`)
**Then**:

- `tools.seed --access-only` seeds the tenants, shipped roles, named personas, identities
  and memberships (so local mock sign-in works immediately) while leaving `dhcw`'s lists
  and roadmaps empty (`lists` revision `0`);
- importing from the live public sheet (with explicit `--sheet-id`) or
  `--input-dir fixtures/sheets` populates `dhcw` so both the local API-mode editor
  (`pnpm api:dev` + `pnpm editor:dev:api`) and the local API-synced public site
  (`pnpm api:public` + `ROADMAPS_SOURCE=api pnpm site:sync`) read and render the imported
  roadmaps;
- `roadmaps-import-sheets --help` succeeds inside the production container image
  (`scripts/container/verify-image.sh` continues to pass with zero `tools` or `faker`
  imports and zero `import-linter` regressions), ready to be attached as a one-off Cloud
  Run Job during `EPC-028` item 4 once `pre-prod`/`prod` Cloud SQL exists (`STY-121`);
- `apps/api/README.md` documents the local import commands, quarantine report workflow and
  future Cloud Run Job invocation (`ROADMAPS_MIGRATION_DATABASE_URL`, `--dry-run`,
  `--skip-quarantined`, `--sheet-id`, `--input-dir`).

## Tests

Following `apps/api/AGENTS.md` seams:

- Real PostgreSQL 18 integration tests running as `roadmaps_migrator_login` (never
  superuser):
  - migration & privilege checks: `open_lists_change_set_internal` accepts `'import'` and
    `'migration'`, `roadmaps_app` still limited to `'list_change'` via
    `open_lists_change_set`, `roadmaps_owner` holds `EXECUTE` on the four lists/roadmap
    internal routines while `roadmaps_app`, `roadmaps_platform`, `roadmaps_purge` and
    `roadmaps_site_reader` remain refused (moving the four routines from
    `UNGRANTED_INTERNAL_ROUTINES` into a new owner-only set asserting
    `grantee_set == {OWNER_ROLE}` in
    `test_exact_privileges_and_definer_bounds_after_migration` in
    `apps/api/tests/integration/test_schema_and_privileges.py`, and updating
    `apps/api/tests/integration/test_lists_change_sets.py`), and `roadmaps_owner`'s
    exact-slug `tenants` policy fails closed when `app.public_tenant_slug` is unset or
    mismatched;
  - end-to-end import of `fixtures/sheets` and crafted quarantine fixtures verifying
    explicit-source refusal on writes without `--sheet-id`/`--input-dir`, fail-closed
    default rollback vs `--skip-quarantined` (including roadmap exclusion and item-position
    compaction), empty-tenant refusal on re-run or populated tenant, missing tenant
    refusal, transaction rollback on unexpected failure, `snapshots` (v3 lists, v2
    roadmaps), `publications` (`Enabled = Yes` published, `No`/blank unpublished) and
    `change_summaries`;
  - `roadmaps_site_reader` public-read API verification confirming imported published
    roadmaps appear on `GET /api/v1/public/{tenantSlug}/roadmaps` while unpublished ones do
    not;
  - `tools.seed --access-only` unit/integration tests verifying personas/memberships exist
    while lists and roadmaps remain empty, followed by a clean import.
- Container image check: verify `roadmaps-import-sheets --help` in
  `scripts/container/verify-image.sh` (without hitting the network).
- Observed run in Delivery: run the local end-to-end workflow (`api:seed -- --access-only`,
  then `api:import-sheets`) and verify both the local API-mode editor and
  `ROADMAPS_SOURCE=api pnpm site:sync` against the imported tenant.

## Decisions

- **D1** (owner, 2026-12-09, `refine-sizing` split from `STY-164`): carries `STY-164` D1
  (no hosted `dev`), D3 (fail-closed writes, opt-in `--skip-quarantined`), D4
  (`roadmaps_migrator` / `roadmaps_owner`, `actor_kind = 'system'`, empty existing tenant
  with local `--access-only` seed, importing lists/roadmaps/publications only) and D5
  (`Details (cy)` kept; 14 orgs from `sheet-lists.ts` with English `short_name`).
- **D2** (agent, 2026-12-09, Round 1 & 2 reviews): require explicit `--sheet-id` or
  `--input-dir` on write runs; record the temporary `roadmaps_owner` grants, `tenants`
  policy and owner-run job exception in S1's `ADR-015` amendment (confirmed with the owner
  before accepting the ADR per `docs/AGENTS.md`), `identity-threat-model.md`, and `EPC-028`
  item 4's retirement cleanup.

## Starting point

Audited at `a651efa7`:

- `apps/api/src/roadmaps_api/migrations/versions/0004_families_and_categories.sql` restricts
  `open_lists_change_set_internal` to `p_kind = 'list_change'` (pre-snapshot `STY-115 D7`
  guard), tested in `apps/api/tests/integration/test_lists_change_sets.py:575-584`;
  `open_roadmap_change_set_internal` (`0011_publications.sql`) already permits
  `p_kind = 'import'` and `'publish'`.
- `roadmaps_owner` currently holds `EXECUTE` only on the access-scope internal routines
  (`0002_tenancy_and_access_schema.py:808-819`), NOT on the lists or roadmap internal
  pairs: `apps/api/tests/integration/test_schema_and_privileges.py:443-454` lists all four
  in `UNGRANTED_INTERNAL_ROUTINES` and asserts no external grantee (the seeder called them
  as superuser), and `bootstrap.sql:97` grants `roadmaps_owner` membership of the definer
  roles `WITH INHERIT FALSE`. S1 adds the narrow `EXECUTE` grants to `roadmaps_owner` as
  `roadmaps_history_definer` and updates the catalogue test and
  `docs/analysis/identity-threat-model.md:268,276,322-325`.
- `tenants` forced RLS (`0002` + `0015_site_reader_categories.py`) scopes
  `site_reader_slug_select` (`app.public_tenant_slug`) to `roadmaps_site_reader` alone, so
  `roadmaps_owner` needs the exact-slug `FOR SELECT TO roadmaps_owner` policy in S1 to
  resolve `--tenant-slug` under forced RLS.
- `apps/api/src/roadmaps_api/database.py` provides `JOB_DEADLINES` for long-running CLI
  jobs; `migrate.py` demonstrates reading `ROADMAPS_MIGRATION_DATABASE_URL` via
  `settings.migration_url`.
- `Dockerfile` excludes `apps/api/tools/` and dev dependencies
  (`scripts/container/verify-image.sh` enforces this), so the writer and its built-in list
  constants live inside `src/roadmaps_api/sheets_import/`.

## Out of scope

- Running or wiring the importer in hosted `dev` (`STY-164` D1 — `dev` has no Cloud SQL).
- Provisioning and running the temporary Cloud Run Job in `pre-prod` or `prod` (live fetch
  vs archived export, egress and IAM under the migration SA): `EPC-028` item 4, once Cloud
  SQL exists from `EPC-023` `STY-121`.
- Creating tenants, shipped roles, people or Admin invitations (`STY-104` `create-tenant`).
- Importing Google Sheets revision history (`ADR-015` _Consequences_: final spreadsheet
  export is archived instead).
- Switching `product-roadmaps` or the deployed editor off Google Sheets, or deleting this
  importer, its temporary migration grants/policy and the Sheets adapters (`EPC-028` item 4,
  after cut-over).
