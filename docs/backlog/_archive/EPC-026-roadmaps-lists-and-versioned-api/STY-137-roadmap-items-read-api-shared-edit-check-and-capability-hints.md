# STY-137: Roadmap items read API, shared edit-right check and caller capability hints

- **Status**: Done — `GET …/roadmaps/{roadmapId}/items` from one read-only snapshot,
  the shared edit-right check and `canEdit`/`canPublish` on `RoadmapResponse`
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [STY-136](STY-136-deterministic-roadmap-item-seed-factories-and-seeded-items.md) (hard, Done), [STY-131](STY-131-tenant-organisations-read-api.md) (preferred order, Done)
- **Binding ADRs**: ADR-011, ADR-014, ADR-015 §Model the domain, not the spreadsheet, §Identity of rows, §STY-135 to STY-138 amendments; ADR-017 §Layering, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Suggested model**: Sonnet — read-only items endpoint, shared edit-right helper, `RoadmapResponse` capability hints, OpenAPI regeneration and authorisation/cross-tenant proofs
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/457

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

- Refactoring `RoadmapItem.details` to `LocalisedDetails` ([STY-151](../../EPC-027-editor-roadmap-editing-on-the-api/STY-151-independent-per-language-roadmap-item-details-outlines.md)) and wiring `ApiRoadmapRepository.listRoadmapItems` in the editor ([STY-138](../../EPC-027-editor-roadmap-editing-on-the-api/STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md)).
- Threading `canEdit`/`canPublish` onto `Roadmap` and `RoadmapDetailPage` ([STY-139](../../EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)).
- Displaying retired linked organisations in the editor (`GET /organisations` remains active-only until Admin organisation retirement lands in later `EPC-026`/`EPC-027` stories).

## Delivery

### Departures

- **The edit-right helper's module** (agent, S1): `can_edit_roadmap()` and its batch
  counterpart `edit_rights()` (an `EditRights` with `.covers(roadmap_id)`) sit in
  `services/edit_rights.py`, not `services/roadmaps.py`, so the later write services
  (`STY-141`, `STY-143`, `STY-147`, `STY-148`) import them without the roadmap list's
  service. Both take a role's reach (every roadmap, assigned ones, none) from one private
  step, so the rule is written once.
- **A new roadmap's hints come from the helper too** (agent, S1): `POST /roadmaps` asks
  `can_edit_roadmap()` after writing the creator's assignment, so a lead's created roadmap
  answers `canEdit: true` from the row just written rather than from a rule repeated in the
  create path; a replay now asks it on an active roadmap as well, for its hints, where it
  asked only on a retired one before.
- **Items read in their own repository** (agent, S2): `repositories/roadmap_items.py`
  (`RoadmapItemsRepository.in_page_order`, `item_tags`, `item_organisation_ids`), one query
  each, with the roadmap from `RoadmapsRepository.get_or_none()` first: four statements
  beside the tenant check, and one more when a `roadmaps:edit` caller asks for a retired
  roadmap.
- **Test seams** (agent): the edit right's cases (each role, an active, ended or elsewhere
  assignment, a demoted role still assigned) are `tests/integration/test_edit_rights.py`'s,
  asked of both helpers; the route tests hold what each route adds, in
  `test_roadmap_items_list.py` (S2, S3), `test_roadmaps_list.py` and
  `test_create_roadmap.py` (S1), not a new `test_roadmaps_api.py`. `tests/seeding.py` gains
  `roadmap_assignment` and a `roadmap_id` on `roadmap`, and `tests/support.py`
  `statements_run`, the SQL recorder the new tests and `test_create_roadmap.py` share.
- **Test order** (agent): `GET …/items` was test-first (the route's tests ran red, `404`,
  before it existed, and the snapshot test red with the isolation removed); the S1 hint and
  edit-right code came before its tests, each of whose conditions was then shown red by
  breaking it (Scenario evidence).

### Contract for dependents

- `services/edit_rights.py`: `can_edit_roadmap(session, tenant, roadmap_id) -> bool` asks
  for one assignment at most and none for a role holding `roadmaps:edit-any` or lacking
  `roadmaps:edit`; `edit_rights(session, tenant) -> EditRights` reads every active
  assignment of the caller in one query (`RoadmapAssignmentRepository.assigned_roadmap_ids`).
  Ask either only about a roadmap already loaded under the tenant's scope:
  `roadmaps:edit-any` answers yes to any id without reading it. Neither looks at
  `retired_at`: a write route refuses a retired roadmap itself first (`STY-141` D3, EPC-026
  delivery notes).
- `RoadmapsRepository.get_or_none(roadmap_id)` returns a roadmap retired or not, with no
  family or category loaded.
- `GET /api/v1/tenants/{tenantSlug}/roadmaps/{roadmapId}/items` answers
  `RoadmapItemsResponse` (`zRoadmapItemsResponse`): `{ revision, items }`, each item with
  `id`, `placement`, `position`, `title`, `description`, `expectedOutcome`, `phase`,
  `details`, `tags` (`{ id, name }`) and `organisationIds`, `placement` a plain string of
  `ROADMAP_ITEM_PLACEMENTS`; `404 request.not_found` for an unknown, other tenant's or
  hidden retired roadmap. `STY-138` maps it in `ApiRoadmapRepository`.
- `RoadmapResponse.canEdit`/`canPublish` are required on `GET` and `POST /roadmaps`; the
  editor's fixtures (`createTestRoadmapResponse`, `FakeApi`'s `listed`) default both to
  `true`, and nothing in the editor reads them until `STY-139`.
- The authorisation suite's tenant A holds one active roadmap, `ROADMAP_A_ID`
  (`test_authorisation.py`), which a later roadmap route's `CALL_SPECS` entry can name.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | `test_edit_rights.py` (`test_both_helpers_agree_by_role_and_assignment`: eight roles and assignments, each asked of both helpers, with the assignment reads counted; red with `roadmaps:edit-any` not consulted, and with the single check asking whatever the role)                                                                                                                                                                                                      |
| S1       | `test_roadmaps_list.py` (`test_each_roadmap_says_what_the_caller_may_do_to_it`: Admin, assigned lead and a no-publish editor, one read at most; `test_a_member_lists_the_tenant_s_active_roadmaps_in_the_wire_contract`)                                                                                                                                                                                                                                                  |
| S1       | `test_create_roadmap.py` (`test_a_product_lead_creates_an_unpublished_roadmap_and_is_assigned_to_it`, `test_an_admin_creates_a_roadmap_unassigned_with_only_what_is_given`, `test_a_replay_of_a_roadmap_since_retired_answers_only_who_may_see_it`, `test_a_replay_answers_what_the_creator_may_do_now`)                                                                                                                                                                  |
| S1       | breaks shown red, each restored: a retired roadmap left editable (2 replay cases), publishing without `roadmaps:publish` (the editor case), the batch reading assignments for `roadmaps:edit-any` (the admin's query count)                                                                                                                                                                                                                                               |
| S2       | `test_roadmap_items_list.py` (`test_a_member_reads_the_items_in_page_order_with_every_link`, `test_a_roadmap_with_no_items_answers_its_revision_and_none`, `test_the_reads_are_bounded_whatever_the_number_of_items`, `test_a_save_between_the_reads_is_not_half_seen`: red, `(2, 8)`, without the snapshot, and reading `repeatable read` and read-only inside the request; `test_the_snapshot_does_not_outlive_its_request`: red with a session-wide setting committed) |
| S3       | `test_roadmap_items_list.py` (`test_only_who_may_edit_a_retired_roadmap_sees_its_items`: red for the hidden callers with the retired check removed); `test_authorisation.py` (`CALL_SPECS` entry: role-by-route matrix, cross-tenant sweep, read-only `GET` suite); `pnpm api:lint` (`check_permissions.py`)                                                                                                                                                              |
| S4       | `pnpm api:contract`, `pnpm api:openapi:check`, `pnpm api-types:check`; the editor gate                                                                                                                                                                                                                                                                                                                                                                                    |
