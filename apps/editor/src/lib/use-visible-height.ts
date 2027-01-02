import { useSyncExternalStore } from "react"

/**
 * How much of the window's height a phone's own keyboard leaves in view, in pixels: the
 * browser lays the page out behind the keyboard, where CSS can't tell. `null` where the
 * browser doesn't say, or the reader has zoomed in, which also shows less of the page.
 */
export const useVisibleHeight = (): number | null =>
  useSyncExternalStore(subscribe, read)

function read(): number | null {
  const viewport = window.visualViewport
  return viewport && viewport.scale <= 1.01 ? viewport.height : null
}

function subscribe(onChange: () => void): () => void {
  const viewport = window.visualViewport
  viewport?.addEventListener("resize", onChange)
  return () => {
    viewport?.removeEventListener("resize", onChange)
  }
}
