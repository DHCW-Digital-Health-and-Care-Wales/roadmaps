import { type FocusEvent, useEffect, useLayoutEffect, useRef } from "react"

/**
 * Keeps the keyboard's place on content drawn afresh for another `layout`, as when a
 * window made narrower or zoomed in changes it (STY-280 S6): what had focus is found
 * again by its `id`, or else the change it was in is, by the id `changeHolding` gives.
 */
export function useFocusAcrossLayouts(
  layout: string,
  top: number,
  changeHolding: (element: Element) => string | undefined,
) {
  const idsRef = useRef<readonly string[]>([])
  /** What has focus while any of it shows under the pinned bars, `top` down the window. */
  const inViewRef = useRef<Element | null>(null)
  useLayoutEffect(() => {
    // Focus on something still there, or that has moved on, is left alone.
    if (document.activeElement !== document.body) return
    const found = idsRef.current.flatMap(
      (id) => document.getElementById(id) ?? [],
    )[0]
    if (!found) return
    const wasInView = inViewRef.current !== null
    found.focus({ preventScroll: true })
    inViewRef.current = wasInView ? found : null
  }, [layout])
  useEffect(() => {
    const look = () => {
      if (idsRef.current.length === 0) return
      const focused = document.activeElement
      const box = focused?.getBoundingClientRect()
      const { clientHeight } = document.documentElement
      inViewRef.current =
        box && box.bottom > top && box.top < clientHeight ? focused : null
    }
    window.addEventListener("scroll", look, { passive: true })
    return () => {
      window.removeEventListener("scroll", look)
    }
  }, [top])
  return {
    inViewRef,
    /** What each element that holds the content takes. */
    contentProps: {
      onFocus: ({ target }: FocusEvent<HTMLElement>) => {
        idsRef.current = [target.id, changeHolding(target) ?? ""]
        inViewRef.current = target
      },
      // React says nothing of what it removes, so this is the reader moving on.
      onBlur: ({ target }: FocusEvent<HTMLElement>) => {
        // A window that loses focus gives it back to what had it.
        if (document.activeElement === target) return
        idsRef.current = []
        inViewRef.current = null
      },
    },
  }
}
