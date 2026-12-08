# STY-161: Bulk public read endpoint, public headers, split OpenAPI and local public startup

- **Status**: Done — delivered on `feat/sty-161-bulk-public-read-api-headers-openapi`
- **Type**: Feature + Docs
- **Area**: API + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-157](STY-157-unauthenticated-public-read-api-for-published-roadmaps.md) (hard)
- **Binding ADRs**: ADR-008, ADR-015 §Publication & §STY-157 amendments, ADR-017 §The public read &
  §STY-157 amendments, ADR-019 §STY-157 amendments, ADR-020 §STY-118 & §STY-157 amendments
- **Suggested model**: Opus — public-mode route allow-list, `REPEATABLE READ` bulk query and
  natural-key wire mapper, OpenAPI contract split and response-header boundaries
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the unauthenticated, read-only public API endpoint `GET /api/v1/public/{tenantSlug}/roadmaps`
served only under `ROADMAPS_SERVE_MODE=public` (never on the editor host) over `STY-157`'s
`roadmaps_site_reader` database role and `categories` `key`/`position` schema, returning a
tenant's current published roadmaps with items and live list names in one consistent snapshot,
open CORS, public caching and bilingual Open Government Licence v3.0 attribution. Adds the
public-mode-only `PUBLIC_READ_ROUTES` allow-list in `verify_app_routes`, splits out
`apps/api/openapi-public.json` and `@roadmaps/api-types/public`, and adds local/CI public-mode
startup (`pnpm api:public`). Leaves public-site consumption to `STY-158` and `dev` Cloud Run
public tools/hosting to `STY-163` and `STY-159`.

## Scope

- API layers (`routes/`, `services/`, `repositories/`, `authz/`, `middleware.py`, `app.py`,
  `wire.py`, `openapi.py`, `tools/export_openapi.py`, `packages/api-types/`): public-read router
  mounted only in `ROADMAPS_SERVE_MODE=public`, dedicated `PUBLIC_READ_ROUTES` allow-list in
  `verify_app_routes`, bulk `REPEATABLE READ READ ONLY` repository/service and natural-key wire
  mapper with `schema_version == 2` guard, public header/CORS tier in `RequestContext`,
  `apps/api/openapi-public.json` and `@roadmaps/api-types/public`.
- Local/CI script & container image smoke (`apps/api/scripts/api.sh`, root `package.json`,
  `scripts/container/verify-image.sh`): `pnpm api:public` starting public mode as
  `roadmaps_site_reader_login` with local Jaeger tracing support, and extending
  `verify-image.sh`'s `ROADMAPS_SERVE_MODE=public` smoke.
- Area guide (`apps/api/AGENTS.md`): narrowing `"Send no CORS header"` to editor mode per
  `ADR-020` _STY-157 amendments_.

## Acceptance criteria

### S1: Bulk public read returns all current publications with live lists in one consistent snapshot

**Given** a tenant (`dhcw`) with published roadmaps whose pinned `schema_version = 2` snapshots
reference active and retired families, categories, organisations and tags, plus unpublished
roadmaps, saved-but-unpublished draft changes, scratches and retired roadmaps
**When** an unauthenticated caller sends `GET /api/v1/public/dhcw/roadmaps` to the API running in
`ROADMAPS_SERVE_MODE=public`
**Then** the API resolves `dhcw` in a short lookup transaction using the exact-slug GUC and reads
current publications, pinned snapshots and all four lists in one `REPEATABLE READ READ ONLY`
transaction, returning `200 OK` with camelCase JSON containing:

- `tenant`: `{ slug, name: { en, cy } }`
- `licence`: `{ name: { en: "Open Government Licence v3.0", cy: "Trwydded Llywodraeth Agored v3.0" }, url: { en: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/", cy: "https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/" } }`
- `roadmaps`: ordered by `slug`, each carrying `slug`, `title`, `family` (`{ name, colour } | null`),
  `category` (`{ key, name, position } | null`), `statusLabel`, `productLead`, `lastUpdated`,
  `vision`, `serviceDescription`, `publishedAt`, and `items` ordered by placement page order then
  `position` (each carrying `placement`, `title`, `description`, `expectedOutcome`, `phase`,
  `details` as canonical hyphen-per-level `{ en, cy } | null`, `tags: [{ name }]` sorted
  deterministically under `COLLATE "C"` by `(lower(name_en), name_en)`, and
  `organisations: [{ code, shortName, name, national }]` with `national` first then by `code` under
  `COLLATE "C"`)
  **And** every bilingual field uses `LocalisedTextResponse` (`{ en, cy }` with `cy` nullable and no
  server-side English fallback), zero internal UUIDv7s or `retiredAt` fields appear anywhere in the
  response, live renames of families, categories, organisations or tags appear without
  republishing (subject to the 300 s cache TTL), referenced retired list entries resolve
  transparently, and unpublished roadmaps, draft edits, scratches, retired roadmaps, history and
  people are completely absent.

### S2: Unknown or malformed tenant slug answers `404`; tenant with no publications answers `200 []`

**Given** the API running in `ROADMAPS_SERVE_MODE=public`
**When** a caller requests `GET /api/v1/public/no-such-tenant/roadmaps` or a malformed slug such as
`GET /api/v1/public/INVALID_SLUG!/roadmaps` (outside 2–63 chars or `TENANT_SLUG_PATTERN`)
**Then** both answer `404` with `ErrorCode.NOT_FOUND` (`request.not_found`), with the malformed
slug rejected before touching PostgreSQL
**And** requesting a known tenant with zero current publications answers `200 OK` with the `tenant`
and `licence` metadata and `roadmaps: []`.

### S3: Public response headers, open CORS, OGL Link header and no preflight `OPTIONS`

**Given** the API running in `ROADMAPS_SERVE_MODE=public`
**When** `GET /api/v1/public/{tenantSlug}/roadmaps` answers `200 OK`
**Then** `RequestContext` selects the public tier by matched endpoint object identity and sends
`Cache-Control: public, max-age=300`, `Access-Control-Allow-Origin: *`,
`Cross-Origin-Resource-Policy: cross-origin`,
`Link: <https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/>; rel="license"`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
`Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (and HSTS when `sends_hsts`
is true), with no `Set-Cookie`, no `Access-Control-Allow-Credentials` and no `Vary: Origin`
**And** `404` and `5xx` responses in public mode send `Access-Control-Allow-Origin: *` and
`Cache-Control: no-store` so cross-origin callers can read the error envelope and CDNs never cache
refusals
**And** `OPTIONS /api/v1/public/{tenantSlug}/roadmaps` answers `405 request.method_not_allowed`
(no preflight needed for simple `GET`s) and `guarded_handler` never reads `app.state.editor_origin`
on `GET`.

### S4: Serving-mode isolation and fail-closed `verify_app_routes`

**Given** `create_app` in `editor` mode and in `public` mode
**When** `ROADMAPS_SERVE_MODE=editor` starts
**Then** `/api/v1/public/{tenantSlug}/roadmaps` is not mounted, answers `404`, no response carries
any `Access-Control-Allow-*` header, and manually attaching a public-read route in editor mode
fails `verify_app_routes` at start-up (`PUBLIC_READ_ROUTES` is admitted only in public mode)
**And** when `ROADMAPS_SERVE_MODE=public` starts, zero editor, auth or session routes are mounted
and `PublicSettings` continues to refuse any editor or OIDC setting.

### S5: Snapshot version guard and cross-tenant isolation

**Given** two tenants with published roadmaps in the same database
**When** Tenant A's public endpoint is requested
**Then** zero roadmaps, items or list entries from Tenant B appear
**And** if a pinned publication references a snapshot with `schema_version != 2`, the mapper fails
loudly (`500 server.internal_error` logged with safe fields) rather than passing raw JSONB through.

### S6: Split public OpenAPI document and `@roadmaps/api-types/public` contract

**Given** `apps/api/tools/export_openapi.py` and `packages/api-types/`
**When** `pnpm api:contract` runs offline without a database
**Then** `apps/api/openapi.json` stays unchanged for editor routes, `apps/api/openapi-public.json`
is generated from `create_app(PublicSettings)` with OGL v3.0 `info.license` metadata,
`packages/api-types` exports the generated public TypeScript types and `zod/mini` schemas under
`@roadmaps/api-types/public` without colliding with editor schema names, and
`pnpm api:contract:check` fails on drift in either document or generated output.

### S7: Local and CI public-mode startup and OpenTelemetry tracing

**Given** the local PostgreSQL container and seeded database
**When** a developer or CI runs `pnpm api:public` (`apps/api/scripts/api.sh public`)
**Then** the API starts in `ROADMAPS_SERVE_MODE=public` connected as `roadmaps_site_reader_login`,
serves `/ready` (`200`) and `GET /api/v1/public/dhcw/roadmaps` (`200`), and emits route-template
OpenTelemetry request spans and SQLAlchemy child spans (exporting to Jaeger when locally running).

## Tests

- Real PostgreSQL 18 integration tests (`apps/api/tests/integration/`): bulk public read over
  `roadmaps_site_reader_login`, live list renames, retired list preservation, proof that a
  family/category/organisation/tag referenced only by an unpublished roadmap or draft item never
  appears in the public response, deterministic `COLLATE "C"` ordering, cross-tenant isolation and
  `schema_version != 2` refusal.
- FastAPI `TestClient` tests: `200`/`404`/`405`/`5xx` headers and CORS, `verify_app_routes`
  failing closed when mounting public-read routes in editor mode, `CALL_SPECS` coverage,
  OpenTelemetry span attributes and `export_openapi.py --check` on both OpenAPI documents.
- `scripts/container/verify-image.sh`: extend its existing `ROADMAPS_SERVE_MODE=public` smoke to
  confirm the public route is mounted and fails closed with `roadmaps_site_reader` rules.

## Decisions

- **D1** (owner, 2026-12-07, grilling R1 #2a, after consulting Opus; originally `STY-157` D2): bulk
  endpoint only (`GET /api/v1/public/{tenantSlug}/roadmaps`) in one `REPEATABLE READ READ ONLY`
  transaction, leaving `/{roadmapSlug}` free for future consumers; admitted by a separate
  public-mode-only `PUBLIC_READ_ROUTES` allow-list in `verify_app_routes`.
- **D2** (owner, 2026-12-07, grilling R1 #5a, after consulting Opus; originally `STY-157` D5):
  separate committed `apps/api/openapi-public.json` (exported from `create_app(PublicSettings)`
  with OGL v3.0 `info.license`) and `@roadmaps/api-types/public` subpath export.
- **D3** (owner, 2026-12-07, grilling R1 #6a & R2 #11a, after consulting Opus; originally `STY-157`
  D6): `Cache-Control: public, max-age=300`, `Access-Control-Allow-Origin: *`,
  `Cross-Origin-Resource-Policy: cross-origin` and `Link: <…>; rel="license"` on `200`, skipping
  `ETag`/`304` until `STY-120`'s CDN; `Access-Control-Allow-Origin: *` + `Cache-Control: no-store`
  on public-mode `404`/`5xx`; `OPTIONS` stays `405`.
- **D4** (owner, 2026-12-07, grilling R2 #11a, after consulting Opus + owner Welsh OGL addition;
  originally `STY-157` D7): omit all internal UUIDv7s (natural keys only: `tenant.slug`,
  `roadmap.slug`, `category.key`, `organisation.code`); include bilingual `licence` (`name` and
  `url` as `LocalisedTextResponse`, linking both English and
  `https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/`); malformed
  and unknown `tenantSlug` both return `404 request.not_found`; empty tenant returns `200` with
  `roadmaps: []`.
- **D5** (agent, 2026-12-08, Round 1 review refinement on D3 and D4; originally `STY-157` D9):
  note the 300 s cache window implied by D3 (`max-age=300`) and the `200 []` vs `404`
  tenant-existence residual implied by D4 (slugs are public addresses per `ADR-015` Option 5) for
  owner confirmation on the PR.
- **D6** (owner, 2026-12-08, refine-sizing `1a`): split verbatim from `STY-157` (carrying original
  `STY-157` scenarios `S1`–`S4`, `S6`, `S8`, `S9` as `S1`–`S7`) so the PostgreSQL role/RLS and
  `categories` migration land first in `STY-157` and the HTTP endpoint, headers, split OpenAPI
  contract and `pnpm api:public` ship in this story.

## Starting point

Audited at commit `1fe7ba89`:

- `apps/api/src/roadmaps_api/middleware.py` sets `Cross-Origin-Resource-Policy: same-origin` in
  `SHARED_HEADERS`; public-mode header tiers override CORP to `cross-origin` cleanly.
- `knip` may flag the `@roadmaps/api-types/public` subpath until `STY-158` consumes it; keep an
  explicit, short-lived knip note or remove it in `STY-158`.

## Out of scope

- Database role `roadmaps_site_reader`, restrictive RLS, `categories` `key`/`position` migration
  and `/ready` role check (`STY-157`).
- Per-roadmap detail endpoint `GET /api/v1/public/{tenantSlug}/roadmaps/{roadmapSlug}` (add when a
  single-product consumer exists).
- `ETag` / `If-None-Match` (`304`) and edge Cloud Armor / Cloud CDN caching (`STY-120`).
- Public-site model refactor (`STY-160`), build-time API sync (`STY-158`) and `dev` Cloud Run
  public tools/hosting (`STY-162`, `STY-163`, `STY-159`).

## Delivery

### Departures

- **`Public` schema names** (agent, routine name drift): every response model of the
  public read is named `Public…` (`PublicRoadmapsResponse`, `PublicOrganisationResponse`, …),
  so `@roadmaps/api-types/public` names no schema the editor's contract defines otherwise. The
  four schemas both documents hold (`ErrorCode`, `ErrorResponse`, `LocalisedTextResponse`,
  `RoadmapItemPlacement`) are the same in each, which `packages/api-types/scripts/contract.test.ts`
  holds. `openapi-public.json`'s title is `DHCW Roadmaps public API`.
- **The lookup transaction is read only too** (agent): S1 names `REPEATABLE READ READ ONLY`
  for the read; the short lookup that sets `app.public_tenant_slug` and finds the tenant also
  runs `READ ONLY`, since it writes nothing.
- **Unreadable snapshots beyond the schema version** (agent, S5): besides
  `schema_version != 2`, a pinned snapshot whose content fails validation, or that names a
  family, category, tag or organisation its tenant does not hold, also answers
  `500 server.internal_error` and logs `public_read.snapshot_unreadable` with `tenant_id`,
  `snapshot_id`, `reason` (`schema_version`, `content` or `list_entry`) and `code`.
  `snapshot_id` joins `ALLOWED_EXTRA_FIELDS` (`apps/api/src/roadmaps_api/logs.py`).
- **knip** (agent, _Starting point_): `packages/api-types/src/public/generated/` is ignored
  for `exports`, `types` and `duplicates` beside the editor's generated directory, for the same
  reason (it holds the whole contract, per-operation aliases included), rather than a
  short-lived note for `STY-158` to remove.
- **`pnpm api:public`** (agent, S7): it serves on the slot's `API_PORT`, so it runs instead of
  `pnpm api:dev`, not beside it; it migrates first and, like `pnpm api:dev`, never seeds
  (`pnpm api:seed` gives it DHCW's roadmaps). It exports to the shared Jaeger when one answers
  (`pnpm api:jaeger`).
- **No trailing-slash redirect in public mode** (agent, round 1 review): FastAPI's
  `redirect_slashes` is off in public mode, so `GET /api/v1/public/{tenantSlug}/roadmaps/`
  answers S3's readable `404` rather than a `307` that carries no CORS header; editor mode
  still redirects.
- **The image smoke** (agent, _Tests_): `verify-image.sh` runs public mode with no database,
  so it proves the public read mounted and failing closed (`503` with the refusal headers), a
  malformed slug `404` and `OPTIONS` `405`, not a `200`; the `200` is held by the integration
  tests and the observed S7 run.

### Contract for dependents

- `STY-158`: import the types and `zod/mini` schemas from `@roadmaps/api-types/public`
  (`zPublicRoadmapsResponse` parses the whole answer). `GET /api/v1/public/{tenantSlug}/roadmaps`
  answers `200` with `{ tenant, licence, roadmaps }` ordered as S1 sets, `404 request.not_found`
  for an unknown or malformed slug, `503 service.unavailable` with the database down and
  `500 server.internal_error` for a snapshot it cannot map; refusals carry the `ErrorResponse`
  envelope, `Access-Control-Allow-Origin: *` and `Cache-Control: no-store`. `lastUpdated` is an
  ISO date or `null`, `publishedAt` an ISO date-time, `details` the canonical hyphen-per-level
  outline per language, and an organisation's `shortName` a plain string.
- `STY-163`, `STY-159`: a public-mode process needs `ROADMAPS_SERVE_MODE=public`, a site-reader
  login (`roadmaps_site_reader_login` locally) and its `ROADMAPS_ALLOWED_HOSTS`;
  `apps/api/scripts/api.sh`'s `serve_public` is the worked local example. The `200` is cacheable
  for 300 s (`public, max-age=300`) with no `ETag` until `STY-120`'s CDN, and `OPTIONS` answers
  `405` with no CORS header, so the public site's simple `GET` needs no preflight.
- A new public-read route joins `PUBLIC_READ_ROUTES` (`apps/api/src/roadmaps_api/authz/routing.py`),
  which `verify_app_routes` admits only when `app.state.serves_public_read` is set (public
  mode), and takes its `200` headers from `_serve_public_read` in `apps/api/src/roadmaps_api/app.py`.
- `STY-158`: knip's ignore of `packages/api-types/src/public/generated/` is permanent (see
  Departures), so there is no temporary `/public` allow-list to remove.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `apps/api/tests/integration/test_public_read.py` (`test_the_read_answers_the_tenant_s_publications_whole_by_natural_keys`: the whole answer over the site reader's login, live renames and retired entries resolved, unpublished, draft, scratch and retired roadmaps and draft-only list entries absent, no UUID), written first: red with the route unmounted                              |
| S1       | red by dropping each `COLLATE "C"` (organisation code; tag order, with `Éclair` against `Ehealth` and `e-health`), `national` first, the roadmaps' slug order and the items' placement order                                                                                                                                                                                                 |
| S1       | `test_the_read_sees_one_snapshot_read_only`: a rename committed mid-read is unseen until the next read, the transaction `repeatable read` and read only; red by dropping `REPEATABLE READ` and by dropping `postgresql_readonly`                                                                                                                                                             |
| S2       | `test_a_tenant_with_nothing_published_answers_no_roadmap`, `test_a_slug_no_tenant_holds_is_not_found`, `test_a_malformed_slug_is_not_found_before_any_statement` (no statement run), red with the slug check skipped; the slug's form in `apps/api/tests/test_route_policies.py` (`test_is_tenant_slug_holds_the_tenants_slug_form`)                                                         |
| S3       | `test_the_read_s_answer_is_public_cacheable_and_licensed`; `apps/api/tests/test_public_mode.py` (`test_a_refusal_is_readable_cross_origin_and_never_cached`: malformed slug, sub-path, trailing slash (red with slash redirects on), database down and an unexpected error; `test_options_on_the_public_read_is_no_preflight`)                                                               |
| S4       | `apps/api/tests/test_route_policies.py` (`test_every_route_on_create_app_is_classified_and_public_routes_match_allow_list` in both modes, `test_verify_app_routes_refuses_every_illicit_route` with a public read added in editor mode, `test_public_mode_admits_no_public_route_but_its_own`), red with `serves_public_read` always set; `test_headers.py` (editor 404 with no CORS header) |
| S4       | `test_public_mode.py` (`test_public_mode_holds_no_route_but_the_probes_and_the_public_read`, `test_every_editor_and_session_path_is_not_found`); `apps/api/tests/integration/test_authorisation.py` (`CALL_SPECS` and the sweeps over both modes' apps)                                                                                                                                      |
| S5       | `test_each_tenant_reads_its_own_publications_alone`; `test_a_snapshot_the_read_cannot_map_fails_loudly` (schema version 3, content with no items, a family the tenant does not hold: `500` and the log line)                                                                                                                                                                                 |
| S6       | `apps/api/tests/test_export_openapi.py` (both documents, editor's unchanged, either one's drift failing the check); `packages/api-types/scripts/contract.test.ts` (each contract generated from its document, the public one's drift exiting 1, shared schema names equal)                                                                                                                   |
| S7       | `test_the_read_is_traced_by_its_route_template_its_queries_its_children`; observed run: `pnpm api:public` on the seeded dev database answered `/ready` `200` and `GET /api/v1/public/dhcw/roadmaps` `200` with S3's headers, and Jaeger received `GET /api/v1/public/{tenantSlug}/roadmaps` with `http.route` and eight SQL child spans                                                      |
| S3, S4   | `scripts/container/verify-image.sh` on a locally built image: public mode's 404s, `/ready` and the public read `503` with the refusal headers, `OPTIONS` `405`; `scripts/container/verify-dev-stack.sh` passed                                                                                                                                                                               |
