/**
 * Unsynced local edits between a roadmap's current pending edits and the last server
 * copy confirmed by `GET`/`PUT …/scratch` (STY-226 S2, STY-186 D9, D11). Pure domain
 * logic so sync decisions and `1A2`/`1A3` unsynced counts share one definition, cleanly
 * handling added, modified, reverted and undone edits, dormant edits beneath removals,
 * and case-folded, whitespace-collapsed tag sets.
 */

import { changedFields } from "./find-edited-item"
import { detailsOf, detailsValue } from "./item-details"
import { removalOf } from "./item-removal"
import { sameOrder, sameOrderedItem } from "./placement-order"
import {
  EDITABLE_ITEM_FIELDS,
  EDITABLE_ROADMAP_FIELDS,
  type EditableItemField,
  type FieldChange,
  type ItemChanges,
  type ItemTarget,
  NO_CHANGES,
  type NewItem,
  organisationIdsOf,
  organisationIdsValue,
  type RoadmapChanges,
  sameTarget,
  tagNameKey,
  tagsKnownById,
  tagsOf,
} from "./roadmap-changes"
import type { RoadmapItem } from "./roadmap-item"

/**
 * Whether and how much the tab's current `RoadmapChanges` differ from `lastSynced`:
 * - `count` counts user-visible unsynced units matching `countChanges` granularity when
 *   `lastSynced` is empty (roadmap fields, active item fields, new items, orders and
 *   removals — excluding dormant edits beneath removals and pure ordering metadata).
 * - `hasChanges` is `true` whenever the serialised scratch payload differs in any way
 *   (including dormant edits beneath removals, move order, or new-item order).
 */
export interface UnsyncedChanges {
  readonly count: number
  readonly hasChanges: boolean
}

/**
 * Computes the unsynced delta count and payload-diff flag between `current` and `lastSynced`.
 *
 * Edits added, modified (including `base` updates from conflict review or `overwrite`
 * flags from `markedUpdated`) and undone since `lastSynced` each count as unsynced;
 * edits reverted to match `lastSynced` drop out cleanly.
 */
export function unsyncedChanges(
  current: RoadmapChanges | undefined,
  lastSynced: RoadmapChanges | undefined,
): UnsyncedChanges {
  const now = current ?? NO_CHANGES
  const synced = lastSynced ?? NO_CHANGES

  const roadmapDiffs = countRoadmapFieldDiffs(now.roadmap, synced.roadmap)
  const { active: itemDiffs, dormant: dormantDiffs } = countItemFieldDiffs(
    now,
    synced,
  )
  const { count: newItemDiffs, orderChanged: newItemOrderChanged } =
    countNewItemDiffs(now.newItems, synced.newItems)
  const orderDiffs = countOrderDiffs(now.orders, synced.orders)
  const removalDiffs = countRemovalDiffs(now.removals, synced.removals)

  const count =
    roadmapDiffs + itemDiffs + newItemDiffs + orderDiffs + removalDiffs
  const hasChanges =
    count > 0 ||
    dormantDiffs > 0 ||
    newItemOrderChanged ||
    hasMoveOrderDiff(now, synced)

  return { count, hasChanges }
}

function countRoadmapFieldDiffs(
  current: RoadmapChanges["roadmap"],
  synced: RoadmapChanges["roadmap"],
): number {
  let count = 0
  for (const field of EDITABLE_ROADMAP_FIELDS) {
    const now = current[field]
    const was = synced[field]
    if (now === undefined && was === undefined) continue
    if (
      now === undefined ||
      was === undefined ||
      !sameRoadmapFieldChange(now, was)
    ) {
      count += 1
    }
  }
  return count
}

function sameRoadmapFieldChange(a: FieldChange, b: FieldChange): boolean {
  return (
    a.value.trim() === b.value.trim() &&
    a.base === b.base &&
    Boolean(a.overwrite) === Boolean(b.overwrite)
  )
}

function countItemFieldDiffs(
  current: RoadmapChanges,
  synced: RoadmapChanges,
): { active: number; dormant: number } {
  let active = 0
  let dormant = 0
  const matchedSynced = new Set<ItemChanges>()

  for (const nowEntry of current.items) {
    const wasEntry = synced.items.find((each) => sameTarget(each, nowEntry))
    if (wasEntry !== undefined) matchedSynced.add(wasEntry)
    const diff = countEntryFieldDiffs(nowEntry, wasEntry)
    if (removalOf(current, nowEntry)) dormant += diff
    else active += diff
  }

  for (const wasEntry of synced.items) {
    if (matchedSynced.has(wasEntry)) continue
    const undone = countDefinedItemFields(wasEntry)
    const isDormant =
      Boolean(removalOf(current, wasEntry)) ||
      Boolean(removalOf(synced, wasEntry))
    if (isDormant) dormant += undone
    else active += undone
  }

  return { active, dormant }
}

function countDefinedItemFields(entry: ItemChanges): number {
  let count = 0
  for (const field of EDITABLE_ITEM_FIELDS) {
    if (entry.fields[field] !== undefined) count += 1
  }
  return count
}

function countEntryFieldDiffs(
  nowEntry: ItemChanges,
  wasEntry: ItemChanges | undefined,
): number {
  let count = 0
  for (const field of EDITABLE_ITEM_FIELDS) {
    const now = nowEntry.fields[field]
    const was = wasEntry?.fields[field]
    if (now === undefined && was === undefined) continue
    if (
      now === undefined ||
      was === undefined ||
      (wasEntry !== undefined &&
        !sameItemFieldChange(field, now, nowEntry.item, was, wasEntry.item))
    ) {
      count += 1
    }
  }
  return count
}

function sameItemFieldChange(
  field: EditableItemField,
  a: FieldChange,
  aItem: RoadmapItem,
  b: FieldChange,
  bItem: RoadmapItem,
): boolean {
  if (Boolean(a.overwrite) !== Boolean(b.overwrite)) return false
  if (
    canonicalItemValue(field, a.value) !== canonicalItemValue(field, b.value)
  ) {
    return false
  }
  if (field === "tags") {
    return sameTagBase(a, aItem, b, bItem)
  }
  if (field === "organisationIds" || field === "details") {
    return (
      canonicalItemValue(field, a.base) === canonicalItemValue(field, b.base)
    )
  }
  return a.base === b.base
}

function sameTagBase(
  a: FieldChange,
  aItem: RoadmapItem,
  b: FieldChange,
  bItem: RoadmapItem,
): boolean {
  const aIds = baseTagIdSet(aItem)
  const bIds = baseTagIdSet(bItem)
  if (aIds !== null && bIds !== null) return aIds === bIds
  if (aIds !== null || bIds !== null) return false
  return foldedTagSetKey(a.base) === foldedTagSetKey(b.base)
}

function baseTagIdSet(item: RoadmapItem): string | null {
  if (item.tags.length === 0) return ""
  if (!tagsKnownById(item)) return null
  return [...new Set(item.tags.flatMap(({ id }) => (id === null ? [] : [id])))]
    .toSorted()
    .join("\n")
}

function canonicalItemValue(field: EditableItemField, raw: string): string {
  switch (field) {
    case "tags":
      return foldedTagSetKey(raw)
    case "organisationIds":
      return organisationIdsValue(organisationIdsOf(raw))
    case "details":
      return detailsValue(detailsOf(raw))
    default:
      return raw.trim()
  }
}

function foldedTagSetKey(value: string): string {
  return [...new Set(tagsOf(value).map(tagNameKey))].toSorted().join("\n")
}

function countNewItemDiffs(
  current: readonly NewItem[],
  synced: readonly NewItem[],
): { count: number; orderChanged: boolean } {
  const syncedById = new Map(synced.map((item) => [item.id, item]))
  const currentIds = new Set(current.map(({ id }) => id))
  let count = 0

  for (const now of current) {
    const was = syncedById.get(now.id)
    if (was === undefined || !sameNewItemValues(now, was)) {
      count += 1
    }
  }
  for (const was of synced) {
    if (!currentIds.has(was.id)) count += 1
  }

  const orderChanged =
    count === 0 && current.some((item, index) => item.id !== synced[index]?.id)

  return { count, orderChanged }
}

function sameNewItemValues(a: NewItem, b: NewItem): boolean {
  return EDITABLE_ITEM_FIELDS.every(
    (field) =>
      canonicalItemValue(field, a.values[field]) ===
      canonicalItemValue(field, b.values[field]),
  )
}

function countOrderDiffs(
  current: RoadmapChanges["orders"],
  synced: RoadmapChanges["orders"],
): number {
  const syncedByPlacement = new Map(
    synced.map((order) => [order.placement, order]),
  )
  const currentPlacements = new Set(current.map(({ placement }) => placement))
  let count = 0

  for (const now of current) {
    const was = syncedByPlacement.get(now.placement)
    if (
      was === undefined ||
      !sameOrder(now.items, was.items, sameOrderedItem) ||
      !sameOrder(now.base, was.base, sameOrderedItem)
    ) {
      count += 1
    }
  }
  for (const was of synced) {
    if (!currentPlacements.has(was.placement)) count += 1
  }
  return count
}

function countRemovalDiffs(
  current: RoadmapChanges["removals"],
  synced: RoadmapChanges["removals"],
): number {
  let count = 0
  const matchedSynced = new Set<ItemTarget>()

  for (const now of current) {
    const was = synced.find((each) => sameTarget(each, now))
    if (was === undefined) {
      count += 1
    } else {
      matchedSynced.add(was)
      if (changedFields(now.item, was.item).length > 0) {
        count += 1
      }
    }
  }
  for (const was of synced) {
    if (!matchedSynced.has(was)) count += 1
  }
  return count
}

/**
 * Whether items moved to the same destination placement changed relative move order
 * (`STY-051` D3), which changes what `PUT …/scratch` sends in `items[]`.
 */
function hasMoveOrderDiff(
  current: RoadmapChanges,
  synced: RoadmapChanges,
): boolean {
  const byPlacement = (changes: RoadmapChanges) => {
    const grouped = new Map<string, string[]>()
    for (const entry of changes.items) {
      if (entry.fields.placement === undefined || removalOf(changes, entry)) {
        continue
      }
      const placement = entry.fields.placement.value.trim()
      const key = entry.item.id ?? `at-${String(entry.position)}`
      const list = grouped.get(placement)
      if (list) list.push(key)
      else grouped.set(placement, [key])
    }
    return grouped
  }
  const now = byPlacement(current)
  const was = byPlacement(synced)
  if (now.size !== was.size) return true
  for (const [placement, keys] of now) {
    const other = was.get(placement)
    if (!other) return true
    if (
      keys.length !== other.length ||
      keys.some((key, index) => key !== other[index])
    ) {
      return true
    }
  }
  return false
}
