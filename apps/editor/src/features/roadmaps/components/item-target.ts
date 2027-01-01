import type { RefObject } from "react"

/** What lets the page focus an item's card or row (STY-315). */
export interface ItemTarget {
  ref: RefObject<HTMLLIElement | null>
  /** Its name, for assistive technology. */
  label: string
}

export const ITEM_TARGET_CLASSES = "outline-none focus-visible:focus-ring"
