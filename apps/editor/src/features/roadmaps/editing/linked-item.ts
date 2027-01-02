import { useEffect, useEffectEvent, useState } from "react"

import {
  type LinkedTarget,
  type LinkedTargetOptions,
  useLinkedTarget,
} from "@/components/layout/linked-target"

import type { PageItem } from "./page-items"

export interface LinkedItemOptions extends Omit<
  LinkedTargetOptions,
  "named" | "key" | "displaced"
> {
  /** The item the page's address names; none at the roadmap's own address. */
  itemId: string | undefined
  /** The page's items (`usePageItems`). */
  pageItems: readonly PageItem[]
  /** An item carries the moved mark, which takes the place of this one. */
  moved: boolean
}

/**
 * Where the page's address leads on its roadmap (STY-315): `useLinkedTarget`'s, with the
 * item's card key (`PageItem.key`) for its key, until an item is moved. A compact row opens as
 * the page goes to it.
 */
export function useLinkedItem({
  itemId,
  pageItems,
  moved,
  ...options
}: LinkedItemOptions): LinkedTarget {
  return useLinkedTarget({
    ...options,
    named: itemId !== undefined,
    key:
      itemId === undefined
        ? undefined
        : pageItems.find(({ item }) => item.id === itemId)?.key,
    displaced: moved,
  })
}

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
