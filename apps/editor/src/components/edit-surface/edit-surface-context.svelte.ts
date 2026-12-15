import { createContext } from "svelte"

import {
  readEditSurface,
  storeEditSurface,
  type EditSurface,
} from "./edit-surface-preference"

export interface EditSurfaceContextValue {
  readonly surface: EditSurface
  readonly setSurface: (surface: EditSurface) => void
}

const [getEditSurfaceContext, setEditSurfaceContext, hasEditSurfaceContext] =
  createContext<EditSurfaceContextValue>()

/**
 * Owns where the item and roadmap forms open (STY-077): read as the app starts, kept in
 * this browser when it changes. The account menu changes it; `FormDialog` follows it. A
 * dialog the browser can't keep is not chosen: the forms stay the side panel (STY-083
 * S4).
 */
export function provideEditSurface(): EditSurfaceContextValue {
  let surface = $state<EditSurface>(readEditSurface())

  return setEditSurfaceContext({
    get surface() {
      return surface
    },
    setSurface(next: EditSurface) {
      const kept = storeEditSurface(next)
      if (kept || next === "panel") surface = next
    },
  })
}

/** Provided by `provideEditSurface()`; read it through `useEditSurface()`. */
export { getEditSurfaceContext, hasEditSurfaceContext }
