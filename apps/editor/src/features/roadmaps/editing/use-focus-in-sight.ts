import { type RefObject, useRef } from "react"

/**
 * Starts a confirmation's focus on Cancel, or on its heading where the confirmation is too
 * long for the screen to show Cancel from its top: focusing Cancel there would scroll past
 * what the confirmation says (STY-304 D3). A notice that comes or goes as it opens changes
 * which of them that is, so focus follows it until the person moves it or scrolls.
 */
export function useFocusInSight(
  headingRef: RefObject<HTMLElement | null>,
  cancelRef: RefObject<HTMLElement | null>,
) {
  const popupRef = useRef<HTMLElement>(null)

  const focusInSight = () => {
    const popup = popupRef.current
    const cancel = cancelRef.current
    if (!popup || !cancel) return
    const cut =
      cancel.getBoundingClientRect().bottom >
      popup.getBoundingClientRect().bottom
    const target = cut ? headingRef.current : cancel
    if (target !== document.activeElement)
      target?.focus({ preventScroll: true })
  }

  /** The popup's `ref`. */
  const watch = (popup: HTMLElement | null) => {
    popupRef.current = popup
    if (!popup || typeof ResizeObserver === "undefined") return
    const sizes = new ResizeObserver(() => {
      const focused = document.activeElement
      const unmoved =
        focused === cancelRef.current || focused === headingRef.current
      if (unmoved && popup.scrollTop === 0) focusInSight()
    })
    // At its greatest height, the popup keeps its size as its parts grow.
    for (const box of [popup, ...popup.children]) sizes.observe(box)
    return () => {
      popupRef.current = null
      sizes.disconnect()
    }
  }

  /** Focuses at once: Base UI would a frame later, scrolling to what a notice has moved. */
  const initialFocus = () => {
    focusInSight()
    return false
  }

  return { watch, initialFocus }
}
