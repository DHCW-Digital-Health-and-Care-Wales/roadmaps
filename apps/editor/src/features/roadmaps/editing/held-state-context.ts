import { createContext, use, useSyncExternalStore } from "react"

import type { HeldState, HeldStateSnapshot } from "./held-state"

/** Provided by `AppProviders`; read it through the hooks below. */
export const HeldStateContext = createContext<HeldState | null>(null)

/** What the tab holds for its session, for letting go of it. */
export function useHeldState(): HeldState {
  const held = use(HeldStateContext)
  if (!held) throw new Error("useHeldState must be used within AppProviders")
  return held
}

/** The tenants held and the last discard's notice, re-rendering on change. */
export function useHeldStateSnapshot(): HeldStateSnapshot {
  const held = useHeldState()
  return useSyncExternalStore(held.subscribe, held.getSnapshot)
}
