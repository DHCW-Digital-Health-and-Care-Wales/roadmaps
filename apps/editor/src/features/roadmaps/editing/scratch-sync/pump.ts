import { finishVoidAction, type QueuedAction } from "../scratch-sync-policy"

import {
  handleVersionConflict,
  runInitialHydrate,
  runLoadLatest,
  runRefreshCheck,
} from "./hydration"
import { runPublicationWrite } from "./publication"
import { ScratchRun } from "./run"
import { runSave } from "./save"
import type { ScratchState } from "./state"
import {
  runAutoSyncStep,
  runConfirmedDiscard,
  runDiscardUnreadable,
} from "./writes"

export function enqueue(state: ScratchState, action: QueuedAction): void {
  state.queue.pending.push(action)
  schedulePump(state)
}

/** A single run drains explicit actions in FIFO order before coalesced store changes. */
export function schedulePump(state: ScratchState): void {
  const { queue } = state
  if (queue.busy || (!state.attached && queue.pending.length === 0)) return
  queue.busy = true
  void drain(new ScratchRun(state))
}

async function drain(run: ScratchRun): Promise<void> {
  const { state } = run
  const { queue } = state
  try {
    while (run.current()) {
      if (queue.pendingConflictCheck) {
        queue.pendingConflictCheck = false
        await handleVersionConflict(run)
        continue
      }
      const next = queue.pending.shift()
      if (next !== undefined) {
        queue.active = next
        switch (next.kind) {
          case "hydrate":
            await runInitialHydrate(next, run)
            finishVoidAction(next)
            break
          case "load-latest":
            await runLoadLatest(next, run)
            finishVoidAction(next)
            break
          case "discard-unreadable":
            await runDiscardUnreadable(next, run)
            break
          case "discard":
            await runConfirmedDiscard(next, run)
            break
          case "save":
            await runSave(next, run, () => {
              schedulePump(state)
            })
            break
          case "publish-snapshot":
          case "unpublish-roadmap":
            await runPublicationWrite(next, run)
            break
          case "refresh":
            await runRefreshCheck(next, run)
            finishVoidAction(next)
            break
        }
        if (queue.active === next) queue.active = null
        continue
      }
      if (state.canAutoSync() && state.hasAutoSyncWork()) {
        await runAutoSyncStep(run)
        continue
      }
      break
    }
  } finally {
    if (state.generation === run.generation) queue.busy = false
  }
}
