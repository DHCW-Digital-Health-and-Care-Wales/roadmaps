/**
 * Where an edited item is in a fresh read of its roadmap (ADR-012 §"Finding what to
 * write"), so a publish writes to that item or to none.
 */

import { type DetailLine, detailsOf, shownLevels } from "./item-details"
import {
  EDITABLE_ITEM_FIELDS,
  type EditableItemField,
  isItemTextField,
  type ItemTarget,
  type ItemTextField,
  itemValue,
  itemWelsh,
} from "./roadmap-changes"
import type { LocalisedDetails, RoadmapItem } from "./roadmap-item"

/**
 * The edited or removed item's index in `items`, or -1: by its ID, the first item
 * holding it, which must still hold what was loaded when `repeatedIds` has the ID;
 * with no ID, at its position, which must hold exactly what was loaded. Either may
 * instead hold that content with the pending values, written by a publish whose answer
 * was lost.
 */
export function findEditedItem(
  items: readonly RoadmapItem[],
  repeatedIds: ReadonlySet<string>,
  { item, position }: ItemTarget,
  pending: PendingItemValues,
): number {
  const index =
    item.id === null ? position : items.findIndex(({ id }) => id === item.id)
  const current = items[index]
  if (current === undefined) return -1
  if (item.id !== null && !repeatedIds.has(item.id)) return index
  return itemHoldsLoaded(current, item, pending) ? index : -1
}

/** An item's pending values, each with its field. */
export type PendingItemValues = readonly {
  field: EditableItemField
  value: string
}[]

/**
 * Whether `current` holds what `loaded` did when it was read, or that with the
 * `pending` values written, as a publish whose answer was lost leaves it.
 */
export function itemHoldsLoaded(
  current: RoadmapItem,
  loaded: RoadmapItem,
  pending: PendingItemValues,
): boolean {
  const edited = new Map(pending.map(({ field, value }) => [field, value]))
  return (
    sameContent(current, loaded, new Map()) ||
    sameContent(current, loaded, edited)
  )
}

/** Every part of an item but its ID, so its content can be compared. */
const CONTENT: Record<Exclude<keyof RoadmapItem, "id">, true> = {
  title: true,
  placement: true,
  writtenHorizon: true,
  description: true,
  expectedOutcome: true,
  phase: true,
  tags: true,
  hasWelshTags: true,
  organisationIds: true,
  unknownOrganisationCodes: true,
  details: true,
  hasWelshDetails: true,
  writtenWelshDetails: true,
}
const CONTENT_KEYS = Object.keys(CONTENT) as (keyof typeof CONTENT)[]

/**
 * Whether `current` holds `loaded`'s content, with `edited` fields' values replaced: a
 * text field's Welsh must still be `loaded`'s where both reads show it, a placed item has
 * no horizon as written, an item whose organisations were written has no unknown codes,
 * as only known ones are written (ADR-014), and details, edited or not, are compared as
 * the list the card shows (STY-039).
 */
function sameContent(
  current: RoadmapItem,
  loaded: RoadmapItem,
  edited: ReadonlyMap<EditableItemField, string>,
): boolean {
  return CONTENT_KEYS.every((key) => {
    if (key === "writtenHorizon" && edited.has("placement")) {
      return current.writtenHorizon === null
    }
    if (key === "unknownOrganisationCodes" && edited.has("organisationIds")) {
      return current.unknownOrganisationCodes.length === 0
    }
    if (!isEditable(key)) return sameValue(current[key], loaded[key])
    const value = edited.get(key)
    if (value === undefined) {
      // A set of organisations is the same in any order (ADR-014).
      if (key === "organisationIds") {
        return itemValue(current, key) === itemValue(loaded, key)
      }
      // Details are the same as the list the card shows, however their hyphens are
      // written (STY-039 D4): every level of it, not the three the field compares.
      if (key === "details") {
        return sameValue(shownDetails(current), shownDetails(loaded))
      }
      return sameValue(current[key], loaded[key])
    }
    // Pending details too are held only by the list the card shows as them (STY-039),
    // the Welsh as loaded, which an edit of the English keeps (STY-151 S1).
    if (key === "details") {
      return sameValue(shownDetails(current), {
        en: detailsOf(value),
        cy: shownOutline(loaded.details.cy),
      })
    }
    return (
      itemValue(current, key) === value &&
      (!isItemTextField(key) ||
        !welshShown(loaded, key, value) ||
        itemWelsh(current, key) === itemWelsh(loaded, key))
    )
  })
}

/**
 * Each field, in the form's order, whose content differs between two reads of an item,
 * as `itemHoldsLoaded` compares content: its English and Welsh, a placement with its
 * horizon as written, organisations as a set with the codes the list doesn't know, tags
 * with their Welsh, or as a set of IDs where they have them (STY-155 S1), and details
 * with their Welsh, as the lists the card shows, with any Welsh they leave out as
 * written (STY-070 S4, STY-151 S1).
 */
export function changedFields(
  loaded: RoadmapItem,
  current: RoadmapItem,
): EditableItemField[] {
  return EDITABLE_ITEM_FIELDS.filter(
    (field) =>
      !sameValue(fieldContent(loaded, field), fieldContent(current, field)),
  )
}

/** All an item holds for `field`, as `changedFields` compares it. */
function fieldContent(item: RoadmapItem, field: EditableItemField): unknown {
  switch (field) {
    case "placement":
      return [item.placement, item.writtenHorizon]
    case "tags":
      return tagIdSet(item) ?? [item.tags, item.hasWelshTags]
    case "organisationIds":
      return [itemValue(item, field), item.unknownOrganisationCodes]
    case "details":
      return [
        shownDetails(item),
        item.hasWelshDetails,
        item.writtenWelshDetails,
      ]
    default:
      return item[field]
  }
}

/**
 * An item's tags as a set of IDs, when the data source knows each by one, as the API
 * does (STY-145 D2, STY-155 S1): in no order, and the same set under a rename in the
 * tenant's list, as the API compares them. `null` for a spreadsheet's, compared in order
 * by name with whether they have Welsh, and for none, which that compares too.
 */
function tagIdSet({ tags }: RoadmapItem): string[] | null {
  const ids = tags.flatMap(({ id }) => (id === null ? [] : [id]))
  return ids.length > 0 && ids.length === tags.length ? ids.toSorted() : null
}

/**
 * Whether a field's Welsh is known both as loaded and as edited to `value`: a read
 * leaves out the Welsh of a field with no English.
 */
function welshShown(
  loaded: RoadmapItem,
  field: ItemTextField,
  value: string,
): boolean {
  return value !== "" && itemValue(loaded, field) !== ""
}

/**
 * An item's details as the card shows them in each language: each one's text, at the
 * level it shows at (STY-151 S1).
 */
function shownDetails({ details }: RoadmapItem): LocalisedDetails {
  return { en: shownOutline(details.en), cy: shownOutline(details.cy) }
}

/** An outline as the card shows it: each line's text, at the level it shows at. */
function shownOutline(outline: readonly DetailLine[]): DetailLine[] {
  const levels = shownLevels(outline.map(({ level }) => level))
  return outline.map(({ text }, index) => ({ text, level: levels[index] ?? 0 }))
}

function isEditable(key: string): key is EditableItemField {
  return (EDITABLE_ITEM_FIELDS as readonly string[]).includes(key)
}

/** Deep equality of plain data: strings, numbers, booleans, `null`, arrays, objects. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  return (
    aKeys.length === bKeys.length &&
    aKeys.every((key) => sameValue(Reflect.get(a, key), Reflect.get(b, key)))
  )
}
