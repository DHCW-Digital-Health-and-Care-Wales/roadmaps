import {
  NO_CHANGES,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import type {
  DiscardScratchOutcome,
  WriteScratchOutcome,
} from "@/domain/roadmap/roadmap-scratch-repository"

import { countChanges } from "../pending-changes"
import {
  applyBlocked,
  blockedDiscardOutcome,
  failAction,
  finishOutcome,
  mergeTagsByKey,
  type QueuedAction,
} from "../scratch-sync-policy"

import { handleVersionConflict } from "./hydration"
import type { ScratchRun } from "./run"
import { reconcileUncertainSave } from "./settlement"
import type { ScratchState } from "./state"

export function writeScratch(
  state: ScratchState,
  roadmap: Roadmap,
  changes: RoadmapChanges,
  baseRevision: number,
) {
  return state.options.repository.writeScratch(roadmap, {
    changes,
    baseRevision,
    expectedVersion: state.version,
    pendingTags: [...state.pendingTagsByKey.values()],
    resolvedTags: [...state.resolvedTagsByKey.values()],
  })
}

export function absorbWritten(
  state: ScratchState,
  outcome: Extract<WriteScratchOutcome, { status: "written" }>,
  sent: RoadmapChanges,
  rev: number,
): void {
  state.version = outcome.version
  state.baseRevision = rev
  state.updatedAt = outcome.updatedAt
  state.lastSyncedChanges = sent
  state.needsReconcileWriteBack = false
  state.needsTagRewrite = false
  state.uncertainSave = null
  mergeTagsByKey(state.resolvedTagsByKey, outcome.resolvedTags)
  for (const key of state.resolvedTagsByKey.keys()) {
    state.pendingTagsByKey.delete(key)
  }
  mergeTagsByKey(state.pendingTagsByKey, outcome.pendingTags)
  state.presence.reportPresence(true, { origin: "write" })
}

export async function runAutoSyncStep(run: ScratchRun): Promise<void> {
  const { state } = run
  const roadmap = state.latestRoadmap
  if (!roadmap?.canEdit) return

  if (state.uncertainSave !== null) {
    const result = await reconcileUncertainSave(run)
    if (result === "stopped") return
    if (!state.canAutoSync() || !state.hasAutoSyncWork()) return
  }

  const current = state.storeChanges()
  // Zero-edit auto-DELETE (D5, D15): only when user edit/undo or reconcile dropped
  // net edits to zero while tracking a server scratch version.
  const { repository } = state.options
  if (countChanges(current) === 0) {
    const expectedVersion = state.version
    if (expectedVersion === null) {
      state.needsReconcileWriteBack = false
      state.needsTagRewrite = false
      state.lastSyncedChanges = NO_CHANGES
      state.publish("synced")
      return
    }
    state.transition("syncing")
    try {
      const outcome = await repository.discardScratch(roadmap, {
        mode: "versioned",
        expectedVersion,
      })
      if (!run.current()) return
      if (outcome.status === "discarded") {
        state.clearTrackedServerState()
        state.presence.reportPresence(false, { origin: "write" })
        state.publish("synced")
      } else if (outcome.status === "version-conflict") {
        await handleVersionConflict(run)
      } else {
        state.enterNotFound()
      }
    } catch (caught) {
      failAutoSync(run, caught)
    }
    return
  }

  const rev = state.baseRevision ?? repository.itemsRevision(roadmap)
  if (rev === undefined) return
  state.transition("syncing")
  try {
    const outcome = await writeScratch(state, roadmap, current, rev)
    if (!run.current()) return
    switch (outcome.status) {
      case "written":
        absorbWritten(state, outcome, current, rev)
        state.publish("synced")
        return
      case "invalid":
        state.transition("sync-invalid")
        return
      case "version-conflict":
        await handleVersionConflict(run)
        return
      case "not-found":
        state.enterNotFound()
    }
  } catch (caught) {
    failAutoSync(run, caught)
  }
}

function failAutoSync(run: ScratchRun, caught: unknown): void {
  const appError = run.triage(caught, "sync")
  if (appError) run.state.enterSyncFailed("write", appError.kind)
}

async function settleDiscardOutcome(
  outcome: DiscardScratchOutcome,
  req: Extract<QueuedAction, { kind: "discard" | "discard-unreadable" }>,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  switch (outcome.status) {
    case "discarded":
      state.presence.reportPresence(false, { origin: "write" })
      state.discardLocally({ clearDroppedOrphans: true })
      finishOutcome(req, { status: "discarded" })
      return
    case "version-conflict":
      await handleVersionConflict(run)
      finishOutcome(req, { status: "version-conflict" })
      return
    case "not-found":
      state.enterNotFound()
      return
  }
}

export async function runConfirmedDiscard(
  req: Extract<QueuedAction, { kind: "discard" }>,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  if (state.phase === "forbidden") {
    finishOutcome(req, state.discardTabOnly())
    return
  }

  const blocked = blockedDiscardOutcome(state, "run")
  if (blocked) {
    applyBlocked(req, blocked, { status: "blocked" })
    return
  }

  let consumedEarlierSave = false
  if (state.uncertainSave !== null) {
    const result = await reconcileUncertainSave(run)
    if (result === "stopped") {
      applyBlocked(req, blockedDiscardOutcome(state, "run"), {
        status: "blocked",
      })
      return
    }
    consumedEarlierSave = result === "consumed"
  }

  const roadmap = state.latestRoadmap
  if (state.version === null || !roadmap) {
    const hadRemaining = countChanges(state.storeChanges()) > 0
    state.discardLocally({ clearDroppedOrphans: true })
    finishOutcome(req, {
      status:
        consumedEarlierSave && !hadRemaining ? "already-saved" : "discarded",
    })
    return
  }

  state.transition("discarding")

  try {
    const outcome = await state.options.repository.discardScratch(roadmap, {
      mode: "versioned",
      expectedVersion: state.version,
    })
    if (!run.current()) return
    await settleDiscardOutcome(outcome, req, run)
  } catch (caught) {
    const appError = run.triage(caught, "none")
    if (!appError) return
    state.enterSyncFailed("discard", appError.kind)
    failAction(req, appError)
  }
}

export async function runDiscardUnreadable(
  req: Extract<QueuedAction, { kind: "discard-unreadable" }>,
  run: ScratchRun,
): Promise<void> {
  const { state } = run
  const roadmap = state.latestRoadmap
  if (state.phase !== "unreadable" || !roadmap) {
    finishOutcome(req, { status: "blocked" })
    return
  }

  state.transition("discarding")

  try {
    const outcome = await state.options.repository.discardScratch(roadmap, {
      mode: "unconditional",
    })
    if (!run.current()) return
    await settleDiscardOutcome(outcome, req, run)
  } catch (caught) {
    // Never auto-resume an unconditional 1A6 DELETE across 401 (D10).
    const appError = run.triage(caught, "none-unreadable")
    if (!appError) return
    state.transition("unreadable", appError.kind)
    failAction(req, appError)
  }
}
