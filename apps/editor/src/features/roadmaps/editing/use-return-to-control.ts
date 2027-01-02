import { type RefObject, useEffect, useRef } from "react"

import { focusIsUntaken, focusPageTarget } from "@/components/layout/main-focus"
import { scrollBetweenBars } from "@/components/layout/scroll-between-bars"

interface ReturnToControlOptions {
  /** The `id` of the control to go back to, while the reader is to be taken to it. */
  readonly soughtIdRef: RefObject<string | null>
  /** Where the page will scroll to once its items are drawn: none once it has. */
  readonly pendingScrollYRef: RefObject<number | null>
  /** The items are drawn, so a control not on the page has gone. */
  readonly contentReady: boolean
  readonly headingRef: RefObject<HTMLHeadingElement | null>
}

/**
 * Gives focus back to the control with the `id` sought, as soon as the page has it: a page
 * whose items can't be read may have it all the same. The items are read again meanwhile, so
 * the control may be drawn anew elsewhere or go: focus follows it, or goes to the heading, at
 * the top. It ends, and leaves the page where it is, once the reader scrolls or their focus
 * goes to anything else (STY-316).
 */
export function useReturnToControl({
  soughtIdRef,
  pendingScrollYRef,
  contentReady,
  headingRef,
}: ReturnToControlOptions) {
  const controlRef = useRef<HTMLElement>(null)
  const stopScrollRef = useRef<(() => void) | null>(null)

  /** Keeps the control clear of the pinned bars, which settle after the page has scrolled. */
  const keepInView = () => {
    if (!controlRef.current) return
    stopScrollRef.current?.()
    stopScrollRef.current = scrollBetweenBars(controlRef.current, "nearest")
  }

  // On every commit, as any may draw the control or take it away.
  useEffect(() => {
    const id = soughtIdRef.current
    if (id === null || controlRef.current?.isConnected) return
    if (!focusIsUntaken()) {
      // The reader has gone on to something else, so the page stays where it is too.
      soughtIdRef.current = null
      pendingScrollYRef.current = null
      return
    }
    const scrolled = pendingScrollYRef.current === null
    const control = document.getElementById(id)
    if (control) {
      controlRef.current = control
      focusPageTarget(control)
      if (scrolled) keepInView()
      return
    }
    if (!contentReady) return
    soughtIdRef.current = null
    controlRef.current = null
    stopScrollRef.current?.()
    focusPageTarget(headingRef.current)
    if (scrolled) window.scrollTo({ top: 0, behavior: "instant" })
    else pendingScrollYRef.current = 0
  })

  useEffect(() => {
    const end = () => {
      if (soughtIdRef.current === null) return
      soughtIdRef.current = null
      controlRef.current = null
      pendingScrollYRef.current = null
      stopScrollRef.current?.()
    }
    const endOnceTaken = () => {
      if (focusIsUntaken() || document.activeElement === controlRef.current) {
        return
      }
      end()
    }
    document.addEventListener("focusin", endOnceTaken)
    window.addEventListener("wheel", end, { passive: true })
    window.addEventListener("touchmove", end, { passive: true })
    return () => {
      document.removeEventListener("focusin", endOnceTaken)
      window.removeEventListener("wheel", end)
      window.removeEventListener("touchmove", end)
      stopScrollRef.current?.()
    }
  }, [soughtIdRef, pendingScrollYRef])

  return { controlRef, keepInView }
}
