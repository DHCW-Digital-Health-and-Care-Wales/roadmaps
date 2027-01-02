// The `id`s of the controls that a saved version, opened from a history on the roadmap's own
// page, gives focus back to (`useDraftSnapshotReturn`, STY-316).

/** The **…** of the item whose card has `key`. */
export function itemMenuId(key: string): string {
  return `item-menu-${key}`
}

/** What opens the product details, which a page shows closed: their History is in them. */
export const PRODUCT_DETAILS_TRIGGER_ID = "product-details-trigger"
