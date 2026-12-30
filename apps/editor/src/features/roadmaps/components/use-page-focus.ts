import { type FocusEvent, type RefObject, useLayoutEffect, useRef } from "react"

import type { ReviewTabs } from "./review-tabs"

export interface PageFocusProps {
  /** For the tabs' own element, wherever they are drawn. */
  listRef: RefObject<HTMLDivElement | null>
  onFocus: (event: FocusEvent) => void
  onBlur: (event: FocusEvent) => void
}

/**
 * Keeps focus on what chooses the page as it moves between the paper, the strip and the
 * reading bar's menu: on the same tab, or on the menu.
 */
export function usePageFocus(
  onStrip: boolean,
  inBar: boolean,
  controlRef: ReviewTabs["controlRef"] | undefined,
): PageFocusProps {
  const listRef = useRef<HTMLDivElement>(null)
  /** The page whose tab has focus. */
  const focusedRef = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (focusedRef.current === null) return
    const next = inBar
      ? controlRef?.current
      : listRef.current?.querySelector<HTMLElement>(
          `[data-page="${focusedRef.current}"]`,
        )
    next?.focus({ preventScroll: true })
    // A tab that left the strip never said it lost focus, and the reader moves on from the
    // menu unseen from here.
    if (inBar) focusedRef.current = null
  }, [onStrip, inBar, controlRef])
  useLayoutEffect(
    () => () => {
      // Hidden with its page, a tab loses focus without a word.
      focusedRef.current = null
    },
    [],
  )
  return {
    listRef,
    onFocus: ({ target }) => {
      focusedRef.current = target.getAttribute("data-page")
    },
    // React says nothing of what it removes, and a window that loses focus gives it back.
    onBlur: ({ target }) => {
      if (document.activeElement !== target) focusedRef.current = null
    },
  }
}
