# STY-164: Google Sheets and CSV quarantine validator and `--dry-run` CLI

- **Status**: Done
- **Type**: Feature
- **Area**: API
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-157](STY-157-unauthenticated-public-read-api-for-published-roadmaps.md)
  (hard),
  [STY-161](STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md)
  (hard),
  [STY-158](STY-158-optional-api-data-source-for-the-public-site.md)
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
- without `--dry-run`: until [STY-165](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-165-postgresql-sheets-import-writer-and-migration.md)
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
  `--dry-run` CLI) and [STY-165](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-165-postgresql-sheets-import-writer-and-migration.md)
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
  [STY-165](../../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-165-postgresql-sheets-import-writer-and-migration.md).
- Running or wiring the importer in hosted `dev` (D1 — `dev` has no Cloud SQL).
- Provisioning and running the temporary Cloud Run Job in `pre-prod` or `prod` (live fetch
  vs archived export, egress and IAM under the migration SA): `EPC-028` item 4, once Cloud
  SQL exists from `EPC-023` `STY-121`.
- Creating tenants, shipped roles, people or Admin invitations (`STY-104` `create-tenant`).
- Importing Google Sheets revision history (`ADR-015` _Consequences_: final spreadsheet
  export is archived instead).
- Switching `product-roadmaps` or the deployed editor off Google Sheets, or deleting this
  importer and the Sheets adapters (`EPC-028` item 4, after cut-over).

## Delivery

### Departures

- **Order of work, not test-first** (agent): the package's modules were written before
  their tests, so implement-story's test-first rule for parser, validator and HTTP rules
  was not followed. Each security and parity condition was instead shown to discriminate by
  breaking it (_Scenario evidence_); that is proof the tests discriminate, not TDD.
- **S1, a run that cannot be read** (agent): a source that is unreachable, not UTF-8, not
  well-formed CSV, past a cap or without a `Sheet` column on its index stops the run
  (exit `3`, a fixed message naming the tab as an escaped ASCII string), never a partial
  quarantine. A `--sheet-id` or `--tenant-slug` in the wrong form, write mode and argparse
  errors exit `2`; a quarantine `1`. A tab is fetched or read only when its `Sheet` value is
  a valid short name, so no other name reaches a URL or a path; the directory reader still
  refuses separators, NUL, controls and a leading dot, a real path outside `--input-dir`, a
  directory and a symlink loop, and reads a valid short name too long for a file name as a
  missing tab. The HTTPS opener holds no `http:`, `file:`, `ftp:` or `data:` handler and no
  proxy but `https_proxy`, and the final URL after redirects is checked again; a
  redirect's body is closed unread, never drained. A body must arrive whole, chunked (as
  `gviz` answers, `Transfer-Encoding` exactly `chunked`) or as long as its `Content-Length`, else `fetch.incomplete`. Caps: 30 s a
  request, 600 s a run (each request, its redirects, headers and body run under a watchdog
  that stops waiting at the deadline; the abandoned request ends with its socket's
  timeout or, while bytes keep trickling in, with the process), 5 MiB a tab (a `Content-Length` past it refused), 300 tabs, 290 index rows,
  5000 rows a tab, 200 columns, and the CSV reader's 131,072 characters a cell (past it,
  `csv.malformed`); a header cell over 100 code points is never matched as a Welsh
  column's, so no header backtracks.
- **S2, rules the record does not list** (agent): an index row with a blank `Sheet` is
  quarantined (`short_name.blank`); a roadmap tab missing `Title` or `Horizon` quarantines
  its roadmap (`tab.missing_column`) rather than stopping the run; a `Families` or
  `Categories` tab missing a required column is quarantined (`list_tab.missing_column`) and
  read as absent, as the editor reads it; a `Families` row is refused for a blank or
  repeated `ID` or a repeated folded `Name` (the editor's rules) and a `Categories` row whose
  name is not one of the six; a later item repeating an `Item ID` in its tab is quarantined,
  so the run's map stays one-to-one; a non-blank `Colour` that is not `#rrggbb` is
  quarantined on any row, and a family derived from a row with no colour is
  (`colour.missing`), since `families.colour` is required.
- **S2, families derived among valid rows** (agent): without a `Families` tab, families are
  derived in row order from roadmaps not quarantined for another reason, as tag conflicts
  are judged among valid items, so a quarantined row never blocks a later valid one.
- **S2, warnings** (agent): a `Category` cell out of step with its linked `Category ID` is a
  warning (the record quarantines only an out-of-step family); so are a repeated or
  disallowed Welsh header and a missing optional column.
- **S2, Welsh details nesting** (agent, after review): a `Details (cy)` with as many lines as
  `Details` takes the English nesting line by line, its own dashes stripped as the editor's
  `stripWelshDashes` strips them, so the plan holds the Welsh outline the editor and the
  public site show today (ADR-011 _STY-151 amendment_); with another line count it is kept
  as an outline of its own (D5, `details_cy.line_count_differs`). A Welsh line beside a
  blank English line is quarantined (`text.welsh_without_english`). Nesting dashes are
  stripped in either language as the editor strips them, so a line whose text itself
  starts with a hyphen (`- -5 gradd`, or `-5 gradd` beside a top-level line) keeps it; the
  database's details cannot hold such text without reading it as nesting, so its item is
  quarantined (`details.not_canonical`) rather than changed.
- **S2, one finding per cell and reason** (agent, after review): a row keeps one finding of
  each reason in each column, so a cell of many unknown organisations is one finding and a
  run's findings are bounded by the cells it read; a label repeated in one item's cell keeps
  its first Welsh name, another quarantining the item (`tag.welsh_conflict`).
- **S3, the report** (agent, after review): written as compact ASCII JSON, its findings
  budgeted in the bytes as written, so the file stays within 4 MiB.
- **`models.py`** (agent, after review): the item's optional text bounds are read from
  `ROADMAP_ITEM_OPTIONAL_BILINGUAL_MAX_LENGTHS`, made public for it, rather than from the
  roadmap bounds they equal.
- **S2, the slug's `roadmaps` checks** (agent): `ROADMAP_SLUG_PATTERN` and
  `ROADMAP_SLUG_MAX_LENGTH` are checked, but no valid short name can fail them (100 code
  points fold to far fewer than 1000 ASCII characters), so the branch is marked
  `# pragma: no cover`.

### Contract for dependents

- `STY-165` writes `roadmaps_api.sheets_import.plan.ImportPlan` from
  `validate(read_spreadsheet(source), latest_date=…)`: the six `BUILT_IN_CATEGORIES` (key,
  names, position) and fourteen `BUILT_IN_ORGANISATIONS` (`lists.py`, `sheet-lists.ts`'s,
  held to it by `tests/sheets_import/test_lists.py`; `short_name_cy` is there for `STY-158`
  D5), `PlannedFamily` (key, `LocalisedText` name, lower-case colour; the `Families` tab's
  valid rows, else derived), `PlannedTag` (case-folded key, no finer than
  `lower(btrim(name_en))`; first spelling, first non-blank Welsh) and each valid `PlannedRoadmap` (`published` is `Enabled = Yes`; `family_key`,
  `category_key`) with its valid `PlannedItem`s, positions already `1..n` per placement
  among valid items in row order, a fresh `uuid7()` `id` each, and `item_ids` mapping each
  sheet `Item ID` to it for the run only. Every text is trimmed and within its `models.py`
  bound; details are canonical, the Welsh nested as _Departures_ says. `Validation.quarantined` decides the fail-closed default.
- Write mode is refused in `cli._argument_problem`; the default sheet ID applies when
  neither `--sheet-id` nor `--input-dir` is given, which `STY-165` S2 must refuse for a
  write. Exit codes: `EXIT_OK`, `EXIT_QUARANTINED`, `EXIT_USAGE`, `EXIT_UNREADABLE`.
- The console script is in `[project.scripts]`; the production image's `--help` check is
  `STY-165`'s.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/sheets_import/test_sources.py` (sheet ID form, the host allow-list table, tab percent-encoding, timeout per request and deadline before, while and after reading, a request stalled past the deadline, streamed byte cap, status, content type, final URL, `Content-Length` past the cap or not a number, a body not chunked and not its `Content-Length` long, tab and row caps, redirects through urllib: each code followed within Google with its body closed unread, refused away from it, at most five; HTTPS-only opener and proxy; directory path refusal, symlinks out, loops, names too long, caps), `test_spreadsheet.py` (tabs read only for valid short names, `gviz`'s first-tab answer as missing), `test_worksheet.py` (a 100,000-character header read quickly)                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S1, S3   | `apps/api/tests/sheets_import/test_cli.py` (exit codes, write-mode refusal before any read, argument refusals without echo, unreadable tab named escaped, live default sheet over a fake opener, report write failure)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| S2       | `apps/api/tests/sheets_import/test_validate.py` (roadmap and item quarantine tables, one finding per cell and reason, families tab and derived, categories, tags and the Welsh conflict among valid items and within one, `Details (cy)` kept with its warnings, `Item ID` to UUIDv7, positions, `fixtures/sheets` clean), `test_cells.py` (dates, colours, names, canonical outlines, Welsh details nested as the English or on their own, text starting with a hyphen), `test_worksheet.py` (headers, Welsh headers, row numbers), `test_lists.py` (parity with `sheet-lists.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| S3       | `apps/api/tests/sheets_import/test_report.py` (ANSI, C1 CSI, `U+202E`, line breaks escaped and cut; no cell text in the summary; report per-entry caps and total size as written at the worst mix; `0600`, no symlink)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| S1–S3    | red shown by breaking each condition once, with the file restored from a copy: the host label boundary, HTTPS only, userinfo, port 443, the hop cap, the redirect allow-list, the streamed byte cap, the deadline while reading, the content type, the path inside `--input-dir`, the plain file name, `gviz`'s first tab, the ASCII escape, the tab name cap, the report's `O_NOFOLLOW` and mode, write refusal, tag conflicts among valid items and valid roadmaps, keeping Welsh details whose line count differs, the UTC+14 bound, family out of step, derived families among valid rows and the details pattern, and after review a redirect's body unread, redirect codes beyond 302, the deadline after the last read, `Content-Length`'s digits, the Welsh header length guard, Welsh nesting from the English, Welsh beside a blank English line, a tag conflict within one item, one finding per cell and reason and the report's size as written, and after round 2 a whole body or none, the deadline watchdog, the HTTPS proxy alone, a name too long as a missing tab, hyphen text quarantined, nesting dashes stripped as the editor strips them and a message for every read failure: each of the 43 turned its test file red |
| S1, S2   | observed run, 2026-12-09: `roadmaps-import-sheets --tenant-slug dhcw --dry-run` against the live public sheet (egress available) read the index, `Families`, `Categories` and every roadmap tab in 14 s and exited `1`: 30 roadmap rows, 27 valid, 3 quarantined for a missing tab; 512 item rows, 505 valid, 7 quarantined (one live row with no `Horizon`, six rows of two test tabs with no title or horizon); 4 families, 146 tags; no warnings. Longest texts against their bounds: item title 246/300, description 537/4000, outcome 419/2000, phase 28/100, details 1488/8000 canonical (Welsh 150), tag 48/100; roadmap title 70/300, vision 420/2000, service description 1222/4000, product lead 24/200, status label 5/100. the index's Welsh title, vision and service description columns hold no text. Re-run after review fixes, the same day: the same counts and findings, no warnings, in 39 s, and again after round 2 in 10 s                                                                                                                                                                                                                                                                                              |
