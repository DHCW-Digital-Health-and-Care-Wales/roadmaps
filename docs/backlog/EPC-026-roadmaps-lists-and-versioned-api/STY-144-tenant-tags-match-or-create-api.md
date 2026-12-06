# STY-144: Tenant tags match-or-create API

- **Status**: Proposed — grilled with owner (2026-12-06, R1–R3, with Opus); `STY-130` and `STY-128` done, ready to select
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-130](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-130-organisations-and-tags-schema-lists-snapshot-v2-and-seeder.md) (hard, Done), [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md) (hard, Done)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §History; ADR-017 §Errors, §The contract with the editor, §STY-130 and STY-132 amendments; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — single `'lists'` change-set endpoint for matching or creating a tenant tag, OpenAPI regeneration and error mapping
- **Delivered**: _(add on delivery)_

## Summary

Adds `POST /api/v1/tenants/{tenantSlug}/tags` for Admins and Product Leads (`tags:edit`) so new tags typed in the editor's item form can be created in the tenant's tag list before writing a roadmap scratch. Normalises `name.en` by trimming ends and collapsing internal whitespace (matching the editor's tag input), matches existing active tags in SQL under the `'lists'` lock (`200 OK`, no change set), refuses retired matches with `409 tag.retired`, or inserts a new tag under a client-supplied UUIDv7 `id` inside a `'lists'` change set (`201 Created`, snapshot v2).

## Scope

API wire models and route (`routes/tags.py` or `routes/lists.py` mounted in `routes/api_v1.py`), service (`services/tags.py` or `services/lists.py`), repository lookup/insert in `repositories/lists.py`, new `ErrorCode.TAG_RETIRED` (`409 tag.retired`) in `errors.py`, regenerated `apps/api/openapi.json` and `packages/api-types/`, editor `BY_CODE` mapping in `apps/editor/src/infrastructure/roadmaps-api/api-error.ts`, `CALL_SPECS` / `WRITE_COUNTS_SQL` in `tests/integration/test_authorisation.py`, and real-PostgreSQL integration tests. No `GET /tags`, tag rename, or tag retire/reinstate routes (post-parity); aligning `families` onto internal whitespace collapse is tracked separately in `CHO-077`.

## Acceptance criteria

### S1: Match active tag (`200 OK`), create new tag (`201 Created`) or refuse retired tag (`409 tag.retired`) (D1, D2, D4, R2 Q3a)

**Given** an Admin or Product Lead holding `tags:edit` calling `POST /api/v1/tenants/{tenantSlug}/tags` with a valid `Idempotency-Key` UUID header and `{ id: UUID7, name: { en, cy } }`
**When** the request is validated and processed under the tenant's `'lists'` lock
**Then**:

- The route declares `tenant_permission(Permission.TAGS_EDIT)` and OpenAPI documents both `200` and `201` responses with `RoadmapTagResponse { id, name: { en, cy } }`
- `name.en` (and `name.cy` when non-null) is validated for storability (no NUL/surrogates) and checked **first** against forbidden tag separators (`[,\r\n]`, rejecting commas and internal or outer carriage returns / line feeds with `422 request.invalid` **before** whitespace normalisation, so `"Clinical\nSafety"` is refused rather than collapsed), then trimmed of ECMAScript whitespace at its ends with runs of internal horizontal whitespace collapsed to a single ASCII space (`"Clinical  Safety"` → `"Clinical Safety"`, matching `item-tags.ts`), and checked against `1 <= char_length <= 100` (`TAG_NAME_MAX_LENGTH`, never letting a `23514` CHECK violation surface as `500`)
- Under the `'lists'` change-set lock (`ListsChangeSetRepository.open`), matches existing tenant tags in SQL using `lower(btrim(name_en)) = lower(btrim(:name_en))` (matching `uq_tags_tenant_id_name_en_key` exactly, never Python `casefold()`):
  - **Existing active match** (`retired_at IS NULL`): rolls back without committing a `'lists'` change set or advancing the `'lists'` revision (convergent no-op, matching `STY-132`/`STY-141`), and returns `200 OK` (`Cache-Control: no-store`) with the existing tag's `RoadmapTagResponse` (ignoring the unused client `id`)
  - **Existing retired match** (`retired_at IS NOT NULL`): rolls back without committing a change set and returns `409 tag.retired` (`ErrorCode.TAG_RETIRED`)
  - **No existing match**: inserts the new tag with the client-supplied UUIDv7 `id`, signs off the `'lists'` change set (`list_change`, `schema_version = 2` snapshot + change summary), commits, and returns `201 Created` (`Cache-Control: no-store`) with the created `RoadmapTagResponse`

### S2: Idempotent replay, key/ID conflicts and authorisation matrix (D3, D4, R2 Q3a)

**Given** `POST /api/v1/tenants/{tenantSlug}/tags`
**When** called with replays, reused keys/IDs, or across roles and tenants
**Then**:

- `request_hash` hashes canonical JSON combining `"op": "tag.create"`, `"id": str(tag.id)` and the normalised `name` (`{"en": ..., "cy": ...}`), so keys cannot replay across other `'lists'` operations (`EPC-026` delivery notes)
- Exact `Idempotency-Key` replay of a committed creation returns `201 Created` by reading the tag by `tag.id` (surviving a subsequent Admin rename, returning `404 request.not_found` if the tag has since been retired, matching `POST /families`)
- A matched active tag stores no change set, so a later call with the same `Idempotency-Key` is judged afresh (returning `200 OK` if still active)
- `TAG_CONFLICTS` spreads `IDEMPOTENCY_CONFLICTS` and maps `"pk_tags"` and `"uq_tags_tenant_id_id"` to `ErrorCode.IDEMPOTENCY_CONFLICT` (`409 request.idempotency_conflict`, keeping same-tenant and cross-tenant `id` collisions indistinguishable, matching `POST /families`) and `"uq_tags_tenant_id_name_en_key"` as a race safeguard
- Registered in `CALL_SPECS` (`tags` added to `WRITE_COUNTS_SQL`), proving `Admin` and `Product Lead` succeed, `Viewer` gets `403`, non-member/ended member/cross-tenant get `404`, and anonymous gets `401`

### S3: OpenAPI contract regenerated and `tag.retired` mapped in the editor

**Given** `ErrorCode.TAG_RETIRED` and `POST /api/v1/tenants/{tenantSlug}/tags`
**When** `pnpm api:contract` runs
**Then**:

- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed
- `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` maps `"tag.retired"` in `BY_CODE` (`{ kind: "unknown", retryable: false }`, matching other domain conflict codes read by `ApiRoadmapRepository` in `STY-149`)
- `pnpm api:openapi:check`, `pnpm api-types:check`, and the editor typecheck/test gate pass cleanly

## Tests

- Real-PostgreSQL route tests (`apps/api/tests/integration/test_tag_writes.py`): create new tag (`201`, `'lists'` change set + v2 snapshot + summary), match existing active tag across casing and collapsed internal horizontal whitespace (`200`, zero change set, revision unchanged), refuse retired match (`409 tag.retired`, zero change set), exact create-replay (`201`, including after rename, and `404` after retirement), key reuse with different payload (`409 request.idempotency_conflict`), same-tenant and cross-tenant `id` collision (`409 request.idempotency_conflict`), `422` on blank / `> 100` code points / comma / internal or trailing `\r` or `\n` (`"Clinical\nSafety"`, `"Clinical\rSafety"`) / non-UUID7 `id` / invalid `Idempotency-Key`.
- `test_authorisation.py`: `CALL_SPECS`, `WRITE_COUNTS_SQL`, role-by-route matrix (`Admin` & `Product Lead` allowed; `Viewer` `403`), same-origin/person-assertion and cross-tenant 404 zero-write sweeps.

## Decisions

- **D1** (owner, 2026-12-05, parity planning after consulting Opus): `ApiRoadmapRepository` resolves/creates new tags through `POST /tags` before writing the scratch, and `POST /tags` matches existing active tags by folded name on the server (removing any need for `GET /tags` in parity).
- **D2** (owner, 2026-12-05, `STY-130` grilling Q1a): `tags.name_en` and `tags.name_cy` enforce `char_length <= 100` and `!~ '[,\r\n]'` in PostgreSQL, so `POST /tags`'s wire model must reject `> 100`-code-point names and commas or line breaks with `422 request.invalid` (never letting a `23514` CHECK violation surface as `500`).
- **D3** (review resolution, 2026-12-05, following `STY-132` D3): because `'lists'` change sets share `scope_id IS NULL` across routes, `POST /tags` computes `request_hash` over canonical JSON combining an operation tag (`"op": "tag.create"`) with the normalised body (`EPC-026` delivery notes).
- **D4** (owner, 2026-12-06, grilling R2 Q3a & R3 Q1, with Opus): return `200 OK` on an existing active match (matched in SQL via `lower(btrim(name_en))` under the `'lists'` lock, convergent no-op with no change set) and `201 Created` on a new insert or exact create-replay; take a client-supplied UUIDv7 `id` (matching `POST /families` for rename-safe replays); trim ends and collapse runs of internal whitespace to one space (matching `apps/editor/src/features/roadmaps/editing/item-tags.ts:43`, with `CHO-077` queued to align `families` onto the same rule).

## Starting point

- Audited at `1af5178b`:
  - `apps/api/src/roadmaps_api/services/families.py` is the worked example for `'lists'` change-set writes, `IDEMPOTENCY_CONFLICTS`, convergent no-op rollback (`change_family`), and client UUIDv7 `id` replay.
  - `tags` (`models.py:828`, `0008_organisations_and_tags.py`) already has `uq_tags_tenant_id_name_en_key` on `(tenant_id, lower(btrim(name_en)))`, `TAG_NAME_MAX_LENGTH = 100`, `name_* !~ '[,\r\n]'`, `roadmaps_app` `SELECT, INSERT` grants, and `'lists'` guard/summary triggers.
  - `apps/editor/src/features/roadmaps/editing/item-tags.ts:43` already normalises typed tags via `text.replace(/\s+/g, " ").trim()`.

## Out of scope

- `GET /tags`, renaming tags, or retiring/reinstating tags (post-parity `EPC-026`; tags created via `POST /tags` before a refused or abandoned roadmap save remain active in the tenant's tag list until post-parity tag management lands).
- Collapsing internal whitespace on `families` (`CHO-077`).
- Wiring `POST /tags` in `ApiRoadmapRepository` (`STY-149`).
