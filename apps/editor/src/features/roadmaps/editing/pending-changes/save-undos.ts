import { removalOf } from "@/domain/roadmap/item-removal"
import {
  EDITABLE_ITEM_FIELDS,
  EDITABLE_ROADMAP_FIELDS,
  type EditableItemField,
  type EditableRoadmapField,
  type FieldChange,
  type ItemChanges,
  type ItemRemoval,
  type NewItem,
  type RoadmapChanges,
  sameTarget,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import { isEmpty } from "./fields"
import { applyItemChanges, shownNewItem } from "./shown"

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

/** Mutable working copy of one item's reverse edits while recording a transition. */
interface MutableItemUndo {
  readonly item: RoadmapItem
  readonly position: number
  readonly fields: Map<EditableItemField, FieldChange>
}

/** Updates reverse edits for roadmap fields across one user transition relative to `sent`. */
function recordRoadmapSaveUndos(
  existing: Partial<Record<EditableRoadmapField, FieldChange>> | undefined,
  previous: RoadmapChanges["roadmap"],
  next: RoadmapChanges["roadmap"],
  sent: RoadmapChanges["roadmap"],
): Partial<Record<EditableRoadmapField, FieldChange>> {
  const entries = new Map<EditableRoadmapField, FieldChange>(
    Object.entries(existing ?? {}) as [EditableRoadmapField, FieldChange][],
  )
  for (const field of EDITABLE_ROADMAP_FIELDS) {
    const sentField = sent[field]
    if (sentField === undefined) continue
    if (next[field] !== undefined) {
      entries.delete(field)
    } else if (previous[field] !== undefined) {
      entries.set(field, { base: sentField.value, value: sentField.base })
    }
  }
  return Object.fromEntries(entries)
}

/**
 * Updates `existing.fields` in place for one sent item across a user transition; creates
 * and returns a new entry only when `existing` is `undefined` and at least one field was
 * undone, for the caller to append.
 */
function updateItemFieldUndos(
  existing: MutableItemUndo | undefined,
  sentEntry: ItemChanges,
  prevEntry: ItemChanges | undefined,
  nextEntry: ItemChanges | undefined,
  nextRemoved: boolean,
): MutableItemUndo | undefined {
  let entry = existing
  for (const field of EDITABLE_ITEM_FIELDS) {
    const sentField = sentEntry.fields[field]
    if (sentField === undefined) continue
    if (nextRemoved || nextEntry?.fields[field] !== undefined) {
      entry?.fields.delete(field)
      continue
    }
    if (prevEntry?.fields[field] === undefined) continue
    entry ??= {
      item: applyItemChanges(sentEntry.item, sentEntry),
      position: sentEntry.position,
      fields: new Map(),
    }
    entry.fields.set(field, { base: sentField.value, value: sentField.base })
  }
  return entry
}

/** Updates reverse edits for existing items across one user transition relative to `sent`. */
function recordItemSaveUndos(
  existing: readonly ItemChanges[] | undefined,
  previous: RoadmapChanges,
  next: RoadmapChanges,
  sent: RoadmapChanges,
): ItemChanges[] {
  const items: MutableItemUndo[] = (existing ?? []).map((entry) => ({
    item: entry.item,
    position: entry.position,
    fields: new Map(
      Object.entries(entry.fields) as [EditableItemField, FieldChange][],
    ),
  }))
  for (const sentEntry of sent.items) {
    if (removalOf(sent, sentEntry)) continue
    const reversedEntry = items.find((each) => sameTarget(each, sentEntry))
    const updated = updateItemFieldUndos(
      reversedEntry,
      sentEntry,
      previous.items.find((each) => sameTarget(each, sentEntry)),
      next.items.find((each) => sameTarget(each, sentEntry)),
      Boolean(removalOf(next, sentEntry)),
    )
    if (updated && !reversedEntry) items.push(updated)
  }
  return items.flatMap(({ item, position, fields }) =>
    fields.size === 0
      ? []
      : [{ item, position, fields: Object.fromEntries(fields) }],
  )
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
  const roadmap = recordRoadmapSaveUndos(
    existing?.roadmap,
    previous.roadmap,
    next.roadmap,
    sent.roadmap,
  )
  const items = recordItemSaveUndos(existing?.items, previous, next, sent)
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

/** Merges reversed item field edits into `settledItems` without overwriting later edits. */
function mergeItemReverseEdits(
  settledItems: readonly ItemChanges[],
  undoItems: readonly ItemChanges[],
): ItemChanges[] {
  const items = settledItems.map((entry) => ({
    ...entry,
    fields: { ...entry.fields },
  }))
  for (const reversed of undoItems) {
    const existing = items.find((each) => sameTarget(each, reversed))
    if (!existing) {
      items.push(reversed)
      continue
    }
    for (const [field, change] of Object.entries(reversed.fields) as [
      EditableItemField,
      FieldChange,
    ][]) {
      existing.fields[field] ??= change
    }
  }
  return items
}

/** Merges recorded `undos` into already-settled `RoadmapChanges` without overwriting later edits. */
export function mergeReverseEdits(
  settled: RoadmapChanges,
  undos: ReverseEdits | null,
): RoadmapChanges {
  if (!undos) return settled
  const roadmap: RoadmapChanges["roadmap"] = { ...settled.roadmap }
  for (const [field, change] of Object.entries(undos.roadmap) as [
    EditableRoadmapField,
    FieldChange,
  ][]) {
    roadmap[field] ??= change
  }
  const removals = [...settled.removals]
  for (const removal of undos.removals) {
    if (!removals.some((each) => sameTarget(each, removal))) {
      removals.push(removal)
    }
  }
  return {
    ...settled,
    roadmap,
    items: mergeItemReverseEdits(settled.items, undos.items),
    removals,
  }
}
