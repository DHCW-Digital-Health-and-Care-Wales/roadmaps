import type { Attachment } from "svelte/attachments"

/** What a scroll box takes to be reached from the keyboard, while it scrolls. */
export interface ScrollableRegionProps {
  readonly tabindex: 0
  readonly role: "region"
}

/** Reactive scrollable-region props paired with a Svelte 5 element attachment. */
export interface ScrollableRegionFocus {
  readonly current: ScrollableRegionProps | undefined
  readonly attach: Attachment<HTMLElement>
}

const REGION: ScrollableRegionProps = { tabindex: 0, role: "region" }

/** Whether a box with this `overflow` scrolls what overflows it. */
function scrollsOverflow(overflow: string): boolean {
  return overflow === "auto" || overflow === "scroll"
}

/** Whether the element scrolls: its content is taller or wider than a box that scrolls. */
function scrolls(element: HTMLElement): boolean {
  const { overflowX, overflowY } = getComputedStyle(element)
  return (
    (scrollsOverflow(overflowY) &&
      element.scrollHeight > element.clientHeight) ||
    (scrollsOverflow(overflowX) && element.scrollWidth > element.clientWidth)
  )
}

/**
 * Makes a scroll box with nothing focusable in it a stop in the tab order while its
 * content overflows it, so a keyboard user can reach it and scroll it with the arrow
 * keys, as WCAG 2.1.1 and axe's `scrollable-region-focusable` ask: not every browser
 * makes such a box focusable itself. Returns a reactive box whose `.current` holds the
 * props to spread on the element (which also takes a name via `aria-labelledby` and a
 * visible focus indicator), or `undefined` while the content fits, so a box that does
 * not scroll is no stop, paired with an `{@attach ...}` attachment for the element.
 *
 * Measured on mount, again when the box's size changes, and when a child's does or
 * children come and go, since content that grows inside a box already at its greatest
 * height leaves the box's own size unchanged; a change of layout that makes it a scroll
 * box or not changes its size too. Where the browser cannot watch sizes, a single read.
 * Content overflowing a box that does not scroll (`overflow: visible`) makes no stop:
 * the arrow keys would move nothing.
 */
export function useScrollableRegionFocus(): ScrollableRegionFocus {
  let isScrolling = $state(false)

  const attach: Attachment<HTMLElement> = (element) => {
    const read = () => {
      isScrolling = scrolls(element)
    }
    read()
    if (typeof ResizeObserver === "undefined") {
      return () => {
        isScrolling = false
      }
    }
    const resizes = new ResizeObserver(read)
    const observeAll = () => {
      resizes.disconnect()
      resizes.observe(element)
      for (const child of element.children) resizes.observe(child)
    }
    observeAll()
    const children = new MutationObserver(() => {
      observeAll()
      read()
    })
    children.observe(element, { childList: true })
    return () => {
      children.disconnect()
      resizes.disconnect()
      isScrolling = false
    }
  }

  return {
    get current() {
      return isScrolling ? REGION : undefined
    },
    attach,
  }
}
