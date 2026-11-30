import { useLocation } from "@tanstack/react-router"
import { useEffect, useRef, type RefObject } from "react"

import { MAIN_ID } from "./main-landmark"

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
    document.getElementById(MAIN_ID)?.focus({ preventScroll: true })
  }, [frame])
}
