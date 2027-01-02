import { useEffect, useEffectEvent } from "react"

/** Whether the keyboard is an Apple one, whose shortcuts use ⌘. */
const isApple = () => /Mac|iPhone|iPad/.test(navigator.userAgent)

/** What takes the whole keyboard while it is open. One on its way out no longer does. */
const OVERLAYS = ["dialog", "alertdialog", "menu"]
  .map((role) => `[role="${role}"]:not([data-closed])`)
  .join()

function isShortcut(event: KeyboardEvent): boolean {
  const { ctrlKey, metaKey, altKey, shiftKey } = event
  const apple = isApple()
  return (
    event.key.toLowerCase() === "k" &&
    metaKey === apple &&
    // On a Mac, Ctrl+K cuts the rest of a line of text.
    ctrlKey !== apple &&
    !altKey &&
    !shiftKey &&
    !event.isComposing
  )
}

/**
 * Calls `onShortcut` at Ctrl+K, or ⌘K on a Mac, from anywhere on the page, a field included
 * (STY-323 S3). While a dialog or a menu is open it does nothing, and the keys stay the
 * browser's.
 */
export function useSearchShortcut(onShortcut: () => void): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || !isShortcut(event)) return
    if (document.querySelector(OVERLAYS)) return
    event.preventDefault()
    onShortcut()
  })
  useEffect(() => {
    document.addEventListener("keydown", press)
    return () => {
      document.removeEventListener("keydown", press)
    }
  }, [])
}

/** The shortcut as it is shown, by the key for its words, and as a screen reader is told it. */
export function searchShortcut() {
  return isApple()
    ? ({ labelKey: "search.box.shortcut.apple", keys: "Meta+K" } as const)
    : ({ labelKey: "search.box.shortcut.other", keys: "Control+K" } as const)
}
