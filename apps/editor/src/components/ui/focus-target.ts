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

function resolveFocusTarget(
  target: FocusTarget,
): HTMLElement | boolean | null | undefined {
  return typeof target === "function" ? target() : target
}

/**
 * Applies an explicit `initialFocus` override inside `bits-ui`'s `onOpenAutoFocus` hook:
 * - `false`: prevents opening focus from moving.
 * - `HTMLElement`: prevents `bits-ui`'s default and focuses the connected element.
 * - `true` / `null` / `undefined`: leaves the event alone so `bits-ui`'s native
 *   `FocusScope` (or `AlertDialog`'s own policy) owns opening focus.
 */
export function applyOpenAutoFocus(event: Event, target: FocusTarget): void {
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
  }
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
