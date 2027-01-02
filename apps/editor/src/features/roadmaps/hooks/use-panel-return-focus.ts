import { type RefObject, useRef } from "react"

interface PanelReturnFocusOptions {
  /** What opens the panel now, where the opener may have been drawn again since. */
  readonly standInRef?: RefObject<HTMLElement | null> | undefined
  /** Where focus goes once what opened the panel has gone for good. */
  readonly goneRef?: RefObject<HTMLElement | null> | undefined
}

/**
 * Where focus goes as a panel closes: back to what opened it, unless it leads elsewhere.
 * An opener drawn again since, in another layout, is found by its `id`, or is what
 * `standInRef` holds.
 */
export function usePanelReturnFocus({
  standInRef,
  goneRef,
}: PanelReturnFocusOptions = {}) {
  const openerRef = useRef<HTMLElement | null>(null)
  const leavingRef = useRef(false)
  return {
    openedFrom: (opener: HTMLElement | null) => {
      openerRef.current = opener
      leavingRef.current = false
    },
    /** The panel closes for another page, which takes focus itself. */
    leaving: () => {
      leavingRef.current = true
    },
    finalFocus: (): HTMLElement | boolean => {
      if (leavingRef.current) return false
      const opener = openerRef.current
      if (opener?.isConnected) return opener
      return (
        standInRef?.current ??
        (opener && document.getElementById(opener.id)) ??
        goneRef?.current ??
        true
      )
    },
  }
}
