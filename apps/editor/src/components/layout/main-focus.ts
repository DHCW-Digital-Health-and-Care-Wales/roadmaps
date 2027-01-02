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

/** The page's focus is where opening it left it, not on a control the reader has gone to. */
export function focusIsUntaken(): boolean {
  const active = document.activeElement
  return active === null || active === document.body || active.id === MAIN_ID
}

/** Moves focus to the shell's `<main>`, for a page being opened from outside it. */
export function focusMain(): void {
  document.getElementById(MAIN_ID)?.focus({ preventScroll: true })
}

/** `focusMain`, unless the page has already moved focus to something in `<main>`. */
export function keepFocusInMain(): void {
  const main = document.getElementById(MAIN_ID)
  if (!main?.contains(document.activeElement)) focusMain()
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

function isEnclosingDrawer(
  element: Element | null,
  container: HTMLElement,
): boolean {
  return (
    element instanceof HTMLElement &&
    element.getAttribute("role") === "dialog" &&
    element.contains(container)
  )
}

function observeFocusLoss(
  container: HTMLElement,
  destination: () => HTMLElement | null,
): () => void {
  const doc = container.ownerDocument
  // Seed from `activeElement` in case a ref callback moved focus inside `container`
  // during the initial commit before `focusin` attached (e.g. opening from the rail).
  let focused: Element | null =
    doc.activeElement !== null && container.contains(doc.activeElement)
      ? doc.activeElement
      : null
  const trackIn = (event: FocusEvent) => {
    const target = event.target instanceof Element ? event.target : null
    if (target && container.contains(target)) {
      focused = target
      return
    }
    // Ignore an enclosing drawer `role="dialog"` catching focus after `focused` was
    // removed from the DOM (before MutationObserver runs); any other focus move outside
    // `container` is intentional and must not later be stolen back.
    if (
      focused &&
      !focused.isConnected &&
      isEnclosingDrawer(target, container)
    ) {
      return
    }
    focused = null
  }
  const trackOut = (event: FocusEvent) => {
    const target = event.target instanceof Element ? event.target : null
    if (!target || target !== focused) return
    if (event.relatedTarget !== null) {
      // Focus moved explicitly to another control (`focusin` will re-set `focused` if
      // that control is inside `container`).
      focused = null
      return
    }
    // Chromium fires `focusout` synchronously before detaching a removed element (so
    // `target.isConnected` is still `true` here) and when a control becomes natively
    // disabled. Defer clearing to a microtask: by then a removed element is detached
    // for MutationObserver below, while an intentional blur to `document.body` leaves
    // `target` connected, enabled, and no longer `activeElement`.
    queueMicrotask(() => {
      if (
        focused === target &&
        doc.activeElement !== target &&
        target.isConnected &&
        !target.matches(":disabled")
      ) {
        focused = null
      }
    })
  }
  const observer = new MutationObserver(() => {
    const active = doc.activeElement
    // Inside a phone navigation drawer (Base UI Dialog popup), removing a focused child
    // can fall focus back to that enclosing `role="dialog"`. Guarding with
    // `active.contains(container)` ensures an unrelated modal dialog keeps focus.
    const lost =
      active === null ||
      active === doc.body ||
      isEnclosingDrawer(active, container)
    if (focused && !focused.isConnected && lost) {
      focused = null
      destination()?.focus({ preventScroll: true })
    }
  })
  doc.addEventListener("focusin", trackIn, true)
  container.addEventListener("focusout", trackOut)
  observer.observe(container, { childList: true, subtree: true })
  return () => {
    doc.removeEventListener("focusin", trackIn, true)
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
    focusMain()
  }, [frame])
}
