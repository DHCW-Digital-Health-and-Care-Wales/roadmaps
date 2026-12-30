import {
  type RefCallback,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react"

export interface FocusHandOff {
  /** What holds the control that takes focus: its first button. It stays on the page. */
  takerRef: RefObject<HTMLSpanElement | null>
  /**
   * The menu a holder's button opens, while it is open: it is drawn outside the holder.
   */
  menuRef: RefObject<HTMLDivElement | null>
  /** For each holder of controls that can go: focus inside one going goes to the taker. */
  holderRef: RefCallback<HTMLElement>
}

/**
 * Keeps keyboard focus on a group of controls as some of them leave the page, by
 * themselves or with others in their place, as `StickyHeader` keeps it on a control that
 * stays: focus on one that goes, or in the menu it had open, moves to the group's taker
 * before the page is drawn, never to the top of the page. A menu left open keeps focus.
 * Where `copyRef` holds the same control, by its words, focus goes to that one instead.
 */
export function useFocusHandOff(
  copyRef?: RefObject<HTMLElement | null>,
): FocusHandOff {
  const takerRef = useRef<HTMLSpanElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const lastFocusedRef = useRef<Element | null>(null)

  // After each change to the group: a holder says what it held as it goes, so what is
  // still on the page only moved, or its holder was drawn again.
  useLayoutEffect(() => {
    const lastFocused = lastFocusedRef.current
    lastFocusedRef.current = null
    if (menuRef.current) {
      // Open still, it may have lost the item that had focus: not every browser says so.
      if (document.activeElement === document.body) {
        menuRef.current.focus({ preventScroll: true })
      }
      return
    }
    if (!lastFocused || lastFocused.isConnected) return
    const same = Array.from(
      copyRef?.current?.querySelectorAll("button") ?? [],
    ).find((button) => button.textContent === lastFocused.textContent)
    const taker = same ?? takerRef.current?.querySelector("button")
    taker?.focus({ preventScroll: true })
  })

  return {
    takerRef,
    menuRef,
    holderRef: (holder) => {
      if (!holder) return
      return () => {
        const focused = document.activeElement
        if (holder.contains(focused) || menuRef.current?.contains(focused)) {
          lastFocusedRef.current = focused
        }
      }
    },
  }
}
