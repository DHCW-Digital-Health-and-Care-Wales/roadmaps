/**
 * What differs between two saved versions of a roadmap (STY-285), worked out once so
 * that whatever shows a comparison agrees with whatever else does (EPC-032 Design 2).
 */

import {
  type ComparedItemField,
  comparedItemFields,
  type ComparedProductField,
  comparedProductFields,
} from "./compared-fields"
import type { Organisation } from "./organisation"
import type { RoadmapItem, RoadmapTag } from "./roadmap-item"
import { ROADMAP_PLACEMENTS, type RoadmapPlacement } from "./roadmap-placement"
import type {
  RoadmapSnapshotDetail,
  RoadmapSnapshotMetadata,
} from "./roadmap-snapshot"

/** An item as a saved version holds it: known by its ID, in a horizon or section. */
export interface SavedItem extends RoadmapItem {
  id: string
  placement: RoadmapPlacement
}

/** An item both versions have that was moved, edited or both: one change. */
interface ChangedItem {
  readonly kind: "changed"
  readonly before: SavedItem
  readonly after: SavedItem
  /** Whether its horizon or section differs: `before.placement` and `after.placement`. */
  readonly moved: boolean
  readonly edited: boolean
  /** Every field it has in either version, changed or not. */
  readonly fields: readonly ComparedItemField[]
}

type ItemChange =
  | ChangedItem
  | { readonly kind: "added"; readonly item: SavedItem }
  | { readonly kind: "removed"; readonly item: SavedItem }

type ComparedItem =
  ItemChange | { readonly kind: "same"; readonly item: SavedItem }

/**
 * A horizon's or section's items in another order: those in it in both versions, as each
 * version orders them. Never credited to an item.
 */
interface OrderChange {
  readonly kind: "order"
  readonly placement: RoadmapPlacement
  readonly before: readonly SavedItem[]
  readonly after: readonly SavedItem[]
}

/** The product details, one change however many of their fields differ. */
interface ProductDetails {
  readonly kind: "product-details"
  readonly edited: boolean
  /** Every field either version has, changed or not. */
  readonly fields: readonly ComparedProductField[]
}

interface ComparedPlacement {
  readonly placement: RoadmapPlacement
  readonly order: OrderChange | null
  /**
   * What to show here: the items the newer version has here, in its order, with each
   * removed item where it was among them.
   */
  readonly items: readonly ComparedItem[]
}

/** What happened to **Last updated**, a calendar date, where nothing else differs. */
type LastUpdatedChange =
  | { readonly kind: "same" }
  | { readonly kind: "added"; readonly to: string }
  | { readonly kind: "removed"; readonly from: string }
  | { readonly kind: "changed"; readonly from: string; readonly to: string }

export interface VersionComparison {
  /** The version with the lower revision. */
  readonly from: RoadmapSnapshotMetadata
  readonly to: RoadmapSnapshotMetadata
  readonly productDetails: ProductDetails
  /** Every horizon and section in page order, with or without items. */
  readonly placements: readonly ComparedPlacement[]
  /**
   * The changes above in page order, each once and the same object: the product details,
   * then at each horizon or section its order and its items.
   */
  readonly changes: readonly (ProductDetails | OrderChange | ItemChange)[]
  /** Only where `changes` is empty; otherwise `null`, as the date is no change. */
  readonly lastUpdated: LastUpdatedChange | null
  /** The organisations either version's items name, by today's names. */
  readonly organisations: readonly Organisation[]
}

/** Compares two saved versions of one roadmap, given in either order. */
export function compareVersions(
  one: RoadmapSnapshotDetail,
  other: RoadmapSnapshotDetail,
): VersionComparison {
  const [from, to] =
    one.revision <= other.revision ? [one, other] : [other, one]
  // A name can change between the two reads, so both versions take the newer's.
  const tags = byId([...from.items, ...to.items].flatMap((item) => item.tags))
  const organisations = byId([...from.organisations, ...to.organisations])
  const before = savedItems(from, tags)
  const after = savedItems(to, tags)

  const fields = comparedProductFields(from.roadmap, to.roadmap)
  const productDetails: ProductDetails = {
    kind: "product-details",
    edited: fields.some(({ changed }) => changed),
    fields,
  }
  const placements = ROADMAP_PLACEMENTS.map((placement) => ({
    placement,
    order: orderChange(placement, before, after),
    items: comparedItems(placement, before, after, organisations),
  }))
  const changes = [
    ...(productDetails.edited ? [productDetails] : []),
    ...placements.flatMap(({ order, items }) => [
      ...(order ? [order] : []),
      ...items.filter((item) => item.kind !== "same"),
    ]),
  ]
  return {
    from,
    to,
    productDetails,
    placements,
    changes,
    lastUpdated:
      changes.length === 0
        ? lastUpdatedChange(from.roadmap.lastUpdated, to.roadmap.lastUpdated)
        : null,
    organisations: [...organisations.values()],
  }
}

/** Entries by ID, the last given holding each. */
function byId<Entry extends { readonly id: string | null }>(
  entries: readonly Entry[],
): Map<string, Entry> {
  return new Map(
    entries.flatMap((entry) => (entry.id === null ? [] : [[entry.id, entry]])),
  )
}

/** A version's items in their order, their tags by the names in `tags`. */
function savedItems(
  { items }: RoadmapSnapshotDetail,
  tags: ReadonlyMap<string, RoadmapTag>,
): SavedItem[] {
  return items.map((item) => {
    const { id, placement } = item
    // Only a spreadsheet's rows lack either, and it has no saved versions.
    if (id === null || placement === null) {
      throw new Error("A saved version holds an item with no ID or placement")
    }
    return {
      ...item,
      id,
      placement,
      tags: item.tags.map((tag) => tags.get(tag.id ?? "") ?? tag),
    }
  })
}

function comparedItems(
  placement: RoadmapPlacement,
  before: readonly SavedItem[],
  after: readonly SavedItem[],
  organisations: ReadonlyMap<string, Organisation>,
): ComparedItem[] {
  const older = byId(before)
  const newer = byId(after)
  const here = after.filter((item) => item.placement === placement)
  const items = here.map((item) =>
    comparedItem(older.get(item.id), item, organisations),
  )
  // Each removed item goes after the one it followed here, or else first.
  const ids = here.map(({ id }) => id)
  let at = 0
  for (const item of before.filter((each) => each.placement === placement)) {
    if (!newer.has(item.id)) {
      items.splice(at, 0, { kind: "removed", item })
      ids.splice(at, 0, item.id)
    }
    at = ids.includes(item.id) ? ids.indexOf(item.id) + 1 : at
  }
  return items
}

function comparedItem(
  before: SavedItem | undefined,
  after: SavedItem,
  organisations: ReadonlyMap<string, Organisation>,
): ComparedItem {
  if (!before) return { kind: "added", item: after }
  const fields = comparedItemFields(before, after, organisations)
  const moved = before.placement !== after.placement
  const edited = fields.some(({ changed }) => changed)
  return moved || edited
    ? { kind: "changed", before, after, moved, edited, fields }
    : { kind: "same", item: after }
}

/** `null` where the items both versions have here keep their relative order. */
function orderChange(
  placement: RoadmapPlacement,
  before: readonly SavedItem[],
  after: readonly SavedItem[],
): OrderChange | null {
  const keptHere = (
    items: readonly SavedItem[],
    others: readonly SavedItem[],
  ) => {
    const theirs = byId(others)
    return items.filter(
      (item) =>
        item.placement === placement &&
        theirs.get(item.id)?.placement === placement,
    )
  }
  const was = keptHere(before, after)
  const is = keptHere(after, before)
  return was.every(({ id }, index) => id === is[index]?.id)
    ? null
    : { kind: "order", placement, before: was, after: is }
}

function lastUpdatedChange(
  from: string | null,
  to: string | null,
): LastUpdatedChange {
  if (from !== null && to !== null) {
    return from === to ? { kind: "same" } : { kind: "changed", from, to }
  }
  if (to !== null) return { kind: "added", to }
  return from === null ? { kind: "same" } : { kind: "removed", from }
}
