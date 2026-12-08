# STY-157: Public-read database role, restrictive RLS and `categories` key/position

- **Status**: Proposed — grilled in rounds 1–2 with Opus (2026-12-07); HTTP endpoint, headers,
  split OpenAPI and local startup split to `STY-161` (2026-12-08); ready to start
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
- **Binding ADRs**: ADR-015 §Publication, §Roles & §STY-157 amendments, ADR-017 §STY-091, §STY-103
  & §STY-157 amendments
- **Suggested model**: Opus — dedicated read-only DB role, restrictive RLS and `tenants` policy
  rescoping, `categories` backfill migration and `'lists'` snapshot v3
- **Delivered**: _(PR link in merge history)_

## Summary

Introduces the database security and schema foundation for unauthenticated public reads: a fifth
mutually exclusive, read-only database role (`roadmaps_site_reader`, plus local
`roadmaps_site_reader_login`) with restrictive RLS so PostgreSQL physically blocks drafts,
scratches, retired roadmaps, history and people, an exact-slug GUC `SELECT` policy on `tenants`
(rescoping `tenant_or_active_member_select` to `roadmaps_app, roadmaps_owner`), `/ready` role
verification for `ROADMAPS_SERVE_MODE=public`, `categories` `key` and `position` columns with
`'lists'` snapshot `schema_version = 3`, and the matching `identity-threat-model.md` update.
Leaves the HTTP bulk public read endpoint, response headers, split OpenAPI contract and
`pnpm api:public` startup to `STY-161`, public-site consumption to `STY-158` and `dev` Cloud Run
hosting to `STY-159`/`STY-162`/`STY-163`.

## Scope

- Database & migrations (`apps/api/src/roadmaps_api/bootstrap.sql`, `roles.py`, Alembic migration,
  `models.py`, `tools/bootstrap_database.py`, `tools/seed/`): fifth mutually exclusive caller role
  `roadmaps_site_reader` (plus local `roadmaps_site_reader_login`), exact `SELECT` grants on
  `tenants (id, slug, name_en, name_cy)`, `publications`, `snapshots`, `families`, `categories`,
  `organisations`, `tags` and `alembic_version`; `AS RESTRICTIVE` `SELECT` policies on
  `publications` (`ended_at IS NULL`) and `snapshots` (active roadmap publication only);
  exact-slug GUC `SELECT` policy on `tenants` scoped to `roadmaps_site_reader` alone, with the
  existing `tenant_or_active_member_select` policy rescoped to `roadmaps_app, roadmaps_owner` so
  `roadmaps_site_reader` never evaluates its `memberships` subquery; `categories` `key` and
  `position` columns (backfilled with collision handling, unique `(tenant_id, key)`) and `'lists'`
  snapshot `schema_version = 3`.
- Readiness probe (`apps/api/src/roadmaps_api/services/readiness.py`, `app.py`): `/ready` checking
  `roadmaps_site_reader` (and nothing more) in `ROADMAPS_SERVE_MODE=public` while continuing to
  verify `roadmaps_app` in editor mode.
- Security record (`docs/analysis/identity-threat-model.md`): updating `TM-54` role counts and
  `TB3→TB5` for `roadmaps_site_reader`, leaving owner-only §7 untouched.

## Acceptance criteria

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

### S7: `categories` `key` and `position` schema, backfill, seed and `'lists'` snapshot v3

**Given** the Alembic migration adding `key` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, `UNIQUE (tenant_id, key)`,
length-bounded) and `position` (`INTEGER >= 1`) to `categories`
**When** the migration upgrades existing rows and `tools/seed/` seeds DHCW's six categories
**Then** existing rows receive deterministic collision-free keys derived from `name_en` and
sequential positions, seeded DHCW categories carry the public site's six canonical keys and display
order, `sign_off_lists_change_set[_internal]` writes `schema_version = 3` `'lists'` snapshots
including `key` and `position` (keeping v1 and v2 snapshots valid), and `test_every_text_column_is_bounded`
and the model-vs-migration drift check pass.

## Tests

- Real PostgreSQL 18 integration tests (`apps/api/tests/integration/`): privilege inventory proving
  exact `roadmaps_site_reader` grants, restrictive RLS proofs (draft snapshots, ended publications,
  `'lists'` snapshots, `tenants` lookup with/without `app.public_tenant_slug` under zero
  `memberships` privileges, preserved `roadmaps_app` membership lookup, cross-tenant isolation),
  `/ready` role verification for public mode vs editor mode, `categories` backfill (including
  collision handling and seeded DHCW keys/positions), `'lists'` snapshot v3 compatibility,
  `test_every_text_column_is_bounded` and model-vs-migration drift check.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q3): lives in `EPC-028` serving build-time API
  sync (`STY-158` D1).
- **D3** (owner, 2026-12-07, grilling R1 #3a, after consulting Opus): dedicated read-only caller
  role `roadmaps_site_reader` + `AS RESTRICTIVE` RLS policies on `publications` (`ended_at IS NULL`)
  and `snapshots` (active roadmap publication only), amending `ADR-015` §Publication; `/ready`
  checks `roadmaps_site_reader` in public mode.
- **D4** (owner, 2026-12-07, grilling R1 #4a, after consulting Opus): exact-slug GUC `SELECT` RLS
  policy on `tenants` scoped to `roadmaps_site_reader` alone (`SELECT (id, slug, name_en, name_cy)`),
  using two short transactions reusing `_apply_tenant_and_person` (no new `SECURITY DEFINER`
  routine or definer role).
- **D8** (owner, 2026-12-07, grilling R1 #8a & R2 #12a, after consulting Opus): add immutable `key`
  and `position` to `categories` inside `STY-157`'s migration (plus seeder and `'lists'` snapshot
  v3); future `EPC-026` category creation will derive `key` once from `name_en` and append
  `position = max + 1`, keeping room for future editable description, colour and icon in the editor.
- **D9** (agent, 2026-12-08, Round 1 review refinement on D3 and D4): rescope existing
  `tenant_or_active_member_select` on `tenants` (`ALTER POLICY … TO roadmaps_app, roadmaps_owner`)
  so `roadmaps_site_reader` can execute D4's slug lookup with zero `memberships` privileges (never
  granting `memberships`).
- **D10** (owner, 2026-12-08, refine-sizing `1a`): split the HTTP bulk public read endpoint,
  public headers/CORS, `PUBLIC_READ_ROUTES`, split `openapi-public.json` / `@roadmaps/api-types/public`
  and `pnpm api:public` (`S1`–`S4`, `S6`, `S8` and `S9`, carrying original `D2`, `D5`, `D6`, `D7`)
  verbatim into `STY-161` so this story stays focused on PostgreSQL role/RLS isolation,
  `categories` `key`/`position`, `'lists'` snapshot v3 and `/ready` role verification (keeping
  surviving scenario IDs `S5` and `S7` unrenumbered).

## Starting point

Audited at commit `1fe7ba89`:

- `apps/api/src/roadmaps_api/bootstrap.sql` validates closed role/ownership lists (`caller_roles`,
  `inert_roles`, pairwise exclusivity and `CREATE` checks); adding `roadmaps_site_reader` updates
  those lists and `tests/integration/test_schema_and_privileges.py`.

## Out of scope

- Bulk public read HTTP endpoint, public headers/CORS, `PUBLIC_READ_ROUTES`, split OpenAPI
  contract and `pnpm api:public` (`STY-161`).
- Per-roadmap detail endpoint `GET /api/v1/public/{tenantSlug}/roadmaps/{roadmapSlug}` (add when a
  single-product consumer exists).
- `ETag` / `If-None-Match` (`304`) and edge Cloud Armor / Cloud CDN caching (`STY-120`).
- Editor UI for editing category `key`, `position`, description, colour or icon (future `EPC-026` /
  `EPC-027` work).
- Public-site model refactor (`STY-160`), build-time API sync (`STY-158`) and `dev` Cloud Run
  public hosting (`STY-162`, `STY-163`, `STY-159`).
