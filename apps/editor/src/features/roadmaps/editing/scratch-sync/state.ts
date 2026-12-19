import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  RoadmapScratchRepository,
  SaveScratchMode,
  ScratchTag,
} from "@/domain/roadmap/roadmap-scratch-repository"
import { unsyncedChanges } from "@/domain/roadmap/unsynced-changes"
import type { AppErrorKind } from "@/lib/errors"
import { createExternalStore } from "@/lib/external-store"

import type {
  WriteHoldStore,
  WriteStamp,
} from "../../write-hold/write-hold-store"
import { countChanges, type ReverseEdits } from "../pending-changes"
import type { PendingChangesStore } from "../pending-changes-store"
import {
  type ConflictServerState,
  type DiscardActionOutcome,
  EDITING_HELD_PHASES,
  type FailedOperation,
  type QueueSettleReason,
  type ScratchSyncPhase,
} from "../scratch-sync-policy"

import {
  type ControllerScratchPresenceObserver,
  ScratchPresence,
} from "./presence"
import { ScratchQueue } from "./queue"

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
  version: string | null = null
  baseRevision: number | null = null
  updatedAt: number | null = null
  lastSyncedChanges: RoadmapChanges = NO_CHANGES
  needsReconcileWriteBack = false
  needsTagRewrite = false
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

  readonly pendingTagsByKey = new Map<string, ScratchTag>()
  readonly resolvedTagsByKey = new Map<string, ScratchTag>()

  constructor(options: ScratchSyncControllerOptions) {
    this.options = { ...options }
    this.presence = new ScratchPresence(options.scratchPresence)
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
    const delta = unsyncedChanges(current, this.lastSyncedChanges)
    const unsyncedCount =
      this.phase === "forbidden" ? countChanges(current) : delta.count
    const hasUnsyncedWork =
      this.phase === "forbidden"
        ? countChanges(current) > 0
        : delta.hasChanges ||
          this.needsReconcileWriteBack ||
          this.needsTagRewrite ||
          IN_FLIGHT_WRITE_PHASES.has(this.phase) ||
          this.phase === "sync-failed" ||
          this.phase === "sync-invalid"
    return {
      phase: this.phase,
      version: this.version,
      baseRevision: this.baseRevision,
      updatedAt: this.updatedAt,
      unsyncedCount,
      hasUnsyncedWork,
      editingHeld: EDITING_HELD_PHASES.has(this.phase),
      error: this.error,
      conflictServerState: this.conflictServerState,
      droppedOrphanCount: this.droppedOrphanCount,
      staleCacheAfterUnconfirmedSave: this.staleCacheAfterUnconfirmedSave,
      pendingTags: [...this.pendingTagsByKey.values()],
      resolvedTags: [...this.resolvedTagsByKey.values()],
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

  clearTrackedServerState(): void {
    this.version = null
    this.baseRevision = null
    this.updatedAt = null
    this.lastSyncedChanges = NO_CHANGES
    this.needsReconcileWriteBack = false
    this.needsTagRewrite = false
    this.autoSyncPausedUntilEdit = false
    this.deferredSave = null
    this.uncertainSave = null
    this.failedOperation = null
    this.pendingTagsByKey.clear()
    this.resolvedTagsByKey.clear()
  }

  resetTransient(): void {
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
    this.resetTransient()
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
    this.resetTransient()
    this.phase = "not-found"
    this.queue.cancel("not-found")
    this.publish()
  }

  enterUnreadable(): void {
    this.resetTransient()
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
        this.version !== null &&
        (this.needsReconcileWriteBack ||
          unsyncedChanges(current, this.lastSyncedChanges).hasChanges)
      )
    }
    const roadmap = this.latestRoadmap
    if (!roadmap) return false
    const rev =
      this.baseRevision ?? this.options.repository.itemsRevision(roadmap)
    if (rev === undefined && this.uncertainSave === null) return false
    return (
      this.version === null ||
      this.needsReconcileWriteBack ||
      this.needsTagRewrite ||
      unsyncedChanges(current, this.lastSyncedChanges).hasChanges
    )
  }

  handleAccessLost(): void {
    const hadWork =
      countChanges(this.storeChanges()) > 0 ||
      this.version !== null ||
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
