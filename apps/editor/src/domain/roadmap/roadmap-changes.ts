import { collapseWhiteSpace } from "@/lib/text"

import { detailsValue } from "./item-details"
import type { LocalisedText } from "./localised-text"
import type { Roadmap } from "./roadmap"
import type { RoadmapItem, RoadmapTag } from "./roadmap-item"
import type { RoadmapPlacement } from "./roadmap-placement"

/** The roadmap's own text a Product Lead may edit, in English only (ADR-012). */
export const ROADMAP_TEXT_FIELDS = [
  "title",
  "statusLabel",
  "productLead",
  "vision",
  "serviceDescription",
] as const satisfies readonly (keyof Roadmap)[]

export type RoadmapTextField = (typeof ROADMAP_TEXT_FIELDS)[number]

/**
 * The roadmap's family and category, chosen from their lists by ID, `""` for none
 * (ADR-013): the ID is the base a conflict is found by, so a rename is none.
 */
export const ROADMAP_CHOICE_FIELDS = [
  "familyId",
  "categoryId",
] as const satisfies readonly (keyof Roadmap)[]

export type RoadmapChoiceField = (typeof ROADMAP_CHOICE_FIELDS)[number]

/**
 * Every roadmap field a Product Lead may edit, in the form's order: its text, its family
 * and category, then the date it was last updated, `YYYY-MM-DD` or `""` for none
 * (STY-036).
 */
export const EDITABLE_ROADMAP_FIELDS = [
  ...ROADMAP_TEXT_FIELDS,
  ...ROADMAP_CHOICE_FIELDS,
  "lastUpdated",
] as const

export type EditableRoadmapField = (typeof EDITABLE_ROADMAP_FIELDS)[number]

/**
 * A family's value when its row names one the family list doesn't have (STY-027 S8):
 * never an ID, so choosing "No family" over it is an edit.
 */
export const UNLISTED_FAMILY = "(unlisted)"

export function isChoiceField(
  field: EditableRoadmapField,
): field is RoadmapChoiceField {
  return (ROADMAP_CHOICE_FIELDS as readonly string[]).includes(field)
}

/** An item's text a Product Lead may edit, in English only (ADR-012). */
export const ITEM_TEXT_FIELDS = [
  "title",
  "description",
  "expectedOutcome",
  "phase",
] as const satisfies readonly (keyof RoadmapItem)[]

export type ItemTextField = (typeof ITEM_TEXT_FIELDS)[number]

/**
 * Every item field a Product Lead may edit, in the order used for publishing and
 * conflicts. Only the form puts placement immediately after the title (STY-292).
 * Here the text fields come first, then placement, chosen by ID, `""` for none
 * (ADR-014). The ID is the base a conflict is found by. An unplaced item has none,
 * whatever its horizon says. Then its tags,
 * the English ones in order as one value (`tagsValue`, STY-037), so a co-lead's
 * reordering is a conflict. Then its organisations, a set of IDs as one value
 * (`organisationIdsValue`), so a co-lead's reordering is no change and their other set
 * is a conflict. Then its details, the English ones as the list they show as, as one
 * value (`detailsValue`, STY-039), so a co-lead's other hyphens for the same list are no
 * change. A field that is not text needs its own case in `findEditedItem`, which
 * compares every other part of an item, and in `applyItemChanges` and `withFieldOf`
 * (`pending-changes.ts`).
 */
export const EDITABLE_ITEM_FIELDS = [
  ...ITEM_TEXT_FIELDS,
  "placement",
  "tags",
  "organisationIds",
  "details",
] as const

export type EditableItemField = (typeof EDITABLE_ITEM_FIELDS)[number]

/**
 * An item's fields as a form gives them, each as its edit's value is typed or chosen,
 * and any left out: what an edit changes, or what a new item starts with.
 */
export type ItemValues = Partial<Record<EditableItemField, string>>

export function isItemTextField(
  field: EditableItemField,
): field is ItemTextField {
  return (ITEM_TEXT_FIELDS as readonly string[]).includes(field)
}

/**
 * The roadmap's value for `field`, `""` for none: its English for text, an ID for a
 * family or category, or `UNLISTED_FAMILY`, or its date, `YYYY-MM-DD`.
 */
export function roadmapValue(
  roadmap: Roadmap,
  field: EditableRoadmapField,
): string {
  switch (field) {
    case "title":
      return roadmap.title.en
    case "productLead":
      return roadmap.productLead ?? ""
    case "familyId":
      return (
        roadmap.familyId ?? (roadmap.familyNotListed ? UNLISTED_FAMILY : "")
      )
    case "categoryId":
      return roadmap.categoryId ?? ""
    case "lastUpdated":
      return roadmap.lastUpdated ?? ""
    default:
      return roadmap[field]?.en ?? ""
  }
}

/**
 * The item's value for `field`, `""` for none: its English for text, its placement's
 * ID, its English tags as one value, its organisations' IDs as one value, or its English
 * details as one value.
 */
export function itemValue(item: RoadmapItem, field: EditableItemField): string {
  switch (field) {
    case "title":
      return item.title.en
    case "placement":
      return item.placement ?? ""
    case "tags":
      return tagsValue(item.tags.map(({ en }) => en))
    case "organisationIds":
      return organisationIdsValue(item.organisationIds)
    case "details":
      return detailsValue(item.details.en)
    default:
      return item[field]?.en ?? ""
  }
}

/**
 * A set of organisation IDs as one field value (ADR-014): no repeats, sorted and comma
 * separated, so the same set is the same value however it was read or ticked; `""` for
 * none.
 */
export function organisationIdsValue(ids: Iterable<string>): string {
  return [...new Set(ids)].sort(byCodeUnit).join(",")
}

/** The IDs of an `organisationIdsValue`, as it orders them. */
export function organisationIdsOf(value: string): string[] {
  return value === "" ? [] : value.split(",")
}

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** A comma or a line break ends a tag (STY-037 D5), so no tag holds either. */
export const TAG_SEPARATOR = /[,\n]/

/**
 * An item's English tags as one field value (STY-037 D4, D5): in order, separated by a
 * comma and a space, each trimmed, none blank or repeated exactly, as a read gives
 * them; `""` for none. The order is part of the value, so a co-lead's reordering is a
 * change.
 */
export function tagsValue(tags: Iterable<string>): string {
  return tagsOf([...tags].join(",")).join(", ")
}

/** The tags of a `tagsValue`, in its order. */
export function tagsOf(value: string): string[] {
  return [
    ...new Set(
      value
        .split(TAG_SEPARATOR)
        .map((tag) => tag.trim())
        .filter((tag) => tag !== ""),
    ),
  ]
}

/**
 * The tags of `value`, a pending `tagsValue`, in its order: each `item` holds by that
 * name as it holds it, its ID and any Welsh kept, and one typed new in English alone,
 * with no ID until it is published (STY-155 S1).
 */
export function pendingTags(item: RoadmapItem, value: string): RoadmapTag[] {
  const held = new Map(item.tags.map((tag) => [tag.en, tag]))
  return tagsOf(value).map((en) => held.get(en) ?? { id: null, en, cy: "" })
}

/**
 * Case-folded, whitespace-collapsed key for deduplicating scratch tag identities
 * across syncs (STY-186 D9, D10; matches the API's `name.en.lower()` uniqueness check).
 */
export function tagNameKey(name: string): string {
  return collapseWhiteSpace(name).toLowerCase()
}

/**
 * Whether the data source knows each of `item`'s tags by an ID, as the API does
 * (STY-145 D2, STY-155 S1): its tags are then a set, in no order, and the same set under
 * a rename in the tenant's list. A spreadsheet's are not, and nor are none.
 */
export function tagsKnownById({ tags }: RoadmapItem): boolean {
  return tags.length > 0 && tags.every(({ id }) => id !== null)
}

/**
 * Whether `item`'s tags, as read, hold `value`, a pending `tagsValue`: tags known by their
 * IDs as a set, by English name in any case, as the API matches a name typed (STY-155,
 * STY-149); others only as the very value, in its order (STY-037).
 */
export function holdsTags(item: RoadmapItem, value: string): boolean {
  const held = itemValue(item, "tags")
  if (!tagsKnownById(item)) return held === value
  // A set, as the API holds one tag for names typed in two cases.
  const folded = (tags: string) =>
    [...new Set(tagsOf(tags).map((tag) => tag.toLowerCase()))]
      .toSorted()
      .join("\n")
  return folded(held) === folded(value)
}

/** The item's Welsh for `field`, `""` for none: never edited, so never written. */
export function itemWelsh(item: RoadmapItem, field: ItemTextField): string {
  return field === "title" ? item.title.cy : (item[field]?.cy ?? "")
}

/** A field's pending value, with the value it was first edited from. */
export interface FieldChange {
  /** The value when the field was first edited; `""` for none. */
  base: string
  /** The value to publish, as typed or chosen; `""` clears an optional field. */
  value: string
  /**
   * Published over whatever the field then holds, `base` unused: never a conflict. Only
   * `markedUpdated` sets it.
   */
  overwrite?: true
}

/**
 * `changes` with the roadmap's `Last updated` set to `today`, `YYYY-MM-DD`, over
 * whatever it holds when published, never a conflict: the "Mark as updated today" tick
 * box (STY-036 S6, S9). Unticked (`today` undefined), or with a date already pending,
 * which is published instead (S7), `changes` is given back as it is.
 */
export function markedUpdated(
  changes: RoadmapChanges,
  today: string | undefined,
): RoadmapChanges {
  if (today === undefined || changes.roadmap.lastUpdated) return changes
  return {
    ...changes,
    roadmap: {
      ...changes.roadmap,
      lastUpdated: { base: "", value: today, overwrite: true },
    },
  }
}

/**
 * An item the roadmap held when last loaded, with what is needed to find it again in a
 * later read (ADR-012, _Finding what to write_): by its ID, or with none at its place,
 * holding what it held.
 */
export interface ItemTarget {
  /** The item as last loaded. */
  item: RoadmapItem
  /** Its 0-based place among the roadmap's items when last loaded. */
  position: number
}

/** One item's pending changes, with what is needed to find it again (ADR-012). */
export interface ItemChanges extends ItemTarget {
  fields: Partial<Record<EditableItemField, FieldChange>>
}

/**
 * An item the roadmap holds that the Product Lead has removed and not yet published
 * (STY-070): publishing deletes its row. Its `item` is the base a co-lead's change is
 * found by, as a field's is: any field of it a co-lead changes since is a conflict
 * (STY-049 D2). An edit of the item stays in `RoadmapChanges.items`, beneath the
 * removal: it is neither published nor counted while the item is removed, and is
 * pending again once the removal is undone (STY-049 D5).
 */
export type ItemRemoval = ItemTarget

/**
 * Whether two items of one read's changes, an edit's or a removal's, are one item: by
 * its ID, or by its place with none.
 */
export function sameTarget(a: ItemTarget, b: ItemTarget): boolean {
  return a.item.id !== null || b.item.id !== null
    ? a.item.id === b.item.id
    : a.position === b.position
}

/**
 * An item a Product Lead has added and not yet published (STY-045). It has no base, as
 * nothing held it before: no change a co-lead makes is a conflict with it.
 */
export interface NewItem {
  /**
   * Made when it was added, not when it is published, so a later read of the roadmap
   * that holds an item with it tells that its write landed (ADR-012).
   */
  id: string
  /**
   * Each field's value as an edit's `FieldChange.value` holds it, `""` for none. Its
   * title is never blank and its placement is one of the six: never unplaced (ADR-014).
   */
  values: Readonly<Record<EditableItemField, string>>
}

/**
 * One item of a placement's order, as a later read of the roadmap finds it again
 * (`findOrderedItems`): by its ID, which for a new item is the one it was added with;
 * or, with no ID yet, by what it held when read, looked for first at `position`, its
 * 0-based place among the roadmap's items then.
 */
export type OrderedItem =
  { id: string } | { id: null; item: RoadmapItem; position: number }

/**
 * A placement's order as a pending edit (ADR-012, _STY-050 amendments_): one value,
 * compared whole, as an item's tags are. It exists only once the Product Lead reorders
 * the placement, and no longer once it is the order the placement would show without
 * it.
 */
export interface PlacementOrder {
  placement: RoadmapPlacement
  /**
   * The placement's items as loaded when it was first reordered, in their order: what a
   * co-lead's change to them is found by. "Keep mine" makes it the order then found.
   */
  base: readonly OrderedItem[]
  /**
   * The items to publish the placement with, in order: those it holds, bar any moved
   * out, the items moved in and the new ones. An item it lacks joins it last, and one it
   * names that the placement no longer holds is left out (`arrangedOrder`).
   */
  items: readonly OrderedItem[]
}

/**
 * Every pending change to one roadmap: its own fields, its items', the items new to it,
 * in the order they were added, the order of each placement reordered, one a
 * placement, and the items removed, one an item (ADR-012). The items moved to another
 * placement are in the order they were moved, whatever else of `items` lies between:
 * publishing puts them last there in that order (STY-051 D3), unless the placement's
 * order says where (STY-050). A removed item stays in any order that names it, so
 * undoing the removal puts it back where it was, but leaves the order as published
 * (STY-070 S1).
 */
export interface RoadmapChanges {
  roadmap: Partial<Record<EditableRoadmapField, FieldChange>>
  items: readonly ItemChanges[]
  newItems: readonly NewItem[]
  orders: readonly PlacementOrder[]
  removals: readonly ItemRemoval[]
}

/** A roadmap with nothing pending. */
export const NO_CHANGES: RoadmapChanges = {
  roadmap: {},
  items: [],
  newItems: [],
  orders: [],
  removals: [],
}

/**
 * A field a co-lead changed since it was edited: its current value differs from both
 * its base and its pending value (ADR-012 Option 12), or one that has `gainedWelsh`,
 * so it can't be written.
 */
export type FieldConflict = (
  | { subject: "roadmap"; field: EditableRoadmapField }
  | { subject: "item"; item: ItemChanges; field: EditableItemField }
) & {
  base: string
  /** The pending value, trimmed. */
  pending: string
  current: string
  /**
   * With an item's `tags`, the tags `current` names, each with its ID, where the data
   * source gives them, as the API's conflict does (STY-155 S1): "Keep mine" then edits
   * from them, so the tags it is based on travel with the change, held nowhere else.
   */
  currentTags?: readonly RoadmapTag[]
  /**
   * The item's tags, or its details, have gained Welsh versions since it was read, so
   * the pending ones can't be written whatever `current` holds (STY-037 S22, STY-039
   * S19): only giving the change up settles it.
   */
  gainedWelsh?: true
}

/**
 * A placement's order a co-lead changed since it was reordered: the placement's items,
 * as the publish read them, are in neither the order's base nor the order it would
 * publish (ADR-012 Option 12 applied to the order), so a co-lead reordered them, or
 * added, moved in, moved out or removed one (STY-050 S10).
 */
export interface OrderConflict {
  subject: "order"
  placement: RoadmapPlacement
  base: readonly OrderedItem[]
  /** The pending order, as it was sent. */
  pending: readonly OrderedItem[]
  /** The placement's items as the publish read them, in order, each with its title. */
  current: readonly { item: OrderedItem; title: LocalisedText }[]
}

/**
 * An item removed that a co-lead changed since it was loaded (STY-049 D2, STY-070 S4):
 * anything a field of it holds, its placement and its Welsh included, differs from the
 * removal's `item`. A co-lead's reorder of its placement alone is none.
 */
export interface RemovalConflict {
  subject: "removal"
  /** The very removal given. */
  removal: ItemRemoval
  /** The item as the publish read it. */
  current: RoadmapItem
  /**
   * Each field the co-lead changed, in `EDITABLE_ITEM_FIELDS` order, with its value
   * as loaded beside as read. A field whose two values are the same changed in what
   * only `current` shows: its Welsh, an unplaced item's horizon as written, or an
   * organisation the list doesn't know.
   */
  fields: { field: EditableItemField; base: string; current: string }[]
}

/**
 * What stops a publish for review: a field or an order a co-lead changed too, or an
 * item removed that they changed.
 */
export type Conflict = FieldConflict | OrderConflict | RemovalConflict

/**
 * What publishing a roadmap's changes came to. Every outcome but `published` wrote none
 * of them to the roadmap, except `unconfirmed`, which may have written everything. A tag
 * typed new may be in the tenant's list either way, as the API adds each before the
 * roadmap's changes are saved (STY-155 S1).
 */
export type PublishOutcome =
  /**
   * Every change is in the data source (or already was). `public` is whether the roadmap
   * is published once it is, when the data source says: the API republishes only a
   * roadmap published as it saves, which a co-lead may have changed since the page read
   * it (STY-148 D1). Without it, the roadmap is as the page read it.
   */
  | { status: "published"; public?: boolean }
  /**
   * The write's answer never arrived and a check could not settle whether it was
   * applied (ADR-012 Option 16): the changes may be in the data source.
   */
  | { status: "unconfirmed" }
  /** The roadmap is no longer listed; nothing was written. */
  | { status: "roadmap-not-found" }
  /**
   * A co-lead's change conflicts, or an item edited or removed can no longer be found;
   * nothing was written, a new item neither, which is never one of either.
   * `missingItems` are the very `ItemChanges` and `ItemRemoval`s given.
   */
  | {
      status: "refused"
      conflicts: Conflict[]
      missingItems: (ItemChanges | ItemRemoval)[]
    }
  | NotListedRefusal

/**
 * Choices a publish sent that their lists no longer hold (STY-149 S3): the roadmap's
 * family or category, chosen by ID, and the tags and organisations given to its items,
 * one a tag retired. None of the changes was written to the roadmap.
 */
export interface UnlistedChoices {
  /** The roadmap's family or category, each with the ID chosen. */
  fields: { field: RoadmapChoiceField; id: string }[]
  /** Each item given a choice no longer listed, in the order refused (STY-271 S3). */
  items: UnlistedItemChoices[]
}

/** The choices no longer listed that one item was given. */
export interface UnlistedItemChoices {
  /** The item's ID, a new item's own; `null` for one the spreadsheet gives none. */
  itemId: string | null
  /** The item's title as it was sent: as loaded, with its pending edit. */
  title: LocalisedText
  /** The tags that are retired, by their names as the item holds them. */
  tags: LocalisedText[]
  /** The organisations that are retired or no longer listed, by ID. */
  organisationIds: string[]
}

/** The ID and title that name an edited or new item in a refusal, its title as sent. */
export function refusedItem(
  entry: ItemChanges | NewItem,
): Pick<UnlistedItemChoices, "itemId" | "title"> {
  if ("values" in entry) {
    return { itemId: entry.id, title: { en: entry.values.title, cy: "" } }
  }
  const { id, title } = entry.item
  return {
    itemId: id,
    title: { ...title, en: entry.fields.title?.value ?? title.en },
  }
}

/**
 * A publish refused for choices no longer listed (STY-149 S3), as publishing the roadmap
 * with its changes is too: the pending changes are kept for the Product Lead to change.
 */
export interface NotListedRefusal {
  status: "not-listed"
  unlisted: UnlistedChoices
}
