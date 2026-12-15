import type { Attachment } from "svelte/attachments"

/**
 * Focus target accepted by `DialogContent`, `AlertDialogContent` and `SheetContent` for
 * `initialFocus` and `finalFocus`:
 * - `false`: do not move focus.
 * - `HTMLElement`: focus this element (if connected to the document).
 * - `true` / `null` / `undefined`: use the default target.
 * - function: evaluated lazily when the dialog opens or closes.
 */
export type FocusTarget =
  | boolean
  | HTMLElement
  | null
  | undefined
  | (() => HTMLElement | boolean | null | undefined)

const TABBABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button",
  'input:not([type="hidden"])',
  "select",
  "textarea",
  "summary",
  '[tabindex]:not([tabindex="-1"])',
].join(",")

function isHiddenOrInert(el: HTMLElement, container: HTMLElement): boolean {
  if (el.hasAttribute("inert") || el.closest("[inert]")) return true
  if (el.hasAttribute("hidden") || el.closest("[hidden]")) return true
  const elStyle = getComputedStyle(el)
  if (elStyle.visibility === "hidden" || elStyle.visibility === "collapse") {
    return true
  }
  const body = el.ownerDocument.body
  let ancestor: HTMLElement | null = el
  while (ancestor && ancestor !== body) {
    if (getComputedStyle(ancestor).display === "none") return true
    if (ancestor === container) break
    ancestor = ancestor.parentElement
  }
  return false
}

function hasTabbableCheckedRadio(
  el: HTMLInputElement,
  container: HTMLElement,
): boolean {
  const scope = el.form ?? container
  for (const other of scope.querySelectorAll<HTMLInputElement>(
    'input[type="radio"]',
  )) {
    if (other === el || !other.checked) continue
    if (other.name !== el.name || other.form !== el.form) continue
    if (!container.contains(other)) continue
    if (other.tabIndex < 0 || other.matches(":disabled")) continue
    if (isHiddenOrInert(other, container)) continue
    return true
  }
  return false
}

/**
 * Finds the first tabbable descendant of `container` without relying on
 * `getClientRects()` (which always returns zero rects in jsdom), so opening focus lands
 * on the same first control in jsdom tests and Chromium alike.
 */
function firstTabbableIn(container: HTMLElement): HTMLElement | null {
  for (const el of container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)) {
    if (el.tabIndex < 0) continue
    if (el.matches(":disabled")) continue
    if (isHiddenOrInert(el, container)) continue
    if (
      el instanceof HTMLInputElement &&
      el.type === "radio" &&
      el.name &&
      !el.checked &&
      hasTabbableCheckedRadio(el, container)
    ) {
      continue
    }
    return el
  }
  return null
}

function resolveFocusTarget(
  target: FocusTarget,
): HTMLElement | boolean | null | undefined {
  return typeof target === "function" ? target() : target
}

/**
 * Applies `initialFocus` inside `bits-ui`'s `onOpenAutoFocus` hook. Always prevents
 * `bits-ui`'s own `tabbable()` / `afterSleep(0)` fallback so opening focus works
 * identically in jsdom, under fake timers (where `setTimeout` is faked but rAF is real)
 * and in Chromium.
 */
export function applyOpenAutoFocus(
  event: Event,
  target: FocusTarget,
  getContainer: () => HTMLElement | null,
): void {
  const resolved = resolveFocusTarget(target)
  event.preventDefault()
  if (resolved === false) return
  if (resolved instanceof HTMLElement) {
    if (resolved.isConnected) {
      resolved.focus({ preventScroll: true })
    }
    return
  }
  // Defer one animation frame, matching Base UI and bits-ui's FocusScope, so layout
  // effects (such as `DialogHeader`'s scrollable-region focus) and child refs settle.
  requestAnimationFrame(() => {
    const container = getContainer()
    if (!container?.isConnected || container.hasAttribute("data-closed")) return
    const active = container.ownerDocument.activeElement
    if (active && container.contains(active) && active !== container) return
    const first = firstTabbableIn(container)
    ;(first ?? container).focus({ preventScroll: true })
  })
}

/**
 * Applies `finalFocus` inside `bits-ui`'s `onCloseAutoFocus` hook. When `target`
 * resolves to `true` / `null` / `undefined`, focuses `fallbackElement` if provided and
 * connected (used by `Sheet` to return to whichever detached trigger opened it), else
 * lets `bits-ui`'s `FocusScope` restore pre-focus memory.
 */
export function applyCloseAutoFocus(
  event: Event,
  target: FocusTarget,
  getFallback?: () => HTMLElement | null,
): void {
  const resolved = resolveFocusTarget(target)
  if (resolved === false) {
    event.preventDefault()
    return
  }
  if (resolved instanceof HTMLElement) {
    event.preventDefault()
    if (resolved.isConnected) {
      resolved.focus({ preventScroll: true })
    }
    return
  }
  const fallback = getFallback?.()
  if (fallback?.isConnected) {
    event.preventDefault()
    fallback.focus({ preventScroll: true })
  }
}

/**
 * Attachment for a modal popup's rendered content element: `bits-ui`'s `FocusScope`
 * fires `onCloseAutoFocus` as soon as `open` flips to `false`, before a CSS close
 * animation finishes. If a second click (such as a double-click on a submit button)
 * lands inside the closing dialog, focus moves back inside and drops to `document.body`
 * when the popup unmounts. Re-applies `finalFocus` on unmount when focus was pulled back
 * into the closing popup or lost to `document.body`.
 */
export function restoreCloseFocusOnUnmount(
  getFinalFocus: () => FocusTarget,
  getFallback?: () => HTMLElement | null,
): Attachment<HTMLElement> {
  return (node) => {
    const previouslyFocused =
      node.ownerDocument.activeElement instanceof HTMLElement
        ? node.ownerDocument.activeElement
        : null
    let focusedWhileClosing = false

    const handleFocusIn = () => {
      if (node.hasAttribute("data-closed")) {
        focusedWhileClosing = true
      }
    }

    node.addEventListener("focusin", handleFocusIn)

    return () => {
      node.removeEventListener("focusin", handleFocusIn)
      const active = node.ownerDocument.activeElement
      const lostFocus =
        focusedWhileClosing ||
        (active !== null && node.contains(active)) ||
        active === null ||
        active === node.ownerDocument.body
      if (!lostFocus) return

      const resolved = resolveFocusTarget(getFinalFocus())
      if (resolved === false) return
      if (resolved instanceof HTMLElement) {
        if (resolved.isConnected) {
          resolved.focus({ preventScroll: true })
        }
        return
      }
      const fallback = getFallback?.()
      if (fallback?.isConnected) {
        fallback.focus({ preventScroll: true })
        return
      }
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus({ preventScroll: true })
      }
    }
  }
}
