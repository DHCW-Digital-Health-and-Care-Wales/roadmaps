import { useLocation } from "@tanstack/react-router"
import { useEffect, useEffectEvent, useRef, type RefObject } from "react"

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

function observeFocusLoss(
  container: HTMLElement,
  destination: () => HTMLElement | null,
): () => void {
  // Seed from `activeElement` in case a ref callback moved focus inside `container`
  // during the initial commit before `focusin` attached (e.g. opening from the rail).
  let focused: Element | null =
    document.activeElement !== null &&
    container.contains(document.activeElement)
      ? document.activeElement
      : null
  const trackIn = (event: FocusEvent) => {
    focused = event.target instanceof Element ? event.target : null
  }
  const trackOut = (event: FocusEvent) => {
    // An element removed from the DOM cannot fire a normal user blur; ignore detached
    // targets so the MutationObserver below still knows focus belonged here.
    if (event.target instanceof Element && event.target.isConnected) {
      focused = null
    }
  }
  const observer = new MutationObserver(() => {
    const active = document.activeElement
    // Inside a phone navigation drawer (Base UI Dialog popup), removing a focused child
    // can fall focus back to that enclosing `role="dialog"`. Guarding with
    // `active.contains(container)` ensures an unrelated modal dialog keeps focus.
    const enclosingDrawer =
      active instanceof HTMLElement &&
      active.getAttribute("role") === "dialog" &&
      active.contains(container)
    const lost = active === null || active === document.body || enclosingDrawer
    if (focused && !focused.isConnected && lost) {
      focused = null
      destination()?.focus({ preventScroll: true })
    }
  })
  container.addEventListener("focusin", trackIn)
  container.addEventListener("focusout", trackOut)
  observer.observe(container, { childList: true, subtree: true })
  return () => {
    container.removeEventListener("focusin", trackIn)
    container.removeEventListener("focusout", trackOut)
    observer.disconnect()
  }
}

/**
 * When the focused control inside `target` disappears (Connect once connected, Retry once
 * loaded, or a navigation filter button whose count dropped below two, `STY-219` D6),
 * moves focus to `resolveTarget()` (defaulting to `target`) rather than leaving it on
 * `document.body` or on an enclosing drawer `role="dialog"`, without disturbing focus
 * that moved intentionally or into an unrelated modal dialog. Re-attaches automatically
 * if `target.current` is replaced by a new element (for example when folding or opening
 * the navigation rail).
 */
export function useRescueFocus(
  target: RefObject<HTMLElement | null>,
  resolveTarget?: () => HTMLElement | null,
) {
  const destination = useEffectEvent(() => resolveTarget?.() ?? target.current)
  const observedRef = useRef<{
    element: HTMLElement
    stop: () => void
  } | null>(null)

  useEffect(() => {
    const container = target.current
    if (container === (observedRef.current?.element ?? null)) return
    observedRef.current?.stop()
    observedRef.current = null
    if (!container) return
    observedRef.current = {
      element: container,
      stop: observeFocusLoss(container, destination),
    }
  })

  useEffect(() => {
    return () => {
      observedRef.current?.stop()
      observedRef.current = null
    }
  }, [])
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
