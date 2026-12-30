import { type FocusEvent, useLayoutEffect, useRef } from "react"

import { leftOutFocus } from "./left-out"
import {
  useMeasuredHeight,
  usePinnedInset,
  usePinning,
  useScrolledPast,
} from "./pinning"

/** A band pinned across the page beside the shell navigation, wherever its `top` is. */
export const PINNED_BAND_CLASSES =
  "fixed right-0 left-(--navigation-width) z-40"

/** A header pinned there, at the top. */
export const STICKY_HEADER_FIXED_CLASSES = `${PINNED_BAND_CLASSES} top-0`

/**
 * Shared pinning contract for a page header that sticks to the top of the viewport once
 * scrolled past: measures flow and stuck heights so nothing below jumps, keeps keyboard
 * focus clear of the stuck bar (`usePinnedInset`), and releases or forwards focus landing
 * on `LEFT_OUT` controls while stuck.
 */
export function usePinnedHeader() {
  const pinning = usePinning()
  const placeRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const stuck = useScrolledPast(placeRef, pinning)
  // Two heights of the one row: its place keeps the height the row had in the flow,
  // last measured before it stuck, while the inset follows the row's stuck height.
  const flowHeight = useMeasuredHeight(headerRef, pinning && !stuck)
  usePinnedInset("top", useMeasuredHeight(headerRef, stuck), pinning)

  // Letting go for focus on a left-out part shows the whole header, which can be taller
  // than the screen: the control is only where it will be once that is drawn.
  const revealRef = useRef<Element | null>(null)
  useLayoutEffect(() => {
    if (stuck) return
    const control = revealRef.current
    revealRef.current = null
    if (control && control === document.activeElement) {
      control.scrollIntoView({ block: "nearest" })
    }
  }, [stuck])

  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (!stuck) return
    const next = leftOutFocus(
      event.target,
      event.relatedTarget,
      event.currentTarget,
    )
    if (next === "release") {
      revealRef.current = event.target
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
