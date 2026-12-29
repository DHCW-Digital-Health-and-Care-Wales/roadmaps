import { useRef } from "react"

/**
 * Where focus goes as a panel closes: back to what opened it, unless it leads elsewhere.
 * An opener drawn again since, in another layout, is found by its `id`.
 */
export function usePanelReturnFocus() {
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
      return (opener && document.getElementById(opener.id)) ?? true
    },
  }
}
