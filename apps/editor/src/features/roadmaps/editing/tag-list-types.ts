import type { ShownContent } from "../shown-content"

/** A tag as shown, with its English name, which no two of an item's tags share. */
export interface ShownTag extends ShownContent {
  name: string
}
