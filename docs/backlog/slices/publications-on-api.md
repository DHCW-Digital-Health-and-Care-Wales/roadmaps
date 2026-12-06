# Publications on the API

- **Goal**: Admins and assigned Product Leads in API mode publish and unpublish a roadmap
  from its page, backed by `ADR-015`'s `publications` table pinning a snapshot rather than
  the interim `roadmaps.published` column (nothing goes live on `apps/public-site/` until
  `EPC-028` adds the public read API and switches the public site over).
- **Status**: Active — grilled with owner (2026-12-05, round 1, with Opus); epic-order
  bypass accepted; `STY-140` is `Done`, `STY-141`–`STY-142` are `Proposed`
- **Spans**: [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md),
  [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Binding ADRs**:
  [ADR-002](../../adr/ADR-002-layered-architecture-and-repository-boundary.md),
  [ADR-015](../../adr/ADR-015-the-roadmap-database-is-postgresql-tenant-scoped-and-versioned.md),
  [ADR-017](../../adr/ADR-017-the-api-is-synchronous-fastapi-over-sqlalchemy-and-psycopg.md),
  [ADR-019](../../adr/ADR-019-the-api-authorises-every-route-from-a-permission-catalogue-in-code.md),
  [ADR-020](../../adr/ADR-020-the-editor-and-the-api-share-one-origin.md)

## Already in place

- `snapshots` (`STY-127`, Done) and `roadmap_items` + v2 snapshots omitting interim
  `published` (`STY-135`, Done)
- `Roadmap.canPublish` and the roadmap page's publish controls shown only with it
  ([STY-139](../_archive/EPC-027-editor-roadmap-editing-on-the-api/STY-139-role-and-assignment-aware-read-only-gating-on-roadmap-detail-page.md),
  Done)

## Path

With the items slice's prerequisites done (`STY-139`'s `canPublish` detail-page gating for
`STY-142` and `STY-137`'s shared roadmap edit-right service check for `STY-141`), this
slice delivers: land the soft-ended `publications` schema (with
native snapshot-ownership composite FK and zero `DELETE` for `roadmaps_app`),
kind-separated `'publish'`/`'unpublish'` change-set routines and sign-off invariants,
person-attributed seeded publications, and read switch while freezing `roadmaps.published`
via `deferred(..., raiseload=True)` (`STY-140`, ready now with no live-data backfill
needed); add bodyless `POST /publish` and `POST /unpublish` routes with convergent no-ops
and uniform `404` for missing/retired roadmaps (`STY-141`); then wire state-only
`setRoadmapPublished` with single-re-read lost-answer settlement, tenant-scope
`useSetRoadmapPublished`/`usePublishedState` via start-bound scope variables, extend
`FakeApi` and add parallel-safe full-stack E2E (`STY-142`). Dropping the frozen
`roadmaps.published` column ([CHO-074](../chores/CHO-074-drop-interim-roadmaps-published-column.md))
can run in any release after `STY-140` ships. API stories follow
[EPC-024's](../EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md) and
[EPC-026's delivery notes](../EPC-026-roadmaps-lists-and-versioned-api/delivery-notes.md);
editor wiring follows
[EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
and [Replacing Google Sheets](../../operations/replacing-google-sheets.md).

| Step | Epic                                                              | Story                                                                                                                                            | Summary                                                                                                                                       |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-140](../_archive/EPC-026-roadmaps-lists-and-versioned-api/STY-140-publications-schema-publish-unpublish-routines-seeder-and-read-switch.md) | Soft-ended `publications` schema, kind-separated `'publish'`/`'unpublish'` routines & invariants, deferred `roadmaps.published` freeze & seed |
| 2    | [EPC-026](../EPC-026-roadmaps-lists-and-versioned-api/README.md)  | [STY-141](../EPC-026-roadmaps-lists-and-versioned-api/STY-141-publish-and-unpublish-roadmap-api.md)                                              | Bodyless `POST /roadmaps/{id}/publish` and `/unpublish` (`roadmaps:publish` + edit-right check, convergent no-ops, `Idempotency-Key`)         |
| 3    | [EPC-027](../EPC-027-editor-roadmap-editing-on-the-api/README.md) | [STY-142](../EPC-027-editor-roadmap-editing-on-the-api/STY-142-editor-api-publish-unpublish-toggle-tenant-hold-and-e2e.md)                       | Wire state-only `setRoadmapPublished` (re-read lost-answer), tenant-scope `useSetRoadmapPublished`/`usePublishedState`, `FakeApi` & E2E       |

## Bypassed by this slice

- **Epic-order bypass (accepted by owner, 2026-12-05, parity planning)**: skips remaining
  `EPC-024` (`STY-104`) and all of `EPC-025` (`STY-094`, `STY-110`–`STY-114`).
- **Pending edits with publish**: `setRoadmapPublished` with pending `changes` (including
  ticking `"Mark as updated today"`) stays on `not-implemented` until the editing slice
  (`STY-148`, `STY-150`) lands atomic save-and-publish (no live API users before MVP, so
  `STY-139`/`STY-142` carry no interim UI flags).
- **Follow-up cleanup**: [CHO-074](../chores/CHO-074-drop-interim-roadmaps-published-column.md)
  drops the frozen `roadmaps.published` column in a later release once `STY-140` has shipped.
