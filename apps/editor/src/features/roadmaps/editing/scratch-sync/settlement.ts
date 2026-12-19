import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { countChanges, settleAfterSave } from "../pending-changes"

import type { ScratchRun } from "./run"
import type { ScratchState, TrackedSave, UncertainSaveState } from "./state"

/** Apply only what the server consumed, rebasing any concurrent user undos. */
export function settleSent(
  state: ScratchState,
  { sent, undos }: TrackedSave,
  items?: readonly RoadmapItem[],
): void {
  if (countChanges(sent) === 0) return
  state.applyInternal(() => {
    state.options.store.update(
      state.options.roadmapId,
      (changes) => settleAfterSave(changes, sent, undos, items),
      { source: "reconcile" },
    )
  })
}

export function settleConsumedUncertainSave(
  state: ScratchState,
  uncertain: UncertainSaveState,
  {
    markCacheStale,
    items,
  }: {
    readonly markCacheStale: boolean
    readonly items?: readonly RoadmapItem[] | undefined
  },
): void {
  state.consumedUncertainSaves += 1
  state.clearTrackedServerState()
  state.droppedOrphanCount = 0
  state.staleCacheAfterUnconfirmedSave = markCacheStale
  settleSent(state, uncertain, items)
  state.publish("synced")
}

/**
 * After an unconfirmed, 5xx/network or 401-replay Save, checks `GET …/scratch` before
 * issuing another versioned write so a Save the server actually committed does not
 * send a stale `expectedVersion` into a false `1A3` conflict.
 */
export async function reconcileUncertainSave(
  run: ScratchRun,
): Promise<"continue" | "consumed" | "stopped"> {
  const { state } = run
  const uncertain = state.uncertainSave
  const roadmap = state.latestRoadmap
  if (!uncertain || !roadmap) {
    state.uncertainSave = null
    return "continue"
  }
  state.transition("syncing")
  try {
    const outcome = await run.read(roadmap, state.currentItems())
    if (!outcome) return "stopped"
    switch (outcome.status) {
      case "loaded":
        state.uncertainSave = null
        if (outcome.scratch.version === uncertain.version) {
          state.publish("synced")
          return "continue"
        }
        state.enterStaleConflict("newer-scratch")
        return "stopped"
      case "absent":
        // Our Save consumed `uncertain.version`: clear tracked version, settle sent
        // edits keeping later edits and undos, and signal callers to refetch cache.
        settleConsumedUncertainSave(state, uncertain, {
          markCacheStale: true,
          items: state.currentItems(),
        })
        return "consumed"
      case "unreadable":
        state.uncertainSave = null
        state.enterUnreadable()
        return "stopped"
      case "not-found":
        state.uncertainSave = null
        state.enterNotFound()
        return "stopped"
    }
  } catch (caught) {
    const appError = run.triage(caught, "sync")
    if (!appError) return "stopped"
    state.enterSyncFailed("write", appError.kind)
    return "stopped"
  }
}
