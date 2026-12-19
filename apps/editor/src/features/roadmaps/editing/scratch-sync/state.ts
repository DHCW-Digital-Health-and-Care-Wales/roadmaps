import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  HydratedScratch,
  ResolvedTagMatch,
  WriteScratchOutcome,
  SaveScratchMode,
  ScratchTag,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { unsyncedChanges } from "@/domain/roadmap/unsynced-changes"
import type { AppErrorKind } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

import type { WriteStamp } from "../../write-hold/write-hold-store"
import {
  countChanges,
  type ReverseEdits,
  pruneOrphanItemEdits,
  reconcileItems,
  reconcileRoadmap,
} from "../pending-changes"
import { settleOrders } from "../pending-orders"

import {
  applyResolvedTags,
  collectActiveUnresolvedTags,
  mergeTagsByKey,
  replaceTagsByKey,
  type ConflictServerState,
  type DiscardActionOutcome,
  EDITING_HELD_PHASES,
  type FailedOperation,
  type QueueSettleReason,
  type ScratchSyncPhase,
} from "../scratch-sync-policy"

import type {
  ScratchSyncControllerOptions,
  ScratchSyncSnapshot,
} from "./contract"
import { ScratchPresence } from "./presence"
import { ScratchQueue } from "./queue"

export type ResumeKind =
  "none" | "none-unreadable" | "hydrate" | "sync" | "conflict-check"

export interface TrackedSave {
  readonly sent: RoadmapChanges
  undos: ReverseEdits | null
}

export interface UncertainSaveState extends TrackedSave {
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

export const AUTO_SYNC_ALLOWED_PHASES: ReadonlySet<ScratchSyncPhase> = new Set([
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

function reconcileAgainst(
  changes: RoadmapChanges,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): { readonly changes: RoadmapChanges; readonly droppedCount: number } {
  const reconciled = reconcileItems(reconcileRoadmap(changes, roadmap), items)
  const pruned = pruneOrphanItemEdits(reconciled, items)
  return {
    changes: settleOrders(pruned.changes, items),
    droppedCount: pruned.droppedCount,
  }
}

/** One roadmap's tab state. Only publish exposes transitions to subscribers. */
export class ScratchState {
  readonly options: ScratchSyncControllerOptions
  readonly external = createExternalStore(INITIAL_SNAPSHOT)
  readonly queue = new ScratchQueue()
  readonly presence: ScratchPresence

  generation = 0
  consumedUncertainSaves = 0
  attached = false
  hydrated = false
  internalStoreMutation = false
  unsubscribeStore: (() => void) | null = null
  readAbort: AbortController | null = null

  phase: ScratchSyncPhase = "idle"
  #version: string | null = null
  #baseRevision: number | null = null
  #updatedAt: number | null = null
  #lastSyncedChanges: RoadmapChanges = NO_CHANGES
  #needsReconcileWriteBack = false
  #needsTagRewrite = false
  autoSyncPausedUntilEdit = false
  staleCacheAfterUnconfirmedSave = false
  uncertainSave: UncertainSaveState | null = null
  inFlightSave: TrackedSave | null = null
  deferredSave: TrackedSave | null = null
  failedOperation: FailedOperation = null
  error: AppErrorKind | null = null
  conflictServerState: ConflictServerState | null = null
  droppedOrphanCount = 0
  resumeKind: ResumeKind = "none"
  expiredPersonId: string | null = null

  latestRoadmap: Roadmap | null = null
  latestItems: readonly RoadmapItem[] = []

  readonly #pendingTagsByKey = new Map<string, ScratchTag>()
  readonly #resolvedTagsByKey = new Map<string, ScratchTag>()

  constructor(options: ScratchSyncControllerOptions) {
    this.options = { ...options }
    this.presence = new ScratchPresence(options.scratchPresence)
  }

  get version() {
    return this.#version
  }

  get baseRevision() {
    return this.#baseRevision
  }

  get needsTagRewrite() {
    return this.#needsTagRewrite
  }

  observe(roadmap: Roadmap, items: readonly RoadmapItem[]): void {
    this.latestRoadmap = roadmap
    this.latestItems = items
  }

  dismissDroppedOrphans(): void {
    if (this.droppedOrphanCount === 0) return
    this.droppedOrphanCount = 0
    this.publish()
  }

  tags() {
    return {
      pendingTags: [...this.#pendingTagsByKey.values()],
      resolvedTags: [...this.#resolvedTagsByKey.values()],
    }
  }

  unresolvedTags(changes: RoadmapChanges) {
    return collectActiveUnresolvedTags(
      changes,
      this.#pendingTagsByKey,
      this.#resolvedTagsByKey,
    )
  }

  acceptResolvedTags(matches: readonly ResolvedTagMatch[]): void {
    if (
      applyResolvedTags(
        matches,
        this.#pendingTagsByKey,
        this.#resolvedTagsByKey,
      )
    ) {
      this.#needsTagRewrite = true
    }
  }

  hasLocalDelta(changes: RoadmapChanges): boolean {
    return (
      this.#needsTagRewrite ||
      unsyncedChanges(changes, this.#lastSyncedChanges).hasChanges
    )
  }

  needsPut(changes: RoadmapChanges): boolean {
    return (
      this.#version === null ||
      this.#needsReconcileWriteBack ||
      this.hasLocalDelta(changes)
    )
  }

  storeChanges(): RoadmapChanges {
    return (
      this.options.store.getSnapshot().changes.get(this.options.roadmapId) ??
      NO_CHANGES
    )
  }

  currentItems(): readonly RoadmapItem[] {
    return this.options.getItems?.() ?? this.latestItems
  }

  assertOwnsRoadmap(roadmap: Pick<Roadmap, "id">): void {
    if (roadmap.id !== this.options.roadmapId) {
      throw new Error(
        `ScratchSyncController for roadmap "${this.options.roadmapId}" received roadmap "${roadmap.id}"`,
      )
    }
  }

  applyInternal(fn: () => void): void {
    this.internalStoreMutation = true
    try {
      fn()
    } finally {
      this.internalStoreMutation = false
    }
  }

  #computeSnapshot(): ScratchSyncSnapshot {
    if (!this.attached) {
      return {
        ...INITIAL_SNAPSHOT,
        generation: this.generation,
        consumedUncertainSaves: this.consumedUncertainSaves,
      }
    }
    const current = this.storeChanges()
    const delta = unsyncedChanges(current, this.#lastSyncedChanges)
    const unsyncedCount =
      this.phase === "forbidden" ? countChanges(current) : delta.count
    const hasUnsyncedWork =
      this.phase === "forbidden"
        ? countChanges(current) > 0
        : delta.hasChanges ||
          this.#needsReconcileWriteBack ||
          this.#needsTagRewrite ||
          IN_FLIGHT_WRITE_PHASES.has(this.phase) ||
          this.phase === "sync-failed" ||
          this.phase === "sync-invalid"
    return {
      phase: this.phase,
      version: this.#version,
      baseRevision: this.#baseRevision,
      updatedAt: this.#updatedAt,
      unsyncedCount,
      hasUnsyncedWork,
      editingHeld: EDITING_HELD_PHASES.has(this.phase),
      error: this.error,
      conflictServerState: this.conflictServerState,
      droppedOrphanCount: this.droppedOrphanCount,
      staleCacheAfterUnconfirmedSave: this.staleCacheAfterUnconfirmedSave,
      ...this.tags(),
      generation: this.generation,
      consumedUncertainSaves: this.consumedUncertainSaves,
    }
  }

  publish(phase: ScratchSyncPhase = this.phase): void {
    this.phase = phase
    this.external.setSnapshot(this.#computeSnapshot())
  }

  transition(phase: ScratchSyncPhase, error: AppErrorKind | null = null): void {
    this.error = error
    this.publish(phase)
  }

  adoptHydratedScratch(
    scratch: HydratedScratch,
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): void {
    this.#version = scratch.version
    this.#baseRevision = scratch.baseRevision
    this.#updatedAt = scratch.updatedAt
    this.uncertainSave = null
    this.#needsTagRewrite = false
    this.staleCacheAfterUnconfirmedSave = false
    replaceTagsByKey(this.#pendingTagsByKey, scratch.pendingTags)
    replaceTagsByKey(this.#resolvedTagsByKey, scratch.resolvedTags)
    const reconciled = this.#reconcile(scratch, scratch.changes, roadmap, items)
    this.#replaceChanges(reconciled)
    const stored = this.storeChanges()
    const storeChanged = unsyncedChanges(stored, scratch.changes).hasChanges
    const isEmpty = countChanges(stored) === 0
    this.#needsReconcileWriteBack =
      scratch.reconciliation.changed || storeChanged || isEmpty
    this.#lastSyncedChanges = this.#needsReconcileWriteBack
      ? scratch.changes
      : stored

    this.#resetTransient()
    this.autoSyncPausedUntilEdit = false
    this.failedOperation = null
    this.publish("synced")
  }

  #reconcile(
    scratch: HydratedScratch,
    changes: RoadmapChanges,
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
  ): RoadmapChanges {
    const { changes: reconciled, droppedCount } = reconcileAgainst(
      changes,
      roadmap,
      items,
    )
    const orphansDropped = Math.max(
      scratch.reconciliation.droppedOrphanCount,
      droppedCount,
    )
    if (orphansDropped > 0) {
      this.droppedOrphanCount = orphansDropped
    }
    return reconciled
  }

  #replaceChanges(changes: RoadmapChanges): void {
    this.applyInternal(() => {
      this.options.store.update(this.options.roadmapId, () => changes, {
        source: "reconcile",
      })
    })
  }

  reconcileDirty(
    roadmap: Roadmap,
    items: readonly RoadmapItem[],
    scratch: HydratedScratch,
    current: RoadmapChanges,
  ): void {
    const reconciled = this.#reconcile(scratch, current, roadmap, items)
    const changed = unsyncedChanges(reconciled, current).hasChanges
    if (changed) this.#replaceChanges(reconciled)
    if (scratch.reconciliation.changed || changed) {
      this.#needsReconcileWriteBack = true
    }
    this.publish()
  }

  absorbWritten(
    outcome: Extract<WriteScratchOutcome, { status: "written" }>,
    sent: RoadmapChanges,
    rev: number,
  ): void {
    this.#version = outcome.version
    this.#baseRevision = rev
    this.#updatedAt = outcome.updatedAt
    this.#lastSyncedChanges = sent
    this.#needsReconcileWriteBack = false
    this.#needsTagRewrite = false
    this.uncertainSave = null
    mergeTagsByKey(this.#resolvedTagsByKey, outcome.resolvedTags)
    for (const key of this.#resolvedTagsByKey.keys()) {
      this.#pendingTagsByKey.delete(key)
    }
    mergeTagsByKey(this.#pendingTagsByKey, outcome.pendingTags)
    this.presence.reportPresence(true, { origin: "write" })
  }

  clearWriteBack(): void {
    this.#lastSyncedChanges = NO_CHANGES
    this.#needsReconcileWriteBack = false
    this.#needsTagRewrite = false
  }

  clearTrackedServerState(): void {
    this.#version = null
    this.#baseRevision = null
    this.#updatedAt = null
    this.clearWriteBack()
    this.autoSyncPausedUntilEdit = false
    this.deferredSave = null
    this.uncertainSave = null
    this.failedOperation = null
    this.#pendingTagsByKey.clear()
    this.#resolvedTagsByKey.clear()
  }

  #resetTransient(): void {
    this.inFlightSave = null
    this.error = null
    this.conflictServerState = null
    this.resumeKind = "none"
    this.expiredPersonId = null
  }

  #haltRun(nextPhase: ScratchSyncPhase, reason: QueueSettleReason): void {
    this.generation += 1
    this.queue.busy = false
    this.readAbort?.abort()
    this.readAbort = null
    this.clearTrackedServerState()
    this.#resetTransient()
    this.phase = nextPhase
    this.queue.cancel(reason)
    this.publish()
  }

  enterStaleConflict(
    serverState: ConflictServerState,
    errorKind: AppErrorKind | null = null,
  ): void {
    this.conflictServerState = serverState
    this.transition("stale-conflict", errorKind)
  }

  enterSyncFailed(
    op: Exclude<FailedOperation, null>,
    errorKind: AppErrorKind,
  ): void {
    this.failedOperation = op
    this.transition("sync-failed", errorKind)
  }

  clearSyncFailure(): void {
    if (this.phase !== "sync-failed" || this.queue.busy) return
    this.failedOperation = null
    this.transition("synced")
  }

  enterForbidden(): void {
    this.#haltRun("forbidden", "forbidden")
  }

  enterNotFound(): void {
    this.clearTrackedServerState()
    this.#resetTransient()
    this.phase = "not-found"
    this.queue.cancel("not-found")
    this.publish()
  }

  enterUnreadable(): void {
    this.#resetTransient()
    this.publish("unreadable")
  }

  enterUnauthenticated(nextResume: ResumeKind): void {
    const alreadyExpired = this.phase === "unauthenticated"
    if (!alreadyExpired) {
      this.expiredPersonId = this.options.getPersonId()
      this.resumeKind = nextResume
    } else if (this.resumeKind === "none" && nextResume !== "none") {
      this.resumeKind = nextResume
    }
    this.inFlightSave = null
    this.error = null
    this.phase = "unauthenticated"
    this.queue.cancel("unauthenticated")
    this.publish()
    if (!alreadyExpired) this.options.onUnauthenticated?.()
  }

  detach(): void {
    this.attached = false
    this.hydrated = false
    this.unsubscribeStore?.()
    this.unsubscribeStore = null
    this.droppedOrphanCount = 0
    this.staleCacheAfterUnconfirmedSave = false
    this.latestRoadmap = null
    this.latestItems = []
    this.#haltRun("idle", "let-go")
  }

  discardLocally(
    { clearDroppedOrphans }: { readonly clearDroppedOrphans: boolean } = {
      clearDroppedOrphans: false,
    },
  ): void {
    this.clearTrackedServerState()
    if (clearDroppedOrphans) this.droppedOrphanCount = 0
    this.applyInternal(() => {
      this.options.store.discard(this.options.roadmapId)
    })
    this.error = null
    this.conflictServerState = null
    this.publish("synced")
  }

  discardTabOnly(): DiscardActionOutcome {
    // Tab-only discard after 403 access loss: zero DELETE .../scratch (S5, D14).
    this.applyInternal(() => {
      this.options.store.discard(this.options.roadmapId)
    })
    this.droppedOrphanCount = 0
    this.publish()
    return { status: "discarded" }
  }

  canAutoSync(): boolean {
    return (
      this.attached &&
      this.hydrated &&
      !this.autoSyncPausedUntilEdit &&
      this.latestRoadmap !== null &&
      this.latestRoadmap.canEdit &&
      AUTO_SYNC_ALLOWED_PHASES.has(this.phase)
    )
  }

  hasAutoSyncWork(): boolean {
    const current = this.storeChanges()
    const isEmpty = countChanges(current) === 0
    if (isEmpty) {
      return (
        this.#version !== null &&
        (this.#needsReconcileWriteBack ||
          unsyncedChanges(current, this.#lastSyncedChanges).hasChanges)
      )
    }
    const roadmap = this.latestRoadmap
    if (!roadmap) return false
    const rev =
      this.#baseRevision ?? this.options.repository.itemsRevision(roadmap)
    if (rev === undefined && this.uncertainSave === null) return false
    return this.needsPut(current)
  }

  handleAccessLost(): void {
    const hadWork =
      countChanges(this.storeChanges()) > 0 ||
      this.#version !== null ||
      ACCESS_LOSS_WORK_PHASES.has(this.phase)
    if (this.phase === "forbidden") return
    if (hadWork) {
      this.enterForbidden()
      return
    }
    if (
      this.phase === "idle" &&
      this.queue.pending.length === 0 &&
      this.queue.active === null
    )
      return
    this.hydrated = false
    this.#haltRun("idle", "forbidden")
  }
}
