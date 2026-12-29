import { useState } from "react"

import type { LocalisedText } from "@/domain/roadmap/localised-text"

import { usePanelReturnFocus } from "../hooks/use-panel-return-focus"

/** The item a history is of. */
export interface HistoryItem {
  readonly id: string
  readonly title: LocalisedText
}

/** Opens an item's history for the button chosen, and gives focus back to it. */
export type OpenItemHistory = (item: HistoryItem, from: HTMLElement) => void

/** Which item's history the **Item history** panel shows, `null` while it is closed. */
export function useItemHistoryPanel() {
  const [item, setItem] = useState<HistoryItem | null>(null)
  const returnFocus = usePanelReturnFocus()
  const open: OpenItemHistory = (chosen, from) => {
    returnFocus.openedFrom(from)
    setItem(chosen)
  }
  return {
    item,
    open,
    close: () => {
      setItem(null)
    },
    /** Closes the panel for another page. */
    navigateAway: () => {
      returnFocus.leaving()
      setItem(null)
    },
    finalFocus: returnFocus.finalFocus,
  }
}
