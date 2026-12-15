import { LayoutGrid, List, type LucideIcon } from "@lucide/svelte"

import type { ItemsView } from "../hooks/use-items-view.svelte.ts"

/** A view's icon, on the switch and in More: a grid for Cards, rows for Compact. */
export function viewIcon(view: ItemsView): LucideIcon {
  return view === "cards" ? LayoutGrid : List
}
