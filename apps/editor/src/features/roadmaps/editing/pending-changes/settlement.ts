import {
  type FieldChange,
  type ItemTarget,
  type RoadmapChanges,
  sameTarget,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { type FieldChanges, isEmpty } from "./fields"
import { reconcileItems } from "./reconcile"
import { mergeReverseEdits, type ReverseEdits } from "./save-undos"
import { applyItemChanges } from "./shown"

/**
 * `fields` once `sent` is published: each edit still as it was sent is gone; one edited
 * again since it was sent keeps its value, now from the published text.
 */
function settleFields<F extends string>(
  fields: FieldChanges<F>,
  sent: FieldChanges<F>,
): FieldChanges<F> {
  return Object.fromEntries(
    (Object.entries(fields) as [F, FieldChange][]).flatMap(
      ([field, change]) => {
        const published = sent[field]?.value
        if (published === undefined) return [[field, change]]
        if (published === change.value) return []
        return [[field, { base: published, value: change.value }]]
      },
    ),
  ) as FieldChanges<F>
}

/**
 * `changes` once `sent` is published: each edit still as it was sent is gone, and any
 * made meanwhile is kept, edited from what was published. A new item that was sent is
 * gone too, and one added meanwhile is kept. So is a placement's order that was sent:
 * none is made meanwhile, as the order controls wait for the publish (STY-050 S15). A
 * removal that was sent is gone, with every edit of its item, which is no more; one
 * made meanwhile is kept.
 */
export function settlePublished(
  changes: RoadmapChanges,
  sent: RoadmapChanges,
): RoadmapChanges {
  const sentIds = new Set(sent.newItems.map(({ id }) => id))
  const isRemoved = (entry: ItemTarget) =>
    sent.removals.some((each) => sameTarget(each, entry))
  return {
    roadmap: settleFields(changes.roadmap, sent.roadmap),
    items: changes.items.flatMap((entry) => {
      if (isRemoved(entry)) return []
      const sentEntry = sent.items.find((each) => sameTarget(each, entry))
      if (!sentEntry) return [entry]
      const fields = settleFields(entry.fields, sentEntry.fields)
      if (isEmpty(fields)) return []
      return [
        { ...entry, item: applyItemChanges(entry.item, sentEntry), fields },
      ]
    }),
    newItems: changes.newItems.filter(({ id }) => !sentIds.has(id)),
    orders: changes.orders.filter(
      ({ placement }) =>
        !sent.orders.some((each) => each.placement === placement),
    ),
    removals: changes.removals.filter((entry) => !isRemoved(entry)),
  }
}

/**
 * `settlePublished`, then reconciled with `items`, the roadmap's items as read back after
 * the publish, when they were: that read lands before the publish settles, so an edit
 * made while it ran is based on the read's tags, each with its ID, only now (STY-149).
 */
export function settleReadBack(
  changes: RoadmapChanges,
  sent: RoadmapChanges,
  items: readonly RoadmapItem[] | undefined,
): RoadmapChanges {
  const settled = settlePublished(changes, sent)
  return items ? reconcileItems(settled, items) : settled
}

/**
 * Settles `sent` out of `changes` once a Save has landed, preserving any user `undos`
 * recorded while Save was in flight, awaiting read-back or unconfirmed, and reconciling
 * against `readBackItems` when supplied (STY-226 S1).
 */
export function settleAfterSave(
  changes: RoadmapChanges,
  sent: RoadmapChanges,
  undos: ReverseEdits | null,
  readBackItems?: readonly RoadmapItem[],
): RoadmapChanges {
  const settled = mergeReverseEdits(settlePublished(changes, sent), undos)
  return readBackItems ? reconcileItems(settled, readBackItems) : settled
}
