import { createContext, use } from "react"

/**
 * Why page edit controls and open edit dialogs are temporarily held (`aria-disabled`) in
 * API mode (STY-186 D12): initial `GET …/scratch` load, retryable initial-load failure,
 * `1A3` stale second-tab `409` or `1A6` unreadable scratch `409`.
 */
export type EditingHoldReason =
  "loading" | "load-failed" | "stale-conflict" | "unreadable"

export type EditingHold =
  | { readonly held: true; readonly reason: EditingHoldReason }
  | { readonly held: false; readonly reason: null }

export const NO_EDITING_HOLD: EditingHold = { held: false, reason: null }

export const EditingHoldContext = createContext<EditingHold>(NO_EDITING_HOLD)

export function useEditingHold(): EditingHold {
  return use(EditingHoldContext)
}
