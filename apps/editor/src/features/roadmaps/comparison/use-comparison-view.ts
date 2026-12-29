import type { RefObject } from "react"

import { useMeasure } from "@/lib/use-measure"
import { useRememberedChoice } from "@/lib/use-remembered-choice"

/** How a comparison shows its changes. A reader starts with the first. */
const COMPARISON_VIEWS = ["marked-up", "before-and-after"] as const

export const COMPARISON_VIEW_STORAGE_KEY = "roadmaps.comparison.view"

/**
 * The view last chosen on this device (STY-280 S7), and the `layout` that draws it in
 * `contentRef`'s element: **Before and after** is side by side where two cards fit in a
 * row, and on cards that turn over where they don't (STY-290 S4).
 */
export function useComparisonView(contentRef: RefObject<HTMLElement | null>) {
  const [view, choose] = useRememberedChoice(
    COMPARISON_VIEW_STORAGE_KEY,
    COMPARISON_VIEWS,
  )
  const roomForTwo = useMeasure(contentRef, "", hasRoomForTwo, false)
  const layout =
    view === "marked-up" ? view : roomForTwo ? "side-by-side" : "turning-cards"
  return { view, layout, choose }
}

/** The narrowest page with two readable cards to a row, in the browser's own type size. */
const TWO_CARDS_REM = 42

/**
 * The room a scrollbar takes counts, or a page near the limit that scrolls in one view
 * alone would switch back and forth.
 */
function hasRoomForTwo(element: HTMLElement): boolean {
  const { documentElement } = document
  const scrollbar = Math.max(0, window.innerWidth - documentElement.clientWidth)
  const rem = Number.parseFloat(getComputedStyle(documentElement).fontSize)
  return element.clientWidth + scrollbar >= TWO_CARDS_REM * (rem || 16)
}
