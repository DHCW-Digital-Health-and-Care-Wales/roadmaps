# STY-137: Roadmap items read API, shared edit-right check and caller capability hints

- **Status**: Proposed — grilled with owner (2026-12-05, rounds 1–2, with Opus)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [STY-136](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-136-deterministic-roadmap-item-seed-factories-and-seeded-items.md) (hard, Done), [STY-131](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-131-tenant-organisations-read-api.md) (preferred order, Done)
- **Binding ADRs**: ADR-011, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §STY-135 to STY-138 amendments; ADR-017 §Layering, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — read-only items endpoint, shared edit-right helper, `RoadmapResponse` capability hints, OpenAPI regeneration and authorisation/cross-tenant proofs

## Summary

Adds `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items` returning the roadmap's current `revision` and its items in placement page order and position order from the same read transaction, with each item's linked tags sorted alphabetically and its linked organisation IDs. Extracts one reusable service helper (`can_edit_roadmap`) enforcing `ADR-019`'s edit-right and retired-roadmap visibility rules, and exposes `canEdit` and `canPublish` booleans on `RoadmapResponse` (`GET /roadmaps` and `POST /roadmaps`) so the editor can render role- and assignment-aware controls cleanly while the API remains authoritative.

## Scope

API repository queries for items/links and batch caller assignments (`repositories/roadmaps.py`, `repositories/roadmap_assignments.py`), shared edit-right helper and items read service (`services/roadmaps.py`), route and response wire models (`routes/roadmaps.py`), regenerated `apps/api/openapi.json` and `packages/api-types/`, editor `FakeApi` / test fixture updates for the two new `RoadmapResponse` fields (`apps/editor/src/infrastructure/roadmaps-api/` and `apps/editor/tests/e2e/api/fixtures/`), and real-PostgreSQL route, authorisation matrix and cross-tenant 404 tests. No editor UI wiring (`STY-138`, `STY-139`).

## Acceptance criteria

### S1: Shared `can_edit_roadmap()` helper and `canEdit` / `canPublish` hints on `RoadmapResponse` (D2, R1 Q7a)

**Given** a signed-in tenant member calling `GET /api/v1/tenants/{tenantSlug}/roadmaps` or `POST /api/v1/tenants/{tenantSlug}/roadmaps`
**When** the service computes caller capabilities
**Then**:

- One reusable service helper (e.g. `can_edit_roadmap(session, tenant, roadmap_id)` and a batch counterpart for lists) encapsulates `ADR-019`'s caller edit-right check only: `Permission.ROADMAPS_EDIT_ANY in tenant.permissions` OR (`Permission.ROADMAPS_EDIT in tenant.permissions` AND an active `roadmap_assignments` row exists for `(tenant_id, roadmap_id, person_id)` with `ended_at IS NULL`). Because it answers the caller's edit right independent of retirement status (supporting retired-roadmap visibility in `_replayed` and `GET /items`), every later write route (`STY-141`, `STY-143`, `STY-147`, `STY-148`) must separately refuse retired roadmaps rather than relying on `can_edit_roadmap()` alone
- `POST /roadmaps` `_replayed` (`services/roadmaps.py`) delegates its retired-roadmap visibility check to that same helper rather than duplicating it
- `RoadmapResponse` includes required booleans `canEdit` and `canPublish` (`canPublish = canEdit and Permission.ROADMAPS_PUBLISH in tenant.permissions` on active roadmaps, and `canEdit: false`, `canPublish: false` whenever `retired_at IS NOT NULL`, such as a replayed `POST /roadmaps` response for a since-retired roadmap, since a retired roadmap cannot be edited or published without reinstating per `ADR-015`):
  - `Admin` (`roadmaps:edit-any` + `roadmaps:publish`): `canEdit: true`, `canPublish: true` on every active roadmap, with zero assignment queries
  - `Product Lead` (`roadmaps:edit` + `roadmaps:publish`): `canEdit: true`, `canPublish: true` on active roadmaps with an active assignment (including a newly created roadmap from `POST /roadmaps`, and evaluated from current permissions/assignments and retirement state on an idempotent replay), and `canEdit: false`, `canPublish: false` on unassigned roadmaps, retired roadmaps or roadmaps whose assignment has ended — fetched in **one** batch assignment query on `GET /roadmaps` (no N+1 queries)
  - `Viewer` (including a demoted Viewer who still has an active `roadmap_assignments` row): `canEdit: false`, `canPublish: false`, with zero assignment queries

### S2: `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items` returns revision and items in display order (D1, R1 Q5a, Q6a, Q11a; R2 Q1a)

**Given** a signed-in member of `{tenantSlug}` calling `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items` (`roadmapId: UUID`)
**When** the roadmap exists in that tenant and is visible to the caller
**Then** the route (declaring `tenant_member()`) returns `200 OK` with `Cache-Control: no-store` and JSON envelope `{ revision, items }` read from a single consistent MVCC snapshot (`REPEATABLE READ` read-only transaction, or a single statement, so a concurrent save cannot pair `revision` `N` with `N+1` items):

- `revision`: the roadmap's current integer `revision`
- `items`: `RoadmapItemResponse[]` ordered by `ROADMAP_PLACEMENTS` page order (`recently-delivered`, `now`, `next`, `later`, `delivered-this-year`, `not-doing`) then `position ASC` (`[]` when the roadmap has no items)
- Each `RoadmapItemResponse` holds `id` (`UUID`, no `publicId`), `placement`, `position` (`int`), `title` (`LocalisedTextResponse`), `description` (`LocalisedTextResponse | null`), `expectedOutcome` (`LocalisedTextResponse | null`), `phase` (`LocalisedTextResponse | null`), `details` (`LocalisedTextResponse | null`, carrying raw format-checked `details_en`/`details_cy` text), `tags` (`RoadmapItemTagResponse[]` with `{ id, name }`, returning **all** linked tags — active or retired per `ADR-015` — sorted by `lower(btrim(name_en)), id`), and `organisationIds` (`UUID[]`, returning **all** linked organisation IDs — active or retired — sorted by `id`)
- Loading items, tags and organisations avoids N+1 queries (bounded constant query count regardless of item count)

### S3: Retired-roadmap visibility, cross-tenant isolation and authorisation matrix (R1 Q7a)

**Given** `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items`
**When** called across roles, assignments, retired roadmaps and tenants
**Then**:

- On an **active** roadmap: `Admin`, assigned `Product Lead`, unassigned `Product Lead` and `Viewer` all receive `200 OK` (`ADR-019` Option 1)
- On a **retired** roadmap: `Admin` (`roadmaps:edit-any`) and an active assigned `Product Lead` (`roadmaps:edit`) receive `200 OK`, while `Viewer`, a demoted `Viewer` with an existing assignment row, an unassigned `Product Lead`, or a `Product Lead` whose assignment has ended receive `404` (`not_found`) — identical in status and envelope to an unknown UUID or another tenant's roadmap UUID (`ADR-015` Option 33)
- Ended-membership callers, non-members and cross-tenant calls receive `404`; anonymous callers receive `401`
- The route is registered in `CALL_SPECS` (`tests/integration/test_authorisation.py`), verified read-only (zero write SQL on `GET`), covered by the generated role-by-route matrix and cross-tenant 404 sweep, and checked by `check_permissions.py` (no raw permission string literals)

### S4: OpenAPI contract regenerated and editor types/fakes stay green

**Given** the updated `RoadmapResponse` and new `RoadmapItemsResponse` models
**When** `pnpm api:contract` runs
**Then**:

- `apps/api/openapi.json` and `packages/api-types/` are regenerated and committed with `zRoadmapItemsResponse` and updated `zRoadmapResponse` (`canEdit`, `canPublish`)
- Existing editor unit tests and `FakeApi` fixtures (`apps/editor/src/infrastructure/roadmaps-api/testing/roadmap-response.ts`, `apps/editor/tests/e2e/api/fixtures/fake-api.ts`) include `canEdit` and `canPublish` on roadmap responses so the full editor gate passes cleanly ahead of `STY-138` and `STY-139`

## Tests

- Real-PostgreSQL route tests (`apps/api/tests/integration/test_roadmaps_api.py`): `GET /items` ordering across all 6 placements and positions, empty roadmap, bilingual text & raw `details`, alphabetical tag sorting (including a retired tag still returned), `organisationIds` sorting (including a retired organisation ID still returned), active vs retired visibility across Admin / assigned Lead / unassigned Lead / ended-assignment Lead / demoted Viewer / Viewer, `canEdit`/`canPublish` on `GET /roadmaps` and `POST /roadmaps` (including replay after unassign, demote or retirement), and query-count/no-N+1 check.
- `test_authorisation.py`: `CALL_SPECS` entry for `GET /items`, role-by-route matrix, read-only GET check and cross-tenant 404 sweep.
- Contract & editor checks: `pnpm api:openapi:check`, `pnpm api-types:check`, and the editor gate (`validation.md` API contract row).

## Decisions

- **D1** (owner, 2026-12-05, parity planning): return each item's tags sorted alphabetically by English name (`item_tags` has no order column).
- **D2** (owner, 2026-12-05, parity planning after consulting Opus): centralise the caller edit-right check in one service helper here so `_replayed`, `GET /items` and later write routes (`STY-141`, `STY-143`, `STY-147`, `STY-148`) reuse the caller-right check identically, with write routes separately refusing retired roadmaps.
- **D3** (owner, 2026-12-05, grilling R1 Q5a, Q6a & R2 Q1a, with Opus): keep `roadmapId: UUID` on the path, return `{ revision, items }` (not a duplicated `RoadmapResponse`), omit `publicId`, order items by `ROADMAP_PLACEMENTS` page order then `position`, return tags as `{ id, name }`, and return `details: LocalisedTextResponse | null` (raw format-checked text) so English and Welsh outlines stay independent (`ADR-015` _STY-135 to STY-138 amendments_).
- **D4** (owner, 2026-12-05, grilling R1 Q7a, with Opus): match `ADR-015` Option 33 and `STY-128`'s `_replayed` on retired roadmaps (`200` for `roadmaps:edit-any` and assigned `roadmaps:edit`, identical `404` for everyone else), and report `canEdit: false`, `canPublish: false` whenever `retired_at IS NOT NULL`.
- **D5** (owner, 2026-12-05, grilling R1 Q11a, with Opus): return all linked `tags` and `organisationIds` (active or retired) on `GET /items` per `ADR-015` ("what already references it keeps it"); displaying retired linked organisations in the editor waits for the later Admin organisation-retirement story.

## Starting point

- Audited at `37bbd72e`:
  - `apps/api/src/roadmaps_api/services/roadmaps.py:197` (`_replayed`) holds the existing inline retired-roadmap visibility check; extract it into the shared edit-right helper and call it from both `_replayed` and `list_roadmap_items`.
  - `apps/api/src/roadmaps_api/repositories/roadmaps.py`: `RoadmapsRepository.get()` uses `.one()`; add a `get_or_none()` (`scalar_one_or_none()`) lookup for `GET /items` so an unknown UUID returns `404` instead of raising `NoResultFound`.
  - `apps/api/src/roadmaps_api/repositories/roadmap_assignments.py` currently has only `assign` and `is_assigned`; add a batch method (`assigned_roadmap_ids(person_id) -> frozenset[UUID]`) so `GET /roadmaps` computes `canEdit`/`canPublish` in one query for `roadmaps:edit` callers.
  - Regenerating `packages/api-types` adds required `canEdit` and `canPublish` fields to `RoadmapResponse` / `zRoadmapResponse`, so update `apps/editor/src/infrastructure/roadmaps-api/testing/roadmap-response.ts`, `api-roadmap-repository.test.ts` and `apps/editor/tests/e2e/api/fixtures/fake-api.ts` in the same PR so `pnpm editor:typecheck` and `pnpm editor:test` stay green.

## Out of scope

- Refactoring `RoadmapItem.details` to `LocalisedDetails` ([STY-151](../EPC-027-editor-roadmap-editing-on-the-api/STY-151-independent-per-language-roadmap-item-details-outlines.md)) and wiring `ApiRoadmapRepository.listRoadmapItems` in the editor ([STY-138](../EPC-027-editor-roadmap-editing-on-the-api/STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md)).
- Threading `canEdit`/`canPublish` onto `Roadmap` and `RoadmapDetailPage` ([STY-139](../EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)).
- Displaying retired linked organisations in the editor (`GET /organisations` remains active-only until Admin organisation retirement lands in later `EPC-026`/`EPC-027` stories).
