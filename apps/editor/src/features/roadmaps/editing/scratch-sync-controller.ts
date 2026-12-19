/**
 * Single-writer private server scratch sync, Save and Discard controller for one
 * `(tenantSlug, roadmapId)` pair in API mode (STY-226, STY-186 D2–D6, D8–D16).
 *
 * Lives outside React (`useSyncExternalStore` compatible) so React StrictMode double
 * renders never start duplicate `GET`/`PUT` requests or self-`409`. At most one
 * scratch/save request runs at a time per roadmap, coalescing edits while a `PUT` is
 * in flight and handing every returned `version` forward.
 */

import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type {
  CheckPrivateEditsOutcome,
  PublishSnapshotInput,
  SaveScratchMode,
} from "@/domain/roadmap/roadmap-scratch-repository"
import type { RepositoryReadOptions } from "@/domain/roadmap/roadmap-repository"

import {
  hydrate,
  loadLatest,
  recheckUnconfirmedSave,
  resumeForPerson,
  retry,
  settleDeferredSave,
  syncAccess,
} from "./scratch-sync/lifecycle"
import { checkPrivateEdits } from "./scratch-sync/publication"
import { enqueue } from "./scratch-sync/pump"
import { currentBlockedSave } from "./scratch-sync/save"
import {
  ScratchState,
  type ScratchSyncControllerOptions,
  type ScratchSyncSnapshot,
} from "./scratch-sync/state"
import {
  blockedDiscardOutcome,
  blockedPublicationOutcome,
  type BlockedResult,
  type DiscardActionOutcome,
  type PublishSnapshotActionOutcome,
  type SaveActionOptions,
  type SaveActionOutcome,
  type UnpublishRoadmapActionOutcome,
} from "./scratch-sync-policy"

export type { ScratchSyncControllerOptions, ScratchSyncSnapshot }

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

function blockedPromise<T>(blocked: BlockedResult<T>): Promise<T> {
  return blocked.kind === "resolve"
    ? Promise.resolve(blocked.outcome)
    : Promise.reject(blocked.error)
}

function enqueueSave(
  state: ScratchState,
  mode: SaveScratchMode,
  options: SaveActionOptions = {},
): Promise<SaveActionOutcome> {
  const blocked = currentBlockedSave(state, mode, "enqueue")
  if (blocked) return blockedPromise(blocked)
  state.clearSyncFailure()
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "save",
      mode,
      options,
      resolve,
      reject,
      settled: false,
    })
  })
}

function discard(state: ScratchState): Promise<DiscardActionOutcome> {
  if (state.phase === "forbidden") {
    return Promise.resolve(state.discardTabOnly())
  }
  const blocked = blockedDiscardOutcome(state, "enqueue")
  if (blocked) return blockedPromise(blocked)
  state.clearSyncFailure()
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "discard",
      resolve,
      reject,
      settled: false,
    })
  })
}

function discardUnreadable(state: ScratchState): Promise<DiscardActionOutcome> {
  if (state.phase !== "unreadable") {
    return Promise.resolve({ status: "blocked" })
  }
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "discard-unreadable",
      resolve,
      reject,
      settled: false,
    })
  })
}

function publishSnapshot(
  state: ScratchState,
  roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">,
  input: PublishSnapshotInput,
): Promise<PublishSnapshotActionOutcome> {
  state.assertOwnsRoadmap(roadmap)
  const blocked = blockedPublicationOutcome(state.phase, roadmap)
  if (blocked) return blockedPromise(blocked)
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "publish-snapshot",
      roadmap,
      input,
      resolve,
      reject,
      settled: false,
    })
  })
}

function unpublishRoadmap(
  state: ScratchState,
  roadmap: Pick<Roadmap, "id" | "itemsLocation" | "canPublish">,
): Promise<UnpublishRoadmapActionOutcome> {
  state.assertOwnsRoadmap(roadmap)
  const blocked = blockedPublicationOutcome(state.phase, roadmap)
  if (blocked) return blockedPromise(blocked)
  return new Promise((resolve, reject) => {
    enqueue(state, {
      kind: "unpublish-roadmap",
      roadmap,
      resolve,
      reject,
      settled: false,
    })
  })
}

export function createScratchSyncController(
  options: ScratchSyncControllerOptions,
): ScratchSyncController {
  const state = new ScratchState(options)
  const discardChanges = () => discard(state)
  const refresh: ScratchSyncController["refresh"] = (roadmap, items) =>
    hydrate(state, roadmap, items)
  return {
    getSnapshot: state.external.getSnapshot,
    subscribe: state.external.subscribe,
    hydrate: refresh,
    refresh,
    syncAccess: (roadmap, items) => syncAccess(state, roadmap, items),
    dismissDroppedOrphans() {
      if (state.droppedOrphanCount === 0) return
      state.droppedOrphanCount = 0
      state.publish()
    },
    retry: () => retry(state, discardChanges),
    loadLatest: (roadmap, items) => loadLatest(state, roadmap, items),
    recheckUnconfirmedSave: (roadmap, items) =>
      recheckUnconfirmedSave(state, roadmap, items),
    settleDeferredSave(items) {
      settleDeferredSave(state, items)
    },
    resumeForPerson(personId) {
      resumeForPerson(state, personId)
    },
    discard: discardChanges,
    discardUnreadable: () => discardUnreadable(state),
    saveDraft: (options) => enqueueSave(state, "save-draft", options),
    publishWithChanges: (options) =>
      enqueueSave(state, "save-and-publish", options),
    publishSnapshot: (roadmap, input) => publishSnapshot(state, roadmap, input),
    unpublishRoadmap: (roadmap) => unpublishRoadmap(state, roadmap),
    checkPrivateEdits: (roadmap, options) =>
      checkPrivateEdits(state, roadmap, options),
    detach() {
      state.detach()
    },
  }
}
