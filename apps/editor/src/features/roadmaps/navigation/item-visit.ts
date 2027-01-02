import { useLocation, useMatch } from "@tanstack/react-router"
import { useState } from "react"

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** When a link that asks for its item afresh was followed (`freshItemVisit`). */
    itemVisitAt?: number
  }
}

/**
 * The history state of a link that goes to its item even from that item's own address, or
 * from a saved version opened there (STY-323 S2), where the address alone would change
 * nothing or go back to where the reader was. Going back to the page is no new visit.
 */
export const freshItemVisit = () => ({ itemVisitAt: Date.now() })

/**
 * Tells this visit to an item's address from another, for the page at it: `undefined` at a
 * roadmap's own address. A page on its way out stays the visit it was.
 */
export function useItemVisit(itemId: string | undefined): string | undefined {
  const page = useMatch({
    strict: false,
    select: ({ pathname }) => pathname,
  })
  const at = useLocation({
    select: ({ pathname, state }) =>
      pathname === page ? (state.itemVisitAt ?? 0) : null,
  })
  const [visitAt, setVisitAt] = useState(at ?? 0)
  if (at !== null && at !== visitAt) setVisitAt(at)
  return itemId && `${itemId}/${String(at ?? visitAt)}`
}
