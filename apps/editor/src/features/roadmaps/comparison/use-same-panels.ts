import { useState } from "react"

/** Which panels of what is the same are open, one by one or all at once (STY-278 S5). */
export interface SamePanels {
  readonly isOpen: (panelId: string) => boolean
  readonly setOpen: (panelId: string, open: boolean) => void
  readonly allOpen: boolean
  readonly toggleAll: () => void
}

/**
 * Panels, all closed at first, of which the view on the page has those in `panelIds`. The
 * rest, which another view has, stay as they were left.
 */
export function useSamePanels(panelIds: readonly string[]): SamePanels {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const allOpen = panelIds.every((panelId) => open.has(panelId))
  const setAll = (panels: readonly string[], opened: boolean) => {
    setOpen((current) => {
      const next = new Set(current)
      for (const panelId of panels) {
        if (opened) next.add(panelId)
        else next.delete(panelId)
      }
      return next
    })
  }
  return {
    isOpen: (panelId) => open.has(panelId),
    setOpen: (panelId, opened) => {
      setAll([panelId], opened)
    },
    allOpen,
    toggleAll: () => {
      setAll(panelIds, !allOpen)
    },
  }
}
