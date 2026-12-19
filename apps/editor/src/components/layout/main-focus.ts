import { useLocation } from "@tanstack/react-router"
import { useEffect, useRef, type RefObject } from "react"

import { MAIN_ID } from "./main-landmark"

const claimedFocus = new WeakSet<HTMLElement>()

/**
 * Moves keyboard focus to a page-owned arrival or return target (such as a snapshot
 * version banner or a draft trigger restored after returning from a snapshot) and
 * marks it for this React effect flush so `AppShell`'s navigation focus effect does
 * not steal focus back to `<main>` (STY-188 D11, STY-229 S8). Call from `useEffect`.
 */
export function focusPageTarget(
  element: HTMLElement | null,
  options: FocusOptions = { preventScroll: true },
): void {
  if (!element) return
  element.focus(options)
  if (document.activeElement === element) {
    claimedFocus.add(element)
    // Clear after this commit's passive effects finish so an async arrival focus
    // never suppresses a future navigation.
    queueMicrotask(() => {
      claimedFocus.delete(element)
    })
  }
}

function consumeClaimedFocus(): boolean {
  const active = document.activeElement
  if (active instanceof HTMLElement && claimedFocus.has(active)) {
    claimedFocus.delete(active)
    return true
  }
  return false
}

/**
 * After an in-app navigation, moves focus to the new page's content, as a page load
 * would; otherwise focus is lost with the link that was clicked.
 */
export function useFocusOnNavigation(target: RefObject<HTMLElement | null>) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const previousRef = useRef(pathname)
  useEffect(() => {
    if (previousRef.current === pathname) return
    previousRef.current = pathname
    if (consumeClaimedFocus()) return
    // The router restores scroll; focusing must not move it.
    target.current?.focus({ preventScroll: true })
  }, [pathname, target])
}

/**
 * When the focused control inside `target` disappears (Connect once connected, Retry once
 * loaded), moves focus to `target` rather than leaving it on the document body, so
 * keyboard and screen reader users carry on from the new content.
 */
export function useRescueFocus(target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const container = target.current
    if (!container) return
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
  }, [target])
}

/**
 * When the page's frame is replaced, one shell for another (`frame` changes), moves focus
 * to the new frame's main landmark, as a navigation inside one frame does
 * (`useFocusOnNavigation`): the new frame's own hook starts with the page it opened on,
 * and the control that had focus went with the old frame. Called above both frames.
 */
export function useFocusOnFrameChange(frame: string) {
  const previousRef = useRef(frame)
  useEffect(() => {
    if (previousRef.current === frame) return
    previousRef.current = frame
    if (consumeClaimedFocus()) return
    document.getElementById(MAIN_ID)?.focus({ preventScroll: true })
  }, [frame])
}
