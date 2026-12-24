# STY-244: Tenant category and organisation retire, reinstate and retired-entry read API

- **Status**: Done
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](../../EPC-026-roadmaps-lists-and-versioned-api/README.md)
- **Depends on**: [DEF-065](../defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md) (hard, Done — supplies immutable `organisations.key`), [STY-272](STY-272-organisations-carry-bilingual-short-names-and-abbreviations.md) (hard, Done — supplies optional bilingual `abbreviation` and bilingual `shortName`), [CHO-101](../chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md) (hard, Done — `hold_caller_membership` guard pattern on `'lists'` writes), [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) (hard, Done — moved `'lists'` snapshots to `schema_version = 4`), [CHO-082](../chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) (hard, Done — active-plus-retired cap counting settled in D4), [STY-242](STY-242-tenant-category-create-and-update-api.md) (hard, Done), [STY-243](STY-243-tenant-organisation-create-and-update-api.md) (hard, Done); [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §History, §Publication, §STY-130 and STY-132 amendments, §STY-166 amendments; ADR-017 §Layering, §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin retire categories and organisations no longer in use and reinstate them later, keeping English names, keys and displayed abbreviations reserved while every existing roadmap, item and published snapshot referencing them stays intact (`ADR-015`). Also extends `GET /categories` and `GET /organisations` with opt-in `?includeRetired=true` (`tenant_member()`, default `false`) and adds `retiredAt: datetime | null` to `RoadmapCategoryResponse` and `RoadmapOrganisationResponse` everywhere so retired organisations and categories remain displayable on existing items, private scratches and conflict review and visible for Admin reinstatement without becoming selectable on new work (D7). Family and tag retirement stay deferred (`IDA-004`, `IDA-005`); editor retired-reference display lives in `STY-271` and Admin retire/reinstate UI lives in `STY-247`.

## Scope

Bodyless API write routes (`POST /categories/{categoryId}/retire`, `POST /categories/{categoryId}/reinstate`, `POST /organisations/{organisationId}/retire`, `POST /organisations/{organisationId}/reinstate`), `ListEntriesQuery(ApiRequestModel)` (`include_retired: bool = False`) on `GET /categories` and `GET /organisations`, required-nullable `retiredAt: datetime | null` on `RoadmapCategoryResponse` and `RoadmapOrganisationResponse` everywhere they appear (leaving `PublicCategoryResponse`/`PublicOrganisationResponse` and `RoadmapFamilyResponse`/`RoadmapTagResponse` untouched), service and repository methods, regenerated OpenAPI and `@roadmaps/api-types` (zero new `ErrorCode`s, so `api-error.ts` stays unchanged), test fixture updates in `apps/api` and `apps/editor` for the regenerated `retiredAt` Zod schemas (noting in the PR's Operations section the pre-launch single-image rolling-switch/rollback mixed-version window per D8), a short `ADR-015` amendment covering retire/reinstate convergent no-ops, `tenant_scopes('lists')` lock order and the retired-entry read rule (D8), and real-PostgreSQL concurrency, integration and authorisation-matrix tests (including explicit `Viewer`, `Product Lead` and cross-tenant `?includeRetired=true` tests). State in the PR what list retirements persist to the shared data source (`README.md`, confirming the public site reads live list rows through the API and is unaffected by `CHO-134`'s `schema_version = 4` `'lists'` snapshots). No editor UI wiring ([STY-271](../../EPC-027-editor-roadmap-editing-on-the-api/STY-271-editor-api-retired-category-and-organisation-references.md), [STY-247](../../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).

## Acceptance criteria

### S1: Tenant Admins retire and reinstate categories and organisations in signed-off `'lists'` change sets

**Given** a signed-in member holding `Permission.LISTS_EDIT` in `{tenantSlug}`, sending same-origin headers, `X-Roadmaps-Person-Id` and `Idempotency-Key: <UUID>`
**When** they call `POST /api/v1/tenants/{tenantSlug}/categories/{categoryId}/retire`, `…/reinstate`, `POST /api/v1/tenants/{tenantSlug}/organisations/{organisationId}/retire` or `…/reinstate`
**Then** the API hashes canonical JSON tagged with its operation and path entity ID, opens a `'lists'` change set (`kind = 'list_change'`), holds the caller's active membership `FOR SHARE` (`hold_caller_membership`), and applies:

- **Missing or foreign target**: rolls back with no change set and returns `404 request.not_found`
- **Exact replay**: writes nothing and returns `200 OK` with the entry's current state (including `retiredAt`)
- **Convergent no-op**: retiring an already-retired entry or reinstating an already-active entry rolls back without committing an empty change set or moving `'lists'` revision and returns `200 OK` with the current entry
- **State transition**: sets `retired_at = now()` (retire) or `retired_at = NULL` (reinstate) plus `updated_at = now()`, signs off the `'lists'` change set (`change_summaries` recording `retired_at` + `schema_version = 4` snapshot per `CHO-134`), and returns `200 OK` with the updated entry (neither retiring nor reinstating needs a `CHO-082` cap check, since `CHO-082` D2 counts active and retired entries together)
- **Reserved identifiers**: a retired category's `name_en` and `key`, and a retired organisation's `name_en`, `key` and displayed English/Welsh `abbreviation` (`DEF-065`), remain reserved against `POST` and `PATCH` until reinstated (`ADR-015` Option 31)

### S2: Concurrent roadmap writes and list retirements serialise cleanly without deadlock

**Given** a Product Lead creating a roadmap (`POST /roadmaps`) or saving a scratch (`POST /save` / `POST /save-and-publish`) that newly chooses an active category or organisation, concurrently with a Tenant Admin retiring that same category or organisation on a second real PostgreSQL connection
**When** the two transactions interleave
**Then** neither deadlocks: either the roadmap write commits first (keeping the reference on the roadmap/item) or retirement commits first and the roadmap write refuses the newly chosen entry with `409 roadmap.choice_not_listed`
**And** a roadmap save that touches other fields while preserving an already-held retired category or organisation continues to succeed cleanly (`ADR-015` Option 15)

### S3: Retired categories and organisations remain readable for existing references and Admin reinstatement

**Given** a tenant with retired categories and retired organisations, some still referenced by active roadmaps, items or active publications
**When** list reads and item reads run (under the contract settled by Q1)
**Then**:

- Default active reads (`GET /categories`, `GET /organisations` without `includeRetired`) continue returning active entries only (`retired_at IS NULL`) so new-choice dropdowns and checkboxes never offer retired entries
- The Q1 retired-entry read surface exposes retired entries with `retiredAt` so Admins can list and reinstate them and item views can still resolve the short name and full name of any retired organisation already attached to an item
- `GET /api/v1/public/{tenantSlug}/roadmaps` and `GET …/snapshots/{snapshotId}` continue resolving live names of retired categories and organisations referenced by snapshots

### S4: Authorisation matrix, cross-tenant isolation, access-change races and generated contracts stay in step

**Given** every retire/reinstate route declared with `tenant_permission(Permission.LISTS_EDIT)` (and any read update declared per Q1) on `PolicyAPIRoute`
**When** concurrent access-change tests, `test_authorisation.py` and `pnpm api:contract` run
**Then**:

- A concurrent membership end or role change interleaving with retire or reinstate on real PostgreSQL connections either lets the write finish before the access change commits or refuses it (`404` / `403`) with zero rows or change sets written
- `CALL_SPECS` covers all new routes across all shipped roles (`Admin` allowed; `Product Lead` and `Viewer` refused `403` on writes), ended members, non-members, anonymous callers, same-origin, `auth.person_mismatch` and cross-tenant sweeps
- `pnpm api:contract` updates OpenAPI and `@roadmaps/api-types` with zero drift

## Tests

Follow `apps/api/AGENTS.md` seams: pure unit tests for `ListEntriesQuery` model validation (`true`/`false`/`1`/`on`, invalid boolean strings, `include_retired`/extra keys) and FastAPI `TestClient` route-wiring tests for HTTP `422` (`bool_parsing`, `extra_forbidden`) and repeated-parameter last-value-wins extraction; real-PostgreSQL 18 integration tests for bodyless `POST …/retire` and `…/reinstate` (same-origin, omitted `Content-Type` allowed without body/TE, non-JSON `Content-Type` refused `415`, missing/foreign ID `404`, non-UUID path ID `422`, missing/malformed `Idempotency-Key` `422`, reused key across op/entity/actor `409 request.idempotency_conflict`, exact replay immediately and after an intervening transition — `retire(K1)` → `reinstate(K2)` → replay `retire(K1)` returning `200` with `retiredAt: null` and writing nothing — convergent no-ops keeping no change set/revision/snapshot and leaving the key unconsumed for a subsequent transition, re-retiring after reinstatement, `change_summaries` recording `retired_at` and `schema_version = 4` `'lists'` snapshot per `CHO-134`, `PATCH` refused `404` while retired and succeeding after reinstate, reserved `name_en`/immutable `key`/displayed EN+CY `abbreviation` while retired, reinstatement succeeding at the `CHO-082` cap per D4), real-PostgreSQL two-connection concurrency tests extending `test_roadmap_save.py:1097,1428` and `test_publish_roadmap.py:571` across all three interleavings (`retire` commits first → `POST /roadmaps`, `POST /save` and `POST /save-and-publish` fail `409 roadmap.choice_not_listed`; save/create commits first → `retire` waits on `FOR SHARE` then commits cleanly; `retire` rolls back while save waits → save succeeds), plus preserving/removing already-held retired entries and refusing re-add, concurrent access-change races (`membership ended` `404` / `role demoted` `403`, including on replay), retired-entry reads (`GET /categories` and `GET /organisations` default active-only vs `?includeRetired=true` preserving deterministic ordering, `retiredAt` on `RoadmapResponse.category` and `GET …/snapshots/{snapshotId}`, public-read preservation omitting `retiredAt`, explicit `Viewer`, `Product Lead` and cross-tenant `?includeRetired=true` tests beyond `CALL_SPECS`), `test_authorisation.py` matrix/sweeps, and updated `apps/api` and `apps/editor` fixtures for required-nullable `retiredAt`.

## Decisions

- **D1** (owner, 2026-12-18): Scope retirement and reinstatement to categories and organisations only; defer retiring/reinstating families to `IDA-004` and tags to `IDA-005`. Resolves former Q2.
- **D2** (owner, 2026-12-18; refined 2026-12-23 via `STY-247` D9): Under API-first delivery, these retire routes merge before `STY-247` exposes them in the editor; retiring an entry referenced by existing items or roadmaps is only safe for end users once both S3's retired-entry read and prerequisite [STY-271](../../EPC-027-editor-roadmap-editing-on-the-api/STY-271-editor-api-retired-category-and-organisation-references.md)'s retired-reference UI handling are live (until then, a retired organisation would vanish from `ItemFields` and a retired category would render as a raw UUID in `useRoadmapChoices`).
- **D3** (agent, 2026-12-18, review): Retiring never adds an entry so it requires no `CHO-082` cap check; reinstating requires no cap check if `CHO-082` counts active and retired entries (Q2(a)) or caps tags alone (Q1(b)), and checks the active cap under the `'lists'` lock if `CHO-082` Q2(b) counts active entries only.
- **D4** (owner, 2026-12-19, settled by `CHO-082` D2): Resolves D3 — because `CHO-082` counts active and retired entries together, neither retiring nor reinstating adds a row or requires a cap check; both stay unblocked even when a tenant is at or above its cap.
- **D5** (owner, 2026-12-20 & 2026-12-21, settled by `DEF-065` D1–D2): Retired organisations keep both their immutable `key` and their displayed English/Welsh `abbreviation` (`abbreviation_en` and `coalesce(abbreviation_cy, abbreviation_en)`) reserved alongside `name_en`, replacing the former `code` column.
- **D6** (owner, 2026-12-21, [shared-lists-ux-analysis](../../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q3(a) (allow retiring while referenced by active drafts or publications, backed by `STY-247`'s usage confirmation per `ADR-015` Option 15) and Q4(a) (keep `PATCH` active-only returning `404` when retired, requiring Reinstate before editing).
- **D7** (owner, 2026-12-21, grilling R1 #1a, with Opus): Resolves Q1(a) — add required-nullable `retiredAt: datetime | null` to `RoadmapCategoryResponse` and `RoadmapOrganisationResponse` everywhere those shared wire models appear (`GET /categories`, `GET /organisations`, `POST`/`PATCH`/`retire`/`reinstate`, `RoadmapResponse.category` and `GET …/snapshots/{snapshotId}`; `PublicCategoryResponse`/`PublicOrganisationResponse` and `RoadmapFamilyResponse`/`RoadmapTagResponse` stay untouched) and add opt-in `?includeRetired=true` (default `false`) on `GET /categories` and `GET /organisations` open to all `tenant_member()` callers. Keeping one shared wire type and one `tenant_member()` read resolves retired categories and organisations across item cards, edit forms, private scratches (`GET …/scratch` resolves tags alone), conflict review, `unlistedNames` refusal notices and Admin retired views without widening `GET …/items` and `GET …/scratch`. **Accepted visibility residual**: any tenant member — including a `Viewer` or a member who joined after retirement — can list every retired category and organisation (with `retiredAt`), including entries referenced by zero roadmaps or only by retired roadmaps (even though `ADR-019` restricts retired roadmaps), accepted because categories and organisations are small (`<= 200`), Admin-curated reference lists where retirement is a lifecycle filter rather than a confidentiality control (unlike Lead-created free-text tags in `STY-252` D2). Changes: S3.
- **D8** (agent, 2026-12-21, grilling R1 audit with Opus): Pins S1–S4 wire, replay, lock-order and documentation contracts:
  - **Query model (`S3`)**: share `ListEntriesQuery(ApiRequestModel)` with `include_retired: bool = False` via `Annotated[ListEntriesQuery, Query()]` on `GET /categories` and `GET /organisations`, matching `ListRoadmapSnapshotsQuery.published_only: bool = False` (never `StrictBool` on HTTP query parameters, which arrive as strings); `?include_retired=true` and unknown query params answer `422 extra_forbidden` (tightening previously queryless `GET` routes) and invalid values (`""`, `"maybe"`, `"null"`) answer `422 bool_parsing`; `?includeRetired=true` preserves existing sort order (`lower(btrim(name_en)), id`; `national DESC` first for organisations). Add explicit `Viewer`, `Product Lead` and cross-tenant `?includeRetired=true` tests since `CALL_SPECS` keys on `(method, path)`.
  - **Bodyless `POST` routes & zero new `ErrorCode`s (`S1`, `S4`)**: all four write routes declare no body parameter (`expects_body=False` in `PolicyAPIRoute`, matching `POST /invitations/{id}/revoke` and `…/reissue` — requiring `enforce_same_origin`, allowing omitted `Content-Type` when `Transfer-Encoding` is absent and `Content-Length` is absent or `"0"`, refusing non-JSON `Content-Type` with `415`, accepting and ignoring an unexpected JSON body without `422`, and taking no `note`). Zero new `ErrorCode`s are added, so `apps/editor/src/infrastructure/roadmaps-api/api-error.ts` needs no change.
  - **Canonical hashes, precedence, replay & no-ops (`S1`)**: hash `{"op": "category.retire" | "category.reinstate", "categoryId": str(id)}` and `{"op": "organisation.retire" | "organisation.reinstate", "organisationId": str(id)}`; run under `answering_conflicts(IDEMPOTENCY_CONFLICTS)` in strict order: (1) `open_lists_change_set` (`tenant_scopes('lists') FOR UPDATE`, raising `409 request.idempotency_conflict` on key reuse across ops/entities/actors), (2) `hold_caller_membership` (`FOR SHARE`, refusing ended/demoted callers `404`/`403` even on replay), (3) load `(tenant_id, id)` across active + retired (`404 request.not_found` if absent), (4) `if opened.is_replay`: return `200 OK` with the entry's **current** state (including `retiredAt`) without writing — so `retire(K1)` → `reinstate(K2)` → replay `retire(K1)` returns `retiredAt: null` and never re-retires, (5) convergent no-op (`retire` on already-retired, `reinstate` on already-active): snapshot dataclass before `session.rollback()`, return `200 OK` with current state — zero change set, zero revision bump, zero snapshot/summary, and the key stays unconsumed ("judged afresh" per `ADR-015`, so a lost-answer no-op replayed after an intervening transition applies the transition), (6) transition: `UPDATE` setting `retired_at = func.now()` (or `None`) and `updated_at = func.now()`, flush and load the concrete UTC `retired_at` (`RETURNING` or `refresh` before `commit()` so the returned timestamp matches `change_summaries` and the `schema_version = 4` snapshot), `sign_off`, `session.commit()`, return `200 OK`. Client notes recorded in `STY-247` D6/D12 (`settleWrite` verifies `retiredAt` against the requested action after answering and settles mismatches or replayed `403`/`404` as `unconfirmed`, matching `sendUnpublish`, reading back the list cache alone) and `STY-245` D9 / `STY-246` D10 (`POST` create replay answers `404` if later retired).
  - **Lock-order proof & contention residual (`S2`)**: every `'lists'` writer acquires `tenant_scopes('lists')` first and no other writer requests `tenant_scopes('lists')` while holding another contended lock (`POST /roadmaps` takes `tenant_scopes('access')` only when the creator holds `roadmaps:edit`), so no deadlock cycle can pass through it. Accepted contention residual: a retire waiting on a slow save's `FOR SHARE` holds `tenant_scopes('lists')`, queuing `POST /tags` behind it (bounded by the 5-second `lock_timeout` → `503 service.unavailable`).
  - **Pre-launch contract note & `ADR-015` amendment**: because `ADR-020` and `Dockerfile` ship the editor and API together in one container image, regenerating `@roadmaps/api-types` (making `retiredAt: string | null` required in Zod schemas) creates only a brief pre-launch mixed-version window during a rolling Cloud Run revision switch — or on rollback to an older API revision lacking `retiredAt`, where cached new editor bundles answer `invalid-response` on `/roadmaps`, `/categories`, `/organisations` and `/snapshots/{id}` until refreshed (record in the PR's Operations section and update affected `apps/api` and `apps/editor` test fixtures in the same PR). Record a short `ADR-015` amendment adding retire/reinstate to the convergent no-op rule, naming `tenant_scopes('lists')` in the lock-order summary, and recording D7's retired-entry read rule.
- **D9** (owner, 2026-12-24, refine-sizing 4a): keep this story whole. If delivery outgrows one reviewable diff, split S3 (retired-entry reads and `retiredAt`) from S1 and S2, reads first so `STY-271` can start, with S4's checks following their routes.

## Starting point

Audited at `de71a0d7c`:

- `GET /roadmaps/{roadmapId}/items` (`routes/roadmaps.py:135-152`) returns every linked `organisation_ids` UUID, active or retired, whereas `GET /organisations` (`repositories/lists.py:33-38`) filters `retired_at IS NULL`; `GET /roadmaps/{roadmapId}/scratch` (`services/roadmap_scratches.py:98-107`) resolves referenced `tags` only. `GET /roadmaps` already joins `Roadmap.category` (active or retired) onto `RoadmapResponse.category`, and `PublicReadService` + `GET …/snapshots/{snapshotId}` (`SnapshotListsRepository`) already resolve active and retired entries by ID.
- `ListRoadmapSnapshotsQuery` (`routes/roadmap_snapshots.py:45-50`, tested at `test_roadmap_snapshots_api.py:520-566`) is the canonical `ApiRequestModel` + `Query()` `bool = False` precedent; `POST /invitations/{invitationId}/revoke` (`routes/invitations.py:187-199`) is the canonical bodyless `POST` + `Idempotency-Key` precedent.
- With `DEF-065`, `STY-272`, `CHO-101`, `CHO-134` and `CHO-082` landed, zero Alembic migration is needed: `roadmaps_app` holds `UPDATE (retired_at, updated_at)` on both `categories` and `organisations` (`0004_families_and_categories.py`, `0008_organisations_and_tags.py`, preserved by `DEF-065` and `STY-272`), `record_lists_change_summary` records `retired_at` changes for both tables (`0015_site_reader_categories.sql`, updated in `DEF-065` and `STY-272`), and `sign_off_lists_change_set_internal` stores `schema_version = 4` `'lists'` snapshots (`CHO-134`).
- Adding required-nullable `retiredAt` to `RoadmapCategoryResponse` and `RoadmapOrganisationResponse` requires fixture updates in `apps/api` (`test_tenant_lists_read.py`, `test_create_roadmap.py`, `test_roadmaps_list.py`, `test_roadmap_snapshots_api.py`, plus `STY-242`/`STY-243`'s new test files) and six `apps/editor` fixture files (`src/infrastructure/roadmaps-api/api-roadmap-repository-lists.test.ts`, `src/infrastructure/roadmaps-api/api-roadmap-snapshots-repository.test.ts`, `src/infrastructure/roadmaps-api/testing/roadmap-response.ts`, `src/infrastructure/roadmaps-api/testing/roadmap-snapshot-response.ts`, `src/app/api-mode.test.tsx:73-91`, and `tests/e2e/api/fixtures/fake-api/seed.ts:210-262` parsed in `fake-api.ts:183,187`).
- Extend existing S2 coverage in `test_roadmap_save.py:1097` (preserving retired entries), `test_roadmap_save.py:1428` (save holding `FOR SHARE` against `FOR NO KEY UPDATE`) and `test_publish_roadmap.py:571` (publishing snapshots naming retired entries) rather than duplicating them, adding real two-connection `retire` vs `POST /roadmaps`, `POST /save` and `POST /save-and-publish` interleavings (retire wins, save/create wins, retire rolls back).

## Out of scope

- Tag rename, retire and reinstate (`IDA-005`).
- Family retire and reinstate (`IDA-004`).
- Roadmap retire and reinstate ([STY-048](../../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md)).
- Editor retired-reference display and edit forms ([STY-271](../../EPC-027-editor-roadmap-editing-on-the-api/STY-271-editor-api-retired-category-and-organisation-references.md)) and Admin retire/reinstate UI ([STY-247](../../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).

## Delivery

### Departures

- **S2's `POST …/save-and-publish` races are in `test_roadmap_save.py`** (agent), beside
  `POST …/save`'s and `POST /roadmaps`': both saves are one service call with a publish mode.
  `POST …/publish` chooses no list entry, so `test_publish_roadmap.py` shows instead that a
  retirement does not wait for one. The races share `tests.support.queue_behind`.
- **Steps (1) and (2) of D8's order are one call**, `list_changes.open_lists_change`, as
  `STY-242` left it.

### Shared contract changes

The API can now set and clear `retired_at` (with `updated_at`) on rows of `categories` and
`organisations`, each in a signed-off `'lists'` change set: a `change_summaries` row for
`retired_at` and a `schema_version = 4` snapshot. Nothing else of the row changes and no row
is added or deleted. No client calls the routes until `STY-247`, and there is no migration.
What the editor writes to a spreadsheet does not change (`README.md`, _What the editor
writes_).

The public site's contract does not change. It reads the published roadmaps with the live rows
of the categories and organisations they name, retired ones included, in one transaction, so
a published roadmap or item keeps showing one retired since, and nothing there says it is
retired.
The `'lists'` snapshots are not part of what it reads.

- `POST /categories/{categoryId}/retire` and `…/reinstate`, and the same two of
  `/organisations/{organisationId}`, take an `Idempotency-Key` and no body, need `lists:edit`
  and answer `200` with the entry.
- `RoadmapCategoryResponse` and `RoadmapOrganisationResponse` gain a required
  `retiredAt: datetime | null` wherever they appear: the list reads and writes,
  `RoadmapResponse.category` and `GET …/snapshots/{snapshotId}`.
- `GET /categories` and `GET /organisations` take `?includeRetired=true`, open to any member.
  They took no query before; now an unknown key or a value that is not a boolean answers
  `422`.
- No new `ErrorCode`.

### Contract for dependents

- **`STY-271`**: `?includeRetired=true` adds the retired in the same order as the active
  ones, among them, not after. `retiredAt` is a UTC time ending `Z`, or `null`. The editor's
  mappers drop it today (`listCategories`, `to-organisation.ts`), and its fixtures hold it.
- **`STY-247`**: a replay answers the entry as it is now, so check `retiredAt` against the
  move asked for (D8). An entry already so answers `200` and leaves the key unused, so a
  retry of that request after someone else has moved it back moves it again. Neither meets a
  cap. A retired entry answers `404` to `PATCH` until it is reinstated, and its usage can
  still be read.
- A roadmap write that meets a retirement answers `409 roadmap.choice_not_listed` when the
  retirement commits first; the other way round, the retirement waits and the roadmap keeps
  the entry.

### Scenario evidence

| Scenario             | Held by                                                                                                                                                                                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅                | `test_list_retirement.py` (both lists: row, change set, history, replay after a move back, no-op, change refused while retired, past the cap, refusals); reserved names, keys and abbreviations in `test_category_writes.py` and `test_organisation_writes.py`                                          |
| S2 ✅                | `test_roadmap_save.py` (creating, saving, and saving and publishing, each against a retirement that commits first, comes second or rolls back; entries kept, let go of and refused again); `test_publish_roadmap.py` (retired before a snapshot naming them is published, and while one is)             |
| S3 ✅                | `test_list_entries_query.py`; `test_tenant_lists_read.py` (default and `?includeRetired=true` for a Viewer and a Product Lead, another tenant's member); `test_roadmap_snapshots_api.py`, `test_roadmap_save.py` (`retiredAt` on a snapshot and a roadmap); `test_publish_roadmap.py` (the public read) |
| S4 ✅, races         | `test_access_change_races.py` (a retirement and a reinstatement in both orders, and a retirement's replay)                                                                                                                                                                                              |
| S4 ✅, authorisation | `test_authorisation.py` (the four routes in `CALL_SPECS`; another tenant's entries under the caller's own path)                                                                                                                                                                                         |
| S4 ✅, contract      | `pnpm api:contract:check`; the editor's typecheck and adapter tests                                                                                                                                                                                                                                     |
