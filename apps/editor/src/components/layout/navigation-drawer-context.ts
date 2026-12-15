import { createContext } from "svelte"

import type { SheetHandle } from "@/components/ui/sheet"

/** The drawer every menu button opens, one per shell (`createSheetHandle`). */
export type NavigationDrawerHandle = SheetHandle

/** Reactive handle for the navigation drawer while the shell draws it as a drawer; else `null`. */
export interface NavigationDrawerContextValue {
  readonly current: NavigationDrawerHandle | null
}

const [getContext, setContext, hasContext] =
  createContext<NavigationDrawerContextValue>()

const NO_DRAWER: NavigationDrawerContextValue = { current: null }

export function setNavigationDrawerContext(
  getHandle: () => NavigationDrawerHandle | null,
): void {
  setContext({
    get current() {
      return getHandle()
    },
  })
}

export function useNavigationDrawer(): NavigationDrawerContextValue {
  return hasContext() ? getContext() : NO_DRAWER
}
