# STY-157: Unauthenticated public read API for published roadmaps

- **Status**: Proposed — grilled in rounds 1–2 with Opus (2026-12-07); ready to start
- **Type**: Feature + Docs
- **Area**: API + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-118](../_archive/EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md)
  (hard),
  [STY-140](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md)
  (hard),
  [STY-148](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md)
  (hard)
- **Binding ADRs**: ADR-008, ADR-015 §Publication, §Roles & §STY-157 amendments, ADR-017 §The
  public read & §STY-157 amendments, ADR-019 §STY-157 amendments, ADR-020 §STY-118 & §STY-157
  amendments
- **Suggested model**: Opus — dedicated read-only DB role and restrictive RLS, public-mode
  route allow-list, OpenAPI contract split and response-header boundaries
- **Delivered**: _(PR link in merge history)_

## Summary

Adds the unauthenticated, read-only public API endpoint `GET /api/v1/public/{tenantSlug}/roadmaps`
served only under `ROADMAPS_SERVE_MODE=public` (never on the editor host), returning a tenant's
current published roadmaps with items and live list names in one consistent snapshot, open CORS,
public caching and bilingual Open Government Licence v3.0 attribution. Introduces a dedicated
read-only database role (`roadmaps_site_reader`) with restrictive RLS so PostgreSQL physically
blocks drafts, scratches, retired roadmaps, history and people, adds `key` and `position` to
`categories`, splits out `apps/api/openapi-public.json` and `@roadmaps/api-types/public`, and adds
local/CI public-mode startup (`pnpm api:public`). Leaves public-site consumption to `STY-158` and
`dev` Cloud Run hosting to `STY-159`.

## Scope

- Database & migrations (`apps/api/src/roadmaps_api/bootstrap.sql`, Alembic migration,
  `models.py`, `tools/bootstrap_database.py`, `tools/seed/`): fifth mutually exclusive caller role
  `roadmaps_site_reader` (plus local `roadmaps_site_reader_login`), exact `SELECT` grants on
  `tenants (id, slug, name_en, name_cy)`, `publications`, `snapshots`, `families`, `categories`,
  `organisations`, `tags` and `alembic_version`; `AS RESTRICTIVE` `SELECT` policies on
  `publications` (`ended_at IS NULL`) and `snapshots` (active roadmap publication only);
  exact-slug GUC `SELECT` policy on `tenants` scoped to `roadmaps_site_reader` alone, with the
  existing `tenant_or_active_member_select` policy rescoped to `roadmaps_app, roadmaps_owner` so
  `roadmaps_site_reader` never evaluates its `memberships` subquery; `categories`
  `key` and `position` columns (backfilled with collision handling, unique `(tenant_id, key)`) and
  `'lists'` snapshot `schema_version = 3`.
- API layers (`routes/`, `services/`, `repositories/`, `authz/`, `middleware.py`, `app.py`,
  `openapi.py`, `tools/export_openapi.py`): public-read router mounted only in
  `ROADMAPS_SERVE_MODE=public`, dedicated `PUBLIC_READ_ROUTES` allow-list in `verify_app_routes`,
  `/ready` checking `roadmaps_site_reader` in public mode, public header/CORS tier in
  `RequestContext`, `apps/api/openapi-public.json` and `@roadmaps/api-types/public`.
- Local/CI script (`apps/api/scripts/api.sh`, root `package.json`): `pnpm api:public` starting
  public mode as `roadmaps_site_reader_login` with local Jaeger tracing support.
- Security records & area guide (`docs/analysis/identity-threat-model.md` — updating `TM-54` role
  counts and `TB3→TB5` for `roadmaps_site_reader`, leaving owner-only §7 untouched — and
  `apps/api/AGENTS.md` narrowing `"Send no CORS header"` to editor mode per `ADR-020` _STY-157
  amendments_).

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

### S5: Database-enforced published-only isolation under `roadmaps_site_reader`

**Given** a real PostgreSQL 18 database bootstrapped with `bootstrap.sql` and migrated through the
new revision
**When** a connection logs in as `roadmaps_site_reader_login` (member of `roadmaps_site_reader`
alone, mutually exclusive with all other caller roles)
**Then** PostgreSQL grants `SELECT` only on `tenants (id, slug, name_en, name_cy)`,
`publications`, `snapshots`, `families`, `categories`, `organisations`, `tags` and
`alembic_version`, with zero privileges on `roadmaps`, `roadmap_items`, `roadmap_scratches`,
`people`, `identities`, `sessions`, `memberships`, `invitations`, `change_sets`,
`change_summaries`, `roles`, `role_permissions` or any write/definer routine
**And** `AS RESTRICTIVE` `SELECT` policies for `roadmaps_site_reader` hide ended publications
(`ended_at IS NOT NULL`), unpublished draft snapshots and `'lists'` snapshots even on a raw
`SELECT *` inside a tenant transaction
**And** `tenant_or_active_member_select` on `tenants` is rescoped to
`roadmaps_app, roadmaps_owner` (never granting `memberships` to `roadmaps_site_reader`), so
querying `tenants` as `roadmaps_site_reader_login` returns zero rows with no
`app.public_tenant_slug`, returns only the matching tenant row for an exact slug, and succeeds
with zero privileges on `memberships`, while `roadmaps_app` keeps identical membership lookup
behaviour and does not inherit the public slug policy
**And** `/ready` verifies the connection holds `roadmaps_site_reader` (and nothing more) in public
mode, while continuing to verify `roadmaps_app` in editor mode.

### S6: Snapshot version guard and cross-tenant isolation

**Given** two tenants with published roadmaps in the same database
**When** Tenant A's public endpoint is requested
**Then** zero roadmaps, items or list entries from Tenant B appear
**And** if a pinned publication references a snapshot with `schema_version != 2`, the mapper fails
loudly (`500 server.internal_error` logged with safe fields) rather than passing raw JSONB through.

### S7: `categories` `key` and `position` schema, backfill, seed and `'lists'` snapshot v3

**Given** the Alembic migration adding `key` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, `UNIQUE (tenant_id, key)`,
length-bounded) and `position` (`INTEGER >= 1`) to `categories`
**When** the migration upgrades existing rows and `tools/seed/` seeds DHCW's six categories
**Then** existing rows receive deterministic collision-free keys derived from `name_en` and
sequential positions, seeded DHCW categories carry the public site's six canonical keys and display
order, `sign_off_lists_change_set[_internal]` writes `schema_version = 3` `'lists'` snapshots
including `key` and `position` (keeping v1 and v2 snapshots valid), and `test_every_text_column_is_bounded`
and the model-vs-migration drift check pass.

### S8: Split public OpenAPI document and `@roadmaps/api-types/public` contract

**Given** `apps/api/tools/export_openapi.py` and `packages/api-types/`
**When** `pnpm api:contract` runs offline without a database
**Then** `apps/api/openapi.json` stays unchanged for editor routes, `apps/api/openapi-public.json`
is generated from `create_app(PublicSettings)` with OGL v3.0 `info.license` metadata,
`packages/api-types` exports the generated public TypeScript types and `zod/mini` schemas under
`@roadmaps/api-types/public` without colliding with editor schema names, and
`pnpm api:contract:check` fails on drift in either document or generated output.

### S9: Local and CI public-mode startup and OpenTelemetry tracing

**Given** the local PostgreSQL container and seeded database
**When** a developer or CI runs `pnpm api:public` (`apps/api/scripts/api.sh public`)
**Then** the API starts in `ROADMAPS_SERVE_MODE=public` connected as `roadmaps_site_reader_login`,
serves `/ready` (`200`) and `GET /api/v1/public/dhcw/roadmaps` (`200`), and emits route-template
OpenTelemetry request spans and SQLAlchemy child spans (exporting to Jaeger when locally running).

## Tests

- Real PostgreSQL 18 integration tests (`apps/api/tests/integration/`): privilege inventory proving
  exact `roadmaps_site_reader` grants, restrictive RLS proofs (draft snapshots, ended publications,
  `'lists'` snapshots, `tenants` lookup with/without `app.public_tenant_slug` under zero
  `memberships` privileges, preserved `roadmaps_app` membership lookup, cross-tenant isolation),
  live list renames, retired list preservation, proof that a family/category/organisation/tag
  referenced only by an unpublished roadmap or draft item never appears in the public response,
  deterministic `COLLATE "C"` ordering, `schema_version != 2` refusal, `categories` backfill and
  `'lists'` snapshot v3 compatibility.
- FastAPI `TestClient` tests: `200`/`404`/`405`/`5xx` headers and CORS, `verify_app_routes`
  failing closed when mounting public-read routes in editor mode, `CALL_SPECS` coverage, OpenTelemetry
  span attributes and `export_openapi.py --check` on both OpenAPI documents.
- `scripts/container/verify-image.sh`: extend its existing `ROADMAPS_SERVE_MODE=public` smoke to
  confirm the public route is mounted and fails closed with `roadmaps_site_reader` rules.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q3): lives in `EPC-028` serving build-time API
  sync (`STY-158` D1).
- **D2** (owner, 2026-12-07, grilling R1 #2a, after consulting Opus): bulk endpoint only
  (`GET /api/v1/public/{tenantSlug}/roadmaps`) in one `REPEATABLE READ READ ONLY` transaction,
  leaving `/{roadmapSlug}` free for future consumers; admitted by a separate public-mode-only
  `PUBLIC_READ_ROUTES` allow-list in `verify_app_routes`.
- **D3** (owner, 2026-12-07, grilling R1 #3a, after consulting Opus): dedicated read-only caller
  role `roadmaps_site_reader` + `AS RESTRICTIVE` RLS policies on `publications` (`ended_at IS NULL`)
  and `snapshots` (active roadmap publication only), amending `ADR-015` §Publication; `/ready`
  checks `roadmaps_site_reader` in public mode.
- **D4** (owner, 2026-12-07, grilling R1 #4a, after consulting Opus): exact-slug GUC `SELECT` RLS
  policy on `tenants` scoped to `roadmaps_site_reader` alone (`SELECT (id, slug, name_en, name_cy)`),
  using two short transactions reusing `_apply_tenant_and_person` (no new `SECURITY DEFINER`
  routine or definer role).
- **D5** (owner, 2026-12-07, grilling R1 #5a, after consulting Opus): separate committed
  `apps/api/openapi-public.json` (exported from `create_app(PublicSettings)` with OGL v3.0
  `info.license`) and `@roadmaps/api-types/public` subpath export.
- **D6** (owner, 2026-12-07, grilling R1 #6a & R2 #11a, after consulting Opus):
  `Cache-Control: public, max-age=300`, `Access-Control-Allow-Origin: *`,
  `Cross-Origin-Resource-Policy: cross-origin` and `Link: <…>; rel="license"` on `200`, skipping
  `ETag`/`304` until `STY-120`'s CDN; `Access-Control-Allow-Origin: *` + `Cache-Control: no-store`
  on public-mode `404`/`5xx`; `OPTIONS` stays `405`.
- **D7** (owner, 2026-12-07, grilling R2 #11a, after consulting Opus + owner Welsh OGL addition):
  omit all internal UUIDv7s (natural keys only: `tenant.slug`, `roadmap.slug`, `category.key`,
  `organisation.code`); include bilingual `licence` (`name` and `url` as `LocalisedTextResponse`,
  linking both English and `https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/`);
  malformed and unknown `tenantSlug` both return `404 request.not_found`; empty tenant returns
  `200` with `roadmaps: []`.
- **D8** (owner, 2026-12-07, grilling R1 #8a & R2 #12a, after consulting Opus): add immutable `key`
  and `position` to `categories` inside `STY-157`'s migration (plus seeder and `'lists'` snapshot
  v3); future `EPC-026` category creation will derive `key` once from `name_en` and append
  `position = max + 1`, keeping room for future editable description, colour and icon in the editor.
- **D9** (agent, 2026-12-08, Round 1 review refinement on D3, D4, D6, D7): rescope existing
  `tenant_or_active_member_select` on `tenants` (`ALTER POLICY … TO roadmaps_app, roadmaps_owner`)
  so `roadmaps_site_reader` can execute D4's slug lookup with zero `memberships` privileges (never
  granting `memberships`); note the 300 s cache window implied by D6 (`max-age=300`) and the
  `200 []` vs `404` tenant-existence residual implied by D7 (slugs are public addresses per
  `ADR-015` Option 5) for owner confirmation on the PR.

## Starting point

Audited at commit `1fe7ba89`:

- `apps/api/src/roadmaps_api/bootstrap.sql` validates closed role/ownership lists (`caller_roles`,
  `inert_roles`, pairwise exclusivity and `CREATE` checks); adding `roadmaps_site_reader` updates
  those lists and `tests/integration/test_schema_and_privileges.py`.
- `apps/api/src/roadmaps_api/middleware.py` sets `Cross-Origin-Resource-Policy: same-origin` in
  `SHARED_HEADERS`; public-mode header tiers override CORP to `cross-origin` cleanly.
- `knip` may flag the `@roadmaps/api-types/public` subpath until `STY-158` consumes it; keep an
  explicit, short-lived knip note or remove it in `STY-158`.

## Out of scope

- Per-roadmap detail endpoint `GET /api/v1/public/{tenantSlug}/roadmaps/{roadmapSlug}` (add when a
  single-product consumer exists).
- `ETag` / `If-None-Match` (`304`) and edge Cloud Armor / Cloud CDN caching (`STY-120`).
- Editor UI for editing category `key`, `position`, description, colour or icon (future `EPC-026` /
  `EPC-027` work).
- Public-site model refactor (`STY-160`), build-time API sync (`STY-158`) and `dev` Cloud Run
  public service (`STY-159`).
