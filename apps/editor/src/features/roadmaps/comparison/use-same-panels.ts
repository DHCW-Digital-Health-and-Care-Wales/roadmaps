import { useState } from "react"

/** Which panels of what is the same are open, one by one or all at once (STY-278 S5). */
export interface SamePanels {
  readonly isOpen: (panelId: string) => boolean
  readonly setOpen: (panelId: string, open: boolean) => void
  readonly allOpen: boolean
  readonly toggleAll: () => void
}

/** The panels in `panelIds`, all closed at first. */
export function useSamePanels(panelIds: readonly string[]): SamePanels {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const allOpen = panelIds.every((panelId) => open.has(panelId))
  return {
    isOpen: (panelId) => open.has(panelId),
    setOpen: (panelId, opened) => {
      setOpen((current) => {
        const next = new Set(current)
        if (opened) next.add(panelId)
        else next.delete(panelId)
        return next
      })
    },
    allOpen,
    toggleAll: () => {
      setOpen(new Set(allOpen ? [] : panelIds))
    },
  }
}
