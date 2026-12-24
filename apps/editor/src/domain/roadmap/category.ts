import type { LocalisedText } from "./localised-text"

/**
 * An area of care a roadmap can belong to, defined once in the category list (ADR-013).
 * In API mode a tenant's admins keep its list; in Google Sheets it holds the public
 * site's six.
 */
export interface Category {
  /** The `Item ID` format; unique in the list, and never changes. */
  id: string
  name: LocalisedText
  /**
   * When it was retired, as an ISO 8601 date and time, or `null` while it can be chosen.
   * A roadmap that already has a retired one keeps it. Always `null` in Google Sheets.
   */
  retiredAt: string | null
}
