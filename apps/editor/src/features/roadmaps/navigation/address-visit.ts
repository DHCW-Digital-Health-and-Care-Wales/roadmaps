import { useLocation, useMatch } from "@tanstack/react-router"
import { useState } from "react"

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** When a link that asks for what it names afresh was followed (`freshVisit`). */
    visitAt?: number
  }
}

/**
 * The history state of a link that goes to the item or person it names even from that same
 * address, or to an item from a saved version opened there (STY-323 S2, STY-327 S1), where the
 * address alone would change nothing or go back to where the reader was. Going back to the
 * page is no new visit.
 */
export const freshVisit = () => ({ visitAt: Date.now() })

/**
 * Tells this visit to the address of an item or a person from another, for the page at it:
 * `undefined` where the address names none. A page on its way out stays the visit it was.
 */
export function useAddressVisit(namedId: string | undefined) {
  const page = useMatch({
    strict: false,
    select: ({ pathname }) => pathname,
  })
  const at = useLocation({
    select: ({ pathname, state }) =>
      pathname === page ? (state.visitAt ?? 0) : null,
  })
  const [visitAt, setVisitAt] = useState(at ?? 0)
  if (at !== null && at !== visitAt) setVisitAt(at)
  return namedId && `${namedId}/${String(at ?? visitAt)}`
}
