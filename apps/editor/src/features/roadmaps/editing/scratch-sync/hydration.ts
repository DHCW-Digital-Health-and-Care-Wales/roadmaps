import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { HydratedScratch } from "@/domain/roadmap/roadmap-scratch-repository"

import { countChanges } from "../pending-changes"
import type { QueuedAction } from "../scratch-sync-policy"

import type { ScratchRun } from "./run"
import { settleConsumedUncertainSave } from "./settlement"
import type { ResumeKind, ScratchState } from "./state"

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
        state.adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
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
        state.adoptHydratedScratch(scratch, req.roadmap, req.items)
        state.queue.supersedeWrites()
        return
      }
      state.enterStaleConflict("newer-scratch")
      return
    }
  }
  const replaced = state.version !== scratch.version
  if (!dirty) {
    state.adoptHydratedScratch(scratch, req.roadmap, req.items)
    if (replaced) state.queue.supersedeWrites()
  } else if (replaced) {
    state.enterStaleConflict("newer-scratch")
  } else {
    state.reconcileDirty(req.roadmap, req.items, scratch, current)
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

function refreshResumeKind(state: ScratchState): ResumeKind {
  if (!state.hydrated) return "hydrate"
  if (state.phase === "stale-conflict") return "conflict-check"
  if (state.phase === "unreadable") return "none-unreadable"
  return "none"
}

function failRefreshCheck(run: ScratchRun, caught: unknown): void {
  const { state } = run
  const appError = run.triage(caught, refreshResumeKind(state))
  if (appError && !state.hydrated) {
    state.transition("load-failed", appError.kind)
  }
}

export async function runRefreshCheck(
  req: Refresh,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  state.observe(req.roadmap, req.items)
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
    const dirty = state.hasLocalDelta(current)
    state.hydrated = true
    switch (outcome.status) {
      case "loaded":
        refreshLoaded(state, req, outcome.scratch, current, dirty)
        return
      case "absent":
        refreshAbsent(state, req, current, dirty)
        return
      case "unreadable":
        state.uncertainSave = null
        state.enterUnreadable()
        return
      case "not-found":
        state.enterNotFound()
        return
    }
  } catch (caught) {
    failRefreshCheck(run, caught)
  }
}

export async function runLoadLatest(
  req: Extract<QueuedAction, { kind: "load-latest" }>,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  state.observe(req.roadmap, req.items)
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
        state.adoptHydratedScratch(outcome.scratch, req.roadmap, req.items)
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
