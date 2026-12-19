import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { HydratedScratch } from "@/domain/roadmap/roadmap-scratch-repository"
import { unsyncedChanges } from "@/domain/roadmap/unsynced-changes"

import {
  countChanges,
  pruneOrphanItemEdits,
  reconcileItems,
  reconcileRoadmap,
} from "../pending-changes"
import { settleOrders } from "../pending-orders"
import { type QueuedAction, replaceTagsByKey } from "../scratch-sync-policy"

import type { ScratchRun } from "./run"
import { settleConsumedUncertainSave } from "./settlement"
import type { ResumeKind, ScratchState } from "./state"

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

function adoptHydratedScratch(
  state: ScratchState,
  scratch: HydratedScratch,
  roadmap: Roadmap,
  items: readonly RoadmapItem[],
): void {
  state.version = scratch.version
  state.baseRevision = scratch.baseRevision
  state.updatedAt = scratch.updatedAt
  state.uncertainSave = null
  state.needsTagRewrite = false
  state.staleCacheAfterUnconfirmedSave = false
  replaceTagsByKey(state.pendingTagsByKey, scratch.pendingTags)
  replaceTagsByKey(state.resolvedTagsByKey, scratch.resolvedTags)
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
    state.droppedOrphanCount = orphansDropped
  }
  state.applyInternal(() => {
    state.options.store.update(state.options.roadmapId, () => reconciled, {
      source: "reconcile",
    })
  })
  const stored = state.storeChanges()
  const storeChanged = unsyncedChanges(stored, scratch.changes).hasChanges
  const isEmpty = countChanges(stored) === 0
  state.needsReconcileWriteBack =
    scratch.reconciliation.changed || storeChanged || isEmpty
  state.lastSyncedChanges = state.needsReconcileWriteBack
    ? scratch.changes
    : stored

  state.resetTransient()
  state.autoSyncPausedUntilEdit = false
  state.failedOperation = null
  state.publish("synced")
}

export async function handleVersionConflict(run: ScratchRun): Promise<void> {
  const { state } = run
  const roadmap = state.latestRoadmap
  if (!roadmap) {
    state.enterStaleConflict("check-failed")
    return
  }
  try {
    const outcome = await run.read(roadmap, state.currentItems())
    if (!outcome) return
    switch (outcome.status) {
      case "loaded":
        state.enterStaleConflict("newer-scratch")
        return
      case "absent":
        state.enterStaleConflict("absent")
        return
      case "unreadable":
        state.enterUnreadable()
        return
      case "not-found":
        state.enterNotFound()
        return
    }
  } catch (caught) {
    const appError = run.triage(caught, "conflict-check")
    if (!appError) return
    state.enterStaleConflict("check-failed", appError.kind)
  }
}

export async function runInitialHydrate(
  req: Extract<QueuedAction, { kind: "hydrate" }>,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  if (state.hydrated || !req.roadmap.canEdit) return
  state.conflictServerState = null
  state.transition("loading")

  try {
    const outcome = await run.read(req.roadmap, req.items)
    if (!outcome) return
    switch (outcome.status) {
      case "absent":
        state.hydrated = true
        state.staleCacheAfterUnconfirmedSave = false
        state.clearTrackedServerState()
        state.publish("synced")
        return
      case "loaded":
        state.hydrated = true
        state.staleCacheAfterUnconfirmedSave = false
        // Never overwrite retained local edits (e.g. after access restoration, S2).
        if (countChanges(state.storeChanges()) > 0) {
          state.enterStaleConflict("newer-scratch")
          return
        }
        adoptHydratedScratch(state, outcome.scratch, req.roadmap, req.items)
        return
      case "unreadable":
        state.hydrated = true
        state.clearTrackedServerState()
        state.enterUnreadable()
        return
      case "not-found":
        state.hydrated = true
        state.enterNotFound()
        return
    }
  } catch (caught) {
    const appError = run.triage(caught, "hydrate")
    if (!appError) return
    state.transition("load-failed", appError.kind)
  }
}

type Refresh = Extract<QueuedAction, { kind: "refresh" }>

function reconcileDirty(
  state: ScratchState,
  req: Refresh,
  scratch: HydratedScratch,
  current: RoadmapChanges,
): void {
  const { changes: reconciled, droppedCount } = reconcileAgainst(
    current,
    req.roadmap,
    req.items,
  )
  const changed = unsyncedChanges(reconciled, current).hasChanges
  const orphansDropped = Math.max(
    scratch.reconciliation.droppedOrphanCount,
    droppedCount,
  )
  if (orphansDropped > 0) {
    state.droppedOrphanCount = orphansDropped
  }
  if (changed) {
    state.applyInternal(() => {
      state.options.store.update(state.options.roadmapId, () => reconciled, {
        source: "reconcile",
      })
    })
  }
  if (scratch.reconciliation.changed || changed) {
    state.needsReconcileWriteBack = true
  }
  state.publish()
}

function refreshLoaded(
  state: ScratchState,
  req: Refresh,
  scratch: HydratedScratch,
  current: RoadmapChanges,
  dirty: boolean,
): void {
  state.staleCacheAfterUnconfirmedSave = false
  if (state.uncertainSave !== null) {
    const uncertain = state.uncertainSave
    state.uncertainSave = null
    state.autoSyncPausedUntilEdit = false
    if (scratch.version !== uncertain.version) {
      if (countChanges(current) === 0) {
        adoptHydratedScratch(state, scratch, req.roadmap, req.items)
        state.queue.supersedeWrites()
        return
      }
      state.enterStaleConflict("newer-scratch")
      return
    }
  }
  const replaced = state.version !== scratch.version
  if (!dirty) {
    adoptHydratedScratch(state, scratch, req.roadmap, req.items)
    if (replaced) state.queue.supersedeWrites()
  } else if (replaced) {
    state.enterStaleConflict("newer-scratch")
  } else {
    reconcileDirty(state, req, scratch, current)
  }
}

function refreshAbsent(
  state: ScratchState,
  req: Refresh,
  current: RoadmapChanges,
  dirty: boolean,
): void {
  if (state.uncertainSave !== null) {
    settleConsumedUncertainSave(state, state.uncertainSave, {
      markCacheStale: false,
      items: req.items,
    })
    return
  }
  state.staleCacheAfterUnconfirmedSave = false
  if (state.version !== null && dirty) {
    state.enterStaleConflict("absent")
    return
  }
  if (state.version !== null) {
    state.discardLocally()
    state.queue.supersedeWrites()
    return
  }
  if (
    state.phase === "stale-conflict" ||
    (state.phase === "unreadable" && countChanges(current) > 0)
  ) {
    state.publish()
    return
  }
  state.transition("synced")
}

export async function runRefreshCheck(
  req: Refresh,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  state.latestRoadmap = req.roadmap
  state.latestItems = req.items
  if (!req.roadmap.canEdit) {
    state.handleAccessLost()
    return
  }
  if (
    state.phase === "forbidden" ||
    state.phase === "not-found" ||
    state.phase === "unauthenticated"
  ) {
    return
  }

  try {
    const outcome = await run.read(req.roadmap, req.items)
    if (!outcome) return
    const current = state.storeChanges()
    const dirty =
      unsyncedChanges(current, state.lastSyncedChanges).hasChanges ||
      state.needsTagRewrite
    state.hydrated = true
    switch (outcome.status) {
      case "loaded": {
        refreshLoaded(state, req, outcome.scratch, current, dirty)
        return
      }
      case "absent": {
        refreshAbsent(state, req, current, dirty)
        return
      }
      case "unreadable":
        state.uncertainSave = null
        {
          state.enterUnreadable()
          return
        }
      case "not-found": {
        state.enterNotFound()
        return
      }
    }
  } catch (caught) {
    const refreshResume: ResumeKind = !state.hydrated
      ? "hydrate"
      : state.phase === "stale-conflict"
        ? "conflict-check"
        : state.phase === "unreadable"
          ? "none-unreadable"
          : "none"
    const appError = run.triage(caught, refreshResume)
    if (!appError) return
    if (!state.hydrated) {
      state.transition("load-failed", appError.kind)
    }
  }
}

export async function runLoadLatest(
  req: Extract<QueuedAction, { kind: "load-latest" }>,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  state.latestRoadmap = req.roadmap
  state.latestItems = req.items
  if (!req.roadmap.canEdit) {
    state.handleAccessLost()
    return
  }
  if (state.phase !== "stale-conflict") return
  state.transition("loading")

  try {
    const outcome = await run.read(req.roadmap, req.items)
    if (!outcome) return
    state.hydrated = true
    state.staleCacheAfterUnconfirmedSave = false
    switch (outcome.status) {
      case "loaded":
        adoptHydratedScratch(state, outcome.scratch, req.roadmap, req.items)
        state.queue.supersedeWrites()
        return
      case "absent":
        state.discardLocally({ clearDroppedOrphans: true })
        state.queue.supersedeWrites()
        return
      case "unreadable":
        state.clearTrackedServerState()
        state.enterUnreadable()
        return
      case "not-found":
        state.enterNotFound()
        return
    }
  } catch (caught) {
    const appError = run.triage(caught, "conflict-check")
    if (!appError) return
    state.enterStaleConflict("check-failed", appError.kind)
  }
}
