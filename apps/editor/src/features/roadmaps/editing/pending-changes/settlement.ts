import { removalOf } from "@/domain/roadmap/item-removal"
import {
  EDITABLE_ITEM_FIELDS,
  EDITABLE_ROADMAP_FIELDS,
  type ItemTarget,
  type EditableRoadmapField,
  type FieldChange,
  type ItemChanges,
  type ItemRemoval,
  type NewItem,
  type RoadmapChanges,
  sameTarget,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { type FieldChanges, isEmpty } from "./fields"
import { reconcileItems } from "./reconcile"
import { applyItemChanges, shownNewItem } from "./shown"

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

/**
 * Reverse edits recorded when a user explicitly undoes a sent roadmap field, item field
 * or pending new item while a Save is in flight, awaiting read-back or unconfirmed
 * (STY-226 S1).
 */
export interface ReverseEdits {
  readonly roadmap: Partial<Record<EditableRoadmapField, FieldChange>>
  readonly items: readonly ItemChanges[]
  readonly removals: readonly ItemRemoval[]
}

/** Updates reverse field undos: a re-entered field clears its undo; an undone sent field records one; otherwise keep any prior undo. */
function recordFieldUndos<F extends string>(
  fields: readonly F[],
  existing: FieldChanges<F> | undefined,
  previous: FieldChanges<F> | undefined,
  next: FieldChanges<F> | undefined,
  sent: FieldChanges<F>,
): FieldChanges<F> {
  const undos: FieldChanges<F> = {}
  for (const field of fields) {
    const change = sent[field]
    if (change && next?.[field]) continue
    const prior = existing?.[field]
    if (change && previous?.[field]) {
      undos[field] = { base: change.value, value: change.base }
    } else if (prior) undos[field] = prior
  }
  return undos
}

/** Updates reverse removals for pending new items withdrawn or restored relative to `sent`. */
function recordNewItemSaveUndos(
  existing: readonly ItemRemoval[] | undefined,
  previous: readonly NewItem[],
  next: readonly NewItem[],
  sent: readonly NewItem[],
): ItemRemoval[] {
  const removals = [...(existing ?? [])]
  for (const sentNew of sent) {
    const idx = removals.findIndex((each) => each.item.id === sentNew.id)
    if (next.some((each) => each.id === sentNew.id)) {
      if (idx !== -1) removals.splice(idx, 1)
      continue
    }
    if (idx === -1 && previous.some((each) => each.id === sentNew.id)) {
      removals.push({ item: shownNewItem(sentNew), position: -1 })
    }
  }
  return removals
}

/**
 * Updates `existing` reverse edits from one user store transition (`previous` → `next`)
 * relative to `sent`: any field or new item present in `sent` and `previous` that the
 * user's edit removed becomes a reverse edit from the saved value back to its base; any
 * field or new item re-entered by a later user edit clears its reverse entry so
 * `settlePublished` handles the new value directly. Never call for read reconciliation.
 */
export function recordUserSaveUndos(
  existing: ReverseEdits | null,
  previous: RoadmapChanges,
  next: RoadmapChanges,
  sent: RoadmapChanges,
): ReverseEdits | null {
  const roadmap = recordFieldUndos(
    EDITABLE_ROADMAP_FIELDS,
    existing?.roadmap,
    previous.roadmap,
    next.roadmap,
    sent.roadmap,
  )
  const items = [...(existing?.items ?? [])]
  for (const entry of sent.items) {
    if (removalOf(sent, entry)) continue
    const matches = (item: ItemChanges) => sameTarget(item, entry)
    const index = items.findIndex(matches)
    const fields = removalOf(next, entry)
      ? {}
      : recordFieldUndos(
          EDITABLE_ITEM_FIELDS,
          items[index]?.fields,
          previous.items.find(matches)?.fields,
          next.items.find(matches)?.fields,
          entry.fields,
        )
    if (isEmpty(fields)) {
      if (index >= 0) items.splice(index, 1)
      continue
    }
    const undo = { ...entry, item: applyItemChanges(entry.item, entry), fields }
    if (index >= 0) items[index] = undo
    else items.push(undo)
  }
  const removals = recordNewItemSaveUndos(
    existing?.removals,
    previous.newItems,
    next.newItems,
    sent.newItems,
  )
  if (isEmpty(roadmap) && items.length === 0 && removals.length === 0) {
    return null
  }
  return { roadmap, items, removals }
}

/** Merges recorded `undos` into already-settled `RoadmapChanges` without overwriting later edits. */
function mergeReverseEdits(
  settled: RoadmapChanges,
  undos: ReverseEdits | null,
): RoadmapChanges {
  if (!undos) return settled
  const items = [...settled.items]
  for (const reversed of undos.items) {
    const index = items.findIndex((each) => sameTarget(each, reversed))
    const current = items[index]
    if (current) {
      items[index] = {
        ...current,
        fields: { ...reversed.fields, ...current.fields },
      }
    } else {
      items.push(reversed)
    }
  }
  const removals = [...settled.removals]
  for (const removal of undos.removals) {
    if (!removals.some((each) => sameTarget(each, removal))) {
      removals.push(removal)
    }
  }
  return {
    ...settled,
    roadmap: { ...undos.roadmap, ...settled.roadmap },
    items,
    removals,
  }
}
