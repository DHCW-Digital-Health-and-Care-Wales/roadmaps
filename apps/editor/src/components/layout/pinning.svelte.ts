import type { Attachment } from "svelte/attachments"
import { MediaQuery } from "svelte/reactivity"

import { createExternalStore } from "@/lib/external-store"
import { fromExternalStore } from "@/lib/from-external-store.svelte"

type Edge = "top" | "bottom"

/** The pinned bars' heights, as `usePinnedInset` sets them on the document. */
const insets = createExternalStore<Readonly<Partial<Record<Edge, number>>>>({})

function setInset(edge: Edge, height: number | undefined): void {
  const { style } = document.documentElement
  const name = `--pinned-${edge}`
  if (height === undefined) style.removeProperty(name)
  else style.setProperty(name, `${String(height)}px`)
  insets.setSnapshot({ ...insets.getSnapshot(), [edge]: height })
}

/**
 * Below this viewport height nothing pins, and the page keeps its controls in its flow
 * (STY-052 S6, D18): 1280×800 at 400% zoom, or a phone held sideways.
 */
const PINNING_QUERY = "(min-height: 500px)"

/** Whether the viewport is tall enough to spare room for pinned bars. */
export function usePinning(): { readonly current: boolean } {
  return new MediaQuery(PINNING_QUERY)
}

/**
 * Sets `--pinned-<edge>` on the document to `height` while `active`: `globals.css` turns
 * it into the `scroll-padding` that keeps a focused control clear of the bar (WCAG
 * 2.4.11) and, at the foot, into room at the end of the page.
 */
export function usePinnedInset(
  edge: Edge,
  getHeight: () => number | undefined,
  getActive: () => boolean,
): void {
  $effect.pre(() => {
    const active = getActive()
    const height = getHeight()
    if (!active || height === undefined) return
    setInset(edge, height)
    return () => {
      setInset(edge, undefined)
    }
  })
}

/**
 * The height `usePinnedInset` keeps clear at `edge`, 0 while none is set: where a
 * scroll by script puts what it shows, as the browser's `scroll-padding` does.
 */
export function usePinnedHeight(edge: Edge): { readonly current: number } {
  return fromExternalStore(
    insets.subscribe,
    () => insets.getSnapshot()[edge] ?? 0,
  )
}

/**
 * Measures the attached element's height while `getMeasuring()` is true, keeping the last
 * reading once measuring stops. Its border box is watched, so the padding and border an
 * element gains as it sticks are measured too.
 */
export function createMeasuredHeight(getMeasuring: () => boolean): {
  readonly current: number | undefined
  readonly attach: Attachment<HTMLElement>
} {
  let height = $state<number | undefined>(undefined)

  const attach: Attachment<HTMLElement> = (measured) => {
    if (!getMeasuring()) return
    const observer = new ResizeObserver(() => {
      height = measured.offsetHeight
    })
    observer.observe(measured, { box: "border-box" })
    return () => {
      observer.disconnect()
    }
  }

  return {
    get current() {
      return height
    },
    attach,
  }
}

/**
 * Whether the attached element has scrolled wholly above the viewport, followed while
 * `getWatching()` is true (and `false` otherwise).
 */
export function createScrolledPast(getWatching: () => boolean): {
  readonly current: boolean
  readonly attach: Attachment<HTMLElement>
} {
  let past = $state(false)

  const attach: Attachment<HTMLElement> = (watched) => {
    if (!getWatching()) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) {
        past = !entry.isIntersecting && entry.boundingClientRect.bottom <= 0
      }
    })
    observer.observe(watched)
    return () => {
      observer.disconnect()
    }
  }

  return {
    get current() {
      return getWatching() && past
    },
    attach,
  }
}
