# STY-143: Roadmap scratches schema, bounds and owner-only forced RLS

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3) and split from `PUT /scratch` (`STY-153`); `STY-135` done, ready to select
- **Type**: Feature
- **Area**: API
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-135](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Editing, §Tenancy, §EPC-026 amendments
- **Suggested model**: Opus — Alembic migration with JSONB bounds, owner-only forced RLS, repository upsert and real-PostgreSQL isolation proofs
- **Delivered**: _(add on delivery)_

## Summary

Adds `roadmap_scratches` — one private JSONB scratch row per person per roadmap — enforced by owner-only forced row-level security (so not even a Tenant Admin can read, modify or delete another person's scratch via `roadmaps_app`) and exempt from change-set guards, together with its ORM model and repository upsert returning a fresh `UUIDv7` `version`. The `PUT /scratch` HTTP route, bounded wire model and OpenAPI contract follow in `STY-153`; `GET`/`DELETE /scratch` and `expectedVersion` wait for post-parity live server-scratch UX.

## Scope

Database migration (`0012_roadmap_scratches.py`), ORM model in `apps/api/src/roadmaps_api/models.py`, repository (`repositories/roadmap_scratches.py`), and real-PostgreSQL RLS/schema/privilege tests. No HTTP route, wire model or OpenAPI regeneration (`STY-153`), no `POST /save` (`STY-147`/`STY-154`), no `GET`/`DELETE /scratch`, and no cross-person cleanup triggers or definer routines yet.

## Acceptance criteria

### S1: `roadmap_scratches` schema, bounds and owner-only forced RLS (D2, D3, R1 Q2a)

**Given** migration `0012_roadmap_scratches` applied to PostgreSQL 18
**When** inspected against `models.py`, `test_schema_and_privileges.py` and `test_migrations.py`
**Then**:

- Creates `roadmap_scratches` with columns: `tenant_id` (UUID NOT NULL), `roadmap_id` (UUID NOT NULL), `person_id` (UUID NOT NULL), `schema_version` (Integer NOT NULL, `CHECK (schema_version >= 1)`), `base_revision` (BigInteger NOT NULL, `CHECK (base_revision >= 1)`), `version` (UUID NOT NULL DEFAULT `uuidv7()`), `payload` (JSONB NOT NULL), `warned_at` (timestamptz nullable), `created_at` (timestamptz NOT NULL DEFAULT `now()`), `updated_at` (timestamptz NOT NULL DEFAULT `now()`)
- Composite primary key `(tenant_id, roadmap_id, person_id)`; foreign keys to `tenants(id)`, `people(id)` and composite `(tenant_id, roadmap_id)` to `roadmaps(tenant_id, id)` all use `ondelete="RESTRICT"` (matching every other tenant table in `models.py`)
- Enforces `CHECK (jsonb_typeof(payload) = 'object')` and `CHECK (octet_length(payload::text) <= 2097152)` (2 MiB DB ceiling beside Starlette's 1 MiB `MAX_BODY_BYTES` body limit and explicit wire collection caps, so PostgreSQL `jsonb::text` spacing never turns a valid <= 1 MiB body into a `23514` `500`, bounding the JSONB column per `EPC-026` delivery notes)
- Forced row-level security is enabled with an owner-only policy for `roadmaps_app`: `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND person_id = NULLIF(current_setting('app.person_id', true), '')::uuid` on both `USING` and `WITH CHECK` (failing closed when either setting is unset or empty)
- `roadmaps_app` holds `SELECT, INSERT, DELETE` and `UPDATE (schema_version, base_revision, version, payload, warned_at, updated_at)` — never updating `tenant_id`, `roadmap_id`, `person_id`, `created_at`; `roadmaps_history_definer` receives zero grants on `roadmap_scratches`, and no change-set guard or summary trigger is attached (scratches are never history, `ADR-015` _Editing_)
- Real-PostgreSQL tests prove another member — including a **Tenant Admin** — cannot `SELECT`, `UPDATE` or `DELETE` another person's scratch row, and an unset `app.tenant_id` or `app.person_id` reads and writes zero rows

## Tests

- Real-PostgreSQL schema & RLS tests (`test_schema_and_privileges.py`, `test_migrations.py`, `test_roadmap_scratches.py`): table grants (`EXPECTED_APP_COLUMN_WRITE_PRIVILEGES`), JSONB `object` and 2 MiB CHECK enforcement, owner-only RLS isolation (including Tenant Admin refused `SELECT`/`UPDATE`/`DELETE` on another member's scratch, and unset `app.tenant_id`/`app.person_id` failing closed), repository upsert generating distinct `UUIDv7` `version`s on insert/update/re-insert and clearing `warned_at`, zero change sets created.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): combine `roadmap_scratches` schema and `PUT /scratch` upsert into one small story, deferring `GET`/`DELETE /scratch` and live multi-tab scratch refresh UI until live server-scratch UX while keeping `version` returned for `POST /save` (`ADR-015`).
- **D2** (owner, 2026-12-05, parity planning, amending `ADR-015`): carry per-field, placement-order and removal bases inside `roadmap_scratches.payload` with `base_revision` kept as metadata.
- **D3** (owner, 2026-12-06, grilling R1 Q1a & Q2a, R3 Q2a, with Opus; amended in `ADR-015` _STY-143 to STY-150 amendments_): omit `expectedVersion` from `PUT /scratch` until `GET /scratch` / live multi-tab UX lands; keep `roadmap_scratches` strictly owner-only forced RLS for `roadmaps_app` with `ondelete="RESTRICT"` and zero cross-person policies or cleanup triggers now; carry tag IDs (`list[UUID]`) rather than tag names in the scratch payload and full bilingual baselines on `removals`. Post-parity `EPC-026` scratch-lifecycle work owns all four deferred cross-person deletion events (membership end — matching `STY-111`'s `EPC-026` handoff — assignment end, roadmap retirement and 30-day expiry) via a dedicated `SECURITY DEFINER` role with a `DELETE`-only RLS policy on `roadmap_scratches` and its `ADR-015` closed-list amendment (keeping `roadmaps_history_definer` append-only); until then, stale scratches after access end or retirement remain unreachable because `GET /scratch` does not exist and `POST /save` enforces `is_active`, `can_edit_roadmap` and unguessable `UUIDv7` `version`.
- **D4** (agent, 2026-12-06, Round 1 review): generate a fresh `uuidv7()` `version` on every `roadmap_scratches` insert and update (rather than an integer resetting to `1` after deletion) so a recreated scratch can never match a stale tab's `scratchVersion`, and set the DB JSONB CHECK to 2 MiB (`2097152` bytes) beside Starlette's 1 MiB body limit so `jsonb::text` formatting never triggers `23514` (`500`).
- **D5** (owner, 2026-12-06, sizing refinement; supersedes D1's single-story bundling): move original S2 and S3 (`PUT /scratch` bounded wire model, route, OpenAPI and authz sweep) verbatim to [STY-153](STY-153-put-roadmap-scratch-upsert-api.md) so schema/RLS (`STY-143`) and route/contract (`STY-153`) each fit cleanly inside one zero-compaction delivery.

## Starting point

- Audited at `1af5178b`:
  - Latest migration is `0011_publications`; `test_every_text_column_is_bounded` skips `jsonb` columns (`EPC-026` delivery notes), so `roadmap_scratches.payload` carries its own `jsonb_typeof(payload) = 'object'` and `octet_length(payload::text) <= 2097152` CHECKs.

## Out of scope

- `PUT /scratch` bounded wire model, HTTP route, OpenAPI regeneration and authz matrix ([STY-153](STY-153-put-roadmap-scratch-upsert-api.md)).
- `GET /scratch`, `DELETE /scratch` and `expectedVersion` optimistic concurrency on `PUT /scratch` (deferred to post-parity live server-scratch UX).
- Cross-person scratch deletion on membership end (handed to `EPC-026` by `STY-111` Out of scope), assignment end, roadmap retirement (`STY-048`) and the 30-day / 23-day scratch expiry job (owned by post-parity `EPC-026` scratch-lifecycle work, adding a dedicated `SECURITY DEFINER` role with a `DELETE`-only policy and `ADR-015` amendment).
- `POST /save` (`STY-147`, `STY-154`) and atomic `save-and-publish` (`STY-148`).
