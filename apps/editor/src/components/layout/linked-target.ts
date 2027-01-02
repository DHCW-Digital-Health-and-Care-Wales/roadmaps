import {
  type RefCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

import { focusIsUntaken, focusPageTarget } from "./main-focus"
import { scrollBetweenBars } from "./scroll-between-bars"

export interface LinkedTargetOptions {
  /** The page's address names something on it. */
  named: boolean
  /** The page's own key for what the address names, as it holds it; none without it. */
  key: string | undefined
  /** Everything that says where it is on the page is drawn. */
  drawn: boolean
  /** The reader is signed in, so that the page can read. */
  connected: boolean
  /** Reads again what says whether the page has it. */
  readAfresh: () => Promise<unknown>
  /** The last of those reads failed, so what is missing may only be unread. */
  readFailed: boolean
  /** The reader is back where they were on the page, so it doesn't go there again. */
  returning?: boolean
  /** Another mark on the page takes the place of this one, for good. */
  displaced?: boolean
}

/** What the page's address names, marked so, for the page to draw. */
export interface TargetLink {
  readonly key: string
  /** For its row or card, which takes focus as the page goes to it. */
  readonly ref: RefCallback<HTMLElement>
  /** The page is going to it. */
  readonly arriving: boolean
}

export interface LinkedTarget {
  readonly link: TargetLink | null
  /** The page has nothing that the address names. */
  readonly missing: boolean
  /**
   * It has gone to it, or said that it is missing, until the reader dismissed that or it came
   * back: the page goes nowhere more.
   */
  readonly settled: boolean
  readonly dismissMissing: () => void
}

/** The look of a row or card that takes focus: its margin keeps the ring clear of the bars. */
export const LINKED_TARGET_CLASSES =
  "scroll-m-4 outline-none focus-visible:focus-ring"

/**
 * Where a page's address leads on it, such as an item (STY-315) or a person (STY-327): the
 * page scrolls there and focuses it once, and marks it; without it, the page goes to its top,
 * where it says so. A reader already using the page stays where they are. A page that found it
 * missing doesn't go to it later.
 *
 * What the page holds may be older than the address: it decides only once it has read again,
 * starting over if the session ends meanwhile, or once what couldn't be read can be. For a page
 * drawn afresh for each visit (`useAddressVisit`).
 */
export function useLinkedTarget({
  named,
  key,
  drawn,
  connected,
  readAfresh,
  readFailed,
  returning = false,
  displaced = false,
}: LinkedTargetOptions): LinkedTarget {
  const [outcome, setOutcome] = useState<
    "pending" | "reached" | "missing" | "dismissed"
  >(returning ? "reached" : "pending")
  const [replaced, setReplaced] = useState(false)
  const [answered, setAnswered] = useState(false)
  const [unread, setUnread] = useState(false)
  const targetRef = useRef<HTMLElement>(null)
  const stopRef = useRef<(() => void) | null>(null)

  const seeking = named && outcome === "pending"
  const deciding = seeking && connected && answered && drawn
  const arriving = deciding && key !== undefined
  // Adjusting state while rendering, as React documents for state that follows props.
  if (displaced && !replaced) setReplaced(true)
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
    const target = targetRef.current
    if (!arriving || !target) return
    if (focusIsUntaken()) {
      focusPageTarget(target)
      stopRef.current = scrollBetweenBars(target, "start")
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
  const marked = key !== undefined && !displaced && !replaced
  // The scroll follows the pinned bars for a second, which must not outlive the mark.
  useEffect(
    () => () => {
      stopRef.current?.()
    },
    [marked],
  )
  const ref = (element: HTMLElement | null) => {
    targetRef.current = element
  }

  return {
    link: marked ? { key, ref, arriving } : null,
    missing: absent && key === undefined && !readFailed,
    settled:
      outcome === "reached" ||
      outcome === "dismissed" ||
      (absent && key !== undefined),
    dismissMissing: () => {
      setOutcome("dismissed")
    },
  }
}
