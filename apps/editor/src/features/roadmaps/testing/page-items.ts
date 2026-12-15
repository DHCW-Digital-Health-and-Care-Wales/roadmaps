import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import {
  applyItemChanges,
  matchItemChanges,
  matchRemovals,
  pendingNewItems,
  shownNewItem,
} from "../editing/pending-changes"
import { shownTurns } from "../editing/pending-orders"
import type { PageItem } from "../editing/pending-types"
import {
  groupRoadmapItems,
  type RoadmapItemGroups,
} from "../group-roadmap-items"

/**
 * The page's items over `read` with `pending`, as `usePageItems` gives them, each read
 * item's card keyed by its position.
 */
export function pageItemsOf(
  read: readonly RoadmapItem[],
  pending: RoadmapChanges,
): PageItem[] {
  const entries = matchItemChanges(read, pending)
  const removals = matchRemovals(read, pending)
  const turns = shownTurns(read, pending)
  return [
    ...read.map((item, position): PageItem => {
      const entry = entries.get(position)
      return {
        key: `read-${String(position)}`,
        item,
        shown: applyItemChanges(item, entry),
        entry,
        removal: removals.get(position),
        newItemId: undefined,
        turn: turns[position],
      }
    }),
    ...pendingNewItems(read, pending).map((newItem, added): PageItem => {
      const item = shownNewItem(newItem)
      return {
        key: `new:${newItem.id}`,
        item,
        shown: item,
        entry: undefined,
        removal: undefined,
        newItemId: newItem.id,
        turn: turns[read.length + added],
      }
    }),
  ]
}

/**
 * The page's items grouped by placement, each where it shows and in the order it shows
 * there, matching `groupPageItems` without importing UI hook modules.
 */
export function groupPageItems(
  pageItems: readonly PageItem[],
): RoadmapItemGroups<PageItem> {
  return groupRoadmapItems(
    pageItems,
    ({ shown }) => shown.placement,
    ({ turn }) => turn,
  )
}
