import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  CheckPrivateEditsOutcome,
  RoadmapScratchRepository,
  ScratchTag,
  PublishSnapshotInput,
} from "@/domain/roadmap/roadmap-scratch-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import type { AppErrorKind } from "@/lib/errors"

import type { ScratchPresenceConfirmation } from "../../hooks/roadmap-queries"
import type { WriteHoldStore } from "../../write-hold/write-hold-store"
import type { PendingChangesStore } from "../pending-changes-store"
import type {
  ConflictServerState,
  ScratchSyncPhase,
  DiscardActionOutcome,
  PublishSnapshotActionOutcome,
  SaveActionOptions,
  SaveActionOutcome,
  UnpublishRoadmapActionOutcome,
} from "../scratch-sync-policy"

export interface ControllerScratchPresenceObserver {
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
