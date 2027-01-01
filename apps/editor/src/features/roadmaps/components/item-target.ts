import type { RefObject } from "react"

/** What lets the page focus an item's card or row (STY-315). */
export interface ItemTarget {
  ref: RefObject<HTMLLIElement | null>
  /** Its name, for assistive technology. */
  label: string
}

/** Its scroll margin keeps the focus ring clear of the pinned bars. */
export const ITEM_TARGET_CLASSES =
  "scroll-m-4 outline-none focus-visible:focus-ring"
