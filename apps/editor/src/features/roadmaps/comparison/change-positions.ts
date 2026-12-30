import type { VersionChange } from "@/domain/roadmap/compare-versions"

/** In pixels: more than a layout's rounding, less than a scroll by the reader. */
export const LEEWAY = 2

/** Between what has focus and the window's foot, in pixels: room for its ring. */
const FOCUS_ROOM = 12

/** The least of the reader's change left in view to show what has focus, in pixels. */
const CHANGE_ROOM = 48

/** The DOM id of where a change starts on a comparison's page, one for each change. */
export function changeTargetId(change: VersionChange): string {
  switch (change.kind) {
    case "product-details":
      return "change-product-details"
    case "order":
      return `change-order-${change.placement}`
    case "changed":
      return `change-item-${change.after.id}`
    default:
      return `change-item-${change.item.id}`
  }
}

/**
 * How far down the page scrolls to rest a change's start clear of the pinned header, or to
 * its end where that is short of it.
 */
export function restWithinReach(target: Element, top: number): number {
  return reachable(restOf(target, top))
}

function restOf(target: Element, top: number): number {
  const { scrollMarginTop } = getComputedStyle(target)
  return (
    window.scrollY +
    target.getBoundingClientRect().top -
    top -
    (Number.parseFloat(scrollMarginTop) || 0)
  )
}

/** `rest`, or as far down as the page scrolls where that is short of it. */
function reachable(rest: number): number {
  return Math.min(rest, endOfPage())
}

/** How far down the page scrolls. */
function endOfPage(): number {
  const { scrollHeight, clientHeight } = document.documentElement
  // Unlike `clientHeight`, `innerHeight` grows as a phone's browser puts its bars away.
  return Math.max(0, scrollHeight - Math.max(clientHeight, window.innerHeight))
}

/**
 * Puts a change's start under the pinned header at once, or a little above it to show
 * `focused` too. Returns where its start rests there, and where the page was put.
 */
export function keepInView(
  target: Element,
  top: number,
  focused: Element | null,
): { rest: number; to: number } {
  const rest = restWithinReach(target, top)
  const to = reachable(rest + furtherToShow(focused, target, rest))
  window.scrollTo({ top: to, behavior: "instant" })
  return { rest, to }
}

/**
 * How much further down than `rest`, where `target` starts under the pinned header, the
 * page scrolls to show `focused` too: not at all where the two don't both fit, as the
 * change the reader is at is the one counted.
 */
function furtherToShow(
  focused: Element | null,
  target: Element,
  rest: number,
): number {
  if (!focused || focused === target) return 0
  const foot = focused.getBoundingClientRect().bottom + window.scrollY - rest
  const further = foot + FOCUS_ROOM - document.documentElement.clientHeight
  const spare = target.getBoundingClientRect().height - CHANGE_ROOM
  return further > 0 && further <= spare ? further : 0
}

/** How the page last drew a change, in what room. */
export interface Drawn {
  readonly width: number
  /** The window's height, which a change can end up below. */
  readonly height: number
  /** Whether any of it shows, between the pinned header and the window's foot. */
  readonly shown: boolean
}

/** How a change is drawn, or above the first (`null`) the page, which always shows. */
export function drawnAs(id: string | null, top: number): Drawn {
  const { clientWidth, clientHeight: height } = document.documentElement
  const target = id === null ? null : document.getElementById(id)
  if (!target) return { width: clientWidth, height, shown: true }
  const box = target.getBoundingClientRect()
  return {
    width: box.width,
    height,
    shown: box.bottom > top && box.top < height,
  }
}

/**
 * The id of the change the reader is at, who was at `from`: the last of `changes` to have
 * reached the pinned header, if any has, or the last of all once they scroll to the end of
 * the page with it in view, where it may never reach the header (STY-307 S6). They do that
 * only by `goingDown`, not as the page gets shorter or the window taller.
 */
export function changeReadAt(
  changes: readonly VersionChange[],
  top: number,
  from: string | null,
  goingDown = false,
): string | null {
  const ids = changes.map(changeTargetId)
  const last = ids.at(-1)
  if (
    last !== undefined &&
    (goingDown || from === last) &&
    scrolledToEnd() &&
    showsUnder(last, top)
  ) {
    return last
  }
  const reached = ids.findLast((id) => {
    const target = document.getElementById(id)
    return target !== null && restOf(target, top) <= window.scrollY + LEEWAY
  })
  return reached ?? null
}

/** Where the page was when last looked at. */
export interface Look {
  readonly scrollY: number
  /** How far the page can scroll in the window's layout. */
  readonly length: number
  /** Whether it was last scrolled down, at that length. */
  readonly goingDown: boolean
}

/**
 * The page as it is now, after `last`. It can still be going down where it hasn't moved: a
 * phone's browser may say it has put its own bars away, which brings the end into view,
 * only once the scroll that did it is over.
 */
export function lookAfter(last: Look): Look {
  const { scrollHeight, clientHeight } = document.documentElement
  const { scrollY } = window
  const length = scrollHeight - clientHeight
  const goingDown =
    scrollY === last.scrollY
      ? last.goingDown && length === last.length
      : scrollY > last.scrollY
  return { scrollY, length, goingDown }
}

/** Whether the page is at its end by being scrolled: one that fits the window never is. */
function scrolledToEnd(): boolean {
  return window.scrollY > 0 && window.scrollY + LEEWAY >= endOfPage()
}

/** Whether any of the element with `id` shows below the pinned header. */
function showsUnder(id: string, top: number): boolean {
  const box = document.getElementById(id)?.getBoundingClientRect()
  return box !== undefined && box.bottom > top && box.top < window.innerHeight
}
