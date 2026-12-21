# STY-244: Tenant category and organisation retire, reinstate and retired-entry read API

- **Status**: Needs grilling — retired-entry read contract (Q1) awaits owner answer; Q3 and Q4 settled in `shared-lists-ux-analysis` (2026-12-21)
- **Type**: Feature
- **Area**: API + Infrastructure
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: [CHO-134](../chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) (hard — moves `'lists'` snapshots to `schema_version = 4`), [STY-242](STY-242-tenant-category-create-and-update-api.md) (hard), [STY-243](STY-243-tenant-organisation-create-and-update-api.md) (hard); [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design) settled (2026-12-21)
- **Binding ADRs**: ADR-015 §Model the domain, not the spreadsheet, §History, §Publication, §STY-130 and STY-132 amendments, §STY-166 amendments; ADR-017 §Layering, §Errors, §The contract with the editor; ADR-019 §What members and assigned leads may do, §Enforcement; ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

Lets a Tenant Admin retire categories and organisations no longer in use and reinstate them later, keeping English names, keys and displayed abbreviations reserved while every existing roadmap, item and published snapshot referencing them stays intact (`ADR-015`). Also extends list or item reads so retired organisations and categories remain displayable on existing items and visible for Admin reinstatement without becoming selectable on new work. Family and tag retirement stay deferred (`IDA-004`, `IDA-005`); editor UI and retired-reference display live in `STY-247`. The retired-entry read contract awaits grilling (Q1; Q3 and Q4 settled in D6).

## Scope

API routes (`POST /categories/{categoryId}/retire`, `POST /categories/{categoryId}/reinstate`, `POST /organisations/{organisationId}/retire`, `POST /organisations/{organisationId}/reinstate`, plus the retired-entry read surface settled by Q1), service and repository methods, regenerated OpenAPI and `@roadmaps/api-types`, editor `api-error.ts` updates if any new error code is introduced, and real-PostgreSQL concurrency, integration and authorisation-matrix tests. State in the PR what list retirements persist to the shared data source (`README.md`, confirming the public site reads live list rows through the API and is unaffected by `CHO-134`'s `schema_version = 4` `'lists'` snapshots). No editor UI wiring ([STY-247](../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).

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

Follow `apps/api/AGENTS.md` seams: real-PostgreSQL 18 integration tests for retire/reinstate, replay, convergent no-ops, reserved name/key/abbreviation checks, reinstatement succeeding at the `CHO-082` cap (D4), concurrent roadmap-save vs retire locking on two pooled connections, concurrent access-change races, retired-entry reads, public-read preservation and `test_authorisation.py` matrix/sweeps.

## Open questions

- **Q1**: How should the API expose retired categories and organisations so that (1) item cards and edit forms still display a retired organisation already linked to an item, and (2) Admins can view and reinstate retired entries? _Today `GET /roadmaps/{id}/items` returns retired `organisationIds` as raw UUIDs while `GET /organisations` hides retired rows, so retiring an organisation would make it vanish from item cards in the editor._
  - (a) Add `retiredAt: datetime | null` to `RoadmapCategoryResponse` and `RoadmapOrganisationResponse` with an opt-in query `?includeRetired=true` (default `false`), available to all `tenant_member()` callers because every member could already read entries while active so retiring is not a confidentiality control (residual: `?includeRetired=true` also exposes retired entries no roadmap currently references, unlike `GET /roadmaps` and snapshot previews which resolve only referenced IDs) (recommended) — one clean list endpoint serves both item display and Admin retired views with zero breaking change to default callers.
  - (b) Gate `?includeRetired=true` on `lists:edit` and also embed referenced `organisations` (active + retired) in `RoadmapItemsResponse` (mirroring `GET …/scratch`'s `tags`) — keeps retired list browsing Admin-only while fixing item display, at the cost of widening `GET …/items`.
- **Q3**: Should retiring a category or organisation succeed even while active drafts or published roadmaps/items still reference it? _Example: an NHS Wales trust merges, leaving 12 published items referencing its old organisation; the Admin wants to stop new items choosing it without editing every historical item first._
  - (a) Yes — allow retiring while referenced, matching `ADR-015` Option 15 ("A retired list entry can no longer be chosen; what already references it keeps it"), relying on `STY-247`'s blast-radius confirmation (recommended) — honours `ADR-015` without amendment and fits real NHS Wales reorganisations.
  - (b) Refuse retirement with a `409` while any active draft or active publication still references the entry — prevents retired entries appearing on live work, but requires amending `ADR-015` Option 15.
- **Q4**: Should `PATCH` on a retired category or organisation continue returning `404 request.not_found` (requiring Reinstate before editing), matching `PATCH /families/{familyId}` (`STY-132`)?
  - (a) Yes — keep `PATCH` active-only (`404` when retired), so Admins reinstate before editing (recommended) — consistent with `STY-132` and avoids editing retired entries silently.
  - (b) Allow `PATCH` on retired entries — lets Admins fix a typo on a retired entry still shown on published roadmaps without reinstating it into active pickers.

## Decisions

- **D1** (owner, 2026-12-18): Scope retirement and reinstatement to categories and organisations only; defer retiring/reinstating families to `IDA-004` and tags to `IDA-005`. Resolves former Q2.
- **D2** (owner, 2026-12-18): Under API-first delivery, these retire routes merge before `STY-247` exposes them in the editor; retiring an entry referenced by existing items or roadmaps is only safe for end users once both S3's retired-entry read and `STY-247`'s retired-reference UI handling are live (until then, a retired organisation would vanish from `ItemFields` and a retired category would render as a raw UUID in `useRoadmapChoices`).
- **D3** (agent, 2026-12-18, review): Retiring never adds an entry so it requires no `CHO-082` cap check; reinstating requires no cap check if `CHO-082` counts active and retired entries (Q2(a)) or caps tags alone (Q1(b)), and checks the active cap under the `'lists'` lock if `CHO-082` Q2(b) counts active entries only.
- **D4** (owner, 2026-12-19, settled by `CHO-082` D2): Resolves D3 — because `CHO-082` counts active and retired entries together, neither retiring nor reinstating adds a row or requires a cap check; both stay unblocked even when a tenant is at or above its cap.
- **D5** (owner, 2026-12-20 & 2026-12-21, settled by `DEF-065` D1–D2): Retired organisations keep both their immutable `key` and their displayed English/Welsh `abbreviation` (`abbreviation_en` and `coalesce(abbreviation_cy, abbreviation_en)`) reserved alongside `name_en`, replacing the former `code` column.
- **D6** (owner, 2026-12-21, [shared-lists-ux-analysis](../../analysis/shared-lists-ux-analysis.md#settled-design)): Resolves Q3(a) (allow retiring while referenced by active drafts or publications, backed by `STY-247`'s usage confirmation per `ADR-015` Option 15) and Q4(a) (keep `PATCH` active-only returning `404` when retired, requiring Reinstate before editing).

## Starting point

Audited at `803f2b719`:

- `GET /roadmaps/{roadmapId}/items` (`routes/roadmaps.py:135-152`) returns every linked `organisation_ids` UUID, active or retired, whereas `GET /organisations` (`repositories/lists.py:33-38`) filters `retired_at IS NULL`. `GET /roadmaps` already joins `Roadmap.category` (active or retired) onto `RoadmapResponse.category`, and `PublicReadService` + `GET …/snapshots/{snapshotId}` (`SnapshotListsRepository`) already resolve active and retired entries by ID.
- `roadmaps_app` already holds `UPDATE (retired_at, updated_at)` on both `categories` and `organisations`, and `record_lists_change_summary` already records `retired_at` changes (`0004_families_and_categories.py`, `0008_organisations_and_tags.py`, `0015_site_reader_categories.sql`).
- **Lock-order proof**: roadmap saves (`STY-147`) take `roadmap` → `memberships` (`FOR SHARE`) → `roadmap_assignments` (`FOR SHARE`) → `categories`/`organisations` (`FOR SHARE`) without locking `tenant_scopes('lists')`; list retirement takes `tenant_scopes('lists')` (via `open_lists_change_set`) → `memberships` (`FOR SHARE`, compatible with save's `FOR SHARE`) → `UPDATE` on the `categories`/`organisations` row (`FOR NO KEY UPDATE`, waiting on save's `FOR SHARE` with no cycle). Prove this on two concurrent PostgreSQL connections in S2.

## Out of scope

- Tag rename, retire and reinstate (`IDA-005`).
- Family retire and reinstate (`IDA-004`).
- Roadmap retire and reinstate ([STY-048](../EPC-011-adding-roadmaps-and-items/STY-048-remove-a-roadmap.md)).
- Editor UI and retired-reference display ([STY-247](../EPC-027-editor-roadmap-editing-on-the-api/STY-247-editor-api-category-and-organisation-retire-and-reinstate.md)).
