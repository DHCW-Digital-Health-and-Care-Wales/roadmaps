/**
 * Single-writer scratch sync and Save controller for one `(tenant, roadmap)` in API mode
 * (STY-226 S1–S3, STY-186 D2–D6, D8–D16).
 *
 * Runs as an external store (`useSyncExternalStore`) subscribed to `PendingChangesStore`
 * updates — never driven by a React `useEffect`, so StrictMode cannot fire duplicate
 * `PUT`s or self-`409`s. Only one request runs at a time per `(tenant, roadmap)`: edits
 * coalesce behind an in-flight `PUT`, confirmed Discard waits for an in-flight `PUT` to
 * settle and deletes with the returned version, Save and Publish-with-changes resolve
 * active pending tags and clear `version` before settling sent edits, and every let-go
 * path advances the generation counter before local discard so zero `DELETE` is sent and
 * late answers are ignored.
 */

import { removalOf } from "@/domain/roadmap/item-removal"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  collapseTagName,
  type Conflict,
  type ItemChanges,
  type ItemRemoval,
  markedUpdated,
  NO_CHANGES,
  type NotListedRefusal,
  pendingTags as resolvePendingTags,
  type RoadmapChanges,
  tagNameKey,
  tagsOf,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  RoadmapScratchRepository,
  SaveScratchMode,
  ScratchTag,
  TagResolutionRequest,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { unsyncedChanges } from "@/domain/roadmap/unsynced-changes"
import { AppError, type AppErrorKind, toAppError } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

import type { WriteHoldStore, WriteStamp } from "../write-hold/write-hold-store"
import {
  countChanges,
  reconcileItems,
  reconcileRoadmap,
  settlePublished,
  settleReadBack,
} from "./pending-changes"
import type { PendingChangesStore } from "./pending-changes-store"
import { settleOrders } from "./pending-orders"

type ScratchSyncPhase =
  | "idle"
  | "loading"
  | "load-failed"
  | "synced"
  | "syncing"
  | "saving"
  | "discarding"
  | "sync-failed"
  | "sync-invalid"
  | "stale-conflict"
  | "unreadable"
  | "forbidden"
  | "not-found"
  | "unauthenticated"

/** What `GET …/scratch` found after `409 scratch.version_conflict` (`1A3`, D2–D3). */
type ConflictServerState = "newer-scratch" | "absent" | "check-failed"

interface ScratchSyncSnapshot {
  readonly phase: ScratchSyncPhase
  /** Server scratch version currently tracked by this controller, or `null`. */
  readonly version: string | null
  /** Items revision the tracked scratch's bases were read at, or `null`. */
  readonly baseRevision: number | null
  /** Epoch milliseconds of the last confirmed server scratch write, or `null`. */
  readonly updatedAt: number | null
  /** User-visible unsynced edit count vs `lastSyncedChanges` (including undo, D11). */
  readonly unsyncedCount: number
  /**
   * Whether the tab holds unsynced or in-flight work for this roadmap (including
   * dormant diffs, failed syncs, in-flight requests, or `403` tab-only edits; STY-198 S1).
   */
  readonly hasUnsyncedWork: boolean
  /**
   * Whether page edit controls must be held (`aria-disabled`, D12): `true` during
   * initial `GET`, initial-load failure, `1A3` stale-tab `409` and `1A6` unreadable.
   */
  readonly editingHeld: boolean
  /** Active error kind for `load-failed`, `sync-failed` (`1A2`) or `unreadable` discard failure. */
  readonly error: AppErrorKind | null
  /** Server state discovered after `409 scratch.version_conflict` (`1A3`), else `null`. */
  readonly conflictServerState: ConflictServerState | null
  /** Active orphan item edits dropped on hydration/Refresh (D8). */
  readonly droppedOrphanCount: number
  /** Private pending tags known for this roadmap (stable UUIDv7s keyed by `tagNameKey`, D9). */
  readonly pendingTags: readonly ScratchTag[]
  /** Resolved tenant tags preserved across private scratch writes (STY-225 S1). */
  readonly resolvedTags: readonly ScratchTag[]
}

type DiscardActionOutcome =
  | { readonly status: "discarded" }
  | { readonly status: "version-conflict" }
  | { readonly status: "not-found" }
  | { readonly status: "forbidden" }
  | { readonly status: "blocked" }
  | { readonly status: "let-go" }

type SaveActionOutcome =
  | { readonly status: "saved"; readonly public: boolean }
  | { readonly status: "unconfirmed" }
  | { readonly status: "version-conflict" }
  | { readonly status: "unreadable" }
  | { readonly status: "invalid" }
  | { readonly status: "roadmap-not-found" }
  | {
      readonly status: "refused"
      readonly conflicts: Conflict[]
      readonly missingItems: (ItemChanges | ItemRemoval)[]
    }
  | NotListedRefusal
  | { readonly status: "blocked" }
  | { readonly status: "let-go" }

interface SaveActionOptions {
  /** Optional local calendar date (`YYYY-MM-DD`) for "Mark as updated today" (D9, D16). */
  readonly today?: string | undefined
  /**
   * Optional hook invoked AFTER `version` is cleared to `null` on Save success and
   * BEFORE sent edits settle in `PendingChangesStore`. Return `{ settleNow: true, items }`
   * to settle with `settleReadBack`, or `{ settleNow: false }` when `WriteHold` defers
   * settlement.
   */
  readonly afterSaved?: (result: { readonly public: boolean }) => Promise<
    | {
        readonly settleNow: true
        readonly items?: readonly RoadmapItem[] | undefined
      }
    | { readonly settleNow: false }
  >
}

export interface ScratchSyncController {
  readonly getSnapshot: () => ScratchSyncSnapshot
  readonly subscribe: (listener: () => void) => () => void
  readonly hydrate: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly refresh: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly syncAccess: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly retry: () => Promise<void>
  readonly loadLatest: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly discard: () => Promise<DiscardActionOutcome>
  readonly discardUnreadable: () => Promise<DiscardActionOutcome>
  readonly save: (options?: SaveActionOptions) => Promise<SaveActionOutcome>
  readonly publishWithChanges: (
    options?: SaveActionOptions,
  ) => Promise<SaveActionOutcome>
  readonly resumeForPerson: (personId: string) => void
  readonly dismissDroppedOrphans: () => void
  readonly detach: () => void
}

export interface ScratchSyncControllerOptions {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly store: PendingChangesStore
  readonly writeHold: WriteHoldStore
  readonly repository: RoadmapScratchRepository
  /** The currently signed-in (or expired-session) person ID, for same-person `401` resume. */
  readonly getPersonId: () => string | null
  /** Optional fresh items reader (e.g. from query cache) for conflict-check `GET`s. */
  readonly getItems?: () => readonly RoadmapItem[] | undefined
  /** Called when any scratch request receives `401` (`AppError("unauthenticated")`). */
  readonly onUnauthenticated?: (() => void) | undefined
}

type ResumeKind =
  "none" | "none-unreadable" | "hydrate" | "conflict-check" | "sync" | "discard"

interface QueuedDiscard {
  readonly resolve: (outcome: DiscardActionOutcome) => void
  readonly reject: (error: unknown) => void
}

interface QueuedSave {
  readonly mode: SaveScratchMode
  readonly sent: RoadmapChanges
  readonly options: SaveActionOptions
  readonly resolve: (outcome: SaveActionOutcome) => void
  readonly reject: (error: unknown) => void
}

interface QueuedRefresh {
  readonly roadmap: Roadmap
  readonly items: readonly RoadmapItem[]
  readonly resolve: () => void
}

const EDITING_HELD_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "loading",
  "load-failed",
  "stale-conflict",
  "unreadable",
])

const IN_FLIGHT_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "syncing",
  "saving",
  "discarding",
])

const SAVE_BLOCKED_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "idle",
  "loading",
  "load-failed",
  "saving",
  "discarding",
  "sync-failed",
  "sync-invalid",
  "stale-conflict",
  "unreadable",
  "forbidden",
  "not-found",
  "unauthenticated",
])

const DISCARD_BLOCKED_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "loading",
  "load-failed",
  "saving",
  "discarding",
  "stale-conflict",
  "unreadable",
  "not-found",
  "unauthenticated",
])

function initialSnapshot(): ScratchSyncSnapshot {
  return {
    phase: "idle",
    version: null,
    baseRevision: null,
    updatedAt: null,
    unsyncedCount: 0,
    hasUnsyncedWork: false,
    editingHeld: false,
    error: null,
    conflictServerState: null,
    droppedOrphanCount: 0,
    pendingTags: [],
    resolvedTags: [],
  }
}

/** Collects active (non-dormant) unresolved tag requests from `changes`, keyed by `tagNameKey`. */
function collectActiveUnresolvedTags(
  changes: RoadmapChanges,
  pendingByKey: ReadonlyMap<string, ScratchTag>,
  resolvedByKey: ReadonlyMap<string, ScratchTag>,
): TagResolutionRequest[] {
  const requests = new Map<string, TagResolutionRequest>()
  const consider = (en: string) => {
    const collapsed = collapseTagName(en)
    if (collapsed === "") return
    const key = tagNameKey(collapsed)
    if (resolvedByKey.has(key) || requests.has(key)) return
    requests.set(key, {
      id: pendingByKey.get(key)?.id ?? null,
      en: collapsed,
    })
  }

  for (const entry of changes.items) {
    if (removalOf(changes, entry) || entry.fields.tags === undefined) continue
    for (const tag of resolvePendingTags(entry.item, entry.fields.tags.value)) {
      if (tag.id === null) consider(tag.en)
    }
  }
  for (const newItem of changes.newItems) {
    for (const en of tagsOf(newItem.values.tags)) consider(en)
  }
  return [...requests.values()]
}

function mergeTagsByKey(
  target: Map<string, ScratchTag>,
  tags: readonly ScratchTag[],
): void {
  for (const tag of tags) {
    const en = collapseTagName(tag.en)
    if (en === "") continue
    target.set(tagNameKey(en), { ...tag, en })
  }
}

function replaceTagsByKey(
  target: Map<string, ScratchTag>,
  tags: readonly ScratchTag[],
): void {
  target.clear()
  mergeTagsByKey(target, tags)
}

export function createScratchSyncController({
  tenantSlug,
  roadmapId,
  store,
  writeHold,
  repository,
  getPersonId,
  getItems,
  onUnauthenticated,
}: ScratchSyncControllerOptions): ScratchSyncController {
  const external = createExternalStore<ScratchSyncSnapshot>(initialSnapshot())

  let generation = 0
  let attached = false
  let hydrated = false
  let busy = false
  let applyingInternal = false

  let phase: ScratchSyncPhase = "idle"
  let version: string | null = null
  let baseRevision: number | null = null
  let updatedAt: number | null = null
  let lastSyncedChanges: RoadmapChanges = NO_CHANGES
  let error: AppErrorKind | null = null
  let conflictServerState: ConflictServerState | null = null
  let droppedOrphanCount = 0
  let needsReconcileWriteBack = false
  let pausedForUnconfirmed = false
  let failedOperation: "write" | "discard" | null = null
  let resumeKind: ResumeKind = "none"
  let expiredPersonId: string | null = null

  let latestRoadmap: Roadmap | null = null
  let latestItems: readonly RoadmapItem[] = []
  let readAbort: AbortController | null = null
  let unsubscribeStore: (() => void) | null = null

  const pendingTagsByKey = new Map<string, ScratchTag>()
  const resolvedTagsByKey = new Map<string, ScratchTag>()

  let inFlightHydrate: Promise<void> | null = null
  let pendingConflictCheck = false
  let pendingLoadLatest: QueuedRefresh | null = null
  let activeLoadLatest: QueuedRefresh | null = null
  let pendingDiscardUnreadable: QueuedDiscard | null = null
  let activeDiscardUnreadable: QueuedDiscard | null = null
  let pendingDiscard: QueuedDiscard | null = null
  let activeDiscard: QueuedDiscard | null = null
  let pendingSave: QueuedSave | null = null
  let activeSave: QueuedSave | null = null
  let pendingRefreshes: QueuedRefresh[] = []
  let activeRefresh: QueuedRefresh | null = null

  const storeChanges = (): RoadmapChanges =>
    store.getSnapshot().changes.get(roadmapId) ?? NO_CHANGES

  const currentItems = (): readonly RoadmapItem[] => getItems?.() ?? latestItems

  const isCurrent = (runGen: number, stamp: WriteStamp): boolean =>
    attached && generation === runGen && !writeHold.isLetGo(stamp, tenantSlug)

  const checkNotLetGo = (runGen: number, stamp: WriteStamp): boolean => {
    if (isCurrent(runGen, stamp)) return true
    if (
      attached &&
      generation === runGen &&
      writeHold.isLetGo(stamp, tenantSlug)
    ) {
      detach()
    }
    return false
  }

  const applyInternal = (fn: () => void): void => {
    applyingInternal = true
    try {
      fn()
    } finally {
      applyingInternal = false
    }
  }

  const publish = (): void => {
    if (!attached) {
      external.setSnapshot(initialSnapshot())
      return
    }
    const delta = unsyncedChanges(storeChanges(), lastSyncedChanges)
    const hasUnsyncedWork =
      delta.hasChanges ||
      needsReconcileWriteBack ||
      IN_FLIGHT_PHASES.has(phase) ||
      (phase === "forbidden" && countChanges(storeChanges()) > 0)
    external.setSnapshot({
      phase,
      version,
      baseRevision,
      updatedAt,
      unsyncedCount: delta.count,
      hasUnsyncedWork,
      editingHeld: EDITING_HELD_PHASES.has(phase),
      error,
      conflictServerState,
      droppedOrphanCount,
      pendingTags: [...pendingTagsByKey.values()],
      resolvedTags: [...resolvedTagsByKey.values()],
    })
  }

  const clearTrackedServerState = (): void => {
    version = null
    baseRevision = null
    updatedAt = null
    lastSyncedChanges = NO_CHANGES
    pendingTagsByKey.clear()
    resolvedTagsByKey.clear()
    needsReconcileWriteBack = false
    pausedForUnconfirmed = false
    failedOperation = null
  }

  const hasAutoSyncWork = (): boolean => {
    const roadmap = latestRoadmap
    if (!roadmap) return false
    const current = storeChanges()
    const hasEdits = countChanges(current) > 0
    if (
      hasEdits &&
      baseRevision === null &&
      repository.itemsRevision(roadmap) === undefined
    ) {
      return false
    }
    const delta = unsyncedChanges(current, lastSyncedChanges)
    if (needsReconcileWriteBack) return hasEdits || version !== null
    if (delta.hasChanges) {
      return hasEdits || version !== null
    }
    return !hasEdits && version !== null
  }

  const canAutoSync = (): boolean =>
    attached &&
    hydrated &&
    !pausedForUnconfirmed &&
    latestRoadmap?.canEdit === true &&
    (phase === "synced" || phase === "syncing")

  const ensureSubscribed = (): void => {
    if (unsubscribeStore !== null) return
    unsubscribeStore = store.subscribeUpdates(roadmapId, (nextChanges) => {
      if (applyingInternal || !attached) return
      const current = nextChanges ?? NO_CHANGES
      const delta = unsyncedChanges(current, lastSyncedChanges)
      pausedForUnconfirmed = false

      if (phase === "sync-failed" && failedOperation !== "discard") {
        // If user undid local edits back to lastSyncedChanges, clear failure cleanly.
        if (!delta.hasChanges && !needsReconcileWriteBack) {
          phase = "synced"
          error = null
          failedOperation = null
        }
        publish()
        return
      }

      if (phase === "sync-invalid") {
        // Editing to a new payload (or undoing back to synced) lets the user recover.
        phase = "synced"
        error = null
        publish()
        schedulePump()
        return
      }

      if (phase === "unauthenticated") {
        if (resumeKind === "none" && delta.hasChanges) {
          resumeKind = "sync"
        }
        publish()
        return
      }

      publish()
      if (canAutoSync() && hasAutoSyncWork()) {
        schedulePump()
      }
    })
  }

  const enterForbidden = (): void => {
    generation += 1
    busy = false
    readAbort?.abort()
    readAbort = null
    inFlightHydrate = null
    clearTrackedServerState()
    error = null
    conflictServerState = null
    resumeKind = "none"
    expiredPersonId = null
    phase = "forbidden"
    settleQueuedAs("forbidden")
    publish()
  }

  const enterNotFound = (): void => {
    clearTrackedServerState()
    error = null
    conflictServerState = null
    resumeKind = "none"
    expiredPersonId = null
    phase = "not-found"
    publish()
  }

  const enterUnreadable = (): void => {
    error = null
    conflictServerState = null
    resumeKind = "none"
    expiredPersonId = null
    phase = "unreadable"
    publish()
  }

  const enterUnauthenticated = (nextResume: ResumeKind): void => {
    expiredPersonId = getPersonId()
    resumeKind = nextResume
    error = null
    phase = "unauthenticated"
    publish()
    onUnauthenticated?.()
  }

  const settleQueuedAs = (outcome: "let-go" | "forbidden"): void => {
    pendingConflictCheck = false
    for (const discard of [activeDiscard, pendingDiscard]) {
      discard?.resolve({ status: outcome })
    }
    activeDiscard = null
    pendingDiscard = null

    for (const discardUnreadableReq of [
      activeDiscardUnreadable,
      pendingDiscardUnreadable,
    ]) {
      discardUnreadableReq?.resolve({ status: outcome })
    }
    activeDiscardUnreadable = null
    pendingDiscardUnreadable = null

    for (const save of [activeSave, pendingSave]) {
      if (!save) continue
      if (outcome === "let-go") save.resolve({ status: "let-go" })
      else save.reject(new AppError("forbidden", { status: 403 }))
    }
    activeSave = null
    pendingSave = null

    for (const load of [activeLoadLatest, pendingLoadLatest]) {
      load?.resolve()
    }
    activeLoadLatest = null
    pendingLoadLatest = null

    const refreshes = [
      ...(activeRefresh ? [activeRefresh] : []),
      ...pendingRefreshes,
    ]
    activeRefresh = null
    pendingRefreshes = []
    for (const req of refreshes) req.resolve()
  }

  const detach = (): void => {
    generation += 1
    attached = false
    hydrated = false
    busy = false
    readAbort?.abort()
    readAbort = null
    inFlightHydrate = null
    unsubscribeStore?.()
    unsubscribeStore = null

    clearTrackedServerState()
    droppedOrphanCount = 0
    error = null
    conflictServerState = null
    resumeKind = "none"
    expiredPersonId = null
    latestRoadmap = null
    latestItems = []
    phase = "idle"

    settleQueuedAs("let-go")
    publish()
  }

  /**
   * Applies a hydrated server scratch to `PendingChangesStore`, runs explicit
   * `reconcileRoadmap`, `reconcileItems` and `settleOrders` (D14(4)), and sets
   * `needsReconcileWriteBack` when reconciliation changed the payload or left an empty
   * stored scratch (D5, D8).
   */
  const adoptHydratedScratch = (
    scratch: Extract<
      Awaited<ReturnType<RoadmapScratchRepository["readScratch"]>>,
      { status: "loaded" }
    >["scratch"],
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): void => {
    version = scratch.version
    baseRevision = scratch.baseRevision
    updatedAt = scratch.updatedAt
    replaceTagsByKey(pendingTagsByKey, scratch.pendingTags)
    replaceTagsByKey(resolvedTagsByKey, scratch.resolvedTags)
    if (scratch.reconciliation.droppedOrphanCount > 0) {
      droppedOrphanCount = scratch.reconciliation.droppedOrphanCount
    }

    const reconciled = settleOrders(
      reconcileItems(reconcileRoadmap(scratch.changes, roadmap), items),
      items,
    )
    const storeChanged = unsyncedChanges(reconciled, scratch.changes).hasChanges
    const isEmpty = countChanges(reconciled) === 0
    needsReconcileWriteBack =
      scratch.reconciliation.changed || storeChanged || isEmpty

    lastSyncedChanges = needsReconcileWriteBack ? scratch.changes : reconciled
    applyInternal(() => {
      store.update(roadmapId, () => reconciled)
    })

    error = null
    conflictServerState = null
    pausedForUnconfirmed = false
    failedOperation = null
    phase = "synced"
    publish()
  }

  /**
   * After `409 scratch.version_conflict` on PUT, DELETE or Save, pauses auto-sync and
   * calls `GET …/scratch` to distinguish a newer scratch from absence (D2, D3, D12).
   * Never retries blindly with `expectedVersion: null`.
   */
  const handleVersionConflict = async (
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (!roadmap) {
      phase = "stale-conflict"
      conflictServerState = "check-failed"
      publish()
      return
    }
    const abort = new AbortController()
    readAbort = abort
    try {
      const outcome = await repository.readScratch(roadmap, currentItems(), {
        signal: abort.signal,
      })
      if (!checkNotLetGo(runGen, stamp)) return
      switch (outcome.status) {
        case "loaded":
          phase = "stale-conflict"
          conflictServerState = "newer-scratch"
          error = null
          publish()
          return
        case "absent":
          phase = "stale-conflict"
          conflictServerState = "absent"
          error = null
          publish()
          return
        case "unreadable":
          enterUnreadable()
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      if (!checkNotLetGo(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        enterUnauthenticated("conflict-check")
        return
      }
      if (appError.kind === "forbidden") {
        enterForbidden()
        return
      }
      if (appError.kind === "not-found") {
        enterNotFound()
        return
      }
      phase = "stale-conflict"
      conflictServerState = "check-failed"
      error = appError.kind
      publish()
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const runInitialHydrate = async (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    const runGen = generation
    const stamp = writeHold.stamp(tenantSlug)
    const abort = new AbortController()
    readAbort = abort
    phase = "loading"
    error = null
    conflictServerState = null
    publish()

    try {
      const outcome = await repository.readScratch(roadmap, items, {
        signal: abort.signal,
      })
      if (!checkNotLetGo(runGen, stamp)) return
      switch (outcome.status) {
        case "loaded": {
          hydrated = true
          // If tab-only edits already existed (e.g. re-assigned after 403), never overwrite.
          if (countChanges(storeChanges()) > 0) {
            phase = "stale-conflict"
            conflictServerState = "newer-scratch"
            publish()
            return
          }
          adoptHydratedScratch(outcome.scratch, roadmap, items)
          return
        }
        case "absent":
          hydrated = true
          clearTrackedServerState()
          error = null
          conflictServerState = null
          phase = "synced"
          publish()
          return
        case "unreadable":
          hydrated = true
          enterUnreadable()
          return
        case "not-found":
          hydrated = true
          enterNotFound()
          return
      }
    } catch (caught) {
      if (!checkNotLetGo(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        enterUnauthenticated("hydrate")
        return
      }
      if (appError.kind === "forbidden") {
        enterForbidden()
        return
      }
      if (appError.kind === "not-found") {
        enterNotFound()
        return
      }
      phase = "load-failed"
      error = appError.kind
      publish()
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const runRefreshCheck = async (
    req: QueuedRefresh,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    latestRoadmap = req.roadmap
    latestItems = req.items
    if (!req.roadmap.canEdit) {
      handleAccessLost()
      return
    }
    const abort = new AbortController()
    readAbort = abort
    try {
      const outcome = await repository.readScratch(req.roadmap, req.items, {
        signal: abort.signal,
      })
      if (!checkNotLetGo(runGen, stamp)) return

      const current = storeChanges()
      const dirty = unsyncedChanges(current, lastSyncedChanges).hasChanges
      pausedForUnconfirmed = false

      switch (outcome.status) {
        case "loaded": {
          hydrated = true
          if (version !== null && outcome.scratch.version === version) {
            if (!dirty) {
              adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
              return
            }
            const reconciled = settleOrders(
              reconcileItems(reconcileRoadmap(current, req.roadmap), req.items),
              req.items,
            )
            if (unsyncedChanges(reconciled, current).hasChanges) {
              applyInternal(() => {
                store.update(roadmapId, () => reconciled)
              })
            }
            publish()
            return
          }
          if (!dirty && phase !== "stale-conflict") {
            adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
            return
          }
          phase = "stale-conflict"
          conflictServerState = "newer-scratch"
          error = null
          publish()
          return
        }
        case "absent": {
          hydrated = true
          if (version === null) {
            const reconciled = settleOrders(
              reconcileItems(reconcileRoadmap(current, req.roadmap), req.items),
              req.items,
            )
            if (unsyncedChanges(reconciled, current).hasChanges) {
              applyInternal(() => {
                store.update(roadmapId, () => reconciled)
              })
            }
            if (phase === "loading" || phase === "load-failed") {
              phase = "synced"
              error = null
            }
            publish()
            return
          }
          if (!dirty && phase !== "stale-conflict") {
            clearTrackedServerState()
            applyInternal(() => {
              store.discard(roadmapId)
            })
            error = null
            conflictServerState = null
            phase = "synced"
            publish()
            return
          }
          phase = "stale-conflict"
          conflictServerState = "absent"
          error = null
          publish()
          return
        }
        case "unreadable":
          hydrated = true
          enterUnreadable()
          return
        case "not-found":
          hydrated = true
          enterNotFound()
          return
      }
    } catch (caught) {
      if (!checkNotLetGo(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        enterUnauthenticated(hydrated ? "none" : "hydrate")
        return
      }
      if (appError.kind === "forbidden") {
        enterForbidden()
        return
      }
      if (appError.kind === "not-found") {
        enterNotFound()
        return
      }
      if (!hydrated) {
        phase = "load-failed"
        error = appError.kind
        publish()
      }
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const runLoadLatest = async (
    req: QueuedRefresh,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    latestRoadmap = req.roadmap
    latestItems = req.items
    if (!req.roadmap.canEdit) {
      handleAccessLost()
      return
    }
    const abort = new AbortController()
    readAbort = abort
    try {
      const outcome = await repository.readScratch(req.roadmap, req.items, {
        signal: abort.signal,
      })
      if (!checkNotLetGo(runGen, stamp)) return
      hydrated = true
      switch (outcome.status) {
        case "loaded":
          adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
          return
        case "absent":
          clearTrackedServerState()
          applyInternal(() => {
            store.discard(roadmapId)
          })
          error = null
          conflictServerState = null
          phase = "synced"
          publish()
          return
        case "unreadable":
          enterUnreadable()
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      if (!checkNotLetGo(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        enterUnauthenticated("conflict-check")
        return
      }
      if (appError.kind === "forbidden") {
        enterForbidden()
        return
      }
      if (appError.kind === "not-found") {
        enterNotFound()
        return
      }
      // Keep stale-conflict hold and local edits intact so the user can retry Load latest.
      phase = "stale-conflict"
      error = appError.kind
      publish()
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const runAutoSyncStep = async (
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (!roadmap) return
    const snapshotChanges = storeChanges()

    if (countChanges(snapshotChanges) === 0) {
      if (version === null) {
        needsReconcileWriteBack = false
        lastSyncedChanges = NO_CHANGES
        phase = "synced"
        publish()
        return
      }
      phase = "syncing"
      error = null
      publish()
      try {
        const outcome = await repository.discardScratch(roadmap, {
          mode: "versioned",
          expectedVersion: version,
        })
        if (!checkNotLetGo(runGen, stamp)) return
        switch (outcome.status) {
          case "discarded":
            clearTrackedServerState()
            phase = "synced"
            publish()
            return
          case "version-conflict":
            await handleVersionConflict(runGen, stamp)
            return
          case "not-found":
            enterNotFound()
            return
        }
      } catch (caught) {
        if (!checkNotLetGo(runGen, stamp)) return
        const appError = toAppError(caught)
        if (appError.kind === "unauthenticated") {
          enterUnauthenticated("sync")
          return
        }
        if (appError.kind === "forbidden") {
          enterForbidden()
          return
        }
        if (appError.kind === "not-found") {
          enterNotFound()
          return
        }
        phase = "sync-failed"
        failedOperation = "write"
        error = appError.kind
        publish()
        return
      }
    }

    const rev = baseRevision ?? repository.itemsRevision(roadmap)
    if (rev === undefined) {
      // Wait for items read to supply baseRevision.
      phase = "synced"
      publish()
      return
    }

    phase = "syncing"
    error = null
    publish()

    try {
      const outcome = await repository.writeScratch(roadmap, {
        changes: snapshotChanges,
        baseRevision: rev,
        expectedVersion: version,
        pendingTags: [...pendingTagsByKey.values()],
        resolvedTags: [...resolvedTagsByKey.values()],
      })
      if (!checkNotLetGo(runGen, stamp)) return
      switch (outcome.status) {
        case "written":
          version = outcome.version
          baseRevision = rev
          updatedAt = outcome.updatedAt
          lastSyncedChanges = snapshotChanges
          needsReconcileWriteBack = false
          failedOperation = null
          mergeTagsByKey(resolvedTagsByKey, outcome.resolvedTags)
          for (const key of resolvedTagsByKey.keys()) {
            pendingTagsByKey.delete(key)
          }
          mergeTagsByKey(pendingTagsByKey, outcome.pendingTags)
          phase = "synced"
          publish()
          return
        case "version-conflict":
          await handleVersionConflict(runGen, stamp)
          return
        case "invalid":
          phase = "sync-invalid"
          error = null
          publish()
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      if (!checkNotLetGo(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        enterUnauthenticated("sync")
        return
      }
      if (appError.kind === "forbidden") {
        enterForbidden()
        return
      }
      if (appError.kind === "not-found") {
        enterNotFound()
        return
      }
      phase = "sync-failed"
      failedOperation = "write"
      error = appError.kind
      publish()
    }
  }

  const runConfirmedDiscard = async (
    req: QueuedDiscard,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    if (phase === "forbidden") {
      applyInternal(() => {
        store.discard(roadmapId)
      })
      clearTrackedServerState()
      phase = "idle"
      publish()
      req.resolve({ status: "discarded" })
      return
    }
    if (phase === "stale-conflict") {
      req.resolve({ status: "version-conflict" })
      return
    }
    if (phase === "not-found") {
      req.resolve({ status: "not-found" })
      return
    }
    if (phase === "unauthenticated") {
      resumeKind = "discard"
      req.reject(new AppError("unauthenticated", { status: 401 }))
      return
    }
    if (phase === "sync-failed" && failedOperation === "write") {
      req.reject(new AppError(error ?? "network"))
      return
    }
    if (DISCARD_BLOCKED_PHASES.has(phase)) {
      req.resolve({ status: "blocked" })
      return
    }

    const roadmap = latestRoadmap
    if (version === null || !roadmap) {
      applyInternal(() => {
        store.discard(roadmapId)
      })
      clearTrackedServerState()
      droppedOrphanCount = 0
      error = null
      phase = "synced"
      publish()
      req.resolve({ status: "discarded" })
      return
    }

    phase = "discarding"
    error = null
    publish()

    try {
      const outcome = await repository.discardScratch(roadmap, {
        mode: "versioned",
        expectedVersion: version,
      })
      if (!checkNotLetGo(runGen, stamp)) return
      switch (outcome.status) {
        case "discarded":
          clearTrackedServerState()
          droppedOrphanCount = 0
          applyInternal(() => {
            store.discard(roadmapId)
          })
          phase = "synced"
          publish()
          req.resolve({ status: "discarded" })
          return
        case "version-conflict":
          await handleVersionConflict(runGen, stamp)
          req.resolve({ status: "version-conflict" })
          return
        case "not-found":
          enterNotFound()
          req.resolve({ status: "not-found" })
          return
      }
    } catch (caught) {
      if (!checkNotLetGo(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        enterUnauthenticated("discard")
        req.reject(appError)
        return
      }
      if (appError.kind === "forbidden") {
        enterForbidden()
        req.resolve({ status: "forbidden" })
        return
      }
      if (appError.kind === "not-found") {
        enterNotFound()
        req.resolve({ status: "not-found" })
        return
      }
      phase = "sync-failed"
      failedOperation = "discard"
      error = appError.kind
      publish()
      req.reject(appError)
    }
  }

  const runDiscardUnreadable = async (
    req: QueuedDiscard,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (phase !== "unreadable" || !roadmap) {
      req.resolve({ status: "blocked" })
      return
    }

    phase = "discarding"
    error = null
    publish()

    try {
      const outcome = await repository.discardScratch(roadmap, {
        mode: "unconditional",
      })
      if (!checkNotLetGo(runGen, stamp)) return
      switch (outcome.status) {
        case "discarded":
          clearTrackedServerState()
          droppedOrphanCount = 0
          applyInternal(() => {
            store.discard(roadmapId)
          })
          phase = "synced"
          publish()
          req.resolve({ status: "discarded" })
          return
        case "version-conflict":
          await handleVersionConflict(runGen, stamp)
          req.resolve({ status: "version-conflict" })
          return
        case "not-found":
          enterNotFound()
          req.resolve({ status: "not-found" })
          return
      }
    } catch (caught) {
      if (!checkNotLetGo(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        // NEVER auto-resume an unconditional 1A6 DELETE (D10).
        enterUnauthenticated("none-unreadable")
        req.reject(appError)
        return
      }
      if (appError.kind === "forbidden") {
        enterForbidden()
        req.resolve({ status: "forbidden" })
        return
      }
      if (appError.kind === "not-found") {
        enterNotFound()
        req.resolve({ status: "not-found" })
        return
      }
      phase = "unreadable"
      error = appError.kind
      publish()
      req.reject(appError)
    }
  }

  const runSave = async (
    req: QueuedSave,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    if (phase === "stale-conflict") {
      req.resolve({ status: "version-conflict" })
      return
    }
    if (phase === "unreadable") {
      req.resolve({ status: "unreadable" })
      return
    }
    if (phase === "sync-invalid") {
      req.resolve({ status: "invalid" })
      return
    }
    if (phase === "not-found") {
      req.resolve({ status: "roadmap-not-found" })
      return
    }
    if (phase === "forbidden") {
      req.reject(new AppError("forbidden", { status: 403 }))
      return
    }
    if (phase === "unauthenticated") {
      req.reject(new AppError("unauthenticated", { status: 401 }))
      return
    }
    if (phase === "sync-failed") {
      req.reject(new AppError(error ?? "network"))
      return
    }

    const roadmap = latestRoadmap
    if (!roadmap || !roadmap.canEdit || SAVE_BLOCKED_PHASES.has(phase)) {
      req.resolve({ status: "blocked" })
      return
    }

    const toSave = markedUpdated(req.sent, req.options.today)
    if (countChanges(toSave) === 0) {
      req.resolve({ status: "blocked" })
      return
    }

    phase = "saving"
    error = null
    publish()

    let reachedSaveCall = false
    try {
      // 1. Resolve active (non-dormant) pending tags via POST /tags (D2, D9).
      const tagRequests = collectActiveUnresolvedTags(
        toSave,
        pendingTagsByKey,
        resolvedTagsByKey,
      )
      let tagSwappedOrNew = false
      if (tagRequests.length > 0) {
        const tagOutcome = await repository.resolveTags(tagRequests)
        if (!checkNotLetGo(runGen, stamp)) return
        const resolvedMatches =
          tagOutcome.status === "resolved"
            ? tagOutcome.tags
            : tagOutcome.resolved
        for (const match of resolvedMatches) {
          const key = tagNameKey(match.tag.en)
          const wasPending = pendingTagsByKey.has(key)
          pendingTagsByKey.delete(key)
          resolvedTagsByKey.set(key, match.tag)
          if (!wasPending || match.tag.id !== match.requestedId) {
            tagSwappedOrNew = true
          }
        }
        if (tagOutcome.status === "retired") {
          phase = "synced"
          publish()
          req.resolve({
            status: "not-listed",
            unlisted: {
              fields: [],
              tags: [...tagOutcome.retired],
              organisationIds: [],
            },
          })
          return
        }
      }

      // 2. Sync scratch before Save only when needed (unsynced edits, missing version,
      //    transient lastUpdated overwrite, or swapped/new resolved tag ID).
      const needsPut =
        version === null ||
        tagSwappedOrNew ||
        needsReconcileWriteBack ||
        unsyncedChanges(toSave, lastSyncedChanges).hasChanges

      if (needsPut) {
        const rev = baseRevision ?? repository.itemsRevision(roadmap)
        if (rev === undefined) {
          throw new AppError("unknown", {
            message: "No items revision is known for saving the scratch",
          })
        }
        const writeOutcome = await repository.writeScratch(roadmap, {
          changes: toSave,
          baseRevision: rev,
          expectedVersion: version,
          pendingTags: [...pendingTagsByKey.values()],
          resolvedTags: [...resolvedTagsByKey.values()],
        })
        if (!checkNotLetGo(runGen, stamp)) return
        switch (writeOutcome.status) {
          case "written":
            version = writeOutcome.version
            baseRevision = rev
            updatedAt = writeOutcome.updatedAt
            lastSyncedChanges = toSave
            needsReconcileWriteBack = false
            mergeTagsByKey(resolvedTagsByKey, writeOutcome.resolvedTags)
            for (const key of resolvedTagsByKey.keys()) {
              pendingTagsByKey.delete(key)
            }
            mergeTagsByKey(pendingTagsByKey, writeOutcome.pendingTags)
            break
          case "version-conflict":
            await handleVersionConflict(runGen, stamp)
            req.resolve({ status: "version-conflict" })
            return
          case "invalid":
            phase = "sync-invalid"
            publish()
            req.resolve({ status: "invalid" })
            return
          case "not-found":
            enterNotFound()
            req.resolve({ status: "roadmap-not-found" })
            return
        }
      }

      if (version === null) {
        throw new AppError("unknown", {
          message: "Scratch version is missing before save",
        })
      }

      // 3. Call POST .../save (D9) or POST .../save-and-publish (D16).
      reachedSaveCall = true
      const saveOutcome = await repository.saveScratch(roadmap, {
        mode: req.mode,
        scratchVersion: version,
        changes: toSave,
        pendingTags: [...pendingTagsByKey.values()],
        resolvedTags: [...resolvedTagsByKey.values()],
      })
      if (!checkNotLetGo(runGen, stamp)) return

      switch (saveOutcome.status) {
        case "saved": {
          // Clear tracked version BEFORE settling sent edits so Save never triggers a
          // redundant DELETE, and any edits made during Save sync with expectedVersion: null (D5, D9).
          clearTrackedServerState()
          droppedOrphanCount = 0
          if (req.options.afterSaved) {
            const after = await req.options.afterSaved({
              public: saveOutcome.public,
            })
            if (!checkNotLetGo(runGen, stamp)) return
            if (after.settleNow) {
              if (countChanges(req.sent) > 0) {
                applyInternal(() => {
                  store.update(roadmapId, (changes) =>
                    settleReadBack(changes, req.sent, after.items),
                  )
                })
              }
            } else {
              pausedForUnconfirmed = true
            }
          } else if (countChanges(req.sent) > 0) {
            applyInternal(() => {
              store.update(roadmapId, (changes) =>
                settlePublished(changes, req.sent),
              )
            })
          }
          phase = "synced"
          publish()
          req.resolve(saveOutcome)
          return
        }
        case "unconfirmed":
          pausedForUnconfirmed = true
          phase = "synced"
          publish()
          req.resolve(saveOutcome)
          return
        case "version-conflict":
          await handleVersionConflict(runGen, stamp)
          req.resolve(saveOutcome)
          return
        case "unreadable":
          enterUnreadable()
          req.resolve(saveOutcome)
          return
        case "roadmap-not-found":
          enterNotFound()
          req.resolve(saveOutcome)
          return
        case "refused":
        case "not-listed":
          phase = "synced"
          publish()
          req.resolve(saveOutcome)
          return
      }
    } catch (caught) {
      if (!checkNotLetGo(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        // NEVER auto-resume an interrupted Save or Publish; only clean up any
        // unsynced scratch delta (e.g. transient lastUpdated overwrite) on reconnect (D10).
        enterUnauthenticated(hasAutoSyncWork() ? "sync" : "none")
        req.reject(appError)
        return
      }
      if (appError.kind === "forbidden") {
        enterForbidden()
        req.reject(appError)
        return
      }
      if (appError.kind === "not-found") {
        enterNotFound()
        req.reject(appError)
        return
      }
      if (!reachedSaveCall && hasAutoSyncWork()) {
        // Pre-save PUT or POST /tags failed: pause in 1A2 without immediately retrying.
        phase = "sync-failed"
        failedOperation = "write"
        error = appError.kind
      } else {
        // Save call itself failed: leave phase synced so any transient lastUpdated
        // overwrite written by pre-save PUT re-syncs cleanly (D9, D16).
        phase = "synced"
      }
      publish()
      req.reject(appError)
    }
  }

  const schedulePump = (): void => {
    if (busy || !attached) return
    busy = true
    const runGen = generation
    const stamp = writeHold.stamp(tenantSlug)

    void (async () => {
      try {
        while (checkNotLetGo(runGen, stamp)) {
          if (pendingConflictCheck) {
            pendingConflictCheck = false
            await handleVersionConflict(runGen, stamp)
            continue
          }
          if (pendingLoadLatest !== null) {
            const req = pendingLoadLatest
            pendingLoadLatest = null
            activeLoadLatest = req
            await runLoadLatest(req, runGen, stamp)
            if (activeLoadLatest === req) {
              activeLoadLatest = null
              req.resolve()
            }
            continue
          }
          if (pendingDiscardUnreadable !== null) {
            const req = pendingDiscardUnreadable
            pendingDiscardUnreadable = null
            activeDiscardUnreadable = req
            await runDiscardUnreadable(req, runGen, stamp)
            if (activeDiscardUnreadable === req) activeDiscardUnreadable = null
            continue
          }
          if (pendingDiscard !== null) {
            const req = pendingDiscard
            pendingDiscard = null
            activeDiscard = req
            await runConfirmedDiscard(req, runGen, stamp)
            if (activeDiscard === req) activeDiscard = null
            continue
          }
          if (pendingSave !== null) {
            const req = pendingSave
            pendingSave = null
            activeSave = req
            await runSave(req, runGen, stamp)
            if (activeSave === req) activeSave = null
            continue
          }
          if (pendingRefreshes.length > 0) {
            const req = pendingRefreshes.shift()
            if (req) {
              activeRefresh = req
              await runRefreshCheck(req, runGen, stamp)
              if (activeRefresh === req) {
                activeRefresh = null
                req.resolve()
              }
            }
            continue
          }
          if (canAutoSync() && hasAutoSyncWork()) {
            await runAutoSyncStep(runGen, stamp)
            continue
          }
          break
        }
      } finally {
        if (generation === runGen) busy = false
      }
    })()
  }

  const handleAccessLost = (): void => {
    const hadWork =
      countChanges(storeChanges()) > 0 ||
      version !== null ||
      phase === "syncing" ||
      phase === "saving" ||
      phase === "discarding" ||
      phase === "sync-failed" ||
      phase === "sync-invalid" ||
      phase === "stale-conflict" ||
      phase === "unreadable" ||
      phase === "unauthenticated"
    if (phase === "forbidden" || (!hadWork && phase === "idle")) return
    if (hadWork) {
      enterForbidden()
      return
    }
    generation += 1
    busy = false
    readAbort?.abort()
    readAbort = null
    inFlightHydrate = null
    hydrated = false
    clearTrackedServerState()
    error = null
    conflictServerState = null
    phase = "idle"
    publish()
  }

  const startInitialHydrate = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    if (inFlightHydrate !== null) return inFlightHydrate
    attached = true
    latestRoadmap = roadmap
    latestItems = items
    ensureSubscribed()
    const runGen = generation
    busy = true
    const promise = runInitialHydrate(roadmap, items).finally(() => {
      if (generation === runGen) {
        inFlightHydrate = null
        busy = false
        if (
          attached &&
          (pendingLoadLatest !== null ||
            pendingDiscardUnreadable !== null ||
            pendingDiscard !== null ||
            pendingSave !== null ||
            pendingRefreshes.length > 0 ||
            (canAutoSync() && hasAutoSyncWork()))
        ) {
          schedulePump()
        }
      }
    })
    inFlightHydrate = promise
    return promise
  }

  const enqueueRefresh = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> =>
    new Promise((resolve) => {
      attached = true
      latestRoadmap = roadmap
      latestItems = items
      ensureSubscribed()
      pendingRefreshes.push({ roadmap, items, resolve })
      schedulePump()
    })

  const enqueueSave = (
    mode: SaveScratchMode,
    options: SaveActionOptions = {},
  ): Promise<SaveActionOutcome> => {
    const sent = storeChanges()
    const toSave = markedUpdated(sent, options.today)
    if (
      !attached ||
      !latestRoadmap?.canEdit ||
      pendingSave !== null ||
      SAVE_BLOCKED_PHASES.has(phase) ||
      countChanges(toSave) === 0
    ) {
      return Promise.resolve({ status: "blocked" })
    }
    return new Promise((resolve, reject) => {
      pendingSave = { mode, sent, options, resolve, reject }
      schedulePump()
    })
  }

  return {
    getSnapshot: external.getSnapshot,
    subscribe: external.subscribe,

    hydrate(roadmap, items) {
      if (!roadmap.canEdit) {
        latestRoadmap = roadmap
        latestItems = items
        handleAccessLost()
        return Promise.resolve()
      }
      if (inFlightHydrate !== null) return inFlightHydrate
      // Hydrate once per tab when holding no edits and no tracked version; on remount
      // compare versions cleanly via the serialised queue (D14(2)).
      if (!hydrated && countChanges(storeChanges()) === 0 && version === null) {
        return startInitialHydrate(roadmap, items)
      }
      if (!hydrated) {
        return startInitialHydrate(roadmap, items)
      }
      return enqueueRefresh(roadmap, items)
    },

    refresh(roadmap, items) {
      if (!roadmap.canEdit) {
        latestRoadmap = roadmap
        latestItems = items
        handleAccessLost()
        return Promise.resolve()
      }
      if (!hydrated) {
        return startInitialHydrate(roadmap, items)
      }
      return enqueueRefresh(roadmap, items)
    },

    syncAccess(roadmap, items) {
      if (!roadmap.canEdit) {
        latestRoadmap = roadmap
        latestItems = items
        handleAccessLost()
        return Promise.resolve()
      }
      const wasReadOnly =
        phase === "idle" ||
        phase === "forbidden" ||
        latestRoadmap?.canEdit === false
      latestRoadmap = roadmap
      latestItems = items
      if (wasReadOnly) {
        hydrated = false
        return startInitialHydrate(roadmap, items)
      }
      return Promise.resolve()
    },

    retry() {
      if (!attached || !latestRoadmap?.canEdit) return Promise.resolve()
      if (phase === "load-failed") {
        return startInitialHydrate(latestRoadmap, currentItems())
      }
      if (phase === "sync-failed") {
        const op = failedOperation
        failedOperation = null
        error = null
        phase = "synced"
        publish()
        if (op === "discard") {
          return this.discard().then(() => undefined)
        }
        schedulePump()
      }
      // Non-retryable `sync-invalid` and other phases are intentional no-ops (D10).
      return Promise.resolve()
    },

    loadLatest(roadmap, items) {
      if (!roadmap.canEdit) {
        latestRoadmap = roadmap
        latestItems = items
        handleAccessLost()
        return Promise.resolve()
      }
      return new Promise((resolve) => {
        attached = true
        latestRoadmap = roadmap
        latestItems = items
        ensureSubscribed()
        pendingLoadLatest = { roadmap, items, resolve }
        schedulePump()
      })
    },

    discard() {
      if (phase === "forbidden") {
        applyInternal(() => {
          store.discard(roadmapId)
        })
        clearTrackedServerState()
        phase = "idle"
        publish()
        return Promise.resolve({ status: "discarded" })
      }
      if (DISCARD_BLOCKED_PHASES.has(phase) || pendingDiscard !== null) {
        return Promise.resolve({ status: "blocked" })
      }
      if (!attached) {
        applyInternal(() => {
          store.discard(roadmapId)
        })
        return Promise.resolve({ status: "discarded" })
      }
      return new Promise((resolve, reject) => {
        pendingDiscard = { resolve, reject }
        schedulePump()
      })
    },

    discardUnreadable() {
      if (
        !attached ||
        phase !== "unreadable" ||
        pendingDiscardUnreadable !== null
      ) {
        return Promise.resolve({ status: "blocked" })
      }
      return new Promise((resolve, reject) => {
        pendingDiscardUnreadable = { resolve, reject }
        schedulePump()
      })
    },

    save(options) {
      return enqueueSave("save", options)
    },

    publishWithChanges(options) {
      return enqueueSave("save-and-publish", options)
    },

    resumeForPerson(personId) {
      if (!attached || phase !== "unauthenticated") return
      // Fail closed: only auto-resume when the exact same person returns (D10, S3).
      if (expiredPersonId === null || expiredPersonId !== personId) {
        detach()
        return
      }
      const next = resumeKind
      resumeKind = "none"
      expiredPersonId = null

      switch (next) {
        case "none":
          phase = "synced"
          publish()
          return
        case "none-unreadable":
          // Interrupted unconditional 1A6 DELETE must be confirmed again (D10).
          phase = "unreadable"
          publish()
          return
        case "hydrate":
          if (latestRoadmap?.canEdit) {
            void startInitialHydrate(latestRoadmap, currentItems())
          } else {
            phase = "idle"
            publish()
          }
          return
        case "conflict-check":
          pendingConflictCheck = true
          phase = "stale-conflict"
          publish()
          schedulePump()
          return
        case "sync":
          phase = "synced"
          publish()
          schedulePump()
          return
        case "discard":
          phase = "synced"
          publish()
          void this.discard().catch(() => undefined)
          return
      }
    },

    dismissDroppedOrphans() {
      if (droppedOrphanCount === 0) return
      droppedOrphanCount = 0
      publish()
    },

    detach,
  }
}
