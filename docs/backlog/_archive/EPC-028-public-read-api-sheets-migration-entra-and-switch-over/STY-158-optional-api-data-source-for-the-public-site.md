# STY-158: Optional build-time API data source for the public site alongside Google Sheets

- **Status**: Done — delivered on `feat/sty-158-optional-api-data-source-public-site`
- **Type**: Feature + CI/CD + Docs
- **Area**: Infrastructure + CI/CD + E2E + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-161](STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md) (hard),
  [STY-160](STY-160-canonical-public-site-data-model-outlines-and-ogl-attribution.md) (hard)
- **Binding ADRs**: ADR-007 §Supply chain, ADR-008, ADR-015 §Publication & §STY-157 amendments,
  ADR-016 §The public site, ADR-017 §The public read & §STY-157 amendments
- **Suggested model**: Opus — fail-closed untrusted API fetch/validation, workspace change
  classification and full-stack public-site CI proof
- **Delivered**: _(PR link in merge history)_

## Summary

Adds an opt-in build-time API sync (`ROADMAPS_SOURCE=api`) beside the default Google Sheets sync
in `apps/public-site`, reading `STY-161`'s bulk public endpoint into `STY-160`'s canonical
`.data/roadmaps.json` snapshot while keeping GitHub Pages (`product-roadmaps`) on Google Sheets
until production cut-over. Enforces strict origin, slug, timeout, size, redirect and schema safety
bounds on the untrusted API response, routes `packages/api-types` changes to CI's `site` jobs, and
proves the API-built public site end to end in CI against a locally started seeded public-mode
API. Leaves Google Sheets removal and production cut-over to later `EPC-028` stories.

## Scope

- Build-time sync (`apps/public-site/scripts/sync-roadmaps.ts` and API loader helper):
  `ROADMAPS_SOURCE=sheets|api` selector (default `sheets`), origin/slug validation, bounded
  `fetch`, `@roadmaps/api-types/public` `zod/mini` parsing and `validateSnapshot` mapping into
  `.data/roadmaps.json`.
- Workspace & CI (`scripts/ci/classify-changes.sh`, `.github/workflows/ci.yml`, `knip` cleanup of
  any temporary `/public` allow-list from `STY-161`): route `packages/api-types/*` to `site=true`
  and run a full-stack API-synced public-site build + Playwright E2E + axe + Lighthouse check
  against a locally started seeded public-mode API (`pnpm api:public`).
- Documentation (`apps/public-site/README.md`, `docs/operations/github-pages-deployment.md`):
  document `ROADMAPS_SOURCE=api` local testing and manual `workflow_dispatch` as the immediate
  take-down/redaction runbook step on `product-roadmaps`.

## Acceptance criteria

### S1: Explicit build-time source selector defaults to Sheets and fails closed

**Given** `pnpm site:sync`
**When** `ROADMAPS_SOURCE` is unset or `sheets`
**Then** the Google Sheets sync runs identically to today (preserving `--include-disabled` and
`SHEET_ID`)
**And** when `ROADMAPS_SOURCE` is any value other than `sheets` or `api`, or when
`ROADMAPS_SOURCE=api` lacks `ROADMAPS_API_ORIGIN` or `ROADMAPS_TENANT_SLUG`, sync exits non-zero
without writing `.data/roadmaps.json`, never falling back to Google Sheets or a stale snapshot.

### S2: Strict origin, slug and fetch safety bounds against untrusted network input

**Given** `ROADMAPS_SOURCE=api`
**When** the API loader validates config and fetches the tenant's published roadmaps
**Then**:

- `ROADMAPS_API_ORIGIN` must be a bare `https://host[:port]` origin (no path, query, fragment or
  userinfo) or an explicit IP loopback origin `http://127.0.0.1[:port]` or `http://[::1][:port]`
  (refusing plain `http://localhost` and non-loopback HTTP);
- `ROADMAPS_TENANT_SLUG` must match `^[a-z0-9]+(?:-[a-z0-9]+)*$` with length 2–63, and the
  request URL is built as `new URL(\`/api/v1/public/${encodeURIComponent(slug)}/roadmaps\`, origin)`;
- `fetch` enforces `redirect: "error"`, `credentials: "omit"`, `Accept: application/json`,
  `AbortSignal.timeout(15_000)` covering headers and body read, and a streamed body byte cap of
  10 MiB (aborting on overflow without trusting `Content-Length`);
- non-`2xx` statuses (including `404`), non-JSON `Content-Type`, malformed JSON, schema violations
  against `@roadmaps/api-types/public`'s generated `zod/mini` schema, empty `roadmaps: []`
  (deliberately failing the build closed even though the API returns `200 []`) or `validateSnapshot`
  failures all abort the sync non-zero without touching `.data/roadmaps.json`.

### S3: API payload maps cleanly into `STY-160`'s canonical snapshot and single-tenant URLs

**Given** a `200 OK` response from `GET /api/v1/public/{tenantSlug}/roadmaps`
**When** `ROADMAPS_SOURCE=api pnpm site:sync && pnpm site:build` runs
**Then** `.data/roadmaps.json` validates through `validateSnapshot`, preserves live category,
organisation, family and tag names (including referenced retired entries), family colours (with
`DEFAULT_COLOUR` fallback), independent `{ en, cy }` details outlines and the bilingual OGL v3.0
`licence` object
**And** static pages build at `/product-roadmaps/<lang>/<slug>/` with zero data-source branching
in the client bundle and every Playwright, axe and Lighthouse threshold (including the 100 KB
script budget) satisfied.

### S4: Change classification and CI full-stack proof without hosted `dev` IAP access

**Given** `scripts/ci/classify-changes.sh` and `.github/workflows/ci.yml`
**When** a pull request changes `packages/api-types/*` (or `apps/public-site/*` / `apps/api/*`)
**Then** `classify-changes.sh` sets `site=true` for `packages/api-types/*` changes
**And** CI runs a full-stack public-site check that starts the local seeded PostgreSQL database
and API in `ROADMAPS_SERVE_MODE=public` (`roadmaps_site_reader_login`), runs
`ROADMAPS_SOURCE=api` sync and `pnpm site:build`, and verifies the API-built site with prerendered
no-JS checks, Playwright E2E, axe and Lighthouse (uploading Playwright HTML/screenshot artefacts
for visual inspection) without ever accessing hosted `dev` or holding GCP credentials.

### S5: Production GitHub Pages deploy stays untouched and redaction take-down runbook is recorded

**Given** `product-roadmaps` stays on Google Sheets until production cut-over (`EPC-028` item 4)
**When** this story delivers
**Then** no workflow in `product-roadmaps` switches off Sheets yet, and
`docs/operations/github-pages-deployment.md` records manual `workflow_dispatch` as the immediate
take-down/redaction rebuild procedure once API mode goes live — including verifying the withdrawn
slug is absent from the live site (rerunning after 5 minutes if a shared cache in `STY-120` served
a pre-unpublish response; `STY-120` must purge or bypass CDN cache on take-downs), the break-glass
procedure when a take-down leaves zero published roadmaps or sync fails (unpublishing/taking down
the GitHub Pages site so fail-closed sync does not keep serving withdrawn content), and noting that
switching the live deploy's `ROADMAPS_SOURCE` is an owner-reviewed cut-over change.

## Tests

- Unit tests in `apps/public-site/scripts/`: config selector, bare origin & IP-literal loopback
  refusal (including refusing `http://localhost`), 2–63 char slug validation, redirect refusal,
  timeout, streamed 10 MiB byte-cap overflow, content-type check, `404` & `200 []` refusal,
  `zod/mini` schema failure, `validateSnapshot` mapping and no stale-file overwrite on error.
- `scripts/ci/classify-changes.sh` tests: `packages/api-types/*` sets `site=true`.
- CI full-stack public-site E2E & Lighthouse run against the real seeded public-mode API.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q3 → 3c): API mode uses build-time sync into
  `.data/roadmaps.json` and static prerendering alongside Google Sheets (Sheets remains the
  default until cut-over), over runtime browser fetch or per-request SSR, preserving no-JS
  prerendering, SEO, the 100 KB script budget and a clean Sheets-code deletion path for the
  production MVP.
- **D2** (owner, 2026-12-07, grilling R1 #6a & #7a, after consulting Opus): keep production
  `apps/public-site` on GitHub Pages (`product-roadmaps`) for MVP with existing nightly + manual
  `workflow_dispatch` cadence during validation; document manual `workflow_dispatch` as the
  immediate redaction take-down runbook step and defer `ADR-015` Option 2's static-site take-down
  amendment to the cut-over story.
- **D3** (owner, 2026-12-07, grilling R1 #9a): keep single-tenant `/product-roadmaps/<lang>/<slug>/`
  URLs for MVP (`ROADMAPS_TENANT_SLUG`); multi-tenant URL addressing waits until moving off GitHub
  Pages and/or onto a custom domain (`STY-120` / later public-site work).
- **D4** (owner, 2026-12-07, grilling R2 #13a & #14a, after consulting Opus): split the canonical
  model & OGL footer refactor to `STY-160`; restrict HTTP loopback to `127.0.0.1` and `[::1]` IP
  literals (no `localhost`), enforce streamed 10 MiB cap, `AbortSignal.timeout(15_000)` and 2–63
  char slug check, and fail the build closed on empty `roadmaps: []`.
- **D5** (agent, 2026-12-08, from `STY-160`'s delivery; its _Contract for dependents_ holds the
  shape): S3's snapshot is `STY-160`'s as built. It carries no `licence`: the site adds its pinned
  OGL v3.0 object to each `roadmap.json` it writes, so the adapter drops any licence the API
  returns. An organisation's `shortName` is `{ en, cy }`, so the adapter maps the API's one string
  to `{ en: shortName, cy: "" }` and Welsh pages show the English short name until the API
  carries a Welsh one (an open question for the owner). That English is marked `lang="en"`
  wherever it is rendered, as ADR-008 requires: names shown on their own already are, but the
  filter's sentences (its status, the header's chip and strip, the empty states) take the name
  as a string today, so this story places it as an element through `sentence()`, unless the
  owner has the API carry Welsh short names first. A roadmap's `meta.colour` is its
  family's colour, or `DEFAULT_COLOUR` with no family; each roadmap lists the organisations its
  items name once, in `organisations`, and an item names them by code; details are settled with
  `settleLevels()`.
- **D6** (agent, 2026-12-08, from `STY-161`'s delivery): `STY-161` ignores
  `packages/api-types/src/public/generated/` in `knip.jsonc` permanently, beside the editor's
  generated directory, so Scope's knip cleanup has no temporary `/public` allow-list to remove.

## Out of scope

- Canonical public-site data model refactor and OGL v3.0 footer/`roadmap.json` attribution
  (`STY-160`).
- Switching `product-roadmaps` live deploy from Sheets to API, removing Sheets sync/parser code
  and amending `ADR-015` Option 2 for production static take-down latency (`EPC-028` item 4).
- Hosting a static public-site bundle in `dev` Cloud Run (rejected in `STY-159` D2; CI proves the
  API-built site instead).

## Delivery

### Departures

- **S1, an empty `ROADMAPS_SOURCE`** (agent): set but empty is refused like any other value
  but `sheets` and `api`, rather than read as unset, so a deploy variable left blank never
  picks a source silently. `--include-disabled` with `ROADMAPS_SOURCE=api` is refused too:
  the API serves publications only.
- **S2, the bare origin** (agent): `ROADMAPS_API_ORIGIN` must equal the origin `URL` writes
  for it, so a trailing slash, a written default port (`:443`), an upper-case or
  non-ASCII host and a short IPv4 form (`127.1`) are refused beside S2's path, query,
  fragment and userinfo. Errors name the setting, never its value.
- **S2, more than S2 lists** (agent): the sync also refuses an answer for another tenant
  than `ROADMAPS_TENANT_SLUG`, a `2xx` with no body and a body that is not UTF-8. A schema
  failure is reported by each issue's path and code alone, since an issue's message can
  quote the answer; the snapshot's own checks quote the codes they name escaped
  (`JSON.stringify`), so a line break in the API's data cannot start a line of the sync's
  output, such as a CI workflow command (review round 1).
- **S1, S2, the snapshot written by rename** (agent): the sync writes a temporary file
  beside `.data/roadmaps.json` and renames it over the snapshot after `validateSnapshot`,
  for the sheet as for the API, so an interrupted write never leaves part of one. The
  sheet's reading moved unchanged from `scripts/sync-roadmaps.ts` to
  `scripts/sheet-roadmaps.ts`; `scripts/sync.ts` chooses the source and writes.
- **S1, S5, the deploy's install** (review rounds 1 and 2): `product-roadmaps`' deploy
  installs with `--filter @roadmaps/public-site`, which leaves out `@roadmaps/api-types`'
  own `zod`, so a sync that loaded the API's reader whatever the source failed at import
  before reading the sheet, and `pnpm site:build`'s `tsc -b`, which type-checked
  `scripts/` too, failed on the API's types. `scripts/sync.ts` imports
  `scripts/api-roadmaps.ts` only when the source is `api`; `pnpm site:build` type-checks
  the app alone (`tsc -b tsconfig.app.json`), and `pnpm site:typecheck` still checks
  everything after CI's full install. The `site-api` job first runs
  `scripts/ci/deploy-install-check.sh`, which installs a copy of the checkout that way
  and runs the deploy's two steps: the sync with a refused source, then the build from
  the example data. A deploy that reads the API installs with
  `--filter @roadmaps/public-site...`.
- **S3, `sheetName`** (agent): a roadmap read from the API has no sheet, so its `sheetName`,
  which the sync's log line prints and `roadmap.json` publishes, is its slug.
- **S3, D5, full names too** (agent): the API's organisation `name` may have no Welsh, so
  the filtered roadmap's status (`itemsStatus`, which names the organisation in full) is
  marked as the short-name sentences are. Content placed in a sentence goes through
  `localiseMarked()` (`src/i18n/localised.ts`), which `<ContentText>` now uses too, and
  `useResolved()` and it share one rule, `resolveMarked()`; a name in
  a `title` attribute (`showOnlyWorkFor`) stays a plain string, as ADR-008 allows.
- **S4, the `site-api` output** (agent): CI's job runs on a new classifier output,
  `site-api`, true whenever the public site's or the API's jobs run, as `full-stack` is for
  the editor's and the API's, since `build/ci-workflow.test.ts` holds each app job to one
  output. `pnpm verify:gate` has no stage for it (a note in `scripts/ci/verify-gate.sh`
  says so), so the API-built site's check runs in CI alone, as zizmor does.
- **S4, the Playwright suite** (agent): the API-built site runs its own suite,
  `e2e/api/built-site.spec.ts` under `playwright.api.config.ts` (`pnpm site:test:e2e:api`),
  whose checks hold for any data (every roadmap prerendered and listed without JavaScript,
  each `roadmap.json` under the pinned licence, axe on every page in both languages, no
  console error, a screenshot of each page in the report); the example data's suite and its
  ARIA snapshots name fixture content, so they keep running on the fixture build alone.
  `pnpm site:lighthouse:built` audits a build as it is, and Lighthouse now takes its Welsh
  roadmap page from the roadmaps the build published, not from a data file.
- **S5, GitHub Pages' own cache** (agent): the take-down runbook also checks with a query
  string the cache has not seen, since GitHub Pages serves `Cache-Control: max-age=600`.
- **S5, redaction and break-glass** (review round 1): the runbook checks an unpublished
  roadmap (its addresses answer `404`, no landing page lists it) apart from a redacted one
  (its addresses answer `200`, and the removed text is in none of its pages or its JSON).
  Its break-glass disables the deploy workflow and cancels its queued and running runs
  (review round 2) before unpublishing the Pages site, since any run, the nightly one
  included, would publish it again, and it is also the path when the editor cannot take
  the content down. It names the copies the deploy cannot reach: earlier
  runs' `github-pages` artefacts, search engines' and archives' copies, downloads.
- **Found and recorded** (review round 1): DEF-065 (organisation codes the API holds
  apart but the site's filter folds together fail every API sync) and DEF-066 (a roadmap
  slugged `privacy` or `accessibility` collides with an info page, from either source).
- **Left as they are** (review round 2): an answer marked `Content-Encoding: gzip` whose
  body is not gzip fails closed, writing nothing, but not always with the sync's own
  message: one review's run on Node 22 exited 13 ("unsettled top-level await"), another
  exited 1 with "Could not reach the API". The sheet's sync prints sheet tab names in its errors as it did before;
  the cut-over deletes it.
- **D6**: `knip.jsonc` needed no change, as D6 records.

### Contract for dependents

- **Selector** (`scripts/sync-source.ts`): `ROADMAPS_SOURCE` unset or `sheets` reads the sheet
  (`SHEET_ID`, `--include-disabled`); `api` needs `ROADMAPS_API_ORIGIN` and
  `ROADMAPS_TENANT_SLUG` and reads `GET /api/v1/public/{tenantSlug}/roadmaps` through
  `fetchApiRoadmaps()` (`scripts/api-roadmaps.ts`, its bounds in `API_LIMITS`), loaded only
  for `api`; switching the deploy to `api` widens its install to
  `--filter @roadmaps/public-site...`. The cut-over
  story deletes the sheet branch, `scripts/sheet-roadmaps.ts`, `parse-roadmap.ts`, `csv.ts`
  and `sheet-lists.ts`, and makes `api` the only source.
- **Welsh short names**: `organisationRef()` in `scripts/api-roadmaps.ts` maps the API's one
  `shortName` to `{ en, cy: "" }`. If the owner has the API carry a Welsh short name (EPC-028,
  _Owner decisions waiting_), that mapping takes it and the marking stays as it is.
- **Sentences**: catalogue functions that name an organisation (`showingRoadmapsFor`,
  `noMatchesFor`, `noWorkFor`, `itemsFor`, `filteredByOrganisation`, `filteredBy`,
  `nothingFor`, `showingItemsFor` and their `WithNational` forms) take a `ReactNode` and
  return a `sentence()`; `emptyText`, `itemsStatus` and `roadmapsStatus` return a `ReactNode`.
- **CI**: the `site-api` job (`Public site: built from the API`) checks the sync starts under
  the deploy's narrower install, seeds a local database, serves
  `pnpm api:public` on `127.0.0.1:8000`, syncs tenant `dhcw`, and uploads
  `site-api-reports-attempt-<n>` (Playwright report with screenshots, Lighthouse reports).
  `STY-159`, `STY-163` and the cut-over can reuse its steps.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/public-site/scripts/sync-source.test.ts` (`reads the Google Sheet when the source is %s`, `keeps the sheet's SHEET_ID and --include-disabled`, `refuses %s`: empty and unknown source, no origin, no tenant); `scripts/sync.test.ts` (`writes nothing when the source is refused, before any read`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| S2       | `scripts/sync-source.test.ts` (bare origins admitted, each refusal, `names the setting it refuses but never its value`, 2- and 63-character tenants); `scripts/api-roadmaps.test.ts` (`fails closed on %s` against a local server: a redirect to a valid answer, 404, 503, HTML, no or look-alike content type, malformed JSON, not UTF-8, schema violation, no roadmap, another tenant, a `2xx` with no body, the byte cap with and without a length, no answer, a stalled body; `reads the tenant's roadmaps, asking for JSON`); `scripts/sync.test.ts` (`leaves the last snapshot as it was on %s`); `scripts/roadmap-schema.test.ts` (codes with a line break quoted escaped)                                                                                                                                                                                                     |
| S3       | `scripts/api-roadmaps.test.ts` (`toSnapshot`: meta and family colour, `DEFAULT_COLOUR`, placements, item fields, organisations once, outlines settled, `makes a snapshot the schema admits, with no licence`); `src/i18n/localised.test.ts` (`localiseMarked`); `src/lib/roadmap-helpers.test.ts` (`marks an English short name on a Welsh page`, `marks an English name on a Welsh page`); `src/components/header-filter.test.tsx`; `src/pages/landing-page.test.tsx` (`marks an English short name in each of its sentences on a Welsh page`); `e2e/api/built-site.spec.ts`; observed run: against a local seeded `pnpm api:public`, `ROADMAPS_SOURCE=api pnpm site:sync` wrote 4 roadmaps, the build's script names no data source, `pnpm site:test:e2e:api` passed 18 tests and `pnpm site:lighthouse:built` met every assertion (script 99,398 bytes; the example data's 98,694) |
| S4       | `scripts/ci/classify-changes.test.ts` (`runs every app's jobs and the full-stack E2E, but not the images' scan, for %s`, the manifest's case, and `site-api` in every case's outputs); `build/ci-workflow.test.ts` (CI result needs `site-api`); `scripts/ci/deploy-install-check.sh` in the `site-api` job; the `site-api` job's runs on this branch (manual run 48178588874 passed on the first head)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S5       | `docs/operations/github-pages-deployment.md` (_Taking a roadmap down_: unpublish and redaction checks, break-glass); `product-roadmaps` unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

The sync's selector, API read and write tests and the D5 helper and `localiseMarked` tests
were written first and run red before their code (against stubs: 63 of 66 script tests
and 6 i18n and helper tests failed on their assertions); the classifier's tests too (3,
then the `site-api` output's). The component wiring tests followed the code, and breaking
each site that places a name (the header's chip and strip, the filter's summary, the
product card, the landing page's empty state, the roadmaps' status) broke its test.
Review round 1's fixes ran red first too: the two escaped-code cases and the no-body case
failed on their assertions; the redirect case, rewritten to redirect to a valid answer,
failed with `redirect: "follow"` in place of `"error"`; and
`scripts/ci/deploy-install-check.sh` on the first head failed with
`ERR_MODULE_NOT_FOUND: Cannot find package 'zod'` before passing on the fix. Round 2's
build step in that check failed first on round 1's head (`TS2307: Cannot find module
'zod/mini'`), then passed once the build type-checked the app alone.
