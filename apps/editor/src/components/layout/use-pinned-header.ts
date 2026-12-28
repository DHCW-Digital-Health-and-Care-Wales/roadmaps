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
  useWatchedHeight,
} from "./pinning"

/** Fixed top-band positioning shared by pinned headers beside the shell navigation. */
export const STICKY_HEADER_FIXED_CLASSES =
  "fixed top-0 right-0 left-(--navigation-width) z-40"

/**
 * Shared pinning contract for a page header that sticks to the top of the viewport once
 * scrolled past: measures flow and stuck heights so nothing below jumps, keeps keyboard
 * focus clear of the stuck bar (`usePinnedInset`), and releases or forwards focus landing
 * on `LEFT_OUT` controls while stuck. Given `slimContent`, it sticks sooner, once its
 * stuck form is all that still shows: that is the words the stuck form's height goes by,
 * which is measured again when they change.
 */
export function usePinnedHeader(slimContent?: string) {
  const pinning = usePinning()
  const placeRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  // Last measured on trying the stuck form, or while stuck, when words may change it.
  const [stuckHeight, setStuckHeight] = useState<number>()
  const trying = useStuckTrial(
    placeRef,
    headerRef,
    pinning ? slimContent : undefined,
    setStuckHeight,
  )
  const past = useScrolledPast(
    placeRef,
    pinning,
    slimContent === undefined ? 0 : stuckHeight,
  )
  const stuck = past || trying
  // Two heights of the one row: its place keeps the height the row had in the flow,
  // last measured before it stuck, while the inset follows the row's stuck height.
  const flowHeight = useMeasuredHeight(headerRef, pinning && !stuck)
  useWatchedHeight(headerRef, past, setStuckHeight)
  usePinnedInset("top", stuckHeight, pinning)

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

/**
 * Whether the header is to be drawn stuck to learn that height before it sticks, given
 * to the stable `onHeight` before the browser paints: once its place has a width, and
 * again at each new width or `content`. Without `content`, it never is.
 */
function useStuckTrial(
  placeRef: RefObject<HTMLElement | null>,
  headerRef: RefObject<HTMLElement | null>,
  content: string | undefined,
  onHeight: (height: number) => void,
): boolean {
  const active = content !== undefined
  const [width, setWidth] = useState<number>()
  const [measuredFor, setMeasuredFor] = useState<string>()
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

  const measuring = `${String(width)} ${String(content)}`
  const trying = active && width !== undefined && measuredFor !== measuring
  useLayoutEffect(() => {
    const header = headerRef.current
    if (!trying || !header) return
    onHeight(header.offsetHeight)
    setMeasuredFor(measuring)
  }, [headerRef, trying, measuring, onHeight])
  return trying
}
