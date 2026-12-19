import { removalOf } from "@/domain/roadmap/item-removal"
import { dropPublishedNewItems } from "@/domain/roadmap/new-item"
import {
  EDITABLE_ROADMAP_FIELDS,
  type EditableItemField,
  type EditableRoadmapField,
  isChoiceField,
  type ItemChanges,
  type NewItem,
  type RoadmapChanges,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { changedItemFields } from "./fields"
import { matchItemChanges, matchRemovals } from "./reconcile"
import { applyItemChanges } from "./shown"

/**
 * An entry's turn among the items that show last in their placement (STY-051 S1): its
 * place among the roadmap's pending moves, in the order they were made (D3); none for
 * an entry that moves nothing. A new item's turn follows them all: `newItemTurn`.
 */
export function moveTurn(
  changes: RoadmapChanges | undefined,
  entry: ItemChanges | undefined,
): number | undefined {
  if (!changes || !entry?.fields.placement) return undefined
  return changes.items.indexOf(entry)
}

/**
 * The turn of the new item `added`th among those pending: after every `moveTurn`, each
 * of which is an index of `changes.items`, in the order added (STY-051 D4).
 */
export function newItemTurn(
  changes: RoadmapChanges | undefined,
  added: number,
): number {
  return (changes?.items.length ?? 0) + added
}

/**
 * The roadmap's new items still to be published: those `items`, its items as read,
 * don't hold. One a read holds is that item, however it then reads.
 */
export function pendingNewItems(
  items: readonly RoadmapItem[],
  changes: RoadmapChanges | undefined,
): readonly NewItem[] {
  return changes ? dropPublishedNewItems(changes, items).newItems : []
}

/**
 * Whether publishing `changes` leaves the public site nothing of `items` to show: none
 * is in a horizon or section, counting a pending move (STY-042 D4), or each that is
 * is removed (STY-049 D9), and no item is new, which is always in one (STY-046 D9).
 */
export function publishesNoItems(
  items: readonly RoadmapItem[],
  changes: RoadmapChanges | undefined,
): boolean {
  if (pendingNewItems(items, changes).length > 0) return false
  const entries = matchItemChanges(items, changes)
  const removals = matchRemovals(items, changes)
  return items.every(
    (item, position) =>
      removals.has(position) ||
      applyItemChanges(item, entries.get(position)).placement === null,
  )
}

/**
 * How many changes are pending, what the page counts as unpublished changes: each field
 * edited, each new item as one, whatever fields it has, each placement's order as one,
 * however many of its items moved (STY-050), and each removal as one, its item's edits
 * beneath it none (STY-049 D5).
 */
export function countChanges(changes: RoadmapChanges | undefined): number {
  if (!changes) return 0
  return (
    Object.keys(changes.roadmap).length +
    changes.items.reduce(
      (count, entry) =>
        removalOf(changes, entry)
          ? count
          : count + Object.keys(entry.fields).length,
      0,
    ) +
    changes.newItems.length +
    changes.orders.length +
    changes.removals.length
  )
}

/** The roadmap's own fields that are pending, in the form's order. */
export function changedRoadmapFields(
  changes: RoadmapChanges | undefined,
): EditableRoadmapField[] {
  return EDITABLE_ROADMAP_FIELDS.filter((field) => changes?.roadmap[field])
}

/**
 * Whether a family or category is pending, so the lists are needed to show it by name
 * and colour.
 */
export function hasChoiceChange(changes: RoadmapChanges | undefined): boolean {
  return changedRoadmapFields(changes).some(isChoiceField)
}

/** A part of the roadmap with pending changes, and which of its fields they are. */
export type ChangedPart =
  | { readonly kind: "roadmap"; readonly fields: EditableRoadmapField[] }
  | {
      readonly kind: "item"
      readonly position: number
      /** The item as it will read once published. */
      readonly item: RoadmapItem
      readonly fields: EditableItemField[]
    }
  | {
      /** An item removed (STY-049): no field of it is a change of its own. */
      readonly kind: "removal"
      readonly position: number
      /** The item as it was read when removed. */
      readonly item: RoadmapItem
    }

type ItemPart = Exclude<ChangedPart, { kind: "roadmap" }>

/**
 * What a publish changes of what the roadmap holds: its own text first, then its items
 * in their order, each edited or removed; the edits beneath a removal are none of
 * them (STY-049 D5). The items new to it are no part of these: `changes.newItems`.
 */
export function changedParts(changes: RoadmapChanges): ChangedPart[] {
  const roadmapFields = changedRoadmapFields(changes)
  const items: ItemPart[] = [
    ...changes.items.flatMap((entry): ItemPart[] =>
      removalOf(changes, entry)
        ? []
        : [
            {
              kind: "item",
              position: entry.position,
              item: applyItemChanges(entry.item, entry),
              fields: changedItemFields(entry),
            },
          ],
    ),
    ...changes.removals.map(({ item, position }): ItemPart => ({
      kind: "removal",
      position,
      item,
    })),
  ]
  return [
    ...(roadmapFields.length > 0
      ? [{ kind: "roadmap", fields: roadmapFields } as const]
      : []),
    ...items.sort((a, b) => a.position - b.position),
  ]
}
