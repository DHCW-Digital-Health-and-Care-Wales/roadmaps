# Add a roadmap on the API

- **Goal**: A signed-in Admin or Product Lead in API mode adds a new unpublished roadmap from
  `/$tenantSlug/` and sees it appear in the tenant's roadmap list and navigation.
- **Status**: Active — grilled with the owner (2026-12-04); epic-order bypass accepted;
  `STY-127` and `STY-128` done; `STY-129` proposed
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

Land `snapshots`, the `'create'` change-set kind and `roadmap_assignments` in `STY-127` as a
hard prerequisite for `STY-128`'s `POST /roadmaps` (satisfying `ADR-015`'s pre-snapshot
write bound, _STY-115 and STY-116 amendments_), alongside read-only `families`/`categories`
endpoints so the dialog groups a new roadmap under a family and category from the start.
API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor wiring follows
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                           | Summary                                                                                                                                                                                                              |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md) | Append-only `snapshots` and sign-off builders, `'create'` roadmap change-set kind, soft-ended `roadmap_assignments` with `'access'` triggers and `lock_tenant_scope`, `cwm_aur_product_lead` and seeded assignments  |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md)           | `GET /families` and `/categories` (`tenant_member()`), `POST /roadmaps` (`roadmaps:create`, `Idempotency-Key` + `UUID7` `id`, `roadmaps:edit` auto-assignment, `409` codes), shared slug vectors and OpenAPI         |
| 3    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-129](../EPC-027-editor-roadmap-editing-on-the-api/STY-129-editor-api-add-roadmap-wiring-store-scoping-and-e2e.md)          | Wire `ApiRoadmapRepository.listFamilies`, `listCategories` and `addRoadmap`, scope `WriteHoldStore`, `PendingChangesStore` and `cachedRoadmapItems` by tenant, gate "Add a roadmap" on `roadmaps:create` and run E2E |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-04, grilling R1 #1a)**:
  skips remaining `EPC-024` work
  ([STY-104](../EPC-024-tenancy-sign-in-and-optional-api-mode/STY-104-platform-operator-cli-for-tenants-bootstrap-invitations-and-person-control.md))
  and all of [EPC-025](../EPC-025-tenant-members-and-invitations/README.md) (`STY-094`,
  `STY-110`–`STY-114`) ahead of `EPC-026` and `EPC-027`'s stated epic sequencing, while
  enforcing `STY-127` (`snapshots`) ahead of `STY-128` (`POST /roadmaps`). None of the
  bypassed items are technical prerequisites — the seeder already supplies tenants, shipped
  roles and signed-in `local_mock` personas.
- **Later `EPC-026` / `EPC-027` work**: `publications` (`STY-116`'s interim
  `roadmaps.published` column defaults to `false` for newly created roadmaps), `tags`,
  `organisations`, list write routes (`addFamily`, `changeFamily`), `/#/$tenantSlug/families`
  UI (kept on `"Not available yet"` until `organisations` and `lists:edit` UI land, R1
  #5a), roadmap items, detail page items and unbacked detail controls (`"Edit"`,
  `"Publish roadmap"`, R1 #6a), private scratch and shared drafts, co-lead assignment
  management UI, Viewer read-only mode on detail/families pages, retiring/reinstating
  roadmaps and history/restore remain stubbed (`not-implemented`) or deferred.
