import { useEffect, useEffectEvent, useState } from "react"

export interface UnconfirmedAbsenceOptions {
  /** The list of roadmaps, as last read, lacks the one an item's address names. */
  absent: boolean
  readList: () => Promise<unknown>
}

/**
 * Whether an item's address is still to be checked against a list of roadmaps read since it
 * was opened, as the one held may be older than the roadmap it names (STY-315). For a page
 * drawn afresh for each address.
 */
export function useUnconfirmedAbsence({
  absent,
  readList,
}: UnconfirmedAbsenceOptions): boolean {
  const [confirmed, setConfirmed] = useState(false)
  const unconfirmed = absent && !confirmed
  const read = useEffectEvent(readList)
  useEffect(() => {
    if (!unconfirmed) return
    let current = true
    void read().then(() => {
      if (current) setConfirmed(true)
    })
    return () => {
      current = false
    }
  }, [unconfirmed])
  return unconfirmed
}
