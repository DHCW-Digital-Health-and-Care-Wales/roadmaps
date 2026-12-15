import { getContext, setContext } from "svelte"

const SHEET_CONTEXT = Symbol("sheet-context")

/**
 * Reactive controller connecting a `<Sheet>` to one or more detached `<SheetTrigger>`
 * buttons (e.g. `AppHeader` and `StickyHeader`). Opening records the trigger element so
 * closing returns focus to whichever trigger opened the drawer.
 */
export class SheetHandle {
  #isOpen = $state(false)
  contentId = $state<string | undefined>(undefined)
  activeTrigger = $state<HTMLElement | null>(null)
  #listeners: ((open: boolean) => void)[] = []

  get isOpen(): boolean {
    return this.#isOpen
  }

  open(trigger?: HTMLElement | null): void {
    if (trigger !== undefined) {
      this.activeTrigger = trigger
    }
    this.setOpen(true)
  }

  close(): void {
    this.setOpen(false)
  }

  /** Transitions open state and synchronously notifies attached `<Sheet>` listeners. */
  setOpen(next: boolean): void {
    if (this.#isOpen === next) return
    this.#isOpen = next
    for (const listener of [...this.#listeners]) {
      listener(next)
    }
  }

  /** Subscribes to open-state transitions driven by the handle or `<Sheet>`. */
  subscribe(listener: (open: boolean) => void): () => void {
    this.#listeners.push(listener)
    return () => {
      this.#listeners = this.#listeners.filter((each) => each !== listener)
    }
  }
}

export function createSheetHandle(): SheetHandle {
  return new SheetHandle()
}

export function setSheetContext(handle: SheetHandle | undefined): void {
  setContext(SHEET_CONTEXT, handle)
}

export function getSheetContext(): SheetHandle | undefined {
  return getContext<SheetHandle | undefined>(SHEET_CONTEXT)
}
