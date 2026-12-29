import { type FocusEvent, useLayoutEffect, useRef } from "react"

/**
 * Keeps the keyboard's place on a part of the page drawn afresh for another `layout`, as
 * when a window made narrower or zoomed in changes it (STY-280 S6): what had focus is
 * found again by its `id`, or else the change it was in is.
 */
export function useKeepFocus(layout: string) {
  const idsRef = useRef<readonly string[]>([])
  useLayoutEffect(() => {
    // Focus on something still there, or that has moved on, is left alone.
    if (document.activeElement !== document.body) return
    const found = idsRef.current.flatMap(
      (id) => document.getElementById(id) ?? [],
    )
    found[0]?.focus({ preventScroll: true })
  }, [layout])
  return {
    onFocus: ({ target }: FocusEvent<HTMLElement>) => {
      const change = target.closest('[id][tabindex="-1"]')
      idsRef.current = [target.id, change?.id ?? ""]
    },
    // React says nothing of what it removes, so this is the reader moving on.
    onBlur: ({ target }: FocusEvent<HTMLElement>) => {
      // A window that loses focus gives it back to what had it.
      if (document.activeElement !== target) idsRef.current = []
    },
  }
}
