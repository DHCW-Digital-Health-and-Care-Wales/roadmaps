# STY-158: Optional build-time API data source for the public site alongside Google Sheets

- **Status**: Proposed — grilled in rounds 1–2 with Opus (2026-12-07); model refactor split to
  `STY-160`; ready (`STY-161` done)
- **Type**: Feature + CI/CD + Docs
- **Area**: Infrastructure + CI/CD + E2E + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-161](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-161-bulk-public-read-api-headers-split-openapi-and-local-startup.md) (hard),
  [STY-160](../_archive/EPC-028-public-read-api-sheets-migration-entra-and-switch-over/STY-160-canonical-public-site-data-model-outlines-and-ogl-attribution.md) (hard)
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
