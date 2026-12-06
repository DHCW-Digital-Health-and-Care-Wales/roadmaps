# Roadmap editing and conflict review on the API

- **Goal**: Admins and assigned Product Leads in API mode have full Sheets-mode editing
  parity — editing roadmap fields and items (add, edit, move, reorder, remove, tags,
  organisations, details, "Mark as updated today"), resolving co-lead conflicts, and saving
  or saving-and-publishing through `ADR-015`'s scratch-backed API — followed by the
  API-mode Google/Sheets copy cleanup and list-name whitespace alignment.
- **Status**: Active — grilled with owner (2026-12-06, R1–R3, with Opus); epic-order
  bypass accepted; `STY-143`–`STY-150`, `DEF-046`, `DEF-044` and `CHO-077` are `Proposed`
  (`STY-143` and `STY-144` ready to select)
- **Spans**: [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-012](../../adr/ADR-012-publishing-a-roadmaps-changes.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

- `organisations`, `tags`, `roadmap_items`, `item_tags`, `item_organisations`, v2
  snapshots, `publications`, `GET /items`, shared edit-right check, `POST /publish` &
  `/unpublish`, and `ApiRoadmapRepository` reads plus state-only `setRoadmapPublished`
  (`STY-130`–`STY-142`)

## Path

Land `roadmap_scratches` with owner-only forced RLS (`ondelete="RESTRICT"`, 1 MiB JSONB
CHECK) and `PUT /scratch` (unconditional parity upsert carrying tag UUIDs and bilingual
removal baselines, `STY-143`) alongside `POST /tags` (`200` on SQL `lower(btrim(...))`
active match / `201` on insert with client UUIDv7 `id`, collapsed internal whitespace and
`409 tag.retired`, `STY-144`); build and cross-language-test the pure three-way merge
engine in two halves (`STY-145`, `STY-146`); wire transactional `POST /save` (requiring
`scratchVersion` with `409 scratch.version_conflict`, server-values-only `409
roadmap.conflict`, unified `{ fields, items }` `409 roadmap.choice_not_listed`, paired
`*_cy` clearing when optional English fields clear, returning `RoadmapResponse`,
`STY-147`) and dedicated `POST /save-and-publish` (`roadmaps:publish`) plus
`republishIfPublished` on `POST /save` while keeping existing `POST /publish` bodyless
(`STY-148`); wire `publishRoadmapChanges` with `RoadmapItem.tags` carrying
`id: string | null`, `scratch.version_conflict` single retry, single-replay lost-answer
settlement, unified `not-listed` refusal, scoped publish hook, shared code-point length
bounds and happy-path E2E (`STY-149`), then `setRoadmapPublished` with edits, uniform
single-replay settlement, `FakeApi` parity and conflict E2E (`STY-150`); close with the
API-mode copy pass (`DEF-046` + `DEF-044`: source-neutral where neutral, `*Api` variants
where recovery advice differs) and aligning family/list names onto collapsed internal
whitespace (`CHO-077`). API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor wiring follows
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                                           | Story                                                                                                                                                                                                          | Summary                                                                                                                              |
| ---- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-143](../EPC-026-roadmaps-lists-and-versioned-api/STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md)                                                                                       | `roadmap_scratches` schema, owner-only forced RLS and `PUT /roadmaps/{id}/scratch` upsert API                                        |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-144](../EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md)                                                                                                              | `POST /api/v1/tenants/{tenantSlug}/tags` match-or-create API (`tags:edit`, `200`/`201`, collapsed whitespace, `409 tag.retired`)     |
| 3    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-145](../EPC-026-roadmaps-lists-and-versioned-api/STY-145-pure-three-way-merge-engine-fields-sets-and-removals.md)                                                                                         | Pure three-way merge engine: roadmap/item fields, unordered tag/org sets, bilingual removals, missing items and shared vectors       |
| 4    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-146](../EPC-026-roadmaps-lists-and-versioned-api/STY-146-pure-three-way-merge-engine-placement-orders-moves-and-new-items.md)                                                                             | Pure three-way merge engine: placement orders, moves, new-item positions and shared vectors                                          |
| 5    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-147](../EPC-026-roadmaps-lists-and-versioned-api/STY-147-scratch-backed-save-api-conflict-contract-and-merge-proofs.md)                                                                                   | `POST /roadmaps/{id}/save`, `FOR SHARE` list locks, `409` conflict & unified `choice_not_listed` contracts, `*_cy` clearing & proofs |
| 6    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-148](../EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md)                                                                                       | Dedicated `POST /save-and-publish`, lock-checked `republishIfPublished` mode on `POST /save` and deadlock-free concurrency proofs    |
| 7    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)              | [STY-149](../EPC-027-editor-roadmap-editing-on-the-api/STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md)                                                                                  | Wire `publishRoadmapChanges`, `RoadmapTag.id`, UUIDv7 IDs, single-replay helper, `not-listed`, scoped hook, length bounds & E2E      |
| 8    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)              | [STY-150](../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md)                                                                    | Wire `setRoadmapPublished` with edits, uniform single-replay settlement, `FakeApi` parity and conflict E2E                           |
| 9    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) / standalone | [DEF-046](../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md) + [DEF-044](../defects/DEF-044-the-api-mode-editor-describes-itself-as-a-google-account-tool.md) | Single API-mode copy pass removing remaining Google and spreadsheet wording (`en.ts`, `cy.ts`, `index.html`)                         |
| 10   | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [CHO-077](../chores/CHO-077-collapse-internal-whitespace-on-family-and-list-names.md)                                                                                                                          | Collapse runs of internal whitespace on `families` writes and editor `checkFamilyInput`, aligning all tenant list names with tags    |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-05, parity planning)**: skips remaining
  `EPC-024` (`STY-104`) and all of `EPC-025` (`STY-094`, `STY-110`–`STY-114`).
- **Beyond Sheets-mode parity (reserved for later `EPC-026` / `EPC-027` stories)**:
  `GET`/`DELETE /scratch` and live multi-tab server-scratch UX (including `expectedVersion`
  on `PUT /scratch`), explicit shared-draft vs publish UI (including `POST /publish`
  content-snapshot precondition and `publishedRevision`/`hasUnpublishedChanges`),
  `POST /discard`, cross-roadmap "Save all" (`batch_ref`), co-lead assignment management,
  retiring/reinstating roadmaps (`STY-048`), Admin category/organisation/tag management
  (including `GET /tags`), version history and restore, content redaction, cross-person
  scratch deletion routines and expiry job, and Welsh content editing UI.
