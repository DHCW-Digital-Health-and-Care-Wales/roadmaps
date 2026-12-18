import { createContext, use } from "react"

/**
 * Why page edit controls and open edit dialogs are temporarily held (`aria-disabled`) in
 * API mode (STY-186 D12): initial `GET …/scratch` load, retryable initial-load failure,
 * `1A3` stale second-tab `409` or `1A6` unreadable scratch `409`.
 */
export type EditingHoldReason =
  "loading" | "load-failed" | "stale-conflict" | "unreadable"

export interface EditingHold {
  readonly held: boolean
  readonly reason: EditingHoldReason | null
}

export const NO_EDITING_HOLD: EditingHold = { held: false, reason: null }

export const EditingHoldContext = createContext<EditingHold>(NO_EDITING_HOLD)

export function useEditingHold(): EditingHold {
  return use(EditingHoldContext)
}

/** Translation key explaining an active `EditingHoldReason` inside an open dialog or form. */
export function editingHoldMessageKey(reason: EditingHoldReason) {
  switch (reason) {
    case "loading":
      return "roadmaps.privateEdits.holdReason.loading" as const
    case "load-failed":
      return "roadmaps.privateEdits.holdReason.loadFailed" as const
    case "stale-conflict":
      return "roadmaps.privateEdits.holdReason.staleConflict" as const
    case "unreadable":
      return "roadmaps.privateEdits.holdReason.unreadable" as const
  }
}
