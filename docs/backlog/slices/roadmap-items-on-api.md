# Roadmap items on the API

- **Goal**: Signed-in members in API mode open `/$tenantSlug/roadmaps/$roadmapId` and read
  the roadmap's items across all six placements (cards, compact view, independent
  per-language nested details, alphabetical tags and NHS Wales organisations), with Viewers
  and unassigned Product Leads seeing a clean read-only page.
- **Status**: Active — grilled with owner (2026-12-05, rounds 1–2, with Opus); epic-order
  bypass accepted; `STY-135`–`STY-137` and `STY-151` done; `STY-138`–`STY-139` are `Proposed`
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
- Prerequisite from the lists slice: `organisations` and `tags` tables (`STY-130`, Done),
  `GET /organisations` (`STY-131`, Done) and `ApiRoadmapRepository.listOrganisations`
  (`STY-133`, Done)

## Path

Split item schema/triggers/snapshot v2 (`STY-135`, dropping legacy `public_id`, adopting
canonical hyphen-per-level details with `ADR-015` amendments, `DEFERRABLE INITIALLY
IMMEDIATE` positions, dedicated item guard/summary triggers, and omitting interim
`published` from v2 snapshots) from deterministic item seeding (`STY-136`) so the roadmap
snapshot schema bumps once; expose `GET /roadmaps/{roadmapId}/items` with `revision`, a
single reusable edit-right check (`ADR-019` retired visibility) and `canEdit`/`canPublish`
capability hints (`STY-137`); refactor `RoadmapItem.details` to independent per-language
outlines (`LocalisedDetails`) across domain, editing/conflicts and the Sheets parser
(`STY-151`, independent of `STY-135`–`STY-137` so it can land ahead of or alongside the
API work); wire `listRoadmapItems`, `matchRoadmapToLists`, `FakeApi` and full-stack
item-viewing E2E (`STY-138`); then wire required `canEdit`/`canPublish` booleans directly
into `RoadmapDetailPage` with clean read-only states and zero interim flags (`STY-139`).
API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor wiring follows
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                                                     | Summary                                                                                                                          |
| ---- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-135](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-135-roadmap-items-item-tags-and-item-organisations-schema-triggers-and-snapshot-v2.md) | `roadmap_items` (no `public_id`), `item_tags` and `item_organisations` schema, RLS, dedicated item triggers and snapshot v2      |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-136](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-136-deterministic-roadmap-item-seed-factories-and-seeded-items.md)                     | Item seed factories, ~15 compact bilingual seeded items across `dhcw`/`cwm-aur` and determinism proofs                           |
| 3    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-137](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-137-roadmap-items-read-api-shared-edit-check-and-capability-hints.md)                  | `GET /roadmaps/{roadmapId}/items` (`{ revision, items }`, alphabetical tags), shared edit-right check and `canEdit`/`canPublish` |
| 4    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-151](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-151-independent-per-language-roadmap-item-details-outlines.md)                        | Refactor `RoadmapItem.details` to `LocalisedDetails` (`{ en, cy }`), whole-outline fallback and Sheets parser/conflict updates   |
| 5    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-138](../EPC-027-editor-roadmap-editing-on-the-api/STY-138-editor-api-roadmap-items-read-match-lists-and-viewing-e2e.md)                              | Wire `listRoadmapItems` (slug->UUID map, `revision` cache), `matchRoadmapToLists`, `FakeApi` and full-stack item-viewing E2E     |
| 6    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-139](../EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md)                      | Required `canEdit`/`canPublish` on `Roadmap`, clean read-only `RoadmapDetailPage` states (zero interim flags) and multi-role E2E |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-05, parity planning)**: skips remaining
  `EPC-024` (`STY-104`) and all of `EPC-025` (`STY-094`, `STY-110`–`STY-114`), relying on
  seeded personas and `STY-127`'s seeded `roadmap_assignments`.
- **Later `EPC-026` / `EPC-027` work**: `publications`, publish/unpublish, scratches,
  editing, co-lead assignment management, retired roadmaps, displaying retired linked
  organisations, and history/restore remain in later slices or beyond parity.
