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
  const { trying, triedHeight } = useTriedHeight(
    placeRef,
    headerRef,
    pinning ? slimContent : undefined,
  )
  const past = useScrolledPast(placeRef, pinning, triedHeight)
  const stuck = past || trying
  // Two heights of the one row: its place keeps the height the row had in the flow,
  // last measured before it stuck, while the inset follows the row's stuck height.
  const flowHeight = useMeasuredHeight(headerRef, pinning && !stuck)
  const stuckHeight = useMeasuredHeight(headerRef, past)
  // While stuck it is watched, so it follows words that change; otherwise the height last
  // tried on goes first, as the one it last stuck at may be of another width or words.
  usePinnedInset(
    "top",
    past ? (stuckHeight ?? triedHeight) : (triedHeight ?? stuckHeight),
    pinning,
  )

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
 * The header's stuck height, before it has ever stuck: `trying` has it drawn stuck and
 * measured before the browser paints, once its place has a width, and again at each new
 * width or `content`. Without `content`, it is never tried.
 */
function useTriedHeight(
  placeRef: RefObject<HTMLElement | null>,
  headerRef: RefObject<HTMLElement | null>,
  content: string | undefined,
): { trying: boolean; triedHeight: number | undefined } {
  const active = content !== undefined
  const [width, setWidth] = useState<number>()
  const [tried, setTried] = useState<{ as: string; height: number }>()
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

  const as = `${String(width)} ${String(content)}`
  const trying = active && width !== undefined && tried?.as !== as
  useLayoutEffect(() => {
    const header = headerRef.current
    if (trying && header) setTried({ as, height: header.offsetHeight })
  }, [headerRef, trying, as])
  return { trying, triedHeight: active ? tried?.height : undefined }
}
