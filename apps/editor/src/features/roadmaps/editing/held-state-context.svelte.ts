import { getContext, setContext } from "svelte"

import {
  fromExternalStore,
  type ReactiveSnapshot,
} from "@/lib/from-external-store.svelte.ts"

import type { HeldState, HeldStateSnapshot } from "./held-state"

const HELD_STATE_KEY = Symbol("HeldStateContext")

/** Provides the tab's held state. Called by `AppProviders`. */
export function setHeldState(heldState: HeldState): HeldState {
  return setContext(HELD_STATE_KEY, heldState)
}

/** What the tab holds for its session, for letting go of it. */
export function useHeldState(): HeldState {
  const held = getContext<HeldState | undefined>(HELD_STATE_KEY)
  if (!held) throw new Error("useHeldState must be used within AppProviders")
  return held
}

/** The tenants held and the last discard's notice, updating reactively on change. */
export function useHeldStateSnapshot(): ReactiveSnapshot<HeldStateSnapshot> {
  return fromExternalStore(useHeldState())
}
