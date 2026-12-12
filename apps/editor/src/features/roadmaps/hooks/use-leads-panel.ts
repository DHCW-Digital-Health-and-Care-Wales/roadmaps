import { useRef, useState } from "react"

/**
 * Whether the `Assigned leads` panel is open, and where focus goes as it closes: to the
 * control that opened it ("Manage leads" or More), or nowhere when it hands over to the
 * roadmap dialog, which returns focus there itself (D10), or to the notice that the
 * person left (D7). It closes, and stays closed,
 * once the person may no longer manage the leads, as when the API stops telling them who
 * may be assigned (D9).
 */
export function useLeadsPanel(canManageLeads: boolean) {
  const [open, setOpen] = useState(false)
  const openerRef = useRef<HTMLElement | null>(null)
  const handingOffRef = useRef(false)
  if (open && !canManageLeads) setOpen(false)
  return {
    shown: open && canManageLeads,
    open: (from: HTMLElement | null) => {
      openerRef.current = from
      handingOffRef.current = false
      setOpen(true)
    },
    close: () => {
      setOpen(false)
    },
    /**
     * Closes the panel for what takes focus next (the roadmap dialog, or the notice that
     * the person left), returning the control that opened it.
     */
    handOff: () => {
      handingOffRef.current = true
      setOpen(false)
      return openerRef.current
    },
    finalFocus: (): HTMLElement | boolean => {
      if (handingOffRef.current) return false
      const opener = openerRef.current
      return opener?.isConnected ? opener : true
    },
  }
}
