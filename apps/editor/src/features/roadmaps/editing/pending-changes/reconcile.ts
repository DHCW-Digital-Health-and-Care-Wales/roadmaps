import { findEditedItem } from "@/domain/roadmap/find-edited-item"
import { reconcileRemovals, removalOf } from "@/domain/roadmap/item-removal"
import { dropPublishedNewItems } from "@/domain/roadmap/new-item"
import type { Roadmap } from "@/domain/roadmap/roadmap"
import {
  type EditableItemField,
  holdsTags,
  isChoiceField,
  type ItemChanges,
  type ItemRemoval,
  itemValue,
  type RoadmapChanges,
  type RoadmapChoiceField,
  roadmapValue,
  tagsKnownById,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapItem } from "@/domain/roadmap/roadmap-item"

import {
  changedItemFields,
  type FieldChanges,
  isEmpty,
  pendingValues,
} from "./fields"

const NO_REPEATED_IDS: ReadonlySet<string> = new Set()

/**
 * Which entry edits which of `items`, by index: an item with an ID by its ID, one with
 * none at its place holding what was loaded (or that with the pending values). An entry
 * matching nothing is left out: its item was removed or changed by a co-lead (STY-026).
 */
export function matchItemChanges(
  items: readonly RoadmapItem[],
  changes: RoadmapChanges | undefined,
): ReadonlyMap<number, ItemChanges> {
  const matched = new Map<number, ItemChanges>()
  for (const entry of changes?.items ?? []) {
    const index = findEditedItem(
      items,
      NO_REPEATED_IDS,
      entry,
      pendingValues(entry),
    )
    if (index >= 0 && !matched.has(index)) matched.set(index, entry)
  }
  return matched
}

/**
 * Which removal removes which of `items`, by index, found as an edited item is
 * (`findEditedItem`): an item with an ID by its ID, one with none at its place holding
 * what was loaded. A removal matching nothing is left out: its item is gone, or a
 * co-lead changed or moved it, and the next publish says so (ADR-012 Option 13); no
 * other item is taken for it.
 */
export function matchRemovals(
  items: readonly RoadmapItem[],
  changes: RoadmapChanges | undefined,
): ReadonlyMap<number, ItemRemoval> {
  const matched = new Map<number, ItemRemoval>()
  for (const removal of changes?.removals ?? []) {
    const index = findEditedItem(items, NO_REPEATED_IDS, removal, [])
    if (index >= 0 && !matched.has(index)) matched.set(index, removal)
  }
  return matched
}

/** `fields` without each whose value `current` holds; `fields` itself if none. */
function dropHeld<F extends string>(
  fields: FieldChanges<F>,
  current: (field: F) => string | undefined,
): FieldChanges<F> {
  const held = (Object.keys(fields) as F[]).filter(
    (field) => fields[field]?.value === current(field),
  )
  if (held.length === 0) return fields
  return Object.fromEntries(
    Object.entries(fields).filter(([field]) => !held.includes(field as F)),
  ) as FieldChanges<F>
}

/**
 * `changes` after a fresh read of the roadmap's own text: each field it already holds is
 * dropped; bases stay as they were. `changes` itself when nothing is dropped. A family or
 * category read with no ID but a name, as a row reads while its list is missing, is not
 * known to be none, so "No family" or "No category" stays pending.
 */
export function reconcileRoadmap(
  changes: RoadmapChanges,
  roadmap: Roadmap,
): RoadmapChanges {
  const roadmapFields = dropHeld(changes.roadmap, (field) =>
    isChoiceField(field) && roadmapValue(roadmap, field) === ""
      ? noChoiceHeld(roadmap, field)
      : roadmapValue(roadmap, field),
  )
  return roadmapFields === changes.roadmap
    ? changes
    : { ...changes, roadmap: roadmapFields }
}

/** `""` if the roadmap holds no `field`, `undefined` if it names one the read can't link. */
function noChoiceHeld(
  roadmap: Roadmap,
  field: RoadmapChoiceField,
): string | undefined {
  const name = field === "familyId" ? roadmap.family : roadmap.category
  return name === null ? "" : undefined
}

/**
 * `changes` after a fresh read of the roadmap's items: each entry found follows its item
 * to its place in the read, without the fields the item already holds; an entry not
 * found is kept as it was. Bases stay as they were, and so does the content an entry
 * was loaded with, which a publish checks a repeated ID by (ADR-012): the entry only
 * takes the item's ID if it had none, and the value of each field it drops. A new item
 * the read holds is no longer pending (`dropPublishedNewItems`), nor is a removal of an
 * item it no longer holds, with that item's edits, and a removal found follows its item
 * (`reconcileRemovals`).
 */
export function reconcileItems(
  changes: RoadmapChanges,
  items: readonly RoadmapItem[],
): RoadmapChanges {
  return reconcileEdits(
    reconcileRemovals(dropPublishedNewItems(changes, items), items),
    items,
  )
}

/** `reconcileItems` for the edits to the items the roadmap already held. */
function reconcileEdits(
  changes: RoadmapChanges,
  items: readonly RoadmapItem[],
): RoadmapChanges {
  if (changes.items.length === 0) return changes
  const indexOf = new Map(
    [...matchItemChanges(items, changes)].map(([index, entry]) => [
      entry,
      index,
    ]),
  )
  const reconciled = changes.items.flatMap((entry): ItemChanges[] => {
    const position = indexOf.get(entry)
    const read = position === undefined ? undefined : items[position]
    if (position === undefined || read === undefined) return [entry]
    const pending = dropHeld(entry.fields, (field) =>
      heldValue(read, field, entry.fields[field]?.value),
    )
    if (isEmpty(pending)) return []
    const fields = withTagsBaseOf(read, entry.item, pending)
    const id = entry.item.id ?? read.id
    if (
      fields === entry.fields &&
      position === entry.position &&
      id === entry.item.id
    ) {
      return [entry]
    }
    const item = changedItemFields(entry)
      .filter((field) => fields[field] !== entry.fields[field])
      .reduce((loaded, field) => withFieldOf(loaded, read, field), {
        ...entry.item,
        id,
      })
    return [{ item, position, fields }]
  })
  return reconciled.length === changes.items.length &&
    reconciled.every((entry, index) => entry === changes.items[index])
    ? changes
    : { ...changes, items: reconciled }
}

/**
 * `fields` with a pending tags value based on `read`'s tags, once `read` knows each by
 * its ID and holds the base, but the entry's item does not know them all: a publish
 * settled with a later edit pending bases it on the tags it sent, any typed new with no
 * ID until a read gives one (STY-149), and the scratch's base is the item's tag IDs.
 */
function withTagsBaseOf(
  read: RoadmapItem,
  item: RoadmapItem,
  fields: ItemChanges["fields"],
): ItemChanges["fields"] {
  const { tags } = fields
  if (
    tags === undefined ||
    tagsKnownById(item) ||
    !tagsKnownById(read) ||
    !holdsTags(read, tags.base)
  ) {
    return fields
  }
  return { ...fields, tags: { ...tags, base: itemValue(read, "tags") } }
}

/** `read`'s value for `field`, or pending `value` when `read`'s tags hold it. */
function heldValue(
  read: RoadmapItem,
  field: EditableItemField,
  value: string | undefined,
): string {
  return field === "tags" && value !== undefined && holdsTags(read, value)
    ? value
    : itemValue(read, field)
}

/**
 * `item` with `from`'s `field`: English and Welsh, a placement with its horizon, tags
 * with whether they have Welsh, details with that and any Welsh as written, or
 * organisations with their unknown codes.
 */
function withFieldOf(
  item: RoadmapItem,
  from: RoadmapItem,
  field: EditableItemField,
): RoadmapItem {
  switch (field) {
    case "placement":
      return {
        ...item,
        placement: from.placement,
        writtenHorizon: from.writtenHorizon,
      }
    case "tags":
      return { ...item, tags: from.tags, hasWelshTags: from.hasWelshTags }
    case "organisationIds":
      return {
        ...item,
        organisationIds: from.organisationIds,
        unknownOrganisationCodes: from.unknownOrganisationCodes,
      }
    case "details":
      return {
        ...item,
        details: from.details,
        hasWelshDetails: from.hasWelshDetails,
        writtenWelshDetails: from.writtenWelshDetails,
      }
    default:
      return { ...item, [field]: from[field] }
  }
}

/**
 * Drops API-mode active edits to items no longer present in `items` (STY-186 D5, D8):
 * `reconcileItems` retains missing items for Google Sheets mode, while on the API every
 * loaded item carries a server UUID and deleted-item edits must be pruned so a dirty
 * Refresh never writes an orphan back to the scratch.
 */
export function pruneOrphanItemEdits(
  changes: RoadmapChanges,
  items: readonly RoadmapItem[],
): { readonly changes: RoadmapChanges; readonly droppedCount: number } {
  if (changes.items.length === 0) return { changes, droppedCount: 0 }
  const liveIds = new Set(items.flatMap(({ id }) => (id !== null ? [id] : [])))
  let droppedCount = 0
  const kept = changes.items.filter((entry) => {
    if (
      entry.item.id !== null &&
      !liveIds.has(entry.item.id) &&
      !removalOf(changes, entry)
    ) {
      droppedCount += 1
      return false
    }
    return true
  })
  if (droppedCount === 0) return { changes, droppedCount: 0 }
  return { changes: { ...changes, items: kept }, droppedCount }
}
