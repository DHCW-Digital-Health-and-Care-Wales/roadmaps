import type { RefObject } from "react"

import { useMeasure } from "@/lib/use-measure"
import { useRememberedChoice } from "@/lib/use-remembered-choice"

/** How a comparison shows its changes, in the order offered: a reader starts with the first. */
const COMPARISON_VIEWS = ["marked-up", "before-and-after"] as const

type ComparisonView = (typeof COMPARISON_VIEWS)[number]

export const COMPARISON_VIEW_STORAGE_KEY = "roadmaps.comparison.view"

/**
 * The view last chosen on this device (STY-280 S7), and which one `contentRef`'s element
 * has room for: **Before and after** needs two cards to a row, so until `STY-290` a
 * narrower page is **Marked up**, whatever was chosen, and offers no choice.
 */
export function useComparisonView(contentRef: RefObject<HTMLElement | null>) {
  const [chosen, choose] = useRememberedChoice(
    COMPARISON_VIEW_STORAGE_KEY,
    COMPARISON_VIEWS,
  )
  const roomForTwo = useMeasure(contentRef, "", hasRoomForTwo, false)
  const view: ComparisonView = roomForTwo ? chosen : "marked-up"
  return { view, choose, roomForTwo }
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
