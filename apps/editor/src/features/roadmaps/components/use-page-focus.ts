import { type FocusEvent, type RefObject, useLayoutEffect, useRef } from "react"

import { focusPageControl, type ReviewTabs } from "./review-tabs"

/** For the tabs' own element, wherever they are drawn. */
export interface PageTabsFocusProps {
  listRef: RefObject<HTMLDivElement | null>
  onFocus: (event: FocusEvent) => void
  onBlur: (event: FocusEvent) => void
}

/**
 * Keeps focus on what chooses the page as it moves between the paper, the strip (`onStrip`)
 * and the reading bar's menu (`inBar`): on the same tab, or on the menu. The menu gives it
 * back only to the strip. As the reader scrolls up to the paper's tabs it stays where it is.
 * The page moves to show a tab only where the strip no longer takes them (`stripTakesTabs`):
 * otherwise the reader's own scrolling is bringing them back.
 */
export function usePageFocus(
  {
    stripTakesTabs,
    onStrip,
    inBar,
  }: { stripTakesTabs: boolean; onStrip: boolean; inBar: boolean },
  controlRef: ReviewTabs["controlRef"] | undefined,
): {
  tabsProps: PageTabsFocusProps
  /** For what holds the reading bar. */
  onContentBlur: (event: FocusEvent) => void
} {
  const listRef = useRef<HTMLDivElement>(null)
  /** The page whose tab has focus, or had it before the menu. */
  const focusedRef = useRef<string | null>(null)
  /** The menu's button, from when a tab gives it focus until the reader moves on. */
  const menuRef = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const page = focusedRef.current
    if (page === null) return
    if (inBar) {
      const menu = controlRef?.current
      if (!menu || menu === menuRef.current) return
      focusPageControl(menu)
      // After the tab, if it is still there, has said that it lost focus.
      focusedRef.current = page
      menuRef.current = menu
      return
    }
    const fromMenu = menuRef.current !== null
    menuRef.current = null
    if (fromMenu && !onStrip) {
      focusedRef.current = null
      return
    }
    const tab = listRef.current?.querySelector<HTMLElement>(
      `[data-page="${page}"]`,
    )
    if (stripTakesTabs) tab?.focus({ preventScroll: true })
    else focusPageControl(tab)
  }, [stripTakesTabs, onStrip, inBar, controlRef])
  useLayoutEffect(
    () => () => {
      // Hidden with its page, a tab loses focus without a word.
      focusedRef.current = null
      menuRef.current = null
    },
    [],
  )
  // React says nothing of what it removes, and a window that loses focus gives it back.
  const movedOnFrom = (target: Element) => document.activeElement !== target
  return {
    tabsProps: {
      listRef,
      onFocus: ({ target }) => {
        focusedRef.current = target.getAttribute("data-page")
      },
      onBlur: ({ target }) => {
        if (movedOnFrom(target)) focusedRef.current = null
      },
    },
    onContentBlur: ({ target }) => {
      if (target !== menuRef.current || !movedOnFrom(target)) return
      focusedRef.current = null
      menuRef.current = null
    },
  }
}
