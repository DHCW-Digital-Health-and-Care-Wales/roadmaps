import { editNewItem, removeNewItem } from "@/domain/roadmap/new-item"
import type {
  ItemValues,
  RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"

import { useItemCardKeys } from "../components/item-card-keys.svelte.ts"
import {
  groupRoadmapItems,
  type RoadmapItemGroups,
} from "../group-roadmap-items"
import {
  applyItemChanges,
  editItem,
  matchItemChanges,
  matchRemovals,
  pendingNewItems,
  shownNewItem,
  type SinceOpened,
  undoItem,
} from "./pending-changes"
import { useRoadmapChanges } from "./pending-changes-context.svelte.ts"
import { shownTurns } from "./pending-orders"
import type { PageItem } from "./pending-types"

export type { PageItem }

/** The key of a new item's card: its own until a read holds the item (`useItemCardKeys`). */
export function newItemCardKey(id: string): string {
  return `new:${id}`
}

const NOT_READ: readonly RoadmapItem[] = []

/**
 * The items of a roadmap's page, each as it shows with the roadmap's pending changes:
 * none until `items`, the roadmap's items, are read.
 */
export function usePageItems(
  roadmapId: string | (() => string),
  items?: readonly RoadmapItem[] | (() => readonly RoadmapItem[] | undefined),
): { readonly current: readonly PageItem[] } {
  const getId = typeof roadmapId === "function" ? roadmapId : () => roadmapId
  const getItems =
    typeof items === "function"
      ? () => items() ?? NOT_READ
      : () => items ?? NOT_READ
  const changes = useRoadmapChanges(getId)
  const keys = useItemCardKeys(getItems)
  const pageItems = $derived(
    pageItemsOf(
      getItems(),
      changes.current,
      (position) => keys.current[position],
    ),
  )
  return {
    get current() {
      return pageItems
    },
  }
}

/**
 * The page's items over `items` with `changes`, as `usePageItems` gives them: `keyOf`
 * gives the card key of the item read at a position, which only an item without one
 * goes without.
 */
function pageItemsOf(
  items: readonly RoadmapItem[],
  changes: RoadmapChanges | undefined,
  keyOf: (position: number) => string | undefined,
): PageItem[] {
  const entries = matchItemChanges(items, changes)
  const removals = matchRemovals(items, changes)
  const turns = shownTurns(items, changes)
  return [
    ...items.flatMap((item, position): PageItem[] => {
      const key = keyOf(position)
      if (key === undefined) return []
      const entry = entries.get(position)
      return [
        {
          key,
          item,
          shown: applyItemChanges(item, entry),
          entry,
          removal: removals.get(position),
          newItemId: undefined,
          turn: turns[position],
        },
      ]
    }),
    ...pendingNewItems(items, changes).map((newItem, added): PageItem => {
      const item = shownNewItem(newItem)
      return {
        key: newItemCardKey(newItem.id),
        item,
        shown: item,
        entry: undefined,
        removal: undefined,
        newItemId: newItem.id,
        turn: turns[items.length + added],
      }
    }),
  ]
}

/**
 * The page's items by placement, each where it shows and in the order it shows there
 * (`groupRoadmapItems`): an item a pending move puts elsewhere shows there (STY-031),
 * after the others, by its `turn`.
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

/**
 * The page's items grouped as `changes` show them, keyed as `pageItems` are: for what
 * must know where a change puts an item before the page has drawn it.
 */
export function groupPageItemsWith(
  items: readonly RoadmapItem[],
  changes: RoadmapChanges | undefined,
  pageItems: readonly PageItem[],
): RoadmapItemGroups<PageItem> {
  return groupPageItems(
    pageItemsOf(items, changes, (position) => pageItems[position]?.key),
  )
}

/**
 * Where an item shows on the page: its placement, `null` while unplaced, and its place
 * among the items shown there, a removed one counted, as it still shows.
 */
export interface ShownPlace {
  readonly placement: RoadmapPlacement | null
  readonly index: number
}

/** Where the page's item keyed `key` shows in `groups`; none once it is removed or gone. */
export function shownPlace(
  { unplaced, placements }: RoadmapItemGroups<PageItem>,
  key: string,
): ShownPlace | undefined {
  for (const { placement, items } of [
    { placement: null, items: unplaced },
    ...placements,
  ]) {
    const index = items.findIndex(({ item }) => item.key === key)
    const found = items[index]?.item
    if (found) return found.removal ? undefined : { placement, index }
  }
  return undefined
}

/**
 * The place of the page's item keyed `key` in its placement's order, `at` of `count`,
 * as `groups` show them: a removed item is no stop of it (STY-049 S8).
 */
export function placeInOrder(
  { placements }: RoadmapItemGroups<PageItem>,
  key: string,
): { at: number; count: number } | undefined {
  for (const { items } of placements) {
    const stops = items.filter(({ item }) => item.removal === undefined)
    const at = stops.findIndex(({ item }) => item.key === key)
    if (at >= 0) return { at, count: stops.length }
  }
  return undefined
}

/**
 * `changes` with the page's item at `position` edited to `values`: an edit to an item
 * the roadmap holds, found afresh among `items`, its items as last read, so it never
 * builds on a stale entry; or part of a new item, never an edit of its own (STY-046
 * S6). `from` is the item as read when a form opened on it, with what the form has seen
 * since, for an edit made in a dialog.
 */
export function editPageItem(
  changes: RoadmapChanges,
  items: readonly RoadmapItem[],
  { item, newItemId }: PageItem,
  position: number,
  values: ItemValues,
  from?: { read: RoadmapItem; since: SinceOpened<RoadmapItem> },
): RoadmapChanges {
  if (newItemId !== undefined) return editNewItem(changes, newItemId, values)
  const entry = matchItemChanges(items, changes).get(position)
  return editItem(
    changes,
    entry,
    from?.read ?? item,
    position,
    values,
    from?.since,
  )
}

/**
 * `changes` without what is pending of the page's item at `position`: the edits to an
 * item the roadmap holds ("Undo changes"), or the whole of a new item (Remove).
 */
export function dropPageItem(
  changes: RoadmapChanges,
  items: readonly RoadmapItem[],
  { newItemId }: PageItem,
  position: number,
): RoadmapChanges {
  if (newItemId !== undefined) return removeNewItem(changes, newItemId)
  const entry = matchItemChanges(items, changes).get(position)
  return entry ? undoItem(changes, entry) : changes
}
