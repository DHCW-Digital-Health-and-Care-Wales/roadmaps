import type { RoadmapChanges } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"

import type { RoadmapItemGroups } from "../group-roadmap-items"
import {
  groupPageItemsWith,
  type PageItem,
  type ShownPlace,
  shownPlace,
} from "./page-items.svelte.ts"
import {
  usePendingChanges,
  usePendingChangesStore,
} from "./pending-changes-context.svelte.ts"
import type { PublishNotice } from "./pending-changes-store"
import { hasPendingOrder, type OrderMove } from "./pending-orders"

/**
 * How an item was moved: within its placement, by the Move menu's choice of position, or
 * to another placement, `from` the one it showed in, `null` for an unplaced item.
 */
export type ItemMove =
  | { readonly kind: OrderMove }
  | { readonly kind: "placement"; readonly from: RoadmapPlacement | null }

/** The moved mark (STY-071): the item a Product Lead moved last, and how. */
export interface MovedMark {
  /** The item's card key, which it keeps across reads (`PageItem.key`). */
  readonly key: string
  readonly move: ItemMove
  /** The placement the move left it in. */
  readonly to: RoadmapPlacement
}

/** Marks the page's item `item`, just moved `move`, to `to`. */
export type MarkMoved = (
  item: PageItem,
  move: ItemMove,
  to: RoadmapPlacement,
) => void

/** The page's moved mark, as `useMovedMark` gives it. */
export interface PageMovedMark {
  /** The item marked, if one is. */
  readonly mark: MovedMark | null
  /** An item was moved: it takes the mark, from any other (S6). */
  readonly moved: MarkMoved
  /** "Undo order" undid `placement`'s order: an item marked there loses its mark. */
  readonly orderUndone: (placement: RoadmapPlacement) => void
}

interface MarkState {
  readonly mark: MovedMark
  /** Where the item shows: as the move left it, or as it last showed with it kept. */
  readonly where: ShownPlace
  /** When the roadmap's items were last read as the mark was set or kept. */
  readonly readAt: number
  /** The roadmap's publish notice as the move was made: a new "published" clears it. */
  readonly notice: PublishNotice | undefined
}

export interface MovedMarkOptions {
  roadmapId: string
  /** The roadmap's items as last read; `undefined` until they are. */
  items: readonly RoadmapItem[] | undefined
  /** When they were (the query's `dataUpdatedAt`): a new time is a read. */
  readAt: number
  /** The page's items (`usePageItems`). */
  pageItems: readonly PageItem[]
  /** Those items as the page shows them (`groupPageItems`). */
  groups: RoadmapItemGroups<PageItem>
}

function reconcileMark(
  state: MarkState | null,
  options: MovedMarkOptions,
  notice: PublishNotice | undefined,
  changes: RoadmapChanges | undefined,
): MarkState | null {
  if (!state) return null
  const { key, move, to } = state.mark
  const where = shownPlace(options.groups, key)
  const published = notice !== state.notice && notice?.kind === "published"
  const read = options.readAt !== state.readAt
  if (!where || published) return null
  if (read || !samePlace(where, state.where)) {
    // Its move is pending while the item is in the placement the move left it in and
    // what the move made is still pending: a move within it, the placement's order; a
    // move to it, the whole of a new item, its own pending placement, or, for one moved
    // back where it was read, the order that keeps it where it went.
    const item = options.pageItems.find((each) => each.key === key)
    const ordered = hasPendingOrder(changes?.orders, to)
    const pending =
      where.placement === to &&
      (move.kind !== "placement"
        ? ordered
        : item?.newItemId !== undefined ||
          item?.entry?.fields.placement !== undefined ||
          ordered)
    return pending ? { ...state, where, readAt: options.readAt } : null
  }
  return state
}

/**
 * The moved mark of a roadmap's page (STY-071): display state, held by the page, never
 * a pending edit, so it goes as the page does (S8). Every move marks its item, from the
 * Move menu, the item dialog or Remove's question (D2, D16), and the next move takes it
 * (S6). It stays through a change of view, edits and opened rows (S7). Once the item
 * shows somewhere else, or the roadmap is read again, it stays only while its move is
 * still pending, something pending keeping the item where the move put it (D9, D17):
 * "Undo changes", "Discard all" or a read that puts it back clears it (S8). So a move
 * that came to no change keeps its mark until something moves the item or the next
 * read. "Undo order" on the placement it is in clears it, even where the item stays
 * last there (D12), as do removing the item, its going from the page and a successful
 * publish (S8).
 */
export function useMovedMark(
  options: MovedMarkOptions | (() => MovedMarkOptions),
): PageMovedMark {
  const getOptions = typeof options === "function" ? options : () => options
  const store = usePendingChangesStore()
  const snapshot = usePendingChanges()
  let rawState = $state.raw<MarkState | null>(null)

  const settled = $derived.by(() => {
    const current = getOptions()
    const snap = snapshot.current
    return reconcileMark(
      rawState,
      current,
      snap.notices.get(current.roadmapId),
      snap.changes.get(current.roadmapId),
    )
  })

  $effect.pre(() => {
    if (settled !== rawState) rawState = settled
  })

  return {
    get mark() {
      return settled?.mark ?? null
    },
    moved: (item, move, to) => {
      const current = getOptions()
      const currentSnap = store.current.getSnapshot()
      // Where the move put it, from the store the move has just changed: the page has
      // not drawn it yet.
      const after = groupPageItemsWith(
        current.items ?? [],
        currentSnap.changes.get(current.roadmapId),
        current.pageItems,
      )
      const where = shownPlace(after, item.key)
      rawState = where
        ? {
            mark: { key: item.key, move, to },
            where,
            readAt: current.readAt,
            notice: currentSnap.notices.get(current.roadmapId),
          }
        : null
    },
    orderUndone: (placement) => {
      if (settled?.where.placement === placement) rawState = null
    },
  }
}

function samePlace(a: ShownPlace, b: ShownPlace): boolean {
  return a.placement === b.placement && a.index === b.index
}
