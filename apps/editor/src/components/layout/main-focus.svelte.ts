import type { Attachment } from "svelte/attachments"

import { page } from "$app/state"
import { untrack } from "svelte"

import { parseHashRouteUrl } from "@/lib/hash-route-url"

import { MAIN_ID } from "./main-landmark"

/**
 * Attachment for `<main>`: after an in-app navigation, moves focus to the new page's
 * content, as a page load would; otherwise focus is lost with the link that was clicked.
 */
export function focusOnNavigation(): Attachment<HTMLElement> {
  let previous = untrack(() => parseHashRouteUrl(page.url).pathname)

  return (target) => {
    const pathname = parseHashRouteUrl(page.url).pathname
    if (previous === pathname) return
    previous = pathname
    // The router restores scroll; focusing must not move it.
    target.focus({ preventScroll: true })
  }
}

/**
 * Attachment for `<main>`: when the focused control inside it disappears (Connect once
 * connected, Retry once loaded), moves focus to `<main>` rather than leaving it on the
 * document body, so keyboard and screen reader users carry on from the new content.
 */
export const rescueFocus: Attachment<HTMLElement> = (container) => {
  let focused: Element | null = null
  const track = (event: FocusEvent) => {
    focused = event.target instanceof Element ? event.target : null
  }
  const observer = new MutationObserver(() => {
    const lost =
      document.activeElement === null ||
      document.activeElement === document.body
    if (focused && !focused.isConnected && lost) {
      focused = null
      container.focus({ preventScroll: true })
    }
  })
  container.addEventListener("focusin", track)
  observer.observe(container, { childList: true, subtree: true })
  return () => {
    container.removeEventListener("focusin", track)
    observer.disconnect()
  }
}

/**
 * When the page's frame is replaced, one shell for another (`frame` changes), moves focus
 * to the new frame's main landmark, as a navigation inside one frame does
 * (`focusOnNavigation`): the new frame's own attachment starts with the page it opened
 * on, and the control that had focus went with the old frame. Called above both frames.
 */
export function useFocusOnFrameChange(getFrame: () => string): void {
  let previous = untrack(getFrame)

  $effect(() => {
    const frame = getFrame()
    if (previous === frame) return
    previous = frame
    document.getElementById(MAIN_ID)?.focus({ preventScroll: true })
  })
}
