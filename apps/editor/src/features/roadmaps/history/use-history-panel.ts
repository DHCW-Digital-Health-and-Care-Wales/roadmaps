import { type RefObject, useState } from "react"

import type { LocalisedText } from "@/domain/roadmap/localised-text"

import { usePanelReturnFocus } from "../hooks/use-panel-return-focus"

/** What a history is of: an item or the product details. */
export type HistorySubject =
  | {
      readonly kind: "item"
      readonly id: string
      readonly title: LocalisedText
    }
  | { readonly kind: "product" }

/** Opens a history for the button chosen, and gives focus back to it. */
export type OpenHistory = (subject: HistorySubject, from: HTMLElement) => void

/**
 * Which history the side panel shows, `null` while it is closed. `fallbackRef` takes focus as it
 * closes where the button that opened it is no longer on the page.
 */
export function useHistoryPanel(fallbackRef?: RefObject<HTMLElement | null>) {
  const [subject, setSubject] = useState<HistorySubject | null>(null)
  const returnFocus = usePanelReturnFocus(fallbackRef)
  const open: OpenHistory = (chosen, from) => {
    returnFocus.openedFrom(from)
    setSubject(chosen)
  }
  return {
    subject,
    open,
    close: () => {
      setSubject(null)
    },
    /** Closes the panel for another page. */
    navigateAway: () => {
      returnFocus.leaving()
      setSubject(null)
    },
    finalFocus: returnFocus.finalFocus,
  }
}
