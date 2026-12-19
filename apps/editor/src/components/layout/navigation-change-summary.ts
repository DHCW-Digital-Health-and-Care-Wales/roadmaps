import { createContext } from "react"

export type NavigationCountKey =
  | "layout.navigation.unpublished"
  | "layout.navigation.changesEditor"
  | "layout.navigation.changesViewer"

export type NavigationMenuCountKey =
  | "layout.navigation.menuUnpublished"
  | "layout.navigation.menuChangesEditor"
  | "layout.navigation.menuChangesViewer"

/**
 * The shell's summary of roadmaps carrying changes: Sheets mode's pending edits or API
 * mode's reconciled private edits and unpublished draft changes (`STY-219` D2, D6, D7).
 * Shared by both phone Menu buttons (`NavigationMenuButton`) and the shell's spoken
 * count (`ChangeCountAnnouncement`).
 */
export interface NavigationChangeSummary {
  /**
   * How many distinct roadmaps qualify, or `undefined` while the API-mode roadmap list
   * is unread (`STY-219` D6). Always a number in Google Sheets mode.
   */
  readonly count: number | undefined
  /** Catalogue key for the count wording (Sheets, API editor, or API viewer). */
  readonly countKey: NavigationCountKey
  /** Catalogue key for the phone Menu buttons' accessible name while `count > 0`. */
  readonly menuKey: NavigationMenuCountKey
  /** Scope identity (`personId:tenantSlug`) so spoken totals never cross people or organisations. */
  readonly scope: string
}

const EMPTY_NAVIGATION_CHANGE_SUMMARY: NavigationChangeSummary = {
  count: 0,
  countKey: "layout.navigation.unpublished",
  menuKey: "layout.navigation.menuUnpublished",
  scope: "",
}

/**
 * How many roadmaps have changes, and how the shell names them, for the phone menu
 * buttons (`STY-055` D4, `STY-219` D2). Provided by `AppShell`, from the roadmaps
 * feature through the root route.
 */
export const NavigationChangeSummaryContext =
  createContext<NavigationChangeSummary>(EMPTY_NAVIGATION_CHANGE_SUMMARY)
