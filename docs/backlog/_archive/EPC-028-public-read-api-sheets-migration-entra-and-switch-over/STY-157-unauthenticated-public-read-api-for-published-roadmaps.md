# STY-157: Public-read database role, restrictive RLS and `categories` key/position

- **Status**: Done — delivered on `feat/sty-157-public-read-db-role-rls-categories`
- **Type**: Feature + Docs
- **Area**: API + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-118](../EPC-023-hosting-and-infrastructure-security/STY-118-production-container-image-and-api-static-serving.md)
  (hard),
  [STY-140](../EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md)
  (hard),
  [STY-148](../EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md)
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

## Delivery

### Departures

- **Revision name** (agent, routine path drift): the revision is
  `0015_site_reader_categories`, since Alembic's `alembic_version.version_num` holds 32
  characters at most.
- **`p.tenant_id` join left out of the snapshots policy** (agent): ADR-015 _STY-157
  amendments_ names `snapshot_id = snapshots.id` and `ended_at IS NULL`; both are in the
  restrictive policy, and a `p.tenant_id = snapshots.tenant_id` join would add nothing.
  `publications`' composite foreign key onto `snapshots (tenant_id, scope_id, id)` already
  makes a pinned snapshot its publication's tenant's, and the subquery runs under the site
  reader's own policies on `publications`, the tenant one included, so it finds only the
  transaction's tenant's publications. That foreign key also implies the policy's
  `scope = 'roadmap'` conjunct (a `'lists'` snapshot has no `scope_id`), and
  `publications`' own restrictive policy implies its `p.ended_at IS NULL`: each stays as the
  ADR's stated defence in depth, and breaking either alone leaves the proofs green (Scenario
  evidence).
- **Category key derivation** (agent, D8 "derived once from `name_en`"): lower case, each run
  of anything but `a-z0-9` one hyphen, trimmed, cut to 54 code points (key bound 64), with
  `category` when nothing is left and `-2`, `-3`, … appended in `id` order on a collision
  within the tenant. Non-ASCII letters drop rather than fold, since the migration uses no
  extension. Positions are `1..n` per tenant in `id` (UUIDv7, creation) order. The backfill
  runs with the two lists triggers disabled and row-level security unforced inside the
  migration's transaction, so it opens no change set: it is schema evolution, and the next
  lists sign-off snapshots the keys.
- **Key and position are insert-only** (agent): `roadmaps_app` keeps its table-level `INSERT`
  on `categories`, which covers both columns, and is granted no `UPDATE` of either; `position`
  is `>= 1` and not unique, so a later reorder needs no deferred constraint.
- **Lists summary allow-list** (agent): `record_lists_change_summary` also records a
  category's `key` and `position` when one is added or removed, so history names what a
  `schema_version = 3` snapshot holds.
- **Readiness wiring** (agent): `services/readiness.serving_role(settings)` picks the caller
  role once in `create_app` (`app.state.serving_role`); `ReadinessRepository.login_is_safe`
  takes it as `caller_role`.

### Contract for dependents

- `STY-161`: the public read sets `app.public_tenant_slug`
  (`database.PUBLIC_TENANT_SLUG_SETTING`) with `set_config(…, true)` in its lookup
  transaction; the session listener does not set it yet. With it unset or empty,
  `roadmaps_site_reader` finds no tenant, and a tenant set through `app.tenant_id` shows it
  none either. The role reads the four lists whole within the tenant, retired entries and
  ones no published roadmap names included, so the read filters them.
- `STY-161`, `STY-162`, `STY-163`: a public-mode process must log in as a member of
  `roadmaps_site_reader` alone, or `/ready` answers 503 (`readiness.login_unsafe`); locally
  `roadmaps_site_reader_login` (password `roadmaps`), where hosted an IAM login EPC-023
  creates and grants that role.
- `categories.key` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, at most 64) is unique per tenant across
  active and retired rows and never updated; `position` is an integer `>= 1`, not unique, so
  a reader orders by `(position, key)`. A future category write (EPC-026) supplies both; how
  it derives the key is that story's to decide, since the backfill drops non-ASCII letters
  where `short_name_slug`, which the test helpers use, folds them (`Ŵŷ` is `category` to one
  and `wy` to the other).
- `'lists'` snapshots are `schema_version = 3` from this revision, each category with `key`
  and `position`; version 1 and 2 snapshots stay as stored.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S5       | `apps/api/tests/integration/test_schema_and_privileges.py` (`test_exact_privileges_and_definer_bounds_after_migration`: exact table, column and routine grants, `memberships` and every other table none)                                                                                                                                                                                                                                                                                                  |
| S5       | `apps/api/tests/integration/test_site_reader.py` (active publication and pinned snapshot only, on a raw `SELECT *`; no tenant set and another tenant; exact-slug `tenants` lookup; no `memberships` privilege; `roadmaps_app` lookup unchanged)                                                                                                                                                                                                                                                            |
| S5       | `apps/api/tests/integration/test_bootstrap.py` (five caller roles, exclusivity and `CREATE` refusals, five local logins), `test_migrations.py` (`alembic_version` grants)                                                                                                                                                                                                                                                                                                                                  |
| S5       | `apps/api/tests/integration/test_readiness.py` (`test_ready_in_public_mode_serves_the_site_reader_s_login_alone`, `test_ready_refuses_non_app_caller_logins`), written first: red with the site reader refused and the app login served in public mode                                                                                                                                                                                                                                                     |
| S5       | red by breaking each policy condition: `ended_at IS NULL` on `publications`, `p.snapshot_id = snapshots.id`, the slug match, the `ALTER POLICY` rescope, and the slug policy's `TO roadmaps_site_reader`; `p.ended_at IS NULL` red together with `publications`' policy; `scope = 'roadmap'` and the slug's `NULLIF` stay green alone (implied by the foreign key and `tenants`' slug format)                                                                                                              |
| S5       | red by dropping `roadmaps_site_reader` from `bootstrap.sql`'s caller list and from its `CREATE` check list                                                                                                                                                                                                                                                                                                                                                                                                 |
| S7       | `apps/api/tests/integration/test_category_keys.py` (backfill: collisions, natural-suffix clash, empty and cut keys, retired rows, per-tenant positions), rows written in reverse `id` order; red by breaking each of `lower`, `btrim`, `rtrim`, the `category` fallback, the collision loop and the per-tenant partition, by dropping the key loop's `ORDER BY` and by reversing either ordering (dropping the positions' `ORDER BY` stays green, since the key loop has rewritten the rows in `id` order) |
| S7       | `apps/api/tests/integration/test_seed.py` (DHCW's keys and order equal the public site's `CATEGORY_IDS`), red with a seeded key or the order changed; `test_snapshots.py`, `test_lists_change_sets.py`, `test_family_writes.py`, `test_tag_writes.py` (`schema_version = 3`, category `key` and `position`)                                                                                                                                                                                                |
| S7       | `test_migrations.py` (`test_the_models_match_the_migrations`), `test_schema_and_privileges.py` (`test_every_text_column_is_bounded`)                                                                                                                                                                                                                                                                                                                                                                       |
