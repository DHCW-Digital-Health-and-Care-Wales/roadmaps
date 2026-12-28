import {
  type FocusEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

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
 * scrolled past, or, `early`, as soon as its stuck form is all that still shows: measures
 * flow and stuck heights so nothing below jumps, keeps keyboard focus clear of the stuck
 * bar (`usePinnedInset`), and releases or forwards focus landing on `LEFT_OUT` controls
 * while stuck.
 */
export function usePinnedHeader({ early = false }: { early?: boolean } = {}) {
  const pinning = usePinning()
  const placeRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const { trying, triedHeight } = useTriedHeight(
    placeRef,
    headerRef,
    early && pinning,
  )
  const past = useScrolledPast(placeRef, pinning, triedHeight)
  const stuck = past || trying
  // Two heights of the one row: its place keeps the height the row had in the flow,
  // last measured before it stuck, while the inset follows the row's stuck height.
  const flowHeight = useMeasuredHeight(headerRef, pinning && !stuck)
  const stuckHeight = useMeasuredHeight(headerRef, past)
  usePinnedInset(
    "top",
    past ? (stuckHeight ?? triedHeight) : (triedHeight ?? stuckHeight),
    pinning,
  )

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

/**
 * The header's stuck height, before it has ever stuck: `trying` has it drawn stuck and
 * measured before the browser paints, once its place has a width and at each new one.
 */
function useTriedHeight(
  placeRef: RefObject<HTMLElement | null>,
  headerRef: RefObject<HTMLElement | null>,
  active: boolean,
): { trying: boolean; triedHeight: number | undefined } {
  const [width, setWidth] = useState<number>()
  const [tried, setTried] = useState<{ width: number; height: number }>()
  useLayoutEffect(() => {
    const place = placeRef.current
    if (!active || !place) return
    const observer = new ResizeObserver(() => {
      setWidth(place.offsetWidth)
    })
    observer.observe(place)
    return () => {
      observer.disconnect()
    }
  }, [placeRef, active])

  const trying = active && width !== undefined && tried?.width !== width
  useLayoutEffect(() => {
    const header = headerRef.current
    if (trying && header) setTried({ width, height: header.offsetHeight })
  }, [headerRef, trying, width])
  return { trying, triedHeight: active ? tried?.height : undefined }
}
