# Add a roadmap on the API

- **Goal**: A signed-in Admin or Product Lead in API mode adds a new unpublished roadmap from
  `/$tenantSlug/` and sees it appear in the tenant's roadmap list and navigation.
- **Status**: Needs grilling — stories to add below require grilling in their epics, along
  with owner acceptance of the epic-order bypass
- **Spans**: [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-009](../../adr/ADR-009-roadmap-list-from-the-first-tab.md),
  [ADR-013](../../adr/ADR-013-families-and-categories-defined-once.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

Delivered by [EPC-024](../EPC-024-tenancy-sign-in-and-optional-api-mode/README.md),
[CHO-061](../_archive/chores/CHO-061-ci-runs-the-api-mode-editor-against-the-real-api.md),
[CHO-070](../_archive/chores/CHO-070-run-full-stack-e2e-against-the-production-image.md) and
[Seeded roadmaps list on the API](../_archive/slices/seeded-roadmaps-list-on-api.md):

- Tenancy, sign-in, sessions, `PolicyAPIRoute` authorisation (`tenant_member()`,
  `tenant_permission()`, `Permission.ROADMAPS_CREATE` in `Admin` and `Product Lead`),
  same-origin guard, deterministic seeder, `/$tenantSlug/` shell and full-stack E2E
- Tenant `families`, `categories` and `roadmaps` tables under forced RLS, `'lists'` and
  `'roadmap'` change-set routines (`base_revision = 0 -> revision = 1` on a new roadmap,
  advisory-locked per roadmap), `GET /api/v1/tenants/{tenantSlug}/roadmaps`, and per-tenant
  `ApiRoadmapRepository.listRoadmaps`
  ([STY-115](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-115-tenant-families-and-categories-schema-lists-change-sets-and-seeder.md),
  [STY-116](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-116-roadmaps-schema-roadmap-change-sets-seeder-and-roadmaps-list-api.md),
  [STY-117](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md))
- Domain new-roadmap rules, the "Add a roadmap" dialog and post-add list cache update /
  read-back hold
  ([STY-040](../_archive/EPC-011-adding-roadmaps-and-items/STY-040-the-repository-adds-a-roadmap.md),
  [STY-041](../_archive/EPC-011-adding-roadmaps-and-items/STY-041-add-a-roadmap.md)), with
  "Add a roadmap" kept visible on `/$tenantSlug/`
  ([STY-117](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-117-editor-api-roadmaps-list-wiring-and-full-stack-journey.md)
  D2)

## Path

Land `snapshots` ahead of `POST /roadmaps` to satisfy `ADR-015`'s pre-snapshot write bound
(_STY-115 and STY-116 amendments_), and include read-only `families`/`categories` endpoints
so the dialog can group a new roadmap under a family from the start. API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor wiring follows
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story  | Scope to cover when grilled                                                                                                                                                                                                                                                                     |
| ---- | ----------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | To add | `snapshots` table under forced RLS and commit-built `'lists'` and `'roadmap'` JSONB snapshots in `roadmaps_history_definer` sign-off routines (clearing `ADR-015`'s pre-snapshot write bound), plus `roadmap_assignments` schema and `'access'` change-set triggers                             |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | To add | `GET /api/v1/tenants/{tenantSlug}/families` and `/categories` (`tenant_member()`), `POST /api/v1/tenants/{tenantSlug}/roadmaps` (`tenant_permission(Permission.ROADMAPS_CREATE)`, idempotent `'roadmap'` change set, auto-assigning a creator holding `roadmaps:edit`, error codes) and OpenAPI |
| 3    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | To add | Wire `ApiRoadmapRepository.listFamilies`, `listCategories` and `addRoadmap` (`zod/mini` + `NewRoadmapOutcome`), key `WriteHoldProvider` and `PendingChangesStore` by tenant, gate "Add a roadmap" on `roadmaps:create`, update `FakeApi` and add full-stack E2E                                 |

## Bypassed by this slice

- **Epic-order bypass (proposed — requires owner acceptance when grilling this slice)**:
  skips remaining `EPC-024` work
  ([STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md))
  and all of [EPC-025](../EPC-025-tenant-members-and-invitations/README.md) (`STY-094`,
  `STY-110`–`STY-114`) ahead of `EPC-026` and `EPC-027`'s stated epic sequencing. None are
  technical prerequisites — the seeder already supplies tenants, shipped roles and signed-in
  `local_mock` personas.
- **Later `EPC-026` / `EPC-027` work**: `publications` (`STY-116`'s interim
  `roadmaps.published` column defaults to `false` for newly created roadmaps), `tags`,
  `organisations`, list write routes (`addFamily`, `changeFamily`), roadmap items, detail
  page items, editing product details, private scratch and shared drafts, co-lead assignment
  management UI, publishing/unpublishing, retiring/reinstating roadmaps and history/restore
  remain stubbed (`not-implemented`) or deferred.

## Points to settle when grilling

- Epic-order bypass: confirm owner acceptance of bypassing
  [STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md)
  and [EPC-025](../EPC-025-tenant-members-and-invitations/README.md) for this slice
  (recorded in `## Bypassed by this slice` once accepted).
- Steps 1–2 (`roadmap_assignments` and change-set kind): whether to land minimal
  `roadmap_assignments` and auto-assigning a creator who holds `roadmaps:edit` (not an
  `Admin`; `ADR-019` _The catalogue and the shipped roles_ `roadmaps:create` row and
  `ADR-015` Option 17) in this slice or defer assignments via an interim `ADR-019` note; and
  whether roadmap creation uses change-set kind `'save'` (amending `ADR-015` to exempt
  initial creation from Option 28's scratch-only save rule) or adds `'create'` (widening
  `ADR-015` _History_, `change_sets`'s `kind` `CHECK` constraint and `STY-116` D8).
- Steps 2–3 (family/category reads and `/families` page): whether to include read-only
  `families`/`categories` `GET` routes and `listFamilies`/`listCategories` wiring here (so a
  new roadmap can choose a family and category, replacing the product families row in
  `not-available.spec.ts` with read-only/`lists:edit` behaviour) or leave both stubbed so
  new roadmaps start ungrouped.
- Step 3 (post-add destination and Viewer gating): whether adding a roadmap in API mode
  keeps `STY-041`'s navigation to `/#/$tenantSlug/roadmaps/$slug` (showing the unpublished
  notice above an items area that still says "Not available yet" until items are wired per
  `STY-117` D3, while also appearing on `/#/$tenantSlug/` and in the navigation) or stays on
  `/#/$tenantSlug/`, and whether `roadmaps:create` button gating (`STY-117` D2) lands here
  or with the broader Viewer read-only story.
