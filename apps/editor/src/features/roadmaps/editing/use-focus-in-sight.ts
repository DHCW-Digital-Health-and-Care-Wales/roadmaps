import { type RefObject, useRef } from "react"

/**
 * Starts a confirmation's focus on Cancel, or on its heading where the confirmation is too
 * long for the screen to show Cancel from its top: focusing Cancel there would scroll past
 * what the confirmation says (STY-304 D3). A warning that arrives later, or a window made
 * smaller, can push Cancel out of sight too, so focus still on it goes to the heading then,
 * unless the person has scrolled.
 */
export function useFocusInSight(
  headingRef: RefObject<HTMLElement | null>,
  cancelRef: RefObject<HTMLElement | null>,
) {
  const popupRef = useRef<HTMLElement>(null)

  const inSight = () => {
    const popup = popupRef.current
    const cancel = cancelRef.current
    if (!popup || !cancel) return cancel
    return cancel.getBoundingClientRect().bottom >
      popup.getBoundingClientRect().bottom
      ? headingRef.current
      : cancel
  }

  /** The popup's `ref`. */
  const watch = (popup: HTMLElement | null) => {
    popupRef.current = popup
    if (!popup || typeof ResizeObserver === "undefined") return
    const sizes = new ResizeObserver(() => {
      if (popup.scrollTop === 0 && document.activeElement === cancelRef.current)
        inSight()?.focus({ preventScroll: true })
    })
    // At its greatest height, the popup keeps its size as its parts grow.
    for (const box of [popup, ...popup.children]) sizes.observe(box)
    return () => {
      sizes.disconnect()
    }
  }

  return { watch, initialFocus: inSight }
}
