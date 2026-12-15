import type { ItemChanges, ItemRemoval } from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

/**
 * One item of a roadmap's page, with a card of its own. An item is known there by its
 * position among the page's items: the roadmap's items in the order read, so each at the
 * place it has among them, then the items new to it in the order added, last, as
 * publishing writes them (STY-045 D2). Where it shows in its placement is another
 * matter: `turn`.
 */
export interface PageItem {
  /** Its card's key, which it keeps across reads while it is the same item. */
  readonly key: string
  /** As last read; a new item, which no read holds yet, as it is pending. */
  readonly item: RoadmapItem
  /** As the page shows it: as it will read once the roadmap's changes are published. */
  readonly shown: RoadmapItem
  /**
   * The pending edits of an item the roadmap holds, if it has any: beneath its removal,
   * if it is removed, where they count for nothing until it is undone (STY-049 D5).
   */
  readonly entry: ItemChanges | undefined
  /**
   * Its removal, if the roadmap holds it and it is removed (STY-049): it shows where
   * it did, as it did, struck through, until it is published or undone.
   */
  readonly removal: ItemRemoval | undefined
  /** Its ID among the roadmap's new items, when it is one: added and not published. */
  readonly newItemId: string | undefined
  /**
   * Where it shows in its placement, as publishing puts it: its place in the
   * placement's pending order (STY-050 S2), or, with none pending, its turn among the
   * items that show last (STY-051 S1), one moved, in the order moved, then one new, in
   * the order added. None for an item that shows where it was read.
   */
  readonly turn: number | undefined
}
