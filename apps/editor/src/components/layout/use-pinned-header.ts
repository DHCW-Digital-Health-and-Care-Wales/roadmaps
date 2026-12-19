import { type FocusEvent, useRef } from "react"

import { leftOutFocus } from "./left-out"
import {
  useMeasuredHeight,
  usePinnedInset,
  usePinning,
  useScrolledPast,
} from "./pinning"

/** Fixed top-band positioning shared by pinned headers beside the shell navigation. */
export const STICKY_HEADER_FIXED_CLASSES =
  "fixed top-0 right-0 left-(--navigation-width) z-40"

/**
 * Shared pinning contract for a page header that sticks to the top of the viewport once
 * scrolled past: measures flow and stuck heights so nothing below jumps, keeps keyboard
 * focus clear of the stuck bar (`usePinnedInset`), and releases or forwards focus
 * landing on `LEFT_OUT` controls while stuck.
 */
export function usePinnedHeader() {
  const pinning = usePinning()
  const placeRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const stuck = useScrolledPast(placeRef, pinning)
  // Two heights of the one row: its place keeps the height the row had in the flow,
  // last measured before it stuck, while the inset follows the row's stuck height.
  const flowHeight = useMeasuredHeight(headerRef, pinning && !stuck)
  const stuckHeight = useMeasuredHeight(headerRef, stuck)
  usePinnedInset("top", stuckHeight, pinning)

  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (!stuck) return
    const next = leftOutFocus(
      event.target,
      event.relatedTarget,
      event.currentTarget,
    )
    if (next === "release") {
      placeRef.current?.scrollIntoView({ block: "start" })
    } else {
      next?.focus()
    }
  }

  return {
    placeRef,
    headerRef,
    stuck,
    flowHeight,
    onFocus,
  }
}
