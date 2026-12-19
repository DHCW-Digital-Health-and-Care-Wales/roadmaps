/**
 * Single-writer private server scratch sync, Save and Discard controller for one
 * `(tenantSlug, roadmapId)` pair in API mode (STY-226, STY-186 D2–D6, D8–D16).
 *
 * Lives outside React (`useSyncExternalStore` compatible) so React StrictMode double
 * renders never start duplicate `GET`/`PUT` requests or self-`409`. At most one
 * scratch/save request runs at a time per roadmap, coalescing edits while a `PUT` is
 * in flight and handing every returned `version` forward.
 */

import {
  markedUpdated,
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  CheckPrivateEditsOutcome,
  DiscardScratchOutcome,
  HydratedScratch,
  PublishSnapshotInput,
  ReadScratchOutcome,
  RoadmapScratchRepository,
  SaveScratchMode,
  ScratchTag,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"
import { unsyncedChanges } from "@/domain/roadmap/unsynced-changes"
import { AppError, type AppErrorKind, toAppError } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

import type { ScratchPresenceConfirmation } from "../hooks/roadmap-queries"
import type { WriteHoldStore, WriteStamp } from "../write-hold/write-hold-store"
import {
  countChanges,
  pruneOrphanItemEdits,
  reconcileItems,
  reconcileRoadmap,
  recordUserSaveUndos,
  type ReverseEdits,
  settleAfterSave,
} from "./pending-changes"
import type {
  PendingChangesStore,
  PendingUpdateSource,
} from "./pending-changes-store"
import { settleOrders } from "./pending-orders"
import {
  applyBlocked,
  applyResolvedTags,
  blockedDiscardOutcome,
  blockedSaveOutcome,
  collectActiveUnresolvedTags,
  type ConflictServerState,
  type DiscardActionOutcome,
  EDITING_HELD_PHASES,
  failAction,
  type FailedOperation,
  finishOutcome,
  finishVoidAction,
  mergeTagsByKey,
  type PublishSnapshotActionOutcome,
  type QueuedAction,
  type QueueSettleReason,
  replaceTagsByKey,
  type SaveActionOptions,
  type SaveActionOutcome,
  type ScratchSyncPhase,
  settleAction,
  type UnpublishRoadmapActionOutcome,
} from "./scratch-sync-policy"

export interface ScratchSyncSnapshot {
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
   * Whether the tab holds unsynced or in-flight write work for this roadmap (including
   * dormant diffs, pending tag rewrites, failed syncs, in-flight writes or `403`
   * tab-only edits; excludes initial `GET` `loading` and already-synced phases;
   * STY-198 S1).
   */
  readonly hasUnsyncedWork: boolean
  /**
   * Controller-only phase hold (`EDITING_HELD_PHASES`): `true` during initial `GET`,
   * initial-load failure, `1A3` stale-tab `409` and `1A6` unreadable. Page UI combines
   * this with pre-hydration `idle` and the remount fresh-read wait through
   * `editingHoldReason` and `useRoadmapScratchSync`.
   */
  readonly editingHeld: boolean
  /** Active error kind for `load-failed`, `sync-failed` (`1A2`) or `unreadable` discard failure. */
  readonly error: AppErrorKind | null
  /** Server state discovered after `409 scratch.version_conflict` (`1A3`), else `null`. */
  readonly conflictServerState: ConflictServerState | null
  /** Active orphan item edits dropped on hydration/Refresh (D8). */
  readonly droppedOrphanCount: number
  /**
   * `true` when an unconfirmed or failed Save was later found consumed on the server
   * (`GET …/scratch` returned absent) without a caller-driven read-back, signalling
   * `STY-186` to refetch the roadmap and its items. Cleared on Refresh, Load latest or detach.
   */
  readonly staleCacheAfterUnconfirmedSave: boolean
  /** Private pending tags known for this roadmap (stable UUIDv7s keyed by `tagNameKey`, D9). */
  readonly pendingTags: readonly ScratchTag[]
  /** Resolved tenant tags preserved across private scratch writes (STY-225 S1). */
  readonly resolvedTags: readonly ScratchTag[]
  /**
   * Monotonic counter incremented on every controller reset, detach or access-loss halt
   * (`STY-186` D15) so page-local save note, `2C2` `Publish now…` and publish notices
   * clear immediately across `person-mismatch`, `tenant-removed`, sign-out or `403`
   * (STY-187 D9, D10).
   */
  readonly generation: number
  /**
   * Monotonic counter incremented when a post-Refresh or pre-write `GET …/scratch`
   * confirms an earlier unconfirmed Save landed on the server (`absent`), so the
   * earlier save's in-memory note and date tick clear even if new edits followed
   * (STY-187 D10).
   */
  readonly consumedUncertainSaves: number
}

export interface ScratchSyncController {
  readonly getSnapshot: () => ScratchSyncSnapshot
  readonly subscribe: (listener: () => void) => () => void
  /** Mount entry point: hydrates once per tab, or compares versions on remount (D14). */
  readonly hydrate: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  /** `More → Refresh` entry point: shares `hydrate`'s single-flight version check (D14). */
  readonly refresh: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly syncAccess: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly dismissDroppedOrphans: () => void
  readonly retry: () => Promise<void>
  readonly loadLatest: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  readonly discard: () => Promise<DiscardActionOutcome>
  readonly discardUnreadable: () => Promise<DiscardActionOutcome>
  /** Saves synced private edits to the shared draft, omitting `republishIfPublished` (STY-187 D6–D9). */
  readonly saveDraft: (
    options?: SaveActionOptions,
  ) => Promise<SaveActionOutcome>
  readonly publishWithChanges: (
    options?: SaveActionOptions,
  ) => Promise<SaveActionOutcome>
  /**
   * Checks whether the caller holds server private edits (`GET …/scratch`) on a direct
   * snapshot visit without mutating controller phase or requiring draft items (`STY-218` S4, S8, D4).
   */
  readonly checkPrivateEdits: (
    roadmap: Pick<Roadmap, "id" | "itemsLocation">,
    options?: RepositoryReadOptions,
  ) => Promise<CheckPrivateEditsOutcome>
  /**
   * Publishes a confirmed snapshot under its active-publication precondition through the
   * single-writer FIFO queue without writing or altering private scratch state (STY-187 D8, STY-218 S8).
   */
  readonly publishSnapshot: (
    roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">,
    input: PublishSnapshotInput,
  ) => Promise<PublishSnapshotActionOutcome>
  /**
   * Ends the roadmap's active publication (`POST …/unpublish`, `{}`) through the
   * single-writer FIFO queue without writing or altering private scratch state (`STY-218` D5, D7).
   */
  readonly unpublishRoadmap: (
    roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">,
  ) => Promise<UnpublishRoadmapActionOutcome>
  /**
   * Re-checks `GET …/scratch` once an `unconfirmed` Save's `WriteHold` Refresh completes,
   * only in the original live scope (detaching with zero `GET` if `WriteHoldStore` let go
   * of the save's stamp via `discardAll()` / `discardTenant()`, or entering access-lost
   * handling when `!roadmap.canEdit`, STY-187 D11).
   */
  readonly recheckUnconfirmedSave: (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ) => Promise<void>
  /**
   * Settles a Save whose `afterSaved` hook returned `{ settleNow: false }` (deferred on
   * `WriteHold`) once the read-back succeeds, applying any undos recorded during Save and
   * resuming auto-sync for edits made while Save was in flight.
   */
  readonly settleDeferredSave: (items?: readonly RoadmapItem[]) => void
  readonly resumeForPerson: (personId: string | null) => void
  readonly detach: () => void
}

interface ControllerScratchPresenceObserver {
  /**
   * Returns a monotonic observation token for the caller's list cache so scratch reads
   * can detect when a newer list refresh supersedes a delayed GET (`STY-189` D11).
   */
  readonly readToken: () => number
  /**
   * Called after a confirmed server response establishes whether this caller holds a
   * server private scratch for this roadmap (`STY-189` D11–D13), only while the
   * controller's run generation and tenant write-hold scope remain live.
   */
  readonly confirmed: (
    hasScratch: boolean,
    confirmation: ScratchPresenceConfirmation,
  ) => void
}

export interface ScratchSyncControllerOptions {
  readonly tenantSlug: string
  readonly roadmapId: string
  readonly store: PendingChangesStore
  readonly repository: RoadmapScratchRepository
  readonly writeHold: WriteHoldStore
  readonly getItems?: () => readonly RoadmapItem[] | undefined
  readonly getPersonId: () => string | null
  readonly onUnauthenticated?: (() => void) | undefined
  readonly scratchPresence?: ControllerScratchPresenceObserver | undefined
}

type ResumeKind =
  "none" | "none-unreadable" | "hydrate" | "sync" | "conflict-check"

interface TrackedSave {
  readonly sent: RoadmapChanges
  undos: ReverseEdits | null
}

interface UncertainSaveState extends TrackedSave {
  readonly version: string
  readonly mode: SaveScratchMode
  /** Write-hold stamp when the unconfirmed Save ran, for let-go isolation (STY-187 D11). */
  readonly stamp: WriteStamp
}

const IN_FLIGHT_WRITE_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "syncing",
  "saving",
  "discarding",
])

const ACCESS_LOSS_WORK_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "syncing",
  "saving",
  "discarding",
  "sync-failed",
  "sync-invalid",
  "stale-conflict",
  "unreadable",
  "unauthenticated",
])

const AUTO_SYNC_ALLOWED_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
  "synced",
  "syncing",
])

const INITIAL_SNAPSHOT: ScratchSyncSnapshot = {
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
  staleCacheAfterUnconfirmedSave: false,
  pendingTags: [],
  resolvedTags: [],
  generation: 0,
  consumedUncertainSaves: 0,
}

export function createScratchSyncController({
  tenantSlug,
  roadmapId,
  store,
  repository,
  writeHold,
  getItems,
  getPersonId,
  onUnauthenticated,
  scratchPresence,
}: ScratchSyncControllerOptions): ScratchSyncController {
  const external = createExternalStore(INITIAL_SNAPSHOT)

  let generation = 0
  let presenceSeq = 0
  let consumedUncertainSaves = 0
  let attached = false
  let hydrated = false
  let busy = false
  let internalStoreMutation = false
  let unsubscribeStore: (() => void) | null = null
  let readAbort: AbortController | null = null

  let phase: ScratchSyncPhase = "idle"
  let version: string | null = null
  let baseRevision: number | null = null
  let updatedAt: number | null = null
  let lastSyncedChanges: RoadmapChanges = NO_CHANGES
  let needsReconcileWriteBack = false
  let needsTagRewrite = false
  let autoSyncPausedUntilEdit = false
  let staleCacheAfterUnconfirmedSave = false
  let uncertainSave: UncertainSaveState | null = null
  let inFlightSave: TrackedSave | null = null
  let deferredSave: TrackedSave | null = null
  let failedOperation: FailedOperation = null
  let error: AppErrorKind | null = null
  let conflictServerState: ConflictServerState | null = null
  let droppedOrphanCount = 0
  let resumeKind: ResumeKind = "none"
  let expiredPersonId: string | null = null

  let latestRoadmap: Roadmap | null = null
  let latestItems: readonly RoadmapItem[] = []

  const pendingTagsByKey = new Map<string, ScratchTag>()
  const resolvedTagsByKey = new Map<string, ScratchTag>()

  let pendingConflictCheck = false
  let activeAction: QueuedAction | null = null
  let queue: QueuedAction[] = []

  const storeChanges = (): RoadmapChanges =>
    store.getSnapshot().changes.get(roadmapId) ?? NO_CHANGES

  const currentItems = (): readonly RoadmapItem[] => getItems?.() ?? latestItems

  const assertOwnsRoadmap = (roadmap: Pick<Roadmap, "id">): void => {
    if (roadmap.id !== roadmapId) {
      throw new Error(
        `ScratchSyncController for roadmap "${roadmapId}" received roadmap "${roadmap.id}"`,
      )
    }
  }

  const applyInternal = (fn: () => void): void => {
    internalStoreMutation = true
    try {
      fn()
    } finally {
      internalStoreMutation = false
    }
  }

  const stillCurrentOrDetach = (runGen: number, stamp: WriteStamp): boolean => {
    if (generation !== runGen) return false
    if (writeHold.isLetGo(stamp, tenantSlug)) {
      detach()
      return false
    }
    return true
  }

  const computeSnapshot = (): ScratchSyncSnapshot => {
    if (!attached) {
      return {
        ...INITIAL_SNAPSHOT,
        generation,
        consumedUncertainSaves,
      }
    }
    const current = storeChanges()
    const delta = unsyncedChanges(current, lastSyncedChanges)
    const unsyncedCount =
      phase === "forbidden" ? countChanges(current) : delta.count
    const hasUnsyncedWork =
      phase === "forbidden"
        ? countChanges(current) > 0
        : delta.hasChanges ||
          needsReconcileWriteBack ||
          needsTagRewrite ||
          IN_FLIGHT_WRITE_PHASES.has(phase) ||
          phase === "sync-failed" ||
          phase === "sync-invalid"
    return {
      phase,
      version,
      baseRevision,
      updatedAt,
      unsyncedCount,
      hasUnsyncedWork,
      editingHeld: EDITING_HELD_PHASES.has(phase),
      error,
      conflictServerState,
      droppedOrphanCount,
      staleCacheAfterUnconfirmedSave,
      pendingTags: [...pendingTagsByKey.values()],
      resolvedTags: [...resolvedTagsByKey.values()],
      generation,
      consumedUncertainSaves,
    }
  }

  const publish = (): void => {
    external.setSnapshot(computeSnapshot())
  }

  const clearTrackedServerState = (): void => {
    version = null
    baseRevision = null
    updatedAt = null
    lastSyncedChanges = NO_CHANGES
    needsReconcileWriteBack = false
    needsTagRewrite = false
    autoSyncPausedUntilEdit = false
    deferredSave = null
    uncertainSave = null
    failedOperation = null
    pendingTagsByKey.clear()
    resolvedTagsByKey.clear()
  }

  const resetTransient = (): void => {
    inFlightSave = null
    error = null
    conflictServerState = null
    resumeKind = "none"
    expiredPersonId = null
  }

  const settleQueue = (reason: QueueSettleReason): void => {
    pendingConflictCheck = false
    const active = activeAction
    activeAction = null
    const pending = queue
    queue = []
    if (active) settleAction(active, reason)
    for (const entry of pending) settleAction(entry, reason)
  }

  /**
   * When Refresh or Load latest adopts another tab's version or discards locally on
   * server absence, refuses queued Save/Discard actions made against the earlier view.
   */
  const settleQueuedWritesAsVersionConflict = (): void => {
    const remaining: QueuedAction[] = []
    for (const entry of queue) {
      if (entry.kind === "save") {
        finishOutcome(entry, { status: "version-conflict" })
      } else if (entry.kind === "discard") {
        finishOutcome(entry, { status: "version-conflict" })
      } else {
        remaining.push(entry)
      }
    }
    queue = remaining
  }

  const haltRun = (
    nextPhase: ScratchSyncPhase,
    reason: QueueSettleReason,
  ): void => {
    generation += 1
    busy = false
    readAbort?.abort()
    readAbort = null
    clearTrackedServerState()
    resetTransient()
    phase = nextPhase
    settleQueue(reason)
    publish()
  }

  const enterStaleConflict = (
    serverState: ConflictServerState,
    errorKind: AppErrorKind | null = null,
  ): void => {
    phase = "stale-conflict"
    conflictServerState = serverState
    error = errorKind
    publish()
  }

  const enterSyncFailed = (
    op: Exclude<FailedOperation, null>,
    errorKind: AppErrorKind,
  ): void => {
    phase = "sync-failed"
    failedOperation = op
    error = errorKind
    publish()
  }

  const clearSyncFailure = (): void => {
    if (phase !== "sync-failed" || busy) return
    phase = "synced"
    error = null
    failedOperation = null
    publish()
  }

  const enterForbidden = (): void => {
    haltRun("forbidden", "forbidden")
  }

  const enterNotFound = (): void => {
    clearTrackedServerState()
    resetTransient()
    phase = "not-found"
    settleQueue("not-found")
    publish()
  }

  const enterUnreadable = (): void => {
    resetTransient()
    phase = "unreadable"
    publish()
  }

  const enterUnauthenticated = (nextResume: ResumeKind): void => {
    const alreadyExpired = phase === "unauthenticated"
    if (!alreadyExpired) {
      expiredPersonId = getPersonId()
      resumeKind = nextResume
    } else if (resumeKind === "none" && nextResume !== "none") {
      resumeKind = nextResume
    }
    inFlightSave = null
    error = null
    phase = "unauthenticated"
    settleQueue("unauthenticated")
    publish()
    if (!alreadyExpired) onUnauthenticated?.()
  }

  const detach = (): void => {
    attached = false
    hydrated = false
    unsubscribeStore?.()
    unsubscribeStore = null
    droppedOrphanCount = 0
    staleCacheAfterUnconfirmedSave = false
    latestRoadmap = null
    latestItems = []
    haltRun("idle", "let-go")
  }

  const discardLocally = (
    { clearDroppedOrphans }: { readonly clearDroppedOrphans: boolean } = {
      clearDroppedOrphans: false,
    },
  ): void => {
    clearTrackedServerState()
    if (clearDroppedOrphans) droppedOrphanCount = 0
    applyInternal(() => {
      store.discard(roadmapId)
    })
    error = null
    conflictServerState = null
    phase = "synced"
    publish()
  }

  const discardTabOnly = (): DiscardActionOutcome => {
    // Tab-only discard after 403 access loss: zero DELETE .../scratch (S5, D14).
    applyInternal(() => {
      store.discard(roadmapId)
    })
    droppedOrphanCount = 0
    publish()
    return { status: "discarded" }
  }

  const reconcileAgainst = (
    changes: RoadmapChanges,
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): { readonly changes: RoadmapChanges; readonly droppedCount: number } => {
    const reconciled = reconcileItems(reconcileRoadmap(changes, roadmap), items)
    const pruned = pruneOrphanItemEdits(reconciled, items)
    return {
      changes: settleOrders(pruned.changes, items),
      droppedCount: pruned.droppedCount,
    }
  }

  const reportPresence = (
    hasScratch: boolean,
    confirmation: ScratchPresenceConfirmation,
  ): void => {
    presenceSeq += 1
    scratchPresence?.confirmed(hasScratch, confirmation)
  }

  const reportPresenceFromStatus = (
    status: (ReadScratchOutcome | CheckPrivateEditsOutcome)["status"],
    listRevisionAtStart: number,
  ): void => {
    const confirmation: ScratchPresenceConfirmation = {
      origin: "read",
      listRevisionAtStart,
    }
    if (
      status === "loaded" ||
      status === "present" ||
      status === "unreadable"
    ) {
      reportPresence(true, confirmation)
    } else if (status === "absent") {
      reportPresence(false, confirmation)
    }
  }

  const absorbWritten = (
    outcome: Extract<WriteScratchOutcome, { status: "written" }>,
    sent: RoadmapChanges,
    rev: number,
  ): void => {
    version = outcome.version
    baseRevision = rev
    updatedAt = outcome.updatedAt
    lastSyncedChanges = sent
    needsReconcileWriteBack = false
    needsTagRewrite = false
    uncertainSave = null
    mergeTagsByKey(resolvedTagsByKey, outcome.resolvedTags)
    for (const key of resolvedTagsByKey.keys()) {
      pendingTagsByKey.delete(key)
    }
    mergeTagsByKey(pendingTagsByKey, outcome.pendingTags)
    reportPresence(true, { origin: "write" })
  }

  /**
   * Handles generation/let-go and shared `401`/`403`/`404` errors in one place.
   * Returns `null` when handled (or already let go), else the converted `AppError`.
   */
  const triageCaught = (
    caught: unknown,
    runGen: number,
    stamp: WriteStamp,
    resumeOn401: ResumeKind,
  ): AppError | null => {
    if (!stillCurrentOrDetach(runGen, stamp)) return null
    const appError = toAppError(caught)
    if (appError.kind === "unauthenticated") {
      enterUnauthenticated(resumeOn401)
      return null
    }
    if (appError.kind === "forbidden") {
      enterForbidden()
      return null
    }
    if (appError.kind === "not-found") {
      enterNotFound()
      return null
    }
    return appError
  }

  /**
   * Runs one abortable `GET …/scratch` guarded by `runGen` and `WriteHoldStore`.
   * Returns `null` when the run was superseded or let go; rethrows request errors.
   */
  const readCurrentScratch = async (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
    runGen: number,
    stamp: WriteStamp,
  ): Promise<ReadScratchOutcome | null> => {
    const abort = new AbortController()
    readAbort = abort
    const listRevisionAtStart = scratchPresence?.readToken() ?? 0
    try {
      const outcome = await repository.readScratch(roadmap, items, {
        signal: abort.signal,
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return null
      reportPresenceFromStatus(outcome.status, listRevisionAtStart)
      return outcome
    } finally {
      if (readAbort === abort) readAbort = null
    }
  }

  const currentBlockedDiscard = (at: "enqueue" | "run") =>
    blockedDiscardOutcome({ phase, failedOperation, error }, at)

  const currentBlockedSave = (mode: SaveScratchMode, at: "enqueue" | "run") =>
    blockedSaveOutcome(
      {
        phase,
        error,
        canEdit: Boolean(latestRoadmap?.canEdit),
        canPublish: Boolean(latestRoadmap?.canPublish),
      },
      mode,
      at,
    )

  const canAutoSync = (): boolean =>
    attached &&
    hydrated &&
    !autoSyncPausedUntilEdit &&
    latestRoadmap !== null &&
    latestRoadmap.canEdit &&
    AUTO_SYNC_ALLOWED_PHASES.has(phase)

  const hasAutoSyncWork = (): boolean => {
    const current = storeChanges()
    const isEmpty = countChanges(current) === 0
    if (isEmpty) {
      return (
        version !== null &&
        (needsReconcileWriteBack ||
          unsyncedChanges(current, lastSyncedChanges).hasChanges)
      )
    }
    const roadmap = latestRoadmap
    if (!roadmap) return false
    const rev = baseRevision ?? repository.itemsRevision(roadmap)
    if (rev === undefined && uncertainSave === null) return false
    return (
      version === null ||
      needsReconcileWriteBack ||
      needsTagRewrite ||
      unsyncedChanges(current, lastSyncedChanges).hasChanges
    )
  }

  const onStoreUpdate = (
    next: RoadmapChanges | undefined,
    previous: RoadmapChanges | undefined,
    source: PendingUpdateSource,
  ): void => {
    if (internalStoreMutation || !attached) return
    if (source === "user") {
      const prevChanges = previous ?? NO_CHANGES
      const nextChanges = next ?? NO_CHANGES
      if (inFlightSave !== null) {
        inFlightSave.undos = recordUserSaveUndos(
          inFlightSave.undos,
          prevChanges,
          nextChanges,
          inFlightSave.sent,
        )
      }
      if (uncertainSave !== null) {
        uncertainSave.undos = recordUserSaveUndos(
          uncertainSave.undos,
          prevChanges,
          nextChanges,
          uncertainSave.sent,
        )
      }
      // Never replay a failed confirmed Discard over edits made after the failure.
      if (phase === "sync-failed" && failedOperation === "discard") {
        failedOperation = "write"
      }
      autoSyncPausedUntilEdit = false
    }
    if (phase === "sync-invalid") {
      phase = "synced"
      error = null
    }
    publish()
    if (canAutoSync() && hasAutoSyncWork()) {
      schedulePump()
    }
  }

  const onStoreDiscard = (): void => {
    if (internalStoreMutation || !attached) return
    // Any external local discard (sign-out, tenant removal, self-unassignment or
    // roadmap removal) detaches synchronously so zero DELETE .../scratch is sent (D15).
    detach()
  }

  const ensureSubscribed = (): void => {
    if (unsubscribeStore) return
    unsubscribeStore = store.subscribeChanges(roadmapId, {
      onUpdate: onStoreUpdate,
      onDiscard: onStoreDiscard,
    })
  }

  const adoptHydratedScratch = (
    scratch: HydratedScratch,
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): void => {
    version = scratch.version
    baseRevision = scratch.baseRevision
    updatedAt = scratch.updatedAt
    uncertainSave = null
    needsTagRewrite = false
    staleCacheAfterUnconfirmedSave = false
    replaceTagsByKey(pendingTagsByKey, scratch.pendingTags)
    replaceTagsByKey(resolvedTagsByKey, scratch.resolvedTags)
    const { changes: reconciled, droppedCount } = reconcileAgainst(
      scratch.changes,
      roadmap,
      items,
    )
    const orphansDropped = Math.max(
      scratch.reconciliation.droppedOrphanCount,
      droppedCount,
    )
    if (orphansDropped > 0) {
      droppedOrphanCount = orphansDropped
    }
    applyInternal(() => {
      store.update(roadmapId, () => reconciled, { source: "reconcile" })
    })
    const stored = storeChanges()
    const storeChanged = unsyncedChanges(stored, scratch.changes).hasChanges
    const isEmpty = countChanges(stored) === 0
    needsReconcileWriteBack =
      scratch.reconciliation.changed || storeChanged || isEmpty
    lastSyncedChanges = needsReconcileWriteBack ? scratch.changes : stored

    resetTransient()
    autoSyncPausedUntilEdit = false
    failedOperation = null
    phase = "synced"
    publish()
  }

  const handleVersionConflict = async (
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (!roadmap) {
      enterStaleConflict("check-failed")
      return
    }
    try {
      const outcome = await readCurrentScratch(
        roadmap,
        currentItems(),
        runGen,
        stamp,
      )
      if (!outcome) return
      switch (outcome.status) {
        case "loaded":
          enterStaleConflict("newer-scratch")
          return
        case "absent":
          enterStaleConflict("absent")
          return
        case "unreadable":
          enterUnreadable()
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "conflict-check")
      if (!appError) return
      enterStaleConflict("check-failed", appError.kind)
    }
  }

  const settleConsumedUncertainSave = (
    uncertain: UncertainSaveState,
    {
      markCacheStale,
      items,
    }: {
      readonly markCacheStale: boolean
      readonly items?: readonly RoadmapItem[] | undefined
    },
  ): void => {
    consumedUncertainSaves += 1
    clearTrackedServerState()
    droppedOrphanCount = 0
    staleCacheAfterUnconfirmedSave = markCacheStale
    if (countChanges(uncertain.sent) > 0) {
      applyInternal(() => {
        store.update(
          roadmapId,
          (changes) =>
            settleAfterSave(changes, uncertain.sent, uncertain.undos, items),
          { source: "reconcile" },
        )
      })
    }
    phase = "synced"
    publish()
  }

  /**
   * After an unconfirmed, 5xx/network or 401-replay Save, checks `GET …/scratch` before
   * issuing another versioned write so a Save the server actually committed does not
   * send a stale `expectedVersion` into a false `1A3` conflict.
   */
  const reconcileUncertainSave = async (
    runGen: number,
    stamp: WriteStamp,
  ): Promise<"continue" | "consumed" | "stopped"> => {
    const uncertain = uncertainSave
    const roadmap = latestRoadmap
    if (!uncertain || !roadmap) {
      uncertainSave = null
      return "continue"
    }
    phase = "syncing"
    error = null
    publish()
    try {
      const outcome = await readCurrentScratch(
        roadmap,
        currentItems(),
        runGen,
        stamp,
      )
      if (!outcome) return "stopped"
      switch (outcome.status) {
        case "loaded":
          uncertainSave = null
          if (outcome.scratch.version === uncertain.version) {
            phase = "synced"
            publish()
            return "continue"
          }
          enterStaleConflict("newer-scratch")
          return "stopped"
        case "absent":
          // Our Save consumed `uncertain.version`: clear tracked version, settle sent
          // edits keeping later edits and undos, and signal callers to refetch cache.
          settleConsumedUncertainSave(uncertain, {
            markCacheStale: true,
            items: currentItems(),
          })
          return "consumed"
        case "unreadable":
          uncertainSave = null
          enterUnreadable()
          return "stopped"
        case "not-found":
          uncertainSave = null
          enterNotFound()
          return "stopped"
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "sync")
      if (!appError) return "stopped"
      enterSyncFailed("write", appError.kind)
      return "stopped"
    }
  }

  const runInitialHydrate = async (
    req: Extract<QueuedAction, { kind: "hydrate" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    if (hydrated || !req.roadmap.canEdit) return
    phase = "loading"
    error = null
    conflictServerState = null
    publish()

    try {
      const outcome = await readCurrentScratch(
        req.roadmap,
        req.items,
        runGen,
        stamp,
      )
      if (!outcome) return
      switch (outcome.status) {
        case "absent":
          hydrated = true
          staleCacheAfterUnconfirmedSave = false
          clearTrackedServerState()
          phase = "synced"
          publish()
          return
        case "loaded":
          hydrated = true
          staleCacheAfterUnconfirmedSave = false
          // Never overwrite retained local edits (e.g. after access restoration, S2).
          if (countChanges(storeChanges()) > 0) {
            enterStaleConflict("newer-scratch")
            return
          }
          adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
          return
        case "unreadable":
          hydrated = true
          clearTrackedServerState()
          enterUnreadable()
          return
        case "not-found":
          hydrated = true
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "hydrate")
      if (!appError) return
      phase = "load-failed"
      error = appError.kind
      publish()
    }
  }

  const runRefreshCheck = async (
    req: Extract<QueuedAction, { kind: "refresh" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    latestRoadmap = req.roadmap
    latestItems = req.items
    if (!req.roadmap.canEdit) {
      handleAccessLost()
      return
    }
    if (
      phase === "forbidden" ||
      phase === "not-found" ||
      phase === "unauthenticated"
    ) {
      return
    }

    try {
      const outcome = await readCurrentScratch(
        req.roadmap,
        req.items,
        runGen,
        stamp,
      )
      if (!outcome) return
      const prevVersion = version
      const current = storeChanges()
      const dirty =
        unsyncedChanges(current, lastSyncedChanges).hasChanges ||
        needsTagRewrite
      switch (outcome.status) {
        case "loaded": {
          hydrated = true
          staleCacheAfterUnconfirmedSave = false
          if (uncertainSave !== null) {
            const uncertain = uncertainSave
            uncertainSave = null
            autoSyncPausedUntilEdit = false
            if (outcome.scratch.version !== uncertain.version) {
              if (countChanges(current) === 0) {
                adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
                settleQueuedWritesAsVersionConflict()
                return
              }
              enterStaleConflict("newer-scratch")
              return
            }
          }
          if (prevVersion === outcome.scratch.version) {
            if (!dirty) {
              adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
              return
            }
            const { changes: reconciled, droppedCount } = reconcileAgainst(
              current,
              req.roadmap,
              req.items,
            )
            const changed = unsyncedChanges(reconciled, current).hasChanges
            const orphansDropped = Math.max(
              outcome.scratch.reconciliation.droppedOrphanCount,
              droppedCount,
            )
            if (orphansDropped > 0) {
              droppedOrphanCount = orphansDropped
            }
            if (changed) {
              applyInternal(() => {
                store.update(roadmapId, () => reconciled, {
                  source: "reconcile",
                })
              })
            }
            if (outcome.scratch.reconciliation.changed || changed) {
              needsReconcileWriteBack = true
            }
            publish()
            return
          }
          if (!dirty) {
            adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
            settleQueuedWritesAsVersionConflict()
          } else {
            enterStaleConflict("newer-scratch")
          }
          return
        }
        case "absent":
          hydrated = true
          if (uncertainSave !== null) {
            settleConsumedUncertainSave(uncertainSave, {
              markCacheStale: false,
              items: req.items,
            })
            return
          }
          staleCacheAfterUnconfirmedSave = false
          if (prevVersion !== null && dirty) {
            enterStaleConflict("absent")
            return
          }
          if (prevVersion !== null) {
            discardLocally()
            settleQueuedWritesAsVersionConflict()
            return
          }
          if (
            phase === "stale-conflict" ||
            (phase === "unreadable" && countChanges(current) > 0)
          ) {
            publish()
            return
          }
          phase = "synced"
          error = null
          publish()
          return
        case "unreadable":
          uncertainSave = null
          hydrated = true
          enterUnreadable()
          return
        case "not-found":
          hydrated = true
          enterNotFound()
          return
      }
    } catch (caught) {
      const refreshResume: ResumeKind = !hydrated
        ? "hydrate"
        : phase === "stale-conflict"
          ? "conflict-check"
          : phase === "unreadable"
            ? "none-unreadable"
            : "none"
      const appError = triageCaught(caught, runGen, stamp, refreshResume)
      if (!appError) return
      if (!hydrated) {
        phase = "load-failed"
        error = appError.kind
        publish()
      }
    }
  }

  const runLoadLatest = async (
    req: Extract<QueuedAction, { kind: "load-latest" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    latestRoadmap = req.roadmap
    latestItems = req.items
    if (!req.roadmap.canEdit) {
      handleAccessLost()
      return
    }
    if (phase !== "stale-conflict") return
    phase = "loading"
    error = null
    publish()

    try {
      const outcome = await readCurrentScratch(
        req.roadmap,
        req.items,
        runGen,
        stamp,
      )
      if (!outcome) return
      hydrated = true
      staleCacheAfterUnconfirmedSave = false
      switch (outcome.status) {
        case "loaded":
          adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
          settleQueuedWritesAsVersionConflict()
          return
        case "absent":
          discardLocally({ clearDroppedOrphans: true })
          settleQueuedWritesAsVersionConflict()
          return
        case "unreadable":
          clearTrackedServerState()
          enterUnreadable()
          return
        case "not-found":
          enterNotFound()
          return
      }
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "conflict-check")
      if (!appError) return
      enterStaleConflict("check-failed", appError.kind)
    }
  }

  const runAutoSyncStep = async (
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (!roadmap?.canEdit) return

    if (uncertainSave !== null) {
      const result = await reconcileUncertainSave(runGen, stamp)
      if (result === "stopped") return
      if (!canAutoSync() || !hasAutoSyncWork()) return
    }

    const current = storeChanges()
    const isEmpty = countChanges(current) === 0

    // Zero-edit auto-DELETE (D5, D15): only when user edit/undo or reconcile dropped
    // net edits to zero while tracking a server scratch version.
    if (isEmpty) {
      if (version === null) {
        needsReconcileWriteBack = false
        needsTagRewrite = false
        lastSyncedChanges = NO_CHANGES
        phase = "synced"
        publish()
        return
      }
      const expectedVersion = version
      phase = "syncing"
      error = null
      publish()
      try {
        const outcome = await repository.discardScratch(roadmap, {
          mode: "versioned",
          expectedVersion,
        })
        if (!stillCurrentOrDetach(runGen, stamp)) return
        switch (outcome.status) {
          case "discarded":
            clearTrackedServerState()
            reportPresence(false, { origin: "write" })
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
        const appError = triageCaught(caught, runGen, stamp, "sync")
        if (!appError) return
        enterSyncFailed("write", appError.kind)
        return
      }
    }

    const rev = baseRevision ?? repository.itemsRevision(roadmap)
    if (rev === undefined) return

    phase = "syncing"
    error = null
    publish()
    try {
      const outcome = await repository.writeScratch(roadmap, {
        changes: current,
        baseRevision: rev,
        expectedVersion: version,
        pendingTags: [...pendingTagsByKey.values()],
        resolvedTags: [...resolvedTagsByKey.values()],
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      switch (outcome.status) {
        case "written":
          absorbWritten(outcome, current, rev)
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
      const appError = triageCaught(caught, runGen, stamp, "sync")
      if (!appError) return
      enterSyncFailed("write", appError.kind)
    }
  }

  const settleDiscardOutcome = async (
    outcome: DiscardScratchOutcome,
    req: Extract<QueuedAction, { kind: "discard" | "discard-unreadable" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    switch (outcome.status) {
      case "discarded":
        reportPresence(false, { origin: "write" })
        discardLocally({ clearDroppedOrphans: true })
        finishOutcome(req, { status: "discarded" })
        return
      case "version-conflict":
        await handleVersionConflict(runGen, stamp)
        finishOutcome(req, { status: "version-conflict" })
        return
      case "not-found":
        enterNotFound()
        return
    }
  }

  const runConfirmedDiscard = async (
    req: Extract<QueuedAction, { kind: "discard" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    if (phase === "forbidden") {
      finishOutcome(req, discardTabOnly())
      return
    }

    const blocked = currentBlockedDiscard("run")
    if (blocked) {
      applyBlocked(req, blocked, { status: "blocked" })
      return
    }

    let consumedEarlierSave = false
    if (uncertainSave !== null) {
      const result = await reconcileUncertainSave(runGen, stamp)
      if (result === "stopped") {
        applyBlocked(req, currentBlockedDiscard("run"), { status: "blocked" })
        return
      }
      consumedEarlierSave = result === "consumed"
    }

    const roadmap = latestRoadmap
    if (version === null || !roadmap) {
      const hadRemaining = countChanges(storeChanges()) > 0
      discardLocally({ clearDroppedOrphans: true })
      finishOutcome(req, {
        status:
          consumedEarlierSave && !hadRemaining ? "already-saved" : "discarded",
      })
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
      if (!stillCurrentOrDetach(runGen, stamp)) return
      await settleDiscardOutcome(outcome, req, runGen, stamp)
    } catch (caught) {
      const appError = triageCaught(caught, runGen, stamp, "none")
      if (!appError) return
      enterSyncFailed("discard", appError.kind)
      failAction(req, appError)
    }
  }

  const runDiscardUnreadable = async (
    req: Extract<QueuedAction, { kind: "discard-unreadable" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const roadmap = latestRoadmap
    if (phase !== "unreadable" || !roadmap) {
      finishOutcome(req, { status: "blocked" })
      return
    }

    phase = "discarding"
    error = null
    publish()

    try {
      const outcome = await repository.discardScratch(roadmap, {
        mode: "unconditional",
      })
      if (!stillCurrentOrDetach(runGen, stamp)) return
      await settleDiscardOutcome(outcome, req, runGen, stamp)
    } catch (caught) {
      // Never auto-resume an unconditional 1A6 DELETE across 401 (D10).
      const appError = triageCaught(caught, runGen, stamp, "none-unreadable")
      if (!appError) return
      phase = "unreadable"
      error = appError.kind
      publish()
      failAction(req, appError)
    }
  }

  const runSave = async (
    req: Extract<QueuedAction, { kind: "save" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    const blocked = currentBlockedSave(req.mode, "run")
    if (blocked) {
      applyBlocked(req, blocked, { status: "blocked" })
      return
    }

    let consumedEarlierSave: SaveScratchMode | null = null
    if (uncertainSave !== null) {
      const earlierMode = uncertainSave.mode
      const result = await reconcileUncertainSave(runGen, stamp)
      if (result === "stopped") {
        applyBlocked(req, currentBlockedSave(req.mode, "run"), {
          status: "blocked",
        })
        return
      }
      if (result === "consumed") consumedEarlierSave = earlierMode
    }

    const roadmap = latestRoadmap
    if (
      !roadmap?.canEdit ||
      (req.mode === "save-and-publish" && !roadmap.canPublish)
    ) {
      finishOutcome(req, { status: "blocked" })
      return
    }

    // Capture `sent` when Save actually runs so prior queued operations (such as
    // Discard or an in-flight PUT) have already settled against the store.
    const sent = storeChanges()
    const toSave = markedUpdated(sent, req.options.today)
    if (countChanges(toSave) === 0) {
      finishOutcome(
        req,
        consumedEarlierSave !== null
          ? { status: "already-saved", mode: consumedEarlierSave }
          : { status: "blocked" },
      )
      return
    }

    const saveState: TrackedSave = { sent, undos: null }
    inFlightSave = saveState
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
      if (tagRequests.length > 0) {
        const tagOutcome = await repository.resolveTags(tagRequests)
        if (!stillCurrentOrDetach(runGen, stamp)) return
        const resolvedMatches =
          tagOutcome.status === "resolved"
            ? tagOutcome.tags
            : tagOutcome.resolved
        if (
          applyResolvedTags(
            resolvedMatches,
            pendingTagsByKey,
            resolvedTagsByKey,
          )
        ) {
          needsTagRewrite = true
        }
        if (tagOutcome.status === "retired") {
          inFlightSave = null
          phase = "synced"
          publish()
          finishOutcome(req, {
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

      // 2. Sync scratch before Save only when needed (missing version, unsynced edits,
      //    transient lastUpdated overwrite, reconcile write-back, or swapped tag ID).
      const needsPut =
        version === null ||
        needsTagRewrite ||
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
        if (!stillCurrentOrDetach(runGen, stamp)) return
        switch (writeOutcome.status) {
          case "written":
            absorbWritten(writeOutcome, toSave, rev)
            break
          case "version-conflict":
            inFlightSave = null
            await handleVersionConflict(runGen, stamp)
            finishOutcome(req, { status: "version-conflict" })
            return
          case "invalid":
            inFlightSave = null
            phase = "sync-invalid"
            publish()
            finishOutcome(req, { status: "invalid" })
            return
          case "not-found":
            enterNotFound()
            return
        }
      }

      if (version === null) {
        throw new AppError("unknown", {
          message: "Scratch version is missing before save",
        })
      }

      // 3. Call POST .../save (D6/D9) or POST .../save-and-publish (D16).
      const savedVersion = version
      reachedSaveCall = true
      const saveInput = {
        scratchVersion: savedVersion,
        changes: toSave,
        pendingTags: [...pendingTagsByKey.values()],
        resolvedTags: [...resolvedTagsByKey.values()],
        ...(req.options.note !== undefined ? { note: req.options.note } : {}),
      }
      const saveOutcome =
        req.mode === "save-draft"
          ? await repository.saveDraft(roadmap, saveInput)
          : await repository.saveAndPublish(roadmap, saveInput)
      if (!stillCurrentOrDetach(runGen, stamp)) return

      switch (saveOutcome.status) {
        case "saved": {
          // Clear tracked version before settling sent edits so Save never triggers a
          // redundant DELETE, and edits or undos made during Save (including while
          // `afterSaved` awaits read-back) sync with expectedVersion: null (D5, D9).
          clearTrackedServerState()
          reportPresence(saveOutcome.roadmap.hasScratch, { origin: "write" })
          droppedOrphanCount = 0
          staleCacheAfterUnconfirmedSave = false
          const after = req.options.afterSaved
            ? await req.options.afterSaved({
                public: saveOutcome.public,
                roadmap: saveOutcome.roadmap,
                replayed: saveOutcome.replayed,
              })
            : ({ settleNow: true } as const)
          if (!stillCurrentOrDetach(runGen, stamp)) return
          inFlightSave = null
          if (after.settleNow) {
            if (countChanges(sent) > 0) {
              applyInternal(() => {
                store.update(
                  roadmapId,
                  (changes) =>
                    settleAfterSave(
                      changes,
                      sent,
                      saveState.undos,
                      after.items,
                    ),
                  { source: "reconcile" },
                )
              })
            }
          } else {
            deferredSave = { sent, undos: saveState.undos }
            autoSyncPausedUntilEdit = true
          }
          phase = "synced"
          publish()
          finishOutcome(req, saveOutcome)
          return
        }
        case "unconfirmed":
          inFlightSave = null
          uncertainSave = {
            version: savedVersion,
            mode: req.mode,
            stamp,
            sent,
            undos: saveState.undos,
          }
          autoSyncPausedUntilEdit = true
          phase = "synced"
          publish()
          finishOutcome(req, saveOutcome)
          return
        case "version-conflict":
          inFlightSave = null
          await handleVersionConflict(runGen, stamp)
          finishOutcome(req, saveOutcome)
          return
        case "unreadable":
          inFlightSave = null
          reportPresence(true, { origin: "write" })
          enterUnreadable()
          finishOutcome(req, saveOutcome)
          return
        case "roadmap-not-found":
          enterNotFound()
          return
        case "snapshot-unreadable":
        case "refused":
        case "not-listed":
          inFlightSave = null
          phase = "synced"
          publish()
          finishOutcome(req, saveOutcome)
          return
      }
    } catch (caught) {
      // Check generation before touching shared controller state so a late rejection
      // from an earlier generation never clears a newer Save's tracking.
      if (!stillCurrentOrDetach(runGen, stamp)) return
      inFlightSave = null
      const caughtError = toAppError(caught)
      // On POST …/save-and-publish, a first-send 403 never lands on the server (a
      // replayed 403 after a lost answer returns `unconfirmed` from `#postSave`) and may
      // reflect publish-only permission loss while edit access still holds (ADR-019,
      // STY-217): keep phase synced (letting the caller's read-back drive 1A4 via
      // syncAccess if canEdit also ended) and let auto-sync strip any transient
      // lastUpdated overwrite.
      if (
        reachedSaveCall &&
        req.mode === "save-and-publish" &&
        caughtError.kind === "forbidden"
      ) {
        phase = "synced"
        publish()
        if (canAutoSync() && hasAutoSyncWork()) schedulePump()
        failAction(req, caughtError)
        return
      }
      // Record uncertainSave before triageCaught so a 401 on a Save replay still checks
      // GET .../scratch once the same person reconnects.
      if (reachedSaveCall && version !== null) {
        uncertainSave = {
          version,
          mode: req.mode,
          stamp,
          sent,
          undos: saveState.undos,
        }
      }
      // Never auto-resume an interrupted Save or Publish across 401; only clean up any
      // unsynced scratch delta (such as a transient lastUpdated overwrite) on reconnect.
      const appError = triageCaught(
        caught,
        runGen,
        stamp,
        hasAutoSyncWork() ? "sync" : "none",
      )
      if (!appError) return
      if (!reachedSaveCall && (hasAutoSyncWork() || needsTagRewrite)) {
        enterSyncFailed("write", appError.kind)
      } else {
        phase = "synced"
        publish()
      }
      failAction(req, appError)
    }
  }

  const runPublicationWrite = async <T extends { readonly status: string }>(
    req: {
      readonly roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">
      readonly resolve: (
        outcome:
          | T
          | { readonly status: "blocked" }
          | { readonly status: "roadmap-not-found" },
      ) => void
      readonly reject: (reason: unknown) => void
      settled: boolean
    },
    send: () => Promise<T | { readonly status: "roadmap-not-found" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> => {
    if (phase === "unauthenticated") {
      failAction(req, new AppError("unauthenticated", { status: 401 }))
      return
    }
    if (!req.roadmap.canPublish) {
      finishOutcome(req, { status: "blocked" })
      return
    }
    try {
      const outcome = await send()
      if (!stillCurrentOrDetach(runGen, stamp)) return
      finishOutcome(req, outcome)
    } catch (caught) {
      if (!stillCurrentOrDetach(runGen, stamp)) return
      const appError = toAppError(caught)
      if (appError.kind === "unauthenticated") {
        if (attached && AUTO_SYNC_ALLOWED_PHASES.has(phase)) {
          enterUnauthenticated(hasAutoSyncWork() ? "sync" : "none")
        } else {
          // Preserve unattached `idle` and scratch recovery/terminal phases across a
          // publish/unpublish 401 so reconnecting never drops active recovery holds or errors.
          failAction(req, appError)
          const remaining: QueuedAction[] = []
          for (const entry of queue) {
            if (
              entry.kind === "publish-snapshot" ||
              entry.kind === "unpublish-roadmap"
            ) {
              failAction(entry, appError)
            } else {
              remaining.push(entry)
            }
          }
          queue = remaining
          onUnauthenticated?.()
        }
        return
      }
      if (appError.kind === "not-found") {
        finishOutcome(req, { status: "roadmap-not-found" })
        return
      }
      // Leave scratch sync phase, version and edits untouched on 403 or transport errors
      // (STY-218 D7: losing publish permission does not imply losing scratch edit access).
      failAction(req, appError)
    }
  }

  const runPublishSnapshot = (
    req: Extract<QueuedAction, { kind: "publish-snapshot" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> =>
    runPublicationWrite(
      req,
      () => repository.publishSnapshot(req.roadmap, req.input),
      runGen,
      stamp,
    )

  const runUnpublishRoadmap = (
    req: Extract<QueuedAction, { kind: "unpublish-roadmap" }>,
    runGen: number,
    stamp: WriteStamp,
  ): Promise<void> =>
    runPublicationWrite(
      req,
      () => repository.unpublishRoadmap(req.roadmap),
      runGen,
      stamp,
    )

  const schedulePump = (): void => {
    if (busy || (!attached && queue.length === 0)) return
    busy = true
    const runGen = generation
    const stamp = writeHold.stamp(tenantSlug)

    void (async () => {
      try {
        while (stillCurrentOrDetach(runGen, stamp)) {
          if (pendingConflictCheck) {
            pendingConflictCheck = false
            await handleVersionConflict(runGen, stamp)
            continue
          }
          const next = queue.shift()
          if (next !== undefined) {
            activeAction = next
            switch (next.kind) {
              case "hydrate":
                await runInitialHydrate(next, runGen, stamp)
                finishVoidAction(next)
                break
              case "load-latest":
                await runLoadLatest(next, runGen, stamp)
                finishVoidAction(next)
                break
              case "discard-unreadable":
                await runDiscardUnreadable(next, runGen, stamp)
                break
              case "discard":
                await runConfirmedDiscard(next, runGen, stamp)
                break
              case "save":
                await runSave(next, runGen, stamp)
                break
              case "publish-snapshot":
                await runPublishSnapshot(next, runGen, stamp)
                break
              case "unpublish-roadmap":
                await runUnpublishRoadmap(next, runGen, stamp)
                break
              case "refresh":
                await runRefreshCheck(next, runGen, stamp)
                finishVoidAction(next)
                break
            }
            if (activeAction === next) activeAction = null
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
      ACCESS_LOSS_WORK_PHASES.has(phase)
    if (phase === "forbidden") return
    if (hadWork) {
      enterForbidden()
      return
    }
    if (phase === "idle" && queue.length === 0 && activeAction === null) return
    hydrated = false
    haltRun("idle", "forbidden")
  }

  const enqueueHydrate = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    if (phase === "unauthenticated") return Promise.resolve()
    attached = true
    latestRoadmap = roadmap
    latestItems = items
    ensureSubscribed()
    const current = activeAction
    if (current?.kind === "hydrate") {
      return new Promise((resolve) => {
        current.resolvers.push(resolve)
      })
    }
    const queued = queue.find(
      (entry): entry is Extract<QueuedAction, { kind: "hydrate" }> =>
        entry.kind === "hydrate",
    )
    if (queued) {
      return new Promise((resolve) => {
        queued.resolvers.push(resolve)
      })
    }
    return new Promise((resolve) => {
      queue.push({
        kind: "hydrate",
        roadmap,
        items,
        resolvers: [resolve],
        settled: false,
      })
      schedulePump()
    })
  }

  const enqueueRefresh = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    if (phase === "unauthenticated") return Promise.resolve()
    attached = true
    latestRoadmap = roadmap
    latestItems = items
    ensureSubscribed()
    return new Promise((resolve) => {
      queue.push({
        kind: "refresh",
        roadmap,
        items,
        resolve,
        settled: false,
      })
      schedulePump()
    })
  }

  const enqueueSave = (
    mode: SaveScratchMode,
    options: SaveActionOptions,
  ): Promise<SaveActionOutcome> => {
    const blocked = currentBlockedSave(mode, "enqueue")
    if (blocked) {
      return blocked.kind === "resolve"
        ? Promise.resolve(blocked.outcome)
        : Promise.reject(blocked.error)
    }
    clearSyncFailure()
    return new Promise((resolve, reject) => {
      queue.push({
        kind: "save",
        mode,
        options,
        resolve,
        reject,
        settled: false,
      })
      schedulePump()
    })
  }

  const discard = (): Promise<DiscardActionOutcome> => {
    if (phase === "forbidden") {
      return Promise.resolve(discardTabOnly())
    }
    const blocked = currentBlockedDiscard("enqueue")
    if (blocked) {
      return blocked.kind === "resolve"
        ? Promise.resolve(blocked.outcome)
        : Promise.reject(blocked.error)
    }
    clearSyncFailure()
    return new Promise((resolve, reject) => {
      queue.push({
        kind: "discard",
        resolve,
        reject,
        settled: false,
      })
      schedulePump()
    })
  }

  const hydrate = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    assertOwnsRoadmap(roadmap)
    latestRoadmap = roadmap
    latestItems = items
    if (!roadmap.canEdit) {
      handleAccessLost()
      return Promise.resolve()
    }
    // Hydrate once per tab on first mount; remounts and More -> Refresh compare versions (D14).
    if (!hydrated) {
      return enqueueHydrate(roadmap, items)
    }
    return enqueueRefresh(roadmap, items)
  }

  const refresh = hydrate

  const syncAccess = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    assertOwnsRoadmap(roadmap)
    latestRoadmap = roadmap
    if (!roadmap.canEdit) {
      handleAccessLost()
      return Promise.resolve()
    }
    latestItems = items
    if (phase === "forbidden") {
      hydrated = false
      phase = "idle"
      error = null
      publish()
    }
    if (!hydrated) {
      return enqueueHydrate(roadmap, items)
    }
    return Promise.resolve()
  }

  const dismissDroppedOrphans = (): void => {
    if (droppedOrphanCount === 0) return
    droppedOrphanCount = 0
    publish()
  }

  const retry = (): Promise<void> => {
    const roadmap = latestRoadmap
    if (!roadmap?.canEdit) return Promise.resolve()
    if (phase === "load-failed") {
      return enqueueHydrate(roadmap, latestItems)
    }
    if (phase === "sync-failed") {
      const retryDiscard = failedOperation === "discard"
      failedOperation = null
      error = null
      phase = "synced"
      publish()
      if (retryDiscard) {
        // Callers read the updated snapshot phase/error; suppress rejection from retry().
        return discard().then(
          () => undefined,
          () => undefined,
        )
      }
      if (hasAutoSyncWork()) schedulePump()
    }
    return Promise.resolve()
  }

  const loadLatest = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    assertOwnsRoadmap(roadmap)
    if (phase !== "stale-conflict") return Promise.resolve()
    latestRoadmap = roadmap
    latestItems = items
    if (!roadmap.canEdit) {
      handleAccessLost()
      return Promise.resolve()
    }
    attached = true
    ensureSubscribed()
    return new Promise((resolve) => {
      queue.push({
        kind: "load-latest",
        roadmap,
        items,
        resolve,
        settled: false,
      })
      schedulePump()
    })
  }

  const discardUnreadable = (): Promise<DiscardActionOutcome> => {
    if (phase !== "unreadable") {
      return Promise.resolve({ status: "blocked" })
    }
    return new Promise((resolve, reject) => {
      queue.push({
        kind: "discard-unreadable",
        resolve,
        reject,
        settled: false,
      })
      schedulePump()
    })
  }

  const saveDraft = (
    options: SaveActionOptions = {},
  ): Promise<SaveActionOutcome> => enqueueSave("save-draft", options)

  const publishWithChanges = (
    options: SaveActionOptions = {},
  ): Promise<SaveActionOutcome> => enqueueSave("save-and-publish", options)

  const checkPrivateEdits = (
    roadmap: Pick<Roadmap, "id" | "itemsLocation">,
    options?: RepositoryReadOptions,
  ): Promise<CheckPrivateEditsOutcome> => {
    assertOwnsRoadmap(roadmap)
    const runGen = generation
    const startSeq = presenceSeq
    const listRevisionAtStart = scratchPresence?.readToken() ?? 0
    const stamp = writeHold.stamp(tenantSlug)
    return repository
      .checkPrivateEdits(roadmap, options)
      .then((outcome) => {
        // Ignore stale answers when a newer write started or confirmed while this
        // read was in flight, or after detach / let-go (STY-189 D11–D13).
        if (
          runGen === generation &&
          !writeHold.isLetGo(stamp, tenantSlug) &&
          !busy &&
          presenceSeq === startSeq
        ) {
          reportPresenceFromStatus(outcome.status, listRevisionAtStart)
        }
        return outcome
      })
      .catch((caught: unknown) => {
        if (
          runGen === generation &&
          toAppError(caught).kind === "unauthenticated"
        ) {
          onUnauthenticated?.()
        }
        throw caught
      })
  }

  const publishSnapshot = (
    roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">,
    input: PublishSnapshotInput,
  ): Promise<PublishSnapshotActionOutcome> => {
    assertOwnsRoadmap(roadmap)
    if (phase === "unauthenticated") {
      return Promise.reject(new AppError("unauthenticated", { status: 401 }))
    }
    if (!roadmap.canPublish) {
      return Promise.resolve({ status: "blocked" })
    }
    return new Promise((resolve, reject) => {
      queue.push({
        kind: "publish-snapshot",
        roadmap,
        input,
        resolve,
        reject,
        settled: false,
      })
      schedulePump()
    })
  }

  const unpublishRoadmap = (
    roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">,
  ): Promise<UnpublishRoadmapActionOutcome> => {
    assertOwnsRoadmap(roadmap)
    if (phase === "unauthenticated") {
      return Promise.reject(new AppError("unauthenticated", { status: 401 }))
    }
    if (!roadmap.canPublish) {
      return Promise.resolve({ status: "blocked" })
    }
    return new Promise((resolve, reject) => {
      queue.push({
        kind: "unpublish-roadmap",
        roadmap,
        resolve,
        reject,
        settled: false,
      })
      schedulePump()
    })
  }

  const recheckUnconfirmedSave = (
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): Promise<void> => {
    assertOwnsRoadmap(roadmap)
    if (!attached || uncertainSave === null) return Promise.resolve()
    if (writeHold.isLetGo(uncertainSave.stamp, tenantSlug)) {
      detach()
      return Promise.resolve()
    }
    if (!roadmap.canEdit) {
      handleAccessLost()
      return Promise.resolve()
    }
    return enqueueRefresh(roadmap, items)
  }

  const settleDeferredSave = (items?: readonly RoadmapItem[]): void => {
    if (!attached || deferredSave === null) return
    const deferred = deferredSave
    deferredSave = null
    autoSyncPausedUntilEdit = false
    if (countChanges(deferred.sent) > 0) {
      applyInternal(() => {
        store.update(
          roadmapId,
          (changes) =>
            settleAfterSave(changes, deferred.sent, deferred.undos, items),
          { source: "reconcile" },
        )
      })
    }
    publish()
    if (canAutoSync() && hasAutoSyncWork()) schedulePump()
  }

  const resumeForPerson = (personId: string | null): void => {
    if (phase !== "unauthenticated") return
    // Fail closed if another person (or no person) signed in (D10, ADR-018).
    if (
      expiredPersonId === null ||
      personId === null ||
      personId !== expiredPersonId
    ) {
      detach()
      return
    }
    const kind = resumeKind
    resumeKind = "none"
    expiredPersonId = null

    switch (kind) {
      case "none":
        phase = "synced"
        publish()
        return
      case "none-unreadable":
        phase = "unreadable"
        publish()
        return
      case "hydrate":
        phase = "idle"
        publish()
        if (latestRoadmap?.canEdit) {
          void enqueueHydrate(latestRoadmap, latestItems)
        }
        return
      case "conflict-check":
        phase = "stale-conflict"
        pendingConflictCheck = true
        publish()
        schedulePump()
        return
      case "sync":
        phase = "synced"
        publish()
        if (canAutoSync() && hasAutoSyncWork()) schedulePump()
        return
    }
  }

  return {
    getSnapshot: external.getSnapshot,
    subscribe: external.subscribe,
    hydrate,
    refresh,
    syncAccess,
    dismissDroppedOrphans,
    retry,
    loadLatest,
    discard,
    discardUnreadable,
    saveDraft,
    publishWithChanges,
    checkPrivateEdits,
    publishSnapshot,
    unpublishRoadmap,
    recheckUnconfirmedSave,
    settleDeferredSave,
    resumeForPerson,
    detach,
  }
}
