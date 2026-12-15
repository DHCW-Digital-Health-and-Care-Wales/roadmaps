import { untrack } from "svelte"

export interface ReturnFocusHandle {
  /**
   * Pass to `DialogContent` / `AlertDialogContent` `finalFocus` to restore focus to the
   * element active before the dialog opened (falling back to `<main>` if disconnected).
   */
  readonly finalFocus: () => HTMLElement | false
}

/**
 * Gives focus back to `target` when the dialog closes, by default exactly the element
 * that had it when the dialog opened (often `<main>`, which `AppShell` focuses), or to
 * `<main>` once that element is gone, as when a dialog beneath was closed. Pass the
 * returned `finalFocus` to `DialogContent` / `AlertDialogContent`; if the content
 * unmounts without firing `finalFocus`, the teardown effect restores focus as a
 * fallback. Relies on the dialog's content mounting afresh for each opening.
 */
export function useReturnFocus(
  target?: HTMLElement | null | (() => HTMLElement | null | undefined),
): ReturnFocusHandle {
  // Read while initialising the opening dialog, before bits-ui moves focus into it.
  const explicit = typeof target === "function" ? untrack(target) : target
  const previous =
    explicit !== undefined
      ? explicit
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null

  let restored = false

  function resolveTarget(): HTMLElement | null {
    return previous?.isConnected ? previous : document.querySelector("main")
  }

  $effect(() => () => {
    if (restored) return
    restored = true
    resolveTarget()?.focus({ preventScroll: true })
  })

  return {
    get finalFocus() {
      return () => {
        restored = true
        return resolveTarget() ?? false
      }
    },
  }
}
