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
  `PendingChangesStore.subscribeChanges`, per-tenant `ScratchSyncRegistry` held
  on `HeldState` and late-bound composition wiring match S1–S3 and `STY-186`
  D2–D6 and D8–D16. No background writer starts in production, `RoadmapView` /
  `RoadmapDetailPage` and `useLeadWrite` are untouched, `ApiRoadmapRepository`'s
  `STY-220` parity shim remains intact for `STY-186` to retire alongside
  activating both D9 and D16 writers, and Google Sheets mode is unaffected.

### Contract for dependents

- **Pure unsynced-delta helper (`STY-186` D11, `STY-198`)**:
  `unsyncedChanges(current, lastSynced)` in
  `apps/editor/src/domain/roadmap/unsynced-changes.ts` (zero React or
  infrastructure imports, `ADR-002`) diffs two `RoadmapChanges` values across
  roadmap fields, active item fields, dormant item fields beneath active
  removals, new items, placement orders (per-placement sequences and moved-item
  order per destination placement) and removals, returning `{ count, hasChanges }`.
  It counts added, modified and undone transitions, compares tag lists as
  case-folded, whitespace-collapsed name sets, and keeps
  `unsyncedChanges(current, NO_CHANGES).count === countChanges(current)` (held
  in `pending-changes.test.ts`) while reflecting dormant payload and ordering
  diffs in `hasChanges`.
- **Scratch port Save & tag-resolution seams (`STY-186` D2, D9, D16; `STY-227` / `STY-187`)**:
  `apps/editor/src/domain/roadmap/roadmap-scratch-repository.ts` exports
  `HydratedScratch` and adds `resolveTags(tags)` (`POST /tags` for active
  pending tags only, validating all names upfront and returning `resolved` with
  `{ requestedId, requestedEn, tag }` or `retired`) and
  `saveScratch(roadmap, input)` (`POST …/save` with parity
  `republishIfPublished: true` for `mode: "save"`, or `POST …/save-and-publish`
  for `mode: "save-and-publish"`, replaying once on a lost answer under one
  `Idempotency-Key` and composing `SaveScratchOutcome` with `PublishOutcome`'s
  `refused` / `not-listed` variants). `STY-227` / `STY-187` can extend
  `SaveScratchInput` / `SaveScratchOutcome` for `republishIfPublished: false`,
  save notes and `replayed` without altering the controller's serialisation
  model. `saveRefusalWrite` in
  `apps/editor/src/infrastructure/roadmaps-api/roadmap-scratch.ts` runs only
  for `roadmap.conflict` / `roadmap.choice_not_listed` refusals through
  `refusedSave` in `save-refusals.ts`.
- **External store & serialised controller (`STY-186`, `STY-198`)**:
  `createScratchSyncController`
  (`apps/editor/src/features/roadmaps/editing/scratch-sync-controller.ts`, with
  pure phase-to-outcome, tag-resolution and queue-settlement helpers in
  `scratch-sync-policy.ts`) owns one `(tenantSlug, roadmapId)` version and
  single-flight FIFO queue outside React (`createExternalStore` for
  `useSyncExternalStore`; no `useEffect`-driven writes) and throws if passed a
  mismatched `Roadmap`.
  - Lifecycle entry points: `hydrate(roadmap, items)` (deduplicating StrictMode
    double-calls inside the queue; no `GET` when `!roadmap.canEdit`),
    `refresh(roadmap, items)` (`More → Refresh` serialised through the queue;
    adopts clean server changes, prunes orphan edits to deleted items via
    `pruneOrphanItemEdits` while preserving unrelated local edits on dirty
    same-version refreshes, or enters `stale-conflict` when unsynced edits
    conflict with another version), `syncAccess(roadmap, items)` (handles
    mid-session `canEdit` flips both ways and settles queued writes on access
    loss), `dismissDroppedOrphans()`, `retry()` (explicit recovery for
    `load-failed` and `1A2` `sync-failed`, downgrading a failed Discard to a
    write if the user edits afterwards; no-op on non-retryable `sync-invalid`;
    safe to pass unbound), `loadLatest(roadmap, items)` (`1A3` explicit
    recovery, guarded to `stale-conflict` and refusing queued writes on
    adoption/discard), `discard()` (FIFO behind in-flight `PUT`/Save, sends
    versioned `DELETE`, resolves `already-saved` if an earlier uncertain Save
    already consumed the scratch with no remaining edits, sends zero `DELETE` in
    `forbidden` tab-only mode, and returns `{ status: "blocked" }` when
    detached/idle or in `1A6` `unreadable`), `discardUnreadable()` (explicit
    confirmed `{ mode: "unconditional" }` `DELETE` for `1A6`), `save(options?)`
    (D9, preserving edits and undos made during Save, while `afterSaved` awaits
    read-back, or after an unconfirmed/failed Save via `recordUserSaveUndos` +
    `settleAfterSave` in `pending-changes.ts`, retaining failed swapped-tag
    rewrites across Retry/Save, checking `GET …/scratch` after `unconfirmed`,
    post-call `5xx`/network or `401` replay failures — attributing `absent` to
    that uncertain Save by design and returning `{ status: "already-saved" }` on
    a retried Save with no remaining edits), `publishWithChanges(options?)`
    (D16, including `markedUpdated(NO_CHANGES, today)` with transient scratch
    cleanup on failed/refused Save), `resumeForPerson(personId)` (same-person
    `401` recovery for reads and versioned auto-`PUT`/`DELETE` only — preserving
    `1A3`/`1A6` holds and never auto-resuming Save, Publish, confirmed Discard
    or unconditional `1A6` `DELETE`), and `detach()` (D15 generation bump +
    state reset with zero `DELETE`). If a Refresh or Load latest adopts another
    tab's newer version or discards locally on server absence, any queued `save`
    or `discard` made against the earlier view resolves
    `{ status: "version-conflict" }`.
  - `PendingChangesStore.subscribeChanges(roadmapId, { onUpdate, onDiscard })`
    notifies `onUpdate(next, previous, source)` on `update` (default `"user"`;
    non-user writes — `reconcileOnRead`, `usePublish` and `usePublishedState`
    settlement/refusal clean-up — pass `{ source: "reconcile" }`) and
    `onDiscard` on `discard`, `discardAll` and `removeRoadmap`; the controller
    detaches synchronously on external `onDiscard` so lifecycle let-go sends
    zero `DELETE …/scratch` even if a caller clears the store directly.
    Consequently, once `STY-186` activates live sync, `DiscardDialog` must call
    `controller.discard()` rather than `store.discard()` directly.
  - Snapshot fields (`phase`, `version`, `baseRevision`, `updatedAt`,
    `unsyncedCount`, `hasUnsyncedWork`, `editingHeld`, `error`,
    `conflictServerState`, `droppedOrphanCount`,
    `staleCacheAfterUnconfirmedSave`, `pendingTags`, `resolvedTags`) supply
    `STY-186`'s status bar/recovery banners, stale-cache refetch trigger after a
    consumed unconfirmed Save, and `STY-198`'s unsynced-only leave warnings
    (`hasUnsyncedWork`).
- **Registry, `HeldState` & composition (`STY-186`, `STY-198`)**:
  `HeldState.scratchSync` (`ScratchSyncRegistry` in
  `apps/editor/src/features/roadmaps/editing/scratch-sync-registry.ts`) lazily
  creates controllers per `(tenantSlug, roadmapId)` (`null` in Sheets mode) and
  exposes `controllerFor`, `unsyncedRoadmapCount` + `subscribe` (for `STY-198`),
  `handleAuthState` (tracking `expired → connected`, including across
  interposed `connecting` / `ready` states without sign-out, for same-person
  resume and removed-tenant / person-mismatch fail-closed detach), and `detachRoadmap` / `detachTenant` /
  `detachAll`. `HeldState.discard` detaches affected controllers before
  discarding `pendingChanges`, `writeHold` and `queryClient`. Wiring
  `handleAuthState` in production auth subscriptions and explicit
  `detachRoadmap` / Admin retention in `useLeadWrite` remain owed by `STY-186`
  and `STY-198`. `composeApp()` passes late-bound `scratchRepositoryFor` and
  `getAuthClient` to `createAppHeldState()` with zero startup writers.

### Scenario evidence

| Scenario                                                                                                         | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 single-flight FIFO queue, coalescing, hydration/Refresh reconciliation write-back, zero-edit DELETE & Discard | `apps/editor/src/features/roadmaps/editing/scratch-sync-controller.test.ts` (StrictMode dedupe, `!canEdit` no-GET, explicit `reconcileRoadmap`+`reconcileItems`+`settleOrders` with single `PUT` or versioned `DELETE` write-back, clean hydration skip, serialised coalescing & version forwarding, user undo auto-`DELETE`, Discard waiting behind in-flight `PUT`, FIFO Save/Discard ordering without recreating discarded edits, serialised `More → Refresh` + orphan-drop write-back).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| S1 Save (D9) & Publish-with-changes (D16), tag resolution, version clearing, undos & unconfirmed recovery        | `apps/editor/src/infrastructure/roadmaps-api/api-roadmap-scratch-repository.test.ts` (`resolveTags`, `saveScratch` for `save` & `save-and-publish`, lost-answer `unconfirmed` mapping, non-refusal error pass-through, conflict/not-listed refusals); `scratch-sync-controller.test.ts` (active-only `POST /tags`, skip redundant `PUT` on same UUID, re-`PUT` on swapped UUID & failed rewrite persistence, version cleared before settle, edits & undos during Save rebased with `expectedVersion: null`, refused/5xx `lastUpdated` resync, `unconfirmed`/5xx `GET` verification, stable `pendingTags` UUIDv7 & `resolvedTags` preservation).                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| S2 pure unsynced delta (including undo & dormant edits) & non-overwriting recovery holds                         | `apps/editor/src/domain/roadmap/unsynced-changes.test.ts` (roadmap/item/new-item/order/removal added, modified, undone, tag name-set equivalence, dormant diffs); `pending-changes.test.ts` (`countChanges` ↔ `unsyncedChanges` parity); `scratch-sync-controller.test.ts` (initial load hold & retry without `DELETE` on `500`, `1A2` pause + unsynced count + unbound Retry, non-retryable `400`/`413`/`422`, `409` on `PUT`/`DELETE`/`Save` checking `GET` + `1A3` + `loadLatest`, `409` unreadable `1A6` + blocked ordinary discard + `discardUnreadable`, consistent phase-to-outcome mapping, `403` / `canEdit` flips tab-only discard, `404` halt).                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| S3 `401` same-person resume boundary, D15 detach-before-discard & late-answer generation guard                   | `apps/editor/src/features/roadmaps/editing/pending-changes-store.test.ts` (`subscribeChanges` `onUpdate` vs `onDiscard` on `discard`/`discardAll`/`removeRoadmap`); `scratch-sync-controller.test.ts` (`401` same-person resume for auto-`PUT`/`DELETE` + resumed `409` → `1A3`, preserved resume kind & holds across `refresh()` while expired or during `401` Refresh from `1A3`/`1A6`, zero auto-replay of interrupted Save, Publish, queued Discard or unconditional `1A6` `DELETE`, Retry-after-failed-Discard edit downgrade, roadmap-ID ownership guard, different-person detach, access-loss queued Publish settlement, D15 explicit detach + external store discard auto-detach zero-`DELETE` + late answer & `WriteHoldStore` let-go guards); `scratch-sync-policy.test.ts` (exhaustive phase-to-outcome tables & request-keyed tag resolution); `scratch-sync-registry.test.ts` & `app/composition.test.ts` (`(tenant, roadmap)` isolation, `HeldState.discard` detach-before-discard, `expired → connected` & `expired → connecting → connected` resume/detach, lazy zero-writer composition). |
