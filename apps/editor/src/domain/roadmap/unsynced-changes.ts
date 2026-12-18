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
  type EditableRoadmapField,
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
import type { RoadmapPlacement } from "./roadmap-placement"

type DeltaKind = "added" | "modified" | "undone"

interface UnsyncedRoadmapField {
  readonly field: EditableRoadmapField
  readonly kind: DeltaKind
}

interface UnsyncedItemField {
  readonly target: ItemTarget
  readonly field: EditableItemField
  readonly kind: DeltaKind
}

interface UnsyncedNewItem {
  readonly id: string
  readonly kind: DeltaKind
}

interface UnsyncedOrder {
  readonly placement: RoadmapPlacement
  readonly kind: DeltaKind
}

interface UnsyncedRemoval {
  readonly target: ItemTarget
  readonly kind: DeltaKind
}

/**
 * What differs between the tab's current `RoadmapChanges` and `lastSynced`:
 * - `count` counts user-visible unsynced units matching `countChanges` granularity when
 *   `lastSynced` is empty (roadmap fields, active item fields, new items, orders and
 *   removals — excluding dormant edits beneath removals and pure ordering metadata).
 * - `hasChanges` is `true` whenever the serialised scratch payload differs in any way
 *   (including dormant edits beneath removals, move order, or new-item order).
 */
export interface UnsyncedChanges {
  readonly roadmapFields: readonly UnsyncedRoadmapField[]
  readonly itemFields: readonly UnsyncedItemField[]
  readonly dormantItemFields: readonly UnsyncedItemField[]
  readonly newItems: readonly UnsyncedNewItem[]
  readonly orders: readonly UnsyncedOrder[]
  readonly removals: readonly UnsyncedRemoval[]
  readonly count: number
  readonly hasChanges: boolean
}

/**
 * Computes the unsynced delta between `current` and `lastSynced`.
 *
 * Edits added, modified (including `base` updates from conflict review or `overwrite`
 * flags from `markedUpdated`) and undone since `lastSynced` each appear in the delta;
 * edits reverted to match `lastSynced` drop out cleanly.
 */
export function unsyncedChanges(
  current: RoadmapChanges | undefined,
  lastSynced: RoadmapChanges | undefined,
): UnsyncedChanges {
  const now = current ?? NO_CHANGES
  const synced = lastSynced ?? NO_CHANGES

  const roadmapFields = diffRoadmapFields(now.roadmap, synced.roadmap)
  const { active: itemFields, dormant: dormantItemFields } = diffItemFields(
    now,
    synced,
  )
  const { entries: newItems, orderChanged: newItemOrderChanged } = diffNewItems(
    now.newItems,
    synced.newItems,
  )
  const orders = diffOrders(now.orders, synced.orders)
  const removals = diffRemovals(now.removals, synced.removals)
  const moveOrderChanged = hasMoveOrderDiff(now, synced)

  const count =
    roadmapFields.length +
    itemFields.length +
    newItems.length +
    orders.length +
    removals.length
  const hasChanges =
    count > 0 ||
    dormantItemFields.length > 0 ||
    newItemOrderChanged ||
    moveOrderChanged

  return {
    roadmapFields,
    itemFields,
    dormantItemFields,
    newItems,
    orders,
    removals,
    count,
    hasChanges,
  }
}

function diffRoadmapFields(
  current: RoadmapChanges["roadmap"],
  synced: RoadmapChanges["roadmap"],
): UnsyncedRoadmapField[] {
  const diffs: UnsyncedRoadmapField[] = []
  for (const field of EDITABLE_ROADMAP_FIELDS) {
    const now = current[field]
    const was = synced[field]
    if (now === undefined && was === undefined) continue
    if (now === undefined) {
      diffs.push({ field, kind: "undone" })
    } else if (was === undefined) {
      diffs.push({ field, kind: "added" })
    } else if (!sameRoadmapFieldChange(now, was)) {
      diffs.push({ field, kind: "modified" })
    }
  }
  return diffs
}

function sameRoadmapFieldChange(a: FieldChange, b: FieldChange): boolean {
  return (
    a.value.trim() === b.value.trim() &&
    a.base === b.base &&
    Boolean(a.overwrite) === Boolean(b.overwrite)
  )
}

function diffItemFields(
  current: RoadmapChanges,
  synced: RoadmapChanges,
): { active: UnsyncedItemField[]; dormant: UnsyncedItemField[] } {
  const active: UnsyncedItemField[] = []
  const dormant: UnsyncedItemField[] = []
  const matchedSynced = new Set<ItemChanges>()

  for (const nowEntry of current.items) {
    const wasEntry = synced.items.find((each) => sameTarget(each, nowEntry))
    if (wasEntry !== undefined) matchedSynced.add(wasEntry)
    const isDormant = Boolean(removalOf(current, nowEntry))
    const bucket = isDormant ? dormant : active
    collectEntryFieldDiffs(nowEntry, wasEntry, bucket)
  }

  for (const wasEntry of synced.items) {
    if (matchedSynced.has(wasEntry)) continue
    const isDormant =
      Boolean(removalOf(current, wasEntry)) ||
      Boolean(removalOf(synced, wasEntry))
    const bucket = isDormant ? dormant : active
    for (const field of EDITABLE_ITEM_FIELDS) {
      if (wasEntry.fields[field] !== undefined) {
        bucket.push({ target: wasEntry, field, kind: "undone" })
      }
    }
  }

  return { active, dormant }
}

function collectEntryFieldDiffs(
  nowEntry: ItemChanges,
  wasEntry: ItemChanges | undefined,
  bucket: UnsyncedItemField[],
): void {
  for (const field of EDITABLE_ITEM_FIELDS) {
    const now = nowEntry.fields[field]
    const was = wasEntry?.fields[field]
    if (now === undefined && was === undefined) continue
    if (now === undefined) {
      bucket.push({ target: wasEntry ?? nowEntry, field, kind: "undone" })
    } else if (was === undefined) {
      bucket.push({ target: nowEntry, field, kind: "added" })
    } else if (
      wasEntry !== undefined &&
      !sameItemFieldChange(field, now, nowEntry.item, was, wasEntry.item)
    ) {
      bucket.push({ target: nowEntry, field, kind: "modified" })
    }
  }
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

function diffNewItems(
  current: readonly NewItem[],
  synced: readonly NewItem[],
): { entries: UnsyncedNewItem[]; orderChanged: boolean } {
  const syncedById = new Map(synced.map((item) => [item.id, item]))
  const currentIds = new Set(current.map(({ id }) => id))
  const entries: UnsyncedNewItem[] = []

  for (const now of current) {
    const was = syncedById.get(now.id)
    if (was === undefined) {
      entries.push({ id: now.id, kind: "added" })
    } else if (!sameNewItemValues(now, was)) {
      entries.push({ id: now.id, kind: "modified" })
    }
  }
  for (const was of synced) {
    if (!currentIds.has(was.id)) {
      entries.push({ id: was.id, kind: "undone" })
    }
  }

  const orderChanged =
    entries.length === 0 &&
    current.some((item, index) => item.id !== synced[index]?.id)

  return { entries, orderChanged }
}

function sameNewItemValues(a: NewItem, b: NewItem): boolean {
  return EDITABLE_ITEM_FIELDS.every(
    (field) =>
      canonicalItemValue(field, a.values[field]) ===
      canonicalItemValue(field, b.values[field]),
  )
}

function diffOrders(
  current: RoadmapChanges["orders"],
  synced: RoadmapChanges["orders"],
): UnsyncedOrder[] {
  const syncedByPlacement = new Map(
    synced.map((order) => [order.placement, order]),
  )
  const currentPlacements = new Set(current.map(({ placement }) => placement))
  const diffs: UnsyncedOrder[] = []

  for (const now of current) {
    const was = syncedByPlacement.get(now.placement)
    if (was === undefined) {
      diffs.push({ placement: now.placement, kind: "added" })
    } else if (
      !sameOrder(now.items, was.items, sameOrderedItem) ||
      !sameOrder(now.base, was.base, sameOrderedItem)
    ) {
      diffs.push({ placement: now.placement, kind: "modified" })
    }
  }
  for (const was of synced) {
    if (!currentPlacements.has(was.placement)) {
      diffs.push({ placement: was.placement, kind: "undone" })
    }
  }
  return diffs
}

function diffRemovals(
  current: RoadmapChanges["removals"],
  synced: RoadmapChanges["removals"],
): UnsyncedRemoval[] {
  const diffs: UnsyncedRemoval[] = []
  const matchedSynced = new Set<ItemTarget>()

  for (const now of current) {
    const was = synced.find((each) => sameTarget(each, now))
    if (was === undefined) {
      diffs.push({ target: now, kind: "added" })
    } else {
      matchedSynced.add(was)
      if (changedFields(now.item, was.item).length > 0) {
        diffs.push({ target: now, kind: "modified" })
      }
    }
  }
  for (const was of synced) {
    if (!matchedSynced.has(was)) {
      diffs.push({ target: was, kind: "undone" })
    }
  }
  return diffs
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
