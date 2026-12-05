# Roadmap editing and conflict review on the API

- **Goal**: Admins and assigned Product Leads in API mode have full Sheets-mode editing
  parity — editing roadmap fields and items (add, edit, move, reorder, remove, tags,
  organisations, details, "Mark as updated today"), resolving co-lead conflicts, and saving
  or saving-and-publishing through `ADR-015`'s scratch-backed API — followed by the
  API-mode Google/Sheets copy cleanup.
- **Status**: Needs grilling — path, `ADR-015` per-field scratch-base amendment,
  `POST /tags` flow, conditional republish, idempotent replay and epic-order bypass agreed
  with owner (2026-12-05); `STY-143`–`STY-150` await grilling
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

Land `roadmap_scratches` with `PUT /scratch` (`STY-143`) and `POST /tags` (`STY-144`); build
and cross-language-test the pure three-way merge engine in two halves (`STY-145`, `STY-146`);
wire transactional `POST /save` (`STY-147`) and atomic `save-and-publish` +
`republish_if_published` (`STY-148`); wire `publishRoadmapChanges` with scoped hooks and
happy-path E2E (`STY-149`), then `setRoadmapPublished` with edits, idempotent lost-answer
replay, `FakeApi` and conflict E2E (`STY-150`); and close with one API-mode copy pass
([DEF-046](../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md)
and
[DEF-044](../defects/DEF-044-the-api-mode-editor-describes-itself-as-a-google-account-tool.md)).
API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor wiring follows
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                                           | Story                                                                                                                                                                                                          | Summary                                                                                                              |
| ---- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-143](../EPC-026-roadmaps-lists-and-versioned-api/STY-143-roadmap-scratches-schema-owner-rls-and-put-scratch-api.md)                                                                                       | `roadmap_scratches` schema, owner-only forced RLS and `PUT /roadmaps/{id}/scratch` upsert API                        |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-144](../EPC-026-roadmaps-lists-and-versioned-api/STY-144-tenant-tags-match-or-create-api.md)                                                                                                              | `POST /api/v1/tenants/{tenantSlug}/tags` match-or-create API (`tags:edit`, `409 tag.retired`)                        |
| 3    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-145](../EPC-026-roadmaps-lists-and-versioned-api/STY-145-pure-three-way-merge-engine-fields-sets-and-removals.md)                                                                                         | Pure three-way merge engine: roadmap/item fields, unordered tag/org sets, removals, missing items and shared vectors |
| 4    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-146](../EPC-026-roadmaps-lists-and-versioned-api/STY-146-pure-three-way-merge-engine-placement-orders-moves-and-new-items.md)                                                                             | Pure three-way merge engine: placement orders, moves, new-item positions and shared vectors                          |
| 5    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-147](../EPC-026-roadmaps-lists-and-versioned-api/STY-147-scratch-backed-save-api-conflict-contract-and-merge-proofs.md)                                                                                   | `POST /roadmaps/{id}/save`, `FOR SHARE` list locks, `409` conflict envelope and PostgreSQL merge proofs              |
| 6    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)               | [STY-148](../EPC-026-roadmaps-lists-and-versioned-api/STY-148-atomic-save-and-publish-and-republish-if-published-api.md)                                                                                       | Atomic `save-and-publish`, lock-checked `republish_if_published` mode and deadlock-free concurrency proofs           |
| 7    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)              | [STY-149](../EPC-027-editor-roadmap-editing-on-the-api/STY-149-editor-api-roadmap-item-editing-wiring-scoped-hook-and-e2e.md)                                                                                  | Wire `publishRoadmapChanges`, UUIDv7 new-item IDs, scoped publish hook, item length bounds and happy-path E2E        |
| 8    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)              | [STY-150](../EPC-027-editor-roadmap-editing-on-the-api/STY-150-editor-api-save-and-publish-lost-answer-replay-fake-api-and-conflict-e2e.md)                                                                    | Wire `setRoadmapPublished` with edits, idempotent lost-answer replay, `FakeApi` parity and conflict E2E              |
| 9    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) / standalone | [DEF-046](../defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md) + [DEF-044](../defects/DEF-044-the-api-mode-editor-describes-itself-as-a-google-account-tool.md) | Single API-mode copy pass removing remaining Google and spreadsheet wording (`en.ts`, `cy.ts`, `index.html`)         |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-05, parity planning)**: skips remaining
  `EPC-024` (`STY-104`) and all of `EPC-025` (`STY-094`, `STY-110`–`STY-114`).
- **Beyond Sheets-mode parity (reserved for later `EPC-026` / `EPC-027` stories)**:
  `GET`/`DELETE /scratch` and live multi-device server-scratch UX, explicit shared-draft vs
  publish UI, `POST /discard`, cross-roadmap "Save all" (`batch_ref`), co-lead assignment
  management, retiring/reinstating roadmaps (`STY-048`), Admin category/organisation/tag
  management, version history and restore, content redaction, scratch expiry job, and Welsh
  content editing UI.

## Points to settle when grilling

- Bounded scratch JSONB schema (`ADR-020`), `PUT /scratch` → `POST /save` `scratchVersion`
  check and mismatch handling (`ADR-015` _Editing_), and how later access-end / retirement
  scratch deletion interacts with owner-only RLS (`STY-143`, `STY-147`, `STY-149`,
  `STY-150`).
- `POST /tags` status code when matching an existing active tag (`200` vs `201`) and `409`
  conflict envelope shape (`STY-144`, `STY-147`).
- Dedicated `POST /save-and-publish` endpoint (`roadmaps:publish`) vs a publish-mode field
  on `POST /save` (`STY-148`), plus whether `POST /publish` gains an optional
  content-snapshot precondition (keyed on the latest content snapshot rather than raw
  `roadmaps.revision`) and whether `RoadmapResponse` needs `publishedRevision` /
  `hasUnpublishedChanges` (`STY-147`/`STY-148`).
- Handling `tag.retired` inside `ApiRoadmapRepository.publishRoadmapChanges`, interim
  lost-answer behaviour between `STY-149` and `STY-150`, and replay double-drop fallback
  (`STY-149`, `STY-150`).
