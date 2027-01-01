import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

import { focusPageTarget } from "@/components/layout/main-focus"
import { MAIN_ID } from "@/components/layout/main-landmark"
import { scrollBetweenBars } from "@/components/layout/scroll-between-bars"

import type { PageItem } from "./page-items"

export interface LinkedItemOptions {
  /** The item the page's address names; none at the roadmap's own address. */
  itemId: string | undefined
  /** The page's items (`usePageItems`). */
  pageItems: readonly PageItem[]
  /** The items are drawn. */
  drawn: boolean
  /** The reader is signed in, so that the page can read. */
  connected: boolean
  /** Reads the roadmap, its items and then the reader's private edits, as Refresh does. */
  readAfresh: () => Promise<void>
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

/** The page's focus is where opening it left it, not on a control the reader has gone to. */
function focusIsUntaken(): boolean {
  const active = document.activeElement
  return active === null || active === document.body || active.id === MAIN_ID
}

/**
 * Where the page's address leads on its roadmap (STY-315): the page scrolls to the item and
 * focuses it once, and marks it until an item is moved; without the item, it goes to its top,
 * where it says so. A reader already using the page stays where they are. A page that found
 * the item missing doesn't go to it later.
 *
 * What the page holds may be older than the address: it decides only once it has read the
 * roadmap again, starting over if the session ends meanwhile, or once items that couldn't be
 * read can be. For a page drawn afresh for each address.
 */
export function useLinkedItem({
  itemId,
  pageItems,
  drawn,
  connected,
  readAfresh,
  readFailed,
  returning,
  moved,
}: LinkedItemOptions): LinkedItem {
  const [outcome, setOutcome] = useState<
    "pending" | "reached" | "missing" | "dismissed"
  >(returning ? "reached" : "pending")
  const [replaced, setReplaced] = useState(false)
  const [answered, setAnswered] = useState(false)
  const [unread, setUnread] = useState(false)
  const itemRef = useRef<HTMLLIElement>(null)
  const stopRef = useRef<(() => void) | null>(null)

  const key =
    itemId === undefined
      ? undefined
      : pageItems.find(({ item }) => item.id === itemId)?.key
  const seeking = itemId !== undefined && outcome === "pending"
  const deciding = seeking && connected && answered && drawn
  const arriving = deciding && key !== undefined
  // Adjusting state while rendering, as React documents for state that follows props.
  if (moved && !replaced) setReplaced(true)
  if (deciding && !arriving && !readFailed) setOutcome("missing")
  // Set once the page's own read has failed to find it, until a later read succeeds.
  const unreadNow = readFailed && key === undefined && (answered || unread)
  if (unread !== unreadNow) setUnread(unreadNow)

  const read = useEffectEvent(readAfresh)
  useEffect(() => {
    if (!seeking || !connected || unread) return
    let current = true
    void read().then(() => {
      if (current) setAnswered(true)
    })
    return () => {
      current = false
      setAnswered(false)
    }
  }, [seeking, connected, unread])

  // Not a layout effect: the shell moves focus to a new page in an effect, unless claimed.
  useEffect(() => {
    const item = itemRef.current
    if (!arriving || !item) return
    if (focusIsUntaken()) {
      focusPageTarget(item)
      stopRef.current = scrollBetweenBars(item, "start")
    }
    setOutcome("reached")
  }, [arriving])
  // Going back to this address restores the reader's old place, out of sight of the notice.
  const absent = outcome === "missing"
  useEffect(() => {
    if (absent && focusIsUntaken()) {
      window.scrollTo({ top: 0, behavior: "instant" })
    }
  }, [absent])
  const marked = key !== undefined && !moved && !replaced
  // The scroll follows the pinned bars for a second, which must not outlive the mark.
  useEffect(
    () => () => {
      stopRef.current?.()
    },
    [marked],
  )

  return {
    link: marked ? { key, itemRef, arriving } : null,
    missing: absent && key === undefined && !readFailed,
    dismissMissing: () => {
      setOutcome("dismissed")
    },
  }
}

export interface UnconfirmedAbsenceOptions {
  /** The item's address; none at the roadmap's own. */
  address: string | undefined
  /** The list of roadmaps, as last read, lacks the one the address names. */
  absent: boolean
  readList: () => Promise<unknown>
}

/**
 * Whether an item's address is still to be checked against a list of roadmaps read since it
 * was opened, as the one held may be older than the roadmap it names (STY-315).
 */
export function useUnconfirmedAbsence({
  address,
  absent,
  readList,
}: UnconfirmedAbsenceOptions): boolean {
  const [confirmed, setConfirmed] = useState<string>()
  const unconfirmed = absent && address !== undefined && confirmed !== address
  const read = useEffectEvent(readList)
  useEffect(() => {
    if (!unconfirmed) return
    let current = true
    void read().then(() => {
      if (current) setConfirmed(address)
    })
    return () => {
      current = false
    }
  }, [unconfirmed, address])
  return unconfirmed
}
