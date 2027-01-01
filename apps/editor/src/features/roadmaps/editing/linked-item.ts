import { type RefObject, useEffect, useRef, useState } from "react"

import { focusPageTarget } from "@/components/layout/main-focus"
import { scrollBetweenBars } from "@/components/layout/scroll-between-bars"

import type { PageItem } from "./page-items"

export interface LinkedItemOptions {
  /** The item the page's address names; none at the roadmap's own address. */
  itemId: string | undefined
  /** The page's items (`usePageItems`). */
  pageItems: readonly PageItem[]
  /** The items are drawn, fresh and with the reader's private edits: where they will stay. */
  settled: boolean
  /** The last read of the items failed, so one that is missing may only be unread. */
  readFailed: boolean
  /** The reader is back from a saved version, which puts them back where they were. */
  returning: boolean
  /** An item carries the moved mark, which takes the place of this one. */
  moved: boolean
}

/** The item marked as the one the page's address names, for the item to draw. */
export interface ItemLink {
  /** Its card key (`PageItem.key`). */
  readonly key: string
  /** For its card or row, which takes focus as the page goes to it. */
  readonly itemRef: RefObject<HTMLLIElement | null>
  /** The page is going to it: a compact row opens. */
  readonly arriving: boolean
}

export interface LinkedItem {
  readonly link: ItemLink | null
  /** The roadmap has no such item. */
  readonly missing: boolean
  readonly dismissMissing: () => void
}

/**
 * Where the page's address leads on its roadmap (STY-315): the page scrolls to the item and
 * focuses it once, and marks it until an item is moved. A page that found the item missing
 * doesn't go to it later, when the reader may be elsewhere. For a page drawn afresh for each
 * address.
 */
export function useLinkedItem({
  itemId,
  pageItems,
  settled,
  readFailed,
  returning,
  moved,
}: LinkedItemOptions): LinkedItem {
  const [outcome, setOutcome] = useState<
    "pending" | "reached" | "missing" | "dismissed"
  >(returning ? "reached" : "pending")
  const [replaced, setReplaced] = useState(false)
  const itemRef = useRef<HTMLLIElement>(null)
  const stopRef = useRef<(() => void) | null>(null)

  const key =
    itemId === undefined
      ? undefined
      : pageItems.find(({ item }) => item.id === itemId)?.key
  const deciding = itemId !== undefined && settled && outcome === "pending"
  const arriving = deciding && key !== undefined
  // Adjusting state while rendering, as React documents for state that follows props.
  if (moved && !replaced) setReplaced(true)
  if (deciding && !arriving && !readFailed) setOutcome("missing")

  // Not a layout effect: the shell moves focus to a new page in an effect, unless claimed.
  useEffect(() => {
    const item = itemRef.current
    if (!arriving || !item) return
    focusPageTarget(item)
    stopRef.current = scrollBetweenBars(item, "nearest")
    setOutcome("reached")
  }, [arriving])
  const marked = key !== undefined && !moved && !replaced
  useEffect(
    () => () => {
      stopRef.current?.()
    },
    [marked],
  )

  return {
    link: marked ? { key, itemRef, arriving } : null,
    missing: outcome === "missing" && key === undefined,
    dismissMissing: () => {
      setOutcome("dismissed")
    },
  }
}
