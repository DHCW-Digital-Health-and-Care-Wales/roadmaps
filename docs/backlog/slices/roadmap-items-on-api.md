# Roadmap items on the API

- **Goal**: Signed-in members in API mode open `/$tenantSlug/roadmaps/$roadmapId` and read
  the roadmap's items across all six placements (cards, compact view, nested details,
  alphabetical tags and NHS Wales organisations), with Viewers and unassigned Product Leads
  seeing a clean read-only page.
- **Status**: Needs grilling — path and epic-order bypass agreed with owner (2026-12-05);
  `STY-135`–`STY-139` await grilling
- **Spans**: [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-011](../../adr/ADR-011-roadmap-items-from-each-roadmaps-tab.md),
  [ADR-014](../../adr/ADR-014-item-placement-and-organisations-are-edited.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

- `roadmaps`, `snapshots`, `roadmap_assignments`, `GET /roadmaps` and `POST /roadmaps`
  ([STY-116](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-116-roadmaps-schema-roadmap-change-sets-seeder-and-roadmaps-list-api.md),
  [STY-127](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-127-snapshots-create-kind-roadmap-assignments-and-seeder.md),
  [STY-128](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-128-families-categories-and-create-roadmap-api.md))
- Prerequisite from the lists slice: `organisations` and `tags` tables (`STY-130`),
  `GET /organisations` (`STY-131`) and `ApiRoadmapRepository.listOrganisations` (`STY-133`)

## Path

Split item schema/snapshot v2 (`STY-135`, also omitting interim `published` from v2
snapshots) from deterministic item seeding (`STY-136`) so the roadmap snapshot schema bumps
once; expose `GET /roadmaps/{id}/items` with `revision`, a single reusable edit-right check
and `canEdit`/`canPublish` capability hints (`STY-137`); then wire `listRoadmapItems` and
`matchRoadmapToLists` (`STY-138`) ahead of detail-page read-only gating (`STY-139`).
API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor wiring follows
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                                            | Summary                                                                                                                      |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-135](../EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) | `roadmap_items`, `item_tags` (unordered set) and `item_organisations` schema, RLS, triggers and roadmap snapshot v2          |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-136](../EPC-026-roadmaps-lists-and-versioned-api/STY-136-deterministic-roadmap-item-seed-factories-and-seeded-items.md)                     | Item seed factories, compact bilingual seeded items and determinism proofs                                                   |
| 3    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-137](../EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md)                  | `GET /roadmaps/{id}/items` (with `revision` and alphabetical tags), shared edit-right check and `canEdit`/`canPublish` hints |
| 4    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-138](../EPC-027-editor-roadmap-editing-on-the-api/STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md)                     | Wire `listRoadmapItems` (details pairing, Welsh locks off) and `matchRoadmapToLists`, plus viewing E2E                       |
| 5    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-139](../EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)             | Role- and assignment-aware read-only gating on `RoadmapDetailPage` and multi-role E2E                                        |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-05, parity planning)**: skips remaining
  `EPC-024` (`STY-104`) and all of `EPC-025` (`STY-094`, `STY-110`–`STY-114`), relying on
  seeded personas and `STY-127`'s seeded `roadmap_assignments`.
- **Later `EPC-026` / `EPC-027` work**: `publications`, publish/unpublish, scratches,
  editing, co-lead assignment management, retired roadmaps and history/restore remain in
  later slices or beyond parity.

## Points to settle when grilling

- Details line-format `CHECK` regex, exact v2 snapshot JSONB structure and seeded item
  fixtures (`STY-135`, `STY-136`).
- Whether `GET /roadmaps/{id}/items` returns the roadmap summary alongside `revision` and
  `items`, and exact English/Welsh details line-pairing behaviour (`STY-137`, `STY-138`).
- Temporary API-mode gating of detail-page edit controls until `STY-149` wires saving
  (`STY-139`).
