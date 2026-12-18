# STY-226: Serialise private edits, Save and Discard in one controller

- **Status**: Done — pure unsynced-delta helper, serialised scratch sync/Save/Discard controller, per-tenant registry on `HeldState` and Save/tag-resolution port methods
- **Type**: Feature
- **Area**: Domain + Features/UI
- **Epic**: [EPC-027-editor-roadmap-editing-on-the-api](../../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- **Depends on**: STY-225 (hard), STY-181 (hard, Done)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-012, ADR-015 §Editing, §STY-143 to STY-150 amendments, §STY-166 amendments; ADR-018 §The editor; ADR-019 §What members and assigned leads may do
- **Suggested model**: Opus — ordering, reconciliation and late responses across lifecycle changes
- **Delivered**: _(PR link in merge history)_

## Summary

Give each tenant and roadmap one owner of the scratch version. Prove
the controller independently with controlled asynchronous responses before
STY-186 connects it to the editor. No background writer starts in production
in this delivery.

## Acceptance criteria

### S1: Only one operation owns the version (STY-186 D5–D6, D9, D14)

**Given** a scratch that may need reconciliation on hydration or Refresh
**When** edits, undo, Discard or Save overlap an in-flight write
**Then** requests run one at a time, coalescing edits and passing the returned version forward
**And** reconcile writes back once if changed, zero edits delete only for permitted reasons,
and Save clears the version before settling sent edits, keeping later edits for a new scratch.

### S2: Recovery never overwrites another tab (STY-186 D2–D4, D10–D12)

**Given** a failed write, a stale version or an unreadable scratch
**When** the controller handles the result
**Then** it exposes the appropriate hold and recovery action without a blind write or retry loop
**And** it distinguishes unsynced edits including undo from the last confirmed copy,
checks the server on conflict and only drops local work on explicit recovery.

### S3: Late answers cannot restart a discarded queue (STY-186 D10, D14–D16)

**Given** a read or write in flight during expiry, access loss or a change of person or tenant
**When** access changes or the controller is detached
**Then** it respects the same-person resume rules and never resumes an interrupted Save,
Publish or unconditional delete automatically
**And** detaching resets the generation, version, synced copy and pending tags before
local discard, sends no DELETE and ignores late answers.

## Decisions

- **D1** (owner, 2026-12-16, sizing approval): extract controller behaviour from
  [STY-186](../../EPC-027-editor-roadmap-editing-on-the-api/STY-186-editor-live-server-scratch-sync-hydration-and-discard.md) D2–D6 and D8–D16. Include the pure unsynced delta, external store,
  active-tag resolution on Save, failed date-overwrite recovery and both
  pending-edit publication paths. Keep D9's parity behaviour until STY-187.
- **D2** (owner, 2026-12-16, sizing approval): prove the transitions here;
  STY-186 keeps S1–S6 and connects every writer and lifecycle path together.
  Do not activate sync or retire the parity shim in isolation.

## Delivery

### Departures

- **None.** The pure unsynced-delta domain helper, `RoadmapScratchRepository`
  tag-resolution and save port methods, serialised `ScratchSyncController`,
  `PendingChangesStore.subscribeUpdates`, per-tenant `ScratchSyncRegistry` held
  on `HeldState` and late-bound composition wiring match S1–S3 and `STY-186`
  D2–D6 and D8–D16. No background writer starts in production, `RoadmapView` /
  `RoadmapDetailPage` are untouched, `ApiRoadmapRepository`'s `STY-220` parity
  shim remains intact for `STY-186` to retire alongside activating both D9 and
  D16 writers, and Google Sheets mode is unaffected.

### Contract for dependents

- **Pure unsynced-delta helper (`STY-186` D11, `STY-198`)**:
  `unsyncedChanges(current, lastSynced)` in
  `apps/editor/src/domain/roadmap/unsynced-changes.ts` (zero React or
  infrastructure imports, `ADR-002`) diffs two `RoadmapChanges` values across
  roadmap fields, active item fields, dormant item fields beneath active
  removals, new items, placement orders (per-placement sequences and moved-item
  order per destination placement) and removals. It distinguishes `"added"`,
  `"modified"` and `"undone"` transitions, compares tag lists as case-folded,
  whitespace-collapsed name sets, and keeps
  `unsyncedChanges(current, NO_CHANGES).count === countChanges(current)` while
  tracking dormant payload diffs in `dormantItemFields` and `hasChanges`.
- **Scratch port Save & tag-resolution seams (`STY-186` D2, D9, D16; `STY-227` / `STY-187`)**:
  `apps/editor/src/domain/roadmap/roadmap-scratch-repository.ts` adds
  `resolveTags(tags)` (`POST /tags` for active pending tags only, returning
  `resolved` with `{ requestedId, tag }`, `retired` or `not-found`) and
  `saveScratch(roadmap, input)` (`POST …/save` with parity
  `republishIfPublished: true` for `mode: "save"`, or `POST …/save-and-publish`
  for `mode: "save-and-publish"`, replaying once on a lost answer under one
  `Idempotency-Key` and resolving `saved`, `unconfirmed`, `version-conflict`,
  `unreadable`, `invalid`, `roadmap-not-found`, `refused` or `not-listed`).
  `STY-227` / `STY-187` can extend `SaveScratchInput` / `SaveScratchOutcome`
  for `republishIfPublished: false`, save notes and `replayed` without altering
  the controller's serialisation model. `saveRefusalWrite` in
  `apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch.ts` and the
  widened `SaveRefusalWrite` parameter on `refusedSave` in `save-refusals.ts`
  map `409 roadmap.conflict` / `422` refusals against the exact `changes` saved.
- **External store & serialised controller (`STY-186`, `STY-198`)**:
  `createScratchSyncController`
  (`apps/editor/src/features/roadmaps/editing/scratch-sync-controller.ts`) owns
  one `(tenantSlug, roadmapId)` version and queue outside React (`getSnapshot`
  and `subscribe` for `useSyncExternalStore`; no `useEffect`-driven writes).
  - Lifecycle entry points: `hydrate(roadmap, items)` (deduplicating StrictMode
    double-calls; no `GET` when `!roadmap.canEdit`), `refresh(roadmap, items)`
    (`More → Refresh` serialised through the queue; adopts clean server changes
    or enters `stale-conflict` when unsynced edits exist), `syncAccess(roadmap, items)`
    (handles mid-session `canEdit` flips both ways), `dismissDroppedOrphans()`,
    `retry()` (explicit recovery for `load-failed` and `1A2` `sync-failed`; no-op
    on non-retryable `sync-invalid`), `loadLatest(roadmap, items)` (`1A3`
    explicit recovery), `discard()` (waits behind in-flight `PUT` and sends
    versioned `DELETE`, sends zero `DELETE` in `forbidden` tab-only mode, and
    returns `{ status: "blocked" }` in `1A6` `unreadable`), `discardUnreadable()`
    (explicit confirmed `{ mode: "unconditional" }` `DELETE` for `1A6`),
    `save(options?)` (D9), `publishWithChanges(options?)` (D16, including
    `markedUpdated(NO_CHANGES, today)` with automatic transient scratch cleanup
    on failed/refused Save), `resumeForPerson(personId)` (same-person `401`
    recovery for reads and versioned `PUT`/`DELETE` only — never auto-resumes
    Save, Publish or unconditional `1A6` `DELETE`), and `detach()` (D15
    generation bump + state reset with zero `DELETE`).
  - `PendingChangesStore.subscribeUpdates(roadmapId, listener)` fires only on
    `update` — never on `discard`, `discardAll` or `removeRoadmap` — preventing
    lifecycle let-go from triggering auto-`DELETE` by construction.
  - Snapshot fields (`phase`, `version`, `baseRevision`, `updatedAt`,
    `unsyncedCount`, `hasUnsyncedWork`, `editingHeld`, `error`,
    `conflictServerState`, `droppedOrphanCount`, `pendingTags`, `resolvedTags`)
    supply `STY-186`'s status bar/recovery banners and `STY-198`'s unsynced-only
    leave warnings (`hasUnsyncedWork`). Types internal to
    `scratch-sync-controller.ts` (`ScratchSyncPhase`, `ScratchSyncSnapshot`,
    `SaveActionOptions`, `SaveActionOutcome`, `DiscardActionOutcome`,
    `ConflictServerState`) can be exported by `STY-186` when UI components name
    them directly.
- **Registry, `HeldState` & composition (`STY-186`, `STY-198`)**:
  `HeldState.scratchSync` (`ScratchSyncRegistry` in
  `apps/editor/src/features/roadmaps/editing/scratch-sync-registry.ts`) lazily
  creates controllers per `(tenantSlug, roadmapId)` (`null` in Sheets mode) and
  exposes `controllerFor`, `hasUnsyncedWork` / `hasUnsyncedWorkInTenant` +
  `subscribe` (for `STY-198`), `handleAuthState` (`expired → connected`
  same-person resume and removed-tenant / person-mismatch detach), and
  `detachRoadmap` / `detachTenant` / `detachAll`. `HeldState.discard` detaches
  affected controllers before discarding `pendingChanges`, `writeHold` and
  `queryClient`; `useLeadWrite` self-unassignment (including the stale-list
  Admin case) should call `heldState.scratchSync.detachRoadmap(tenantSlug, roadmapId)`
  before local store discard. `composeApi()` binds `scratchRepositoryFor`,
  `getPersonId` and `onUnauthenticated` lazily with zero startup writers.

### Scenario evidence

| Scenario                                                                                                         | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 single-flight queue, coalescing, hydration/Refresh reconciliation write-back, zero-edit auto-DELETE & Discard | `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts` (StrictMode dedupe, `!canEdit` no-GET, explicit `reconcileRoadmap`+`reconcileItems`+`settleOrders` with single `PUT` or versioned `DELETE` write-back, clean hydration skip, serialised coalescing & version forwarding, user undo auto-`DELETE`, Discard waiting behind in-flight `PUT`, serialised `More → Refresh` + orphan-drop write-back).                                                                                                                                                                                                                                                  |
| S1 Save (D9) & Publish-with-changes (D16), active-tag resolution, version clearing & date-overwrite recovery     | `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.test.ts` (`resolveTags`, `saveScratch` for `save` & `save-and-publish`, single-replay `Idempotency-Key`, conflict/not-listed refusals); `scratch-sync-controller.test.ts` (active-only `POST /tags`, skip redundant `PUT` on matching UUID, re-`PUT` on swapped UUID, version cleared before settle, post-Save edits `expectedVersion: null`, refused/failed `lastUpdated` auto-resync, stable `pendingTags` UUIDv7 & `resolvedTags` preservation).                                                                                                                                               |
| S2 pure unsynced delta (including undo & dormant edits) & non-overwriting recovery holds                         | `apps/editor/src/domain/roadmap/unsynced-changes.test.ts` (roadmap/item/new-item/order/removal added, modified, undone, tag name-set equivalence, dormant diffs & `countChanges` invariant); `scratch-sync-controller.test.ts` (initial load hold & retry without `DELETE` on `500`, `1A2` pause + unsynced count + explicit Retry, non-retryable `400`/`413`/`422`, `409` on `PUT`/`DELETE`/`Save` checking `GET` + `1A3` + `loadLatest`, `409` unreadable `1A6` + blocked ordinary discard + `discardUnreadable`, `403` / `canEdit` flips tab-only discard, `404` halt).                                                                                                    |
| S3 `401` same-person resume boundary, D15 detach-before-discard & late-answer generation guard                   | `apps/editor/src/features/roadmaps/editing/pending-changes-store.test.ts` (`subscribeUpdates` silent on `discard`/`discardAll`/`removeRoadmap`); `scratch-sync-controller.test.ts` (`401` same-person resume for `PUT`/`DELETE` + resumed `409` → `1A3`, zero auto-replay of interrupted Save, Publish-with-changes or unconditional `1A6` `DELETE`, different-person detach, D15 detach zero-`DELETE` + late answer & `WriteHoldStore` let-go guards); `scratch-sync-registry.test.ts` & `app/composition.test.ts` (`(tenant, roadmap)` isolation, `HeldState.discard` detach-before-discard, `expired → connected` per-tenant resume/detach, lazy zero-writer composition). |

Test-first: implemented in four red-green TDD slices before production edits
(`unsynced-changes.test.ts`, `api-roadmap-scratch-repository.test.ts`,
`pending-changes-store.test.ts` + `scratch-sync-controller.test.ts`, and
`scratch-sync-registry.test.ts` + `composition.test.ts`).
