# STY-164: Google Sheets and CSV quarantine validator and `--dry-run` CLI

- **Status**: Proposed — grilled and split with the owner (2026-12-09); ready for delivery
- **Type**: Feature
- **Area**: API
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-157](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-157-unauthenticated-public-read-api-for-published-roadmaps.md)
  (hard),
  [STY-161](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md)
  (hard),
  [STY-158](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-158-optional-api-data-source-for-the-public-site.md)
  (hard)
- **Binding ADRs**: ADR-008, ADR-009, ADR-011, ADR-013, ADR-014, ADR-015 §Model the domain,
  not the spreadsheet & §STY-135 to STY-138 amendments, ADR-017 §Operation, ADR-018
  §Records and retention
- **Suggested model**: Opus — bounded untrusted-input HTTP/CSV readers and strict
  schema-constraint quarantine validation
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the temporary, self-contained Python validator and `--dry-run` CLI packaged in the
API for migrating roadmaps, items and lists from the public Google Sheet (or an exported
local CSV directory) into PostgreSQL. Fetches or reads every worksheet safely, validates
every list entry, roadmap and item against every database constraint without loosening any
rule, and produces a safe summary and structured JSON quarantine and remediation report so
real spreadsheet problems and length bounds can be audited before writing to PostgreSQL.
Database writes, migration, access-only seeding and container checks follow in `STY-165`;
hosted `dev` is left untouched.

## Scope

- Temporary pure-Python importer package inside the API runtime (`sheets_import`) with a
  single console-script entrypoint (`roadmaps-import-sheets`) and zero new runtime
  dependencies (Python standard library HTTP and CSV parsing only), designed for clean
  removal at Sheets retirement (`EPC-028` item 4).
- Bounded live Google Sheets CSV fetcher, path-traversal-safe local CSV directory reader,
  full-sheet constraint validator, independent bilingual `Details (cy)` canonicaliser,
  built-in category/organisation constants matching the public site, quarantine/remediation
  report builder and `--dry-run` CLI.
- No database writes, no Alembic migration, no seeder changes and no hosted `dev` changes.

## Acceptance criteria

### S1: CLI reads either a public Google Sheet or an exported local CSV directory with bounded fetches

**Given** the `roadmaps-import-sheets` entrypoint in `apps/api`
**When** invoked with `--tenant-slug <slug>` (required) and either `--sheet-id <id>`
(defaulting to `1wuk_pK1LpfLKmdbg6WsY_qKeBC5lcN4rlsjqkAxtflw` on `--dry-run` only) or
`--input-dir <path>` (mutually exclusive)
**Then**:

- `--sheet-id` validates the ID format (`^[A-Za-z0-9_-]{10,128}$`), fetches each tab over
  HTTPS from Google's public CSV export endpoint (`gviz/tq?tqx=out:csv&headers=1`,
  percent-encoding each tab name as a query value) using `urllib.request` with explicit
  per-request timeouts, a total fetch deadline, a streamed per-tab byte cap, maximum index
  row and tab caps, `text/csv` content-type check, and a custom redirect handler enforcing
  `https` on every hop, a hop cap (at most 5), and strict label-boundary host matching
  (`host == "docs.google.com"` or `host.endswith(".googleusercontent.com")`, refusing
  userinfo, non-443 ports, `evilgoogleusercontent.com` and `docs.google.com.evil.example`);
  it detects missing tabs when `gviz` silently returns the first tab (by its `Sheet`
  header) and probes optional `Families` and `Categories` tabs the same way;
- `--input-dir` reads `Roadmaps.csv`, optional `Families.csv` and `Categories.csv`, and
  each roadmap's `<Sheet>.csv` directly from disk with path-traversal refusal (every
  resolved tab path must stay inside `--input-dir`) and zero network calls;
- invalid arguments, invalid tenant slug, or unreachable/malformed CSV sources fail closed
  non-zero without raw tracebacks on expected failures and without emitting raw spreadsheet
  content or credentials to structured logs, stdout or stderr.

### S2: Full-sheet validation enforces every PostgreSQL constraint and reports quarantine items

**Given** a parsed spreadsheet (live or `--input-dir`)
**When** the validator checks every list entry, roadmap and item
**Then** it checks every rule enforced by `apps/api/src/roadmaps_api/models.py` and
`short_name.py` without loosening any database constraint, quarantining (with tab name,
1-based row number, field/column, reason code and bounded report context):

- roadmaps with missing/invalid short name (`check_short_name`), duplicate slug, missing
  worksheet tab, invalid `Enabled` value (anything other than `Yes`, `No` or blank),
  unparseable or future `Last updated` (accepting `YYYY-MM-DD` and UK `DD/MM/YYYY`, bounded
  at UTC+14 per `ADR-015` _CHO-005_), invalid hex colour (normalising any-case `#RRGGBB`
  to lowercase `#rrggbb` and quarantining `#rgb` or any other non-`#rrggbb` value), unknown
  category, missing or out-of-step family when a `Families` tab is present (or conflicting
  colours / Welsh names when families are derived from index rows), Welsh text without
  paired English text, or any text exceeding its `models.py` `char_length` bound;
- roadmap items with missing English title, missing or unrecognised `Horizon` (unplaced
  items), unknown organisation code (not in the 14 built-in NHS Wales codes from
  `apps/public-site/scripts/sheet-lists.ts`), Welsh text without paired English text,
  `Labels (cy)` without paired `Labels` or mismatched tag counts, conflicting non-blank
  Welsh translations for an already-seen case-folded English tag (evaluating tag conflicts
  only across items not quarantined for other reasons, and quarantining the later
  conflicting item deterministically in sheet/row order so the first valid item's
  translation is preserved), `Details` or `Details (cy)` that cannot be normalised to canonical
  hyphen-per-level format (`ROADMAP_ITEM_DETAILS_PATTERN`) or exceeds 8000 code points, or
  any other text exceeding its `models.py` `char_length` bound;
- independent bilingual `Details (cy)` outlines are **kept** whenever valid non-blank
  canonical outline text beside non-null `details_en` (never dropped solely because their
  line count differs from `Details`); legacy `-`-only placeholder lines or partly translated
  `Details (cy)` rows are reported as remediation warnings in the report;
- any Sheet `Item ID` column is mapped to generated UUIDv7 keys only in memory for the run
  (never stored as a database column, per `ADR-015` _STY-135 to STY-138_).

### S3: `--dry-run` emits safe summary and JSON report and fails closed on write mode until `STY-165`

**Given** a spreadsheet with zero or more quarantined rows, and an optional
`--report-path <path>`
**When** the CLI runs with `--dry-run`, or without `--dry-run`
**Then**:

- with `--dry-run`: it validates the full spreadsheet, prints a stdout summary carrying
  only counts, reason codes, row numbers and ASCII-escaped (`json.dumps(..., ensure_ascii=True)`),
  length-capped tab names (never raw cell text on stdout or stderr, preventing terminal/log
  injection), writes any bounded, JSON-encoded cell context only to the `--report-path` JSON
  file (with per-entry and total size caps), touches no database, and exits `0` when zero
  rows are quarantined or non-zero when any row is quarantined;
- without `--dry-run`: until [STY-165](STY-165-postgresql-sheets-import-writer-and-migration.md)
  adds the PostgreSQL writer, it fails closed non-zero explaining that only `--dry-run` is
  available before `STY-165`, without touching any database.

## Tests

Following `apps/api/AGENTS.md` seams (all pure unit tests, no DB or live network):

- Sources / HTTP / path-traversal unit tests: `--sheet-id` validation, per-request timeout,
  total fetch deadline, streamed per-tab byte-cap overflow, index row and tab caps,
  `text/csv` content-type check, tab-name query percent-encoding, redirect hop cap,
  `https`-only enforcement on every hop, strict label-boundary host allow-list (refusing
  `evilgoogleusercontent.com`, `docs.google.com.evil.example`, userinfo and non-443 ports),
  `gviz` missing-tab detection, optional `Families`/`Categories` tab probing, and
  `--input-dir` path-traversal refusal.
- Parser, validator, report and CLI unit tests: CSV/header matching (including Welsh
  headers), bilingual text pairing, independent `Details (cy)` canonicalisation and
  remediation reporting, tag deduplication and deterministic later-item quarantine on Welsh
  conflict (including an unplaced/quarantined earlier item not blocking a later valid item's
  Welsh tag), `Families` tab vs derived-family rules, UK/ISO date & UTC+14 bound, any-case
  `#RRGGBB` lowercasing & `#rgb` quarantine, `models.py` length & format quarantine checks,
  in-memory `Item ID` -> UUIDv7 mapping, control characters / ANSI escapes / newlines /
  `U+009B` / `U+202E` in tab names escaped on stdout and stderr, JSON report size caps,
  `--dry-run` exit codes (against `fixtures/sheets` and crafted invalid fixtures), and
  write-mode refusal before `STY-165`.
- Observed run in Delivery: run `roadmaps-import-sheets --dry-run` against the live public
  Google Sheet (`1wuk_pK1LpfLKmdbg6WsY_qKeBC5lcN4rlsjqkAxtflw`) during verification (or
  record if sandbox lacks egress) and note any real-sheet quarantine findings / length
  measurements against `STY-135`/`CHO-076` bounds.

## Decisions

- **D1** (owner, 2026-12-09, grilling Q1 → 1a): hosted `dev` cloud invocation → dropped.
  Hosted `dev` runs ephemeral in-memory Postgres sidecars with no Cloud SQL; deliver local
  execution plus a Cloud Run Job-ready entrypoint in the production image for future
  `pre-prod`/`prod` cut-over (`EPC-028` item 4, once Cloud SQL exists from `STY-121`).
- **D2** (owner, 2026-12-09, grilling Q2 → 2a): runtime and code reuse → self-contained
  Python package (`sheets_import`, entrypoint `roadmaps-import-sheets`) using stdlib
  `urllib.request` + `csv` and `models.py` bounds directly, supporting live `--sheet-id`
  and offline `--input-dir`, over a two-stage TypeScript-to-Python pipeline; all temporary
  artefacts are listed for removal in `EPC-028` item 4.
- **D3** (owner, 2026-12-09, grilling Q3 → 3a): quarantine default on writes → validate the
  whole sheet first (`--dry-run` supported); fail closed (commit nothing, non-zero exit,
  emit quarantine report) if any row is quarantined, with explicit `--skip-quarantined` to
  commit valid rows during rehearsal/testing (write modes delivered in `STY-165`).
- **D4** (owner, 2026-12-09, grilling Q4 → 4a): database role and target tenant → run as
  `roadmaps_migrator` (`SET ROLE roadmaps_owner`, `actor_kind = 'system'`) under forced RLS
  with an existing empty target tenant (`lists` revision `0`, zero roadmaps), adding a
  local-only `--access-only` mode to `tools.seed` (delivered in `STY-165`), avoiding any
  dependency on `STY-104` or temporary `roadmaps_platform` grants.
- **D5** (owner, 2026-12-09, grilling Q5 → 5 agreed with `Details (cy)` kept, orgs 5a):
  keep valid independent `Details (cy)` outlines regardless of EN/CY line-count differences
  (matching `ADR-015` _STY-135 to STY-138_ and `STY-160`'s relaxed parity rules, still
  reporting partly translated / legacy `-` placeholder rows for remediation), and seed the
  14 built-in NHS Wales organisations using `apps/public-site/scripts/sheet-lists.ts`'s
  public-site English/Welsh names and English short names (`STY-158` D5 tracks Welsh short
  names).
- **D6** (owner, 2026-12-09, `refine-sizing`): split the original single import story into
  `STY-164` (pure-Python bounded reader, full-sheet quarantine validator, report and
  `--dry-run` CLI) and [STY-165](STY-165-postgresql-sheets-import-writer-and-migration.md)
  (Alembic migration, forced-RLS writer, write modes, `--access-only` seed, container proof
  and runbook) so each fits one context window and one security boundary.

## Starting point

Audited at `a651efa7`:

- `apps/api/pyproject.toml` enforces `import-linter` forbidding `requests` outside
  `roadmaps_api.identity` and `coverage fail_under = 98` (with `branch = true`) on
  `src/roadmaps_api`; using stdlib `urllib.request` keeps the import-linter contract
  unchanged without adding a temporary exception.
- Canonical category and organisation names for the public site live in
  `apps/public-site/scripts/sheet-lists.ts` (note three organisation name/short-name
  differences vs `apps/api/tools/seed/lists.py`; D5 selects `sheet-lists.ts`).
- `apps/api/tools/seed/lists.py` is excluded from the production image (`Dockerfile`), so
  `sheets_import/` holds its own built-in category/organisation constants.
- `fixtures/sheets/` holds shared CSV fixtures (`Roadmaps.csv`, `ProductA.csv`,
  `ProductB.csv`, `ProductC.csv`, `Template.csv`) suitable for offline `--input-dir` tests.
- `apps/api/src/roadmaps_api/short_name.py` (`check_short_name`, `short_name_slug`),
  `item_placements.py` (`ROADMAP_ITEM_PLACEMENTS`) and `models.py`
  (`ROADMAP_ITEM_DETAILS_PATTERN`, `FAMILY_COLOUR_PATTERN`, and all `*_MAX_LENGTH`
  constants) are pure and directly importable.

## Out of scope

- Alembic migration, forced-RLS PostgreSQL writer, `--skip-quarantined` / fail-closed
  write modes, `tools.seed --access-only`, `pnpm api:import-sheets`, container image smoke
  check and `apps/api/README.md` runbook:
  [STY-165](STY-165-postgresql-sheets-import-writer-and-migration.md).
- Running or wiring the importer in hosted `dev` (D1 — `dev` has no Cloud SQL).
- Provisioning and running the temporary Cloud Run Job in `pre-prod` or `prod` (live fetch
  vs archived export, egress and IAM under the migration SA): `EPC-028` item 4, once Cloud
  SQL exists from `EPC-023` `STY-121`.
- Creating tenants, shipped roles, people or Admin invitations (`STY-104` `create-tenant`).
- Importing Google Sheets revision history (`ADR-015` _Consequences_: final spreadsheet
  export is archived instead).
- Switching `product-roadmaps` or the deployed editor off Google Sheets, or deleting this
  importer and the Sheets adapters (`EPC-028` item 4, after cut-over).
