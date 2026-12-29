import { useRememberedChoice } from "@/lib/use-remembered-choice"

/** The views, in the order they are offered. The first is what a reader starts with. */
export const ITEMS_VIEWS = ["cards", "compact"] as const

/** How a roadmap's page shows its items: each a card, or each a row (STY-067). */
export type ItemsView = (typeof ITEMS_VIEWS)[number]

/** Where the view a Product Lead chose is remembered (STY-067 D4). */
export const ITEMS_VIEW_STORAGE_KEY = "roadmaps.items.view"

/** The view roadmaps' pages show their items in, one choice for every roadmap (S11). */
export function useItemsView(): [ItemsView, (view: ItemsView) => void] {
  return useRememberedChoice(ITEMS_VIEW_STORAGE_KEY, ITEMS_VIEWS)
}
